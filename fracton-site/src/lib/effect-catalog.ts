export type EffectIndexEntry = {
	slug?: string;
	title?: string;
	sourceUrl?: string;
	[key: string]: unknown;
};

export type EffectIndexLookup = {
	entries: EffectIndexEntry[];
	bySlug: Map<string, EffectIndexEntry>;
	byTitle: Map<string, EffectIndexEntry>;
};

export const EFFECT_ALIASES: Record<string, string[]> = {
	'8a-geometry': ['visual-exposure-to-semantic-concept-network'],
	'8a-geometry-perceived-exposure-to-semantic-concept-network': ['visual-exposure-to-semantic-concept-network'],
	'8b-geometry-perceived-exposure-to-inner-mechanics-of-consciousness': ['visual-exposure-to-inner-mechanics-of-consciousness'],
	'analysis-depression': ['analysis-suppression'],
	'appetite-intensification': ['appetite-enhancement'],
	'auditory-acuity-enhancement': ['auditory-enhancement'],
	'auditory-acuity-suppression': ['auditory-suppression'],
	'auditory-hallucinations': ['auditory-hallucination'],
	'autonomous-entities': ['autonomous-entity'],
	'black-out': ['amnesia'],
	'convulsions': ['seizure'],
	'creativity-depression': ['creativity-suppression'],
	'delusions': ['delusion'],
	'depression-relief': ['depression-reduction'],
	'ear-ringing': ['tinnitus'],
	'emotion-enhancement': ['emotion-intensification'],
	'erectile-dysfunction': ['temporary-erectile-dysfunction'],
	'external-hallucinations': ['external-hallucination'],
	'focus-intensification': ['focus-enhancement'],
	'gustatory-depression': ['gustatory-suppression'],
	'gustatory-intensification': ['gustatory-enhancement'],
	'immersion-intensification': ['immersion-enhancement'],
	'increase-d-libido': ['increased-libido'],
	'increased-introspection': ['introspection'],
	'internal-hallucinations': ['internal-hallucination'],
	'language-depression': ['language-suppression'],
	'memory-formation-enhancement': ['memory-enhancement'],
	'motivation-depression': ['motivation-suppression'],
	'muscle-contractions': ['muscle-twitching'],
	'muscle-spasms': ['muscle-twitching', 'muscle-cramp'],
	'muscle-tremors': ['shakiness'],
	'olfactory-intensification': ['olfactory-enhancement'],
	'orgasm-depression': ['orgasm-suppression'],
	'pattern-recognition-enhancement': ['increased-pareidolia'],
	'pattern-recognition-suppression': ['visual-agnosia'],
	'perfection-of-bodily-lightness': ['perception-of-bodily-lightness'],
	'personal-meaning-intensification': ['personal-meaning-enhancement'],
	'perspective-distortions': ['perspective-distortion'],
	'perspective-hallucinations': ['perspective-hallucination'],
	'restless-leg-syndrome': ['restless-legs'],
	'ringing-in-ears': ['tinnitus'],
	'spirituality-intensification': ['spirituality-enhancement'],
	'spontaneous-bodily-sensations': ['spontaneous-tactile-sensations'],
	'stamina-intensification': ['stamina-enhancement'],
	'stimulant-psychosis': ['psychosis'],
	'suggestibility-enhancement': ['increased-suggestibility'],
	'suggestibility-intensification': ['increased-suggestibility'],
	'simultaneous-emotions': ['mixed-emotions'],
	'tactile-intensification': ['tactile-enhancement'],
	'thought-loop': ['thought-loops'],
	'tremor': ['shakiness'],
	'trouble-urinating': ['difficulty-urinating'],
	'visual-and-audio-distortions': ['auditory-distortion', 'visual-distortion'],
	'visual-color-enhancement': ['colour-enhancement'],
	'visual-drifting': ['drifting'],
	'visual-processing-deceleration': ['frame-rate-suppression'],
	'visual-tracers': ['tracers'],
	'vivid-dreams': ['dream-potentiation'],
};

