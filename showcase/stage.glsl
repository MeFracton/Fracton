#version 330
// Coordinates in the 1080 x 1920 delivery frame. All rendering is local.
in vec2 pix;
out vec4 outPixel;
uniform sampler2D plate, nextPlate, systemBar;
uniform int transition;
uniform float phase;
uniform int layer;
uniform float time,opacity,spin,width,fall,flash;
uniform vec2 center;
uniform vec3 angles;
uniform vec3 tint, tap;
const float pi=3.14159265359;
float sq(float x){return x*x;}
float hash(vec2 p) {return fract(52.982 * fract(dot(p,vec2(0.06711056,0.00583715))));}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float edge(float d,float s){return 1.-smoothstep(-s,s,d);}
vec3 film(vec3 color){
 return color+(hash(pix)-.5)*.006;
}
vec4 stage(){
 vec2 d=(pix-center)/width;
 float r=length(d),a=atan(d.y,d.x);
 vec2 uv=rot(spin)*d*vec2(1.,1.498)+.5;
 vec3 img=texture(plate,clamp(uv,vec2(0.),vec2(1.))).rgb;
 img*=1.-smoothstep(.231,.333,r);
 float gleam=pow(max(0.,cos(a-.77*time+1.1)),10.);
 vec3 col=vec3(.014,.015,.022)+tint*.026*(.8+.6*cos(3.*pix.y/1920.+time));
 img*=smoothstep(.105,.164,r);
 col+=img*vec3(1.,.98,.93)*opacity*(.86+.26*gleam);
 col+=tint*(.028+flash*.17)*exp(-sq((pix.x-540.)/650.)-sq((pix.y-1100.)/740.));
 col+=tint*.13*flash*exp(-abs(pix.y-960.)*.004);
 col*=1.-.43*length((pix-vec2(540.,960.))/vec2(1080.,1920.));
 return vec4(film(col)*fall,1.);
}
float outline(vec2 p,vec2 halfsize,float r){
 vec2 q=abs(p)-halfsize+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;
}
// Signed distance to a rounded, chamfered slab. Local coordinates in device pixels.
float body(vec3 p){
 float d=outline(p.xy,vec2(576.,1236.),150.);
 vec2 q=vec2(d,abs(p.z-57.)-58.)+16.;
 return length(max(q,0.))+min(0.,max(q.x,q.y))-16.;
}
vec3 worldToPhone(vec3 v){
 v.xy=rot(-angles.z)*v.xy;v.yz=rot(-angles.x)*v.yz;v.xz=rot(-angles.y)*v.xz;return v;
}
// Join recorded app frames in screen space, independent of the camera motion.
vec3 footage(vec2 uv) {
 vec3 base=texture(plate,uv).rgb;
 vec3 next=texture(nextPlate,uv).rgb;
 float y=uv.y*2400.;
 if(y<134.) return texture(systemBar,vec2(uv.x,y/134.)).rgb;
 if(transition==0) return base;
 if(transition==1) return mix(base,next,phase);
 // Shift the opening and closing views by the measured scroll distance.
 // The overlap spans the same photos in both takes. Hold the navigation still.
 if(transition==2) {
    if(y<267.) return mix(base,next,smoothstep(.90,1.,phase));
    if(y>=2178.) return mix(base,next,phase);
    float source=y+phase*840.;
    vec3 a=texture(plate,vec2(uv.x,source/2400.)).rgb;
    vec3 b=texture(nextPlate,vec2(uv.x,(source-840.)/2400.)).rgb;
    return mix(a,b,smoothstep(1370.,1830.,source));
 }
 // Page and tab transitions. Keep fixed controls outside the sliding viewport.
 float header=transition==4?267.:transition==5?432.:134.;
 if(y<header || y>=2178.) return mix(base,next,smoothstep(.15,.55,phase));
 float x=uv.x+phase;
 vec3 a=texture(plate,vec2(x,uv.y)).rgb;
 vec3 b=texture(nextPlate,vec2(x-1.,uv.y)).rgb;
 return mix(a,b,smoothstep(.998,1.002,x));
}
vec4 device(){
 float mag=1080./width;
 vec3 cam=vec3(0.,0.,-3800.*mag);
 vec3 ray=normalize(vec3(pix-center,3800.));
 vec3 o=worldToPhone(cam),v=worldToPhone(ray);
 vec3 p=o-v*o.z/v.z;
 vec2 screenUV=p.xy/vec2(1080.,2400.)+.5;
 float sd=outline(p.xy,vec2(540.,1200.),114.);
 float aa=clamp(fwidth(sd)*.65,.45,4.);
 vec3 panel=footage(screenUV);
 // Front glass and the punch-hole lens.
 if(tap.z>0. && tap.z<1.){
    float size=26.+78.*(1.-pow(1.-tap.z,3.));
    float d=length(p.xy+vec2(540.,1200.)-tap.xy);
    float strength=sin(min(tap.z*6.,1.)*1.57)*pow(1.-tap.z,1.55);
    panel=mix(panel,vec3(1.,.79,.44),strength*(.12*edge(d-size,2.)+.82*exp(-sq((d-size)/3.3))));
 }
 float lens=length(p.xy-vec2(0.,-1134.));
 panel=mix(panel,vec3(.009,.011,.016)+vec3(.035,.05,.065)*exp(-sq((lens-12.)/1.3))+vec3(.04,.08,.105)*exp(-sq((lens-6.)/4.)),edge(lens-18.5,aa));
 float beam=(p.x*.76+p.y*.34)/1080.+angles.y*.85+.37*sin(time*.78);
 vec3 glare=vec3(.77,.85,1.)*(.016*exp(-sq((beam+.45)/.2))+.029*exp(-sq((beam-.41)/.36)));
 vec3 front=mix(vec3(.016,.017,.024),panel,edge(sd,aa))+glare;
 front+=vec3(.12,.14,.18)*exp(-sq((sd-1.)/1.25));
 if(sd<16.) return vec4(front*fall,opacity);
 if(sd>220.) return vec4(0.);
 vec3 q=p-v*(3./v.z);
 float dist=0.;
 for(int i=0;i<24;i++){
   dist=body(q);
   if(dist<.24||q.z>116.)break;
   q+=v*dist;
 }
 if(dist>1.3||q.z>116.)return vec4(0.);
 vec2 h=vec2(.35,0.);
 vec3 n=normalize(vec3(body(q+h.xyy)-body(q-h.xyy),body(q+h.yxy)-body(q-h.yxy),body(q+h.yyx)-body(q-h.yyx)));
 vec3 ref=reflect(v,n);
 float l=ref.y*.8+ref.x*.36-ref.z*.45+.05*sin(time*1.6)+q.y*.00025;
 float k=ref.x*.86+ref.z*.4+q.x*.00025;
 float strip=.84*exp(-sq((l-.25)/.105))+.45*exp(-sq((l+.38)/.24))+.65*exp(-sq((k+.67)/.17));
 float c=.11+.06*n.x+.04*sin(q.y*.003+time*.6)+.24*exp(-sq((q.y+780.)/260.));
 vec3 metal=vec3(.89,.92,.99)*(c+strip*.79)+vec3(.86,.43,.16)*(.1+strip)*max(n.x,0.);
 metal+=vec3(.25)*exp(-sq((sd-22.)/1.5));
 metal*=1.-.63*exp(-sq((q.z-12.)/2.));
 if(abs(q.x)>550. && abs(abs(q.y)-890.)<8.)metal*=.32;
 vec3 col=mix(front,metal,smoothstep(18.,21.5,sd));
 return vec4(col*fall,opacity*edge(dist-.72,.52));
}
void main(){
 if(layer==0){outPixel=stage();return;}
 if(layer==1){outPixel=device();return;}
 vec2 dims=vec2(textureSize(plate,0));vec2 uv=rot(-spin)*(pix-center)*vec2(1.,dims.x/dims.y)/width+.5;
 vec4 ink=texture(plate,uv);
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) discard;
 outPixel=vec4(ink.rgb*fall,ink.a*opacity);
}
