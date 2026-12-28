"""Check the projected bounds of every phone, including transitions and the closing fan."""
import math
from itertools import product
import film

margins=[1080,1920,1080,1920]
def rotate(x,y,deg):
    a=math.radians(deg)
    return x*math.cos(a)-y*math.sin(a), x*math.sin(a)+y*math.cos(a)

def check(img,cx,cy,width,yaw=0.,pitch=0.,roll=0.,a=1.):
    if a<.002: return
    for x,y,z in product((-576,576),(-1236,1236),(-1,115)):
        x,z=rotate(x,z,yaw)
        y,z=rotate(y,z,pitch)
        x,y=rotate(x,y,roll)
        scale=3800/(3800*1080/width+z)
        px,py=cx+scale*x,cy+scale*y
        for i,d in enumerate((px,py,1080-px,1920-py)):
            margins[i]=min(margins[i],d)

film.phone=check
film.draw=lambda *args,**kwargs: None
for i in range(36*film.fps):
    film.render(i/film.fps)
print('Minimum phone margins in pixels, left top right bottom:',*map(math.floor,margins))
if min(margins)<0:raise ValueError('Phone outside frame')