export const normalizeEffectKey = (value: unknown) => String(value || '')
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase()
	.replace(/&/g, ' and ')
	.replace(/\+/g, ' plus ')
	.replace(/[^a-z0-9]+/g, '-')
	.replace(/^-+|-+$/g, '');

export const effectSlugFromUrl = (value: unknown) => {
	try {
		const pathname = new URL(String(value || '')).pathname;
		const raw = pathname.split('/').filter(Boolean).pop() || '';
		return normalizeEffectKey(decodeURIComponent(raw.replace(/\/$/, '')).replace(/_/g, ' '));
	} catch {
		return '';
	}
};

export const effectLookupCandidates = (...names: unknown[]) => Array.from(new Set(names.flatMap((name) => {
	const base = normalizeEffectKey(name);
	if (!base) return [];
	const singular = base.replace(/ies$/, 'y').replace(/s$/, '');
	return [
		base,
		singular,
		base.replace(/color/g, 'colour').replace(/odor/g, 'odour'),
		base.replace(/colour/g, 'color').replace(/odour/g, 'odor'),
		...(EFFECT_ALIASES[base] || []),
	];
})));

export const createEffectIndexLookup = (value: unknown): EffectIndexLookup => {
	const entries = (Array.isArray(value) ? value : [])
		.filter((entry): entry is EffectIndexEntry => Boolean(entry && typeof entry === 'object'));
	const bySlug = new Map<string, EffectIndexEntry>();
	const byTitle = new Map<string, EffectIndexEntry>();
	for (const entry of entries) {
		const slug = normalizeEffectKey(entry.slug);
		const title = normalizeEffectKey(entry.title);
		if (slug && !bySlug.has(slug)) bySlug.set(slug, entry);
		if (title && !byTitle.has(title)) byTitle.set(title, entry);
	}
	return { entries, bySlug, byTitle };
};

export const findEffectIndexEntry = (lookup: EffectIndexLookup, ...names: unknown[]) => {
	for (const candidate of effectLookupCandidates(...names)) {
		const match = lookup.bySlug.get(candidate) || lookup.byTitle.get(candidate);
		if (match) return match;
	}
	return null;
};

export const effectCatalog = {
	normalizeKey: normalizeEffectKey,
	slugFromUrl: effectSlugFromUrl,
	lookupCandidates: effectLookupCandidates,
	createLookup: createEffectIndexLookup,
	find: findEffectIndexEntry,
};

const effectGroupDefinitions = [
	{ key: 'visual', label: 'Visual', icon: 'eye' },
	{ key: 'auditory', label: 'Auditory', icon: 'sound' },
	{ key: 'tactile', label: 'Tactile', icon: 'hand' },
	{ key: 'smell-taste', label: 'Smell & taste', icon: 'smell' },
	{ key: 'cognitive', label: 'Cognitive', icon: 'brain' },
	{ key: 'emotional-social', label: 'Emotional & social', icon: 'sparkles' },
	{ key: 'physical', label: 'Physical & bodily', icon: 'pulse' },
	{ key: 'transpersonal', label: 'Transpersonal & hallucinatory', icon: 'orbit' },
	{ key: 'risk-medical', label: 'Risk & medical', icon: 'warning' },
	{ key: 'other', label: 'Other', icon: 'circle' },
];

