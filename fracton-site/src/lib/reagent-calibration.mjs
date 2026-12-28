// Locally fitted colour reader. See scripts/calibrate-reagent-photo.mjs.
// Each observation is [photo group, OKLCH hue°, L×100, C×100, visible label].
// '?' denotes ambiguity. No substance or reagent name enters the model.
export const examples = [
	[0,141,49,7,"green"],
	[0,89,73,12,"yellow"],
	[1,161,58,4,"green"],
	[1,92,86,13,"yellow"],
	[1,107,83,16,"yellow"],
	[3,162,57,7,"green"],
	[3,101,56,11,"?"],
	[3,103,82,7,"?"],
	[4,127,64,6,"green"],
	[6,62,57,5,"brown"],
	[7,60,57,12,"brown"],
	[8,304,48,11,"purple"],
	[8,54,35,4,"?"],
	[10,94,83,13,"yellow"],
	[11,258,34,12,"blue"],
	[11,54,64,15,"?"],
	[11,272,77,5,"?"],
	[12,254,60,14,"blue"],
	[14,314,55,6,"purple"],
	[16,176,67,5,"green"],
	[16,332,57,12,"purple"],
	[17,326,70,13,"pink"],
	[17,343,78,10,"pink"],
	[17,77,59,5,"brown"],
	[18,243,68,16,"blue"],
	[18,276,52,17,"blue"],
	[18,266,57,19,"blue"],
	[20,266,48,6,"?"],
	[22,264,36,21,"blue"],
	[22,50,70,16,"?"],
	[23,248,67,18,"blue"],
	[23,253,46,14,"blue"],
	[26,277,47,12,"?"],
	[31,323,61,15,"purple"],
	[32,316,38,4,"?"],
	[33,347,62,9,"pink"],
	[37,137,77,18,"green"],
	[37,271,48,20,"blue"],
	[38,104,89,11,"yellow"],
	[48,278,39,12,"blue"],
	[61,77,74,13,"?"],
	[63,175,52,4,"green"],
	[63,87,85,10,"yellow"],
	[63,331,84,6,"purple"],
	[64,140,95,7,"green"],
	[64,103,75,10,"yellow"],
	[64,335,80,4,"purple"],
	[66,306,56,14,"purple"],
	[66,307,46,7,"purple"],
	[68,106,93,10,"yellow"],
	[68,296,66,6,"?"],
	[69,101,87,18,"yellow"],
	[69,102,89,16,"yellow"],
	[70,143,83,7,"green"],
	[70,101,52,4,"?"],
	[70,67,76,8,"?"],
	[71,81,90,10,"yellow"],
	[71,97,89,12,"yellow"],
	[72,38,38,12,"brown"],
	[74,145,87,6,"green"],
	[75,97,78,7,"?"],
	[75,62,52,6,"?"],
	[77,84,86,10,"yellow"],
	[79,0,66,8,"pink"],
	[79,21,74,5,"?"],
	[79,28,26,10,"?"],
	[83,65,62,8,"brown"],
	[85,346,72,6,"pink"],
	[87,44,42,4,"brown"],
	[88,17,81,4,"pink"],
	[88,95,89,11,"yellow"],
	[89,31,57,8,"brown"],
	[91,292,44,4,"?"],
	[91,141,57,5,"green"],
	[91,234,41,7,"?"],
	[91,266,29,10,"blue"],
	[94,270,41,12,"?"],
	[95,280,71,20,"?"],
	[95,279,72,20,"?"],
	[96,282,60,12,"?"],
	[98,278,63,13,"?"],
	[98,274,69,11,"?"],
	[100,293,69,7,"purple"],
	[101,109,89,4,"?"],
	[101,286,72,7,"?"],
	[102,74,77,13,"orange"],
	[102,90,87,11,"yellow"],
	[103,241,43,10,"?"],
	[105,56,81,11,"orange"],
	[105,43,61,14,"orange"],
	[105,43,45,7,"brown"],
	[105,93,68,11,"yellow"],
	[106,64,68,4,"?"],
	[107,269,55,14,"blue"],
	[200,93,88,15,"yellow"],
	[201,92,90,18,"yellow"],
	[207,95,78,16,"yellow"],
	[207,92,85,7,"?"],
	[210,93,87,17,"yellow"],
	[211,94,91,18,"yellow"],
	[211,66,77,15,"?"],
	[216,95,98,10,"yellow"],
	[221,82,81,17,"yellow"],
	[221,93,91,19,"yellow"],
	[223,110,69,15,"?"],
	[225,88,93,7,"?"],
	[300,334,73,12,"pink"],
	[400,80,82,17,"yellow"],
	[400,79,82,17,"yellow"],
	[400,279,76,5,"?"],
	[400,14,39,12,"red"],
	[400,9,48,6,"red"],
	[400,57,44,11,"brown"],
	[400,84,43,9,"?"],
	[400,30,61,17,"?"],
	[401,29,56,23,"red"],
	[401,24,29,8,"brown"],
	[401,30,49,20,"?"],
	[401,20,35,13,"red"],
	[402,91,78,13,"yellow"],
	[402,97,77,16,"yellow"],
	[403,73,57,12,"?"],
	[403,117,33,7,"?"],
];
export const scales = [11,16,6,1.1];

// At most one neighbour from a photo group. Several droplets on one
// plate often share a lighting cast, reagent batch or camera setting.
export function classifyColour([group,h,l,c], prior, samples, [hScale,lScale,cScale,minimum]) {
	// A slight cast on a light tile can look yellow or orange. Pale
	// magenta is also difficult to separate into pink and purple.
	if (l >= 60 && c < 8 && (prior === 'yellow' || prior === 'orange')) return '?';
	if (l >= 70 && c < 8 && h >= 320 && h <= 340) return '?';
	// Lightness is especially important when separating pink from purple.
	const lightness = h >= 320 && h <= 345 ? Math.min(lScale,8) : lScale;
	const neighbours = new Map();
	for (const [source,H,L,C,label] of samples) {
		if (source === group) continue;
		const delta = Math.abs(h-H);
		const distance = (Math.min(delta,360-delta)/hScale)**2
			+ ((l-L)/lightness)**2 + ((c-C)/cScale)**2;
		if (distance > 4 || neighbours.get(source)?.distance <= distance) continue;
		neighbours.set(source,{distance,label});
	}
	const votes = new Map();
	for (const {distance,label} of neighbours.values()) {
		votes.set(label,(votes.get(label) || 0) + Math.exp(-distance/2));
	}
	const [best,second] = [...votes].sort((a,b) => b[1]-a[1]);
	// A disagreement can withhold the reading, never substitute another hue.
	if (!best || best[1] < (best[0] === '?' ? 3 : minimum) || best[1] < 1.6*(second?.[1] || 0)) return prior;
	return best[0] === prior ? prior : '?';
}

export function calibratedColour({hue,L,chroma}, prior) {
	const sample = [null,Math.round(hue)%360,Math.round(L*100),Math.round(chroma*100)];
	return classifyColour(sample,prior,examples,scales);
}
