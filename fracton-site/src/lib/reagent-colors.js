// Sources name colours instead of giving RGB; keep a muted palette so names stay distinct on dark.
const PALETTE = Object.freeze({
	black: Object.freeze({ light: ['Light black', '#3f3f3f'], base: ['Black', '#000000'], dark: ['Dark black', '#000000'] }),
	blue: Object.freeze({ light: ['Light blue', '#8ab4f8'], base: ['Blue', '#3b6fd8'], dark: ['Dark blue', '#173b7a'] }),
	green: Object.freeze({ light: ['Light green', '#a7d8b8'], base: ['Green', '#4b9b68'], dark: ['Dark green', '#1f5b38'] }),
	yellow: Object.freeze({ light: ['Light yellow', '#fff3a8'], base: ['Yellow', '#e1c343'], dark: ['Dark yellow', '#9f7d16'] }),
	orange: Object.freeze({ light: ['Light orange', '#f4c49a'], base: ['Orange', '#d77732'], dark: ['Dark orange', '#9c4613'] }),
	brown: Object.freeze({ light: ['Light brown', '#b79270'], base: ['Brown', '#8a5a3b'], dark: ['Dark brown', '#51301e'] }),
	red: Object.freeze({ light: ['Light red', '#f1a1a1'], base: ['Red', '#c94c4c'], dark: ['Dark red', '#841f1f'] }),
	pink: Object.freeze({ light: ['Light pink', '#edbed3'], base: ['Pink', '#d477a6'], dark: ['Dark pink', '#873d64'] }),
	purple: Object.freeze({ light: ['Light purple', '#bea9d8'], base: ['Purple', '#724fa3'], dark: ['Dark purple', '#44256f'] }),
	grey: Object.freeze({ light: ['Light grey', '#c4c4c4'], base: ['Grey', '#808080'], dark: ['Dark grey', '#4a4a4a'] }),
});

const COLOR_TERM = /black(?:ish)?|blu(?:e|ish|eish)|green(?:ish)?|yellow(?:ish)?|orang(?:e|ish)|brown(?:ish)?|browish|red(?:dish)?|pink(?:ish)?|purpl(?:e|ish|eish)|pueple|violet|gr(?:e|a)y(?:ish)?/gi;
const HAS_COLOR_TERM = new RegExp(COLOR_TERM.source, 'i');
const LIGHT_MODIFIER = /\b(?:light|pale|faint|slight|weak)\b/i;
const DARK_MODIFIER = /\b(?:dark|deep|blackish|darker)\b/i;
const IMMEDIATE_MODIFIER = /\b(?:instant|immediate|fast|quick)\b/i;
const SLOW_MODIFIER = /\b(?:slow|long|after\s+\d+|\d+\s*(?:s|sec|seconds?|min|minutes?))\b/i;

export const reagentColorRules = {
	palette: PALETTE,
	term: COLOR_TERM.source,
	light: LIGHT_MODIFIER.source,
	dark: DARK_MODIFIER.source,
	immediate: IMMEDIATE_MODIFIER.source,
	slow: SLOW_MODIFIER.source,
};

const canonicalFamily = (term) => {
	const value = String(term || '').toLowerCase();
	if (/^black/.test(value)) return 'black';
	if (/^blu/.test(value)) return 'blue';
	if (/^green/.test(value)) return 'green';
	if (/^yellow/.test(value)) return 'yellow';
	if (/^orang/.test(value)) return 'orange';
	if (/^(?:brown|browish)/.test(value)) return 'brown';
	if (/^red/.test(value)) return 'red';
	if (/^pink/.test(value)) return 'pink';
	if (/^(?:purpl|pueple|violet)/.test(value)) return 'purple';
	if (/^gr(?:e|a)y/.test(value)) return 'grey';
	return null;
};

const shadeForMatch = (segment, matchIndex, term) => {
	const context = segment.slice(Math.max(0, matchIndex - 18), matchIndex + term.length);
	if (DARK_MODIFIER.test(context)) return 'dark';
	if (LIGHT_MODIFIER.test(context)) return 'light';
	return 'base';
};

const splitStages = (description) => {
	const normalized = String(description || '')
		.replace(/\s*\(\d+\)\s*$/, '')
		.replace(/[\u2192\u21d2\u2265]/g, '>')
		.replace(/-+>/g, '>')
		.trim();
	if (!normalized) return [];
	const arrowStages = normalized.split(/\s*>\s*/).filter(Boolean);
	return arrowStages.flatMap((stage) => {
		const toStages = stage.split(/\s+to\s+/i);
		return toStages.length > 1 && toStages.every((part) => HAS_COLOR_TERM.test(part)) ? toStages : [stage];
	});
};

export const parseReagentColorStages = (description) => splitStages(description)
	.map((segment) => {
		const colors = [];
		const seen = new Set();
		for (const match of segment.matchAll(COLOR_TERM)) {
			const family = canonicalFamily(match[0]);
			if (!family || !PALETTE[family]) continue;
			const shade = shadeForMatch(segment, match.index || 0, match[0]);
			const key = `${family}:${shade}`;
			if (seen.has(key)) continue;
			seen.add(key);
			const [name, hex] = PALETTE[family][shade];
			colors.push({ name, hex, family, shade });
		}
		return {
			colors,
			timing: IMMEDIATE_MODIFIER.test(segment) ? 'immediate' : SLOW_MODIFIER.test(segment) ? 'slow' : null,
		};
	})
	.filter((stage) => stage.colors.length > 0);

export const reagentColorsFromDescription = (description) => {
	const colorStages = parseReagentColorStages(description);
	return {
		colorStages,
		startColors: colorStages[0]?.colors || [],
		endColors: colorStages.at(-1)?.colors || [],
	};
};

export const reagentPaletteHexes = Object.freeze(
	Object.values(PALETTE).flatMap((family) => Object.values(family).map(([, hex]) => hex)),
);