const effectGroupPatterns = [
	{ key: 'visual', pattern: /(visual|colour|color|geometry|geometric|tracer|haze|snow|orbism|sight|pupil|photophobia)/ },
	{ key: 'auditory', pattern: /(auditory|sound|hearing|tinnitus)/ },
	{ key: 'tactile', pattern: /(tactile|touch|skin|itch|sensation)/ },
	{ key: 'smell-taste', pattern: /(gustatory|olfactory|smell|taste)/ },
	{ key: 'cognitive', pattern: /(cognitive|thought|memory|focus|analysis|language|confusion|mindfulness|conceptual|introspection|creativity|delusion|psychosis|mania)/ },
	{ key: 'emotional-social', pattern: /(emotion|empathy|social|sociability|euphoria|dysphoria|anxiety|panic|paranoia|irritability|depression|apathy|motivation|meaning|appreciation|humor)/ },
	{ key: 'physical', pattern: /(physical|bodily|cardiovascular|neurological|stimulation|sedation|sleep|stamina|libido|orgasm|nausea|stomach|heart|blood|temperature|breath|urine|urinating|muscle|teeth|pain|fatigue|dizziness|shakiness|seizure|convulsion|perspiration|salivation|appetite|bowel|nose|eye|red-eye|soreness)/ },
	{ key: 'transpersonal', pattern: /(transpersonal|hallucinatory|entity|ego|unity|eternalism|predeterminism|spirituality|near-death|identity|presence|scenarios|landscapes|horrors)/ },
	{ key: 'risk-medical', pattern: /(risk|medical|toxicity|neurotoxicity|neurogenesis|necrosis|rhabdomyolysis|syndrome|damage|deficiency|withdrawal|hpped|hallucinogen-persisting)/ },
];
export const effectGroupRules = effectGroupDefinitions.map((group) => ({
	...group,
	pattern: effectGroupPatterns.find((item) => item.key === group.key)?.pattern.source,
}));

export function buildSubjectiveEffectGroups(effects: any[], effectIndexLookup: EffectIndexLookup, displayName: unknown) {
	const text = (value: unknown) => value == null ? '' : String(value).trim();
	const normalizeEffectCopy = (value: unknown) => text(value).replace(/\s+/g, ' ');
	const subjectiveEffectLinks = effects
		.map((effect: any) => {
			const matchedEffect = findEffectIndexEntry(effectIndexLookup, effect?.canonicalSlug, effectSlugFromUrl(effect?.url), effect?.canonicalName, effect?.name) as any;
			if (matchedEffect) {
				const explanation = normalizeEffectCopy(matchedEffect.summary);
				return {
					key: `effectindex:${matchedEffect.slug}`,
					title: matchedEffect.title,
					href: `https://www.effectindex.com/effects/${matchedEffect.slug}`,
					tags: matchedEffect.tags,
					explanation,
					searchText: explanation,
					source: 'effectindex',
					fallback: false,
				};
			}
			const title = text(effect?.canonicalName) || text(effect?.name);
			const href = text(effect?.url);
			if (!title || !href) return null;
			const substanceName = text(displayName) || 'this substance';
			const explanation = `PsychonautWiki lists ${title} as a reported subjective effect for ${substanceName}. A concise EffectIndex summary is not available for this entry.`;
			return {
				key: `psychonautwiki:${href}`,
				title,
				href,
				tags: ['PsychonautWiki'],
				explanation,
				searchText: explanation,
				source: 'psychonautwiki',
				fallback: true,
			};
		})
		.filter(Boolean)
		.filter((effect: any, index: number, all: any[]) => all.findIndex((item) => item.key === effect.key) === index);
	const classifySubjectiveEffect = (effect: any) => {
		const haystack = normalizeEffectKey(`${effect?.title || ''} ${Array.isArray(effect?.tags) ? effect.tags.join(' ') : ''}`);
		return effectGroupPatterns.find(({ pattern }) => pattern.test(haystack))?.key || 'other';
	};
	const subjectiveEffectGroups = effectGroupDefinitions
		.map((group) => ({
			...group,
			items: subjectiveEffectLinks
				.filter((effect: any) => classifySubjectiveEffect(effect) === group.key)
				.sort((a: any, b: any) => text(a.title).localeCompare(text(b.title))),
		}))
		.filter((group) => group.items.length > 0)
		.map((group, order) => ({ ...group, order }));
	return { links: subjectiveEffectLinks, groups: subjectiveEffectGroups };
}
