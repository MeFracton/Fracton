export type CombinationScope = 'direct' | 'class';

type UnknownRecord = Record<string, any>;

const asText = (value: unknown) => String(value ?? '').trim();

const slugCache = new Map<string, string>();
// Called very often with the same strings, so cache the results.
export const slugify = (value: unknown) => {
	const text = asText(value);
	const cached = slugCache.get(text);
	if (cached !== undefined) return cached;
	const slug = text
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/\+/g, ' plus ')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	if (slugCache.size > 20000) slugCache.clear();
	slugCache.set(text, slug);
	return slug;
};

/* Name slug to index of its first entry, built once per data object. */
const nameIndexCache = new WeakMap<object, { list: unknown[]; index: Map<string, number> }>();
const nameIndexFor = (entries: UnknownRecord, namesOf: (entry: any) => unknown[]) => {
	let cached = nameIndexCache.get(entries);
	if (!cached) {
		const list = Object.values(entries);
		const index = new Map<string, number>();
		list.forEach((entry, position) => {
			for (const name of namesOf(entry)) {
				const slug = slugify(name);
				if (slug && !index.has(slug)) index.set(slug, position);
			}
		});
		cached = { list, index };
		nameIndexCache.set(entries, cached);
	}
	return cached;
};
const firstEntryNamed = (entries: UnknownRecord, namesOf: (entry: any) => unknown[], candidates: Iterable<string>) => {
	const { list, index } = nameIndexFor(entries, namesOf);
	let best = Infinity;
	for (const candidate of candidates) {
		const position = index.get(candidate);
		if (position !== undefined && position < best) best = position;
	}
	return Number.isFinite(best) ? list[best] as UnknownRecord : null;
};
const pwEntryNames = (entry: any) => [entry?.pwSlug, entry?.title, entry?.name];
const tripSitEntryNames = (entry: any) => [entry?.slug, entry?.name, entry?.tripSitName, ...(Array.isArray(entry?.commonNames) ? entry.commonNames : [])];

export const uniqueStrings = (values: unknown[] = []) => {
	const seen = new Set<string>();
	return values.reduce<string[]>((result, value) => {
		const text = asText(value);
		const key = text.toLowerCase();
		if (!key || seen.has(key)) return result;
		seen.add(key);
		result.push(text);
		return result;
	}, []);
};

export const normalizeSeverity = (severity: unknown) => {
	const value = asText(severity).toLowerCase();
	if (value === 'med') return 'moderate';
	return ['low', 'moderate', 'high', 'extreme'].includes(value) ? value : 'moderate';
};

export const tripSitSeverity = (status: unknown) => {
	const value = asText(status).toLowerCase();
	if (value.includes('dangerous')) return 'extreme';
	if (value.includes('unsafe')) return 'high';
	if (value.includes('caution') || value.includes('unknown')) return 'moderate';
	return 'low';
};

export const tripSitDefinitionForStatus = (status: unknown, tripSit: UnknownRecord) => {
	const definitions = Array.isArray(tripSit?.comboDefinitions) ? tripSit.comboDefinitions : [];
	const match = definitions.find((definition: UnknownRecord) => asText(definition?.status).toLowerCase() === asText(status).toLowerCase());
	return asText(match?.definition);
};

const getSlug = (item: UnknownRecord) => asText(item?.slug || item?.pwSlug || item?.tripSitSlug || item?.id).replace(/^pw:/, '');

export const candidateTextForAtom = (atom: UnknownRecord) => uniqueStrings([
	atom?.id && !asText(atom.id).startsWith('pw:') ? atom.id : '',
	atom?.id && asText(atom.id).startsWith('pw:') ? asText(atom.id).slice(3) : '',
	atom?.pwSlug,
	atom?.tripSitSlug,
	getSlug(atom || {}),
	atom?.title,
	...(Array.isArray(atom?.aliases) ? atom.aliases : []),
]);

const findPwEntryForAtom = (atom: UnknownRecord, pw: UnknownRecord) => {
	const entries = pw?.entries || {};
	const directKeys = uniqueStrings([atom?.pwSlug, asText(atom?.id).replace(/^pw:/, ''), getSlug(atom || {})]).map(slugify);
	for (const key of directKeys) {
		if (entries[key]) return entries[key];
	}
	return firstEntryNamed(entries, pwEntryNames, new Set(candidateTextForAtom(atom).map(slugify)));
};

const directPwNamesForAtom = (atom: UnknownRecord, entry: UnknownRecord) => new Set(uniqueStrings([
	atom?.pwSlug,
	asText(atom?.id).replace(/^pw:/, ''),
	getSlug(atom || {}),
	atom?.title,
	entry?.pwSlug,
	entry?.title,
	entry?.name,
	...(Array.isArray(entry?.commonNames) ? entry.commonNames : []),
]).map(slugify));

export const findDirectPwInteraction = (a: UnknownRecord, b: UnknownRecord, pw: UnknownRecord) => {
	const entryA = findPwEntryForAtom(a, pw);
	const entryB = findPwEntryForAtom(b, pw);
	if (!entryA || !entryB) return null;

	const levels = [
		{ key: 'dangerous', label: 'Dangerous', severity: 'extreme', rank: 3 },
		{ key: 'unsafe', label: 'Unsafe', severity: 'high', rank: 2 },
		{ key: 'uncertain', label: 'Uncertain', severity: 'moderate', rank: 1 },
	];
	const matches: UnknownRecord[] = [];
	const check = (sourceAtom: UnknownRecord, sourceEntry: UnknownRecord, targetAtom: UnknownRecord, targetEntry: UnknownRecord) => {
		const targetNames = directPwNamesForAtom(targetAtom, targetEntry);
		for (const level of levels) {
			for (const target of sourceEntry?.interactions?.[level.key] || []) {
				if (targetNames.has(slugify(target))) matches.push({ ...level, from: sourceAtom.title, target: asText(target), url: sourceEntry.url || '' });
			}
		}
	};
	check(a, entryA, b, entryB);
	check(b, entryB, a, entryA);
	if (!matches.length) return null;
	matches.sort((left, right) => right.rank - left.rank);
	const primary = matches[0];
	return {
		level: primary.key,
		status: primary.label,
		severity: primary.severity,
		matches,
		sourceEntries: uniqueStrings([entryA.url, entryB.url]).filter(Boolean),
	};
};

const findTripSitEntryForAtom = (atom: UnknownRecord, tripSit: UnknownRecord) => {
	const entries = tripSit?.entries || {};
	const candidates = candidateTextForAtom(atom).flatMap((value) => [value, slugify(value)]);
	for (const candidate of candidates) {
		const key = slugify(candidate);
		if (entries[key]) return entries[key];
	}
	return firstEntryNamed(entries, tripSitEntryNames, new Set(candidates.map(slugify)));
};

const directTripSitKeysForAtom = (atom: UnknownRecord, tripSit: UnknownRecord) => {
	const keys = new Set(candidateTextForAtom(atom).map(slugify).filter(Boolean));
	const entry = findTripSitEntryForAtom(atom, tripSit);
	[entry?.slug, entry?.name, entry?.tripSitName, ...(entry?.commonNames || [])]
		.map(slugify)
		.filter(Boolean)
		.forEach((key) => keys.add(key));
	return keys;
};

const tripSitClassPatterns = [
	{ key: 'cannabis', pattern: /\b(cannabis|marijuana|weed|thc)\b/ },
	{ key: 'dextromethorphan', pattern: /\b(dxm|dextromethorphan)\b/ },
	{ key: 'nitrous', pattern: /\b(nitrous|n2o|nitrous-oxide)\b/ },
	{ key: 'mushrooms', pattern: /\b(psilocybin|mushrooms|truffles)\b/ },
	{ key: 'ghb/gbl', pattern: /\b(ghb|gbl|1-4-butanediol|1-4-bd|14bd)\b/ },
	{ key: 'amphetamines', pattern: /\b(amphetamine|methamphetamine|dextroamphetamine|lisdexamfetamine|stimulants?)\b/ },
	{ key: 'benzodiazepines', pattern: /\b(benzodiazepine|benzodiazepines|alprazolam|diazepam|clonazepam|lorazepam|etizolam|bromazolam)\b/ },
	{ key: 'opioids', pattern: /\b(opioid|opioids|opiate|opiates|morphine|heroin|oxycodone|hydrocodone|fentanyl|methadone)\b/ },
	{ key: 'ssris', pattern: /\b(ssri|ssris|sertraline|fluoxetine|fluvoxamine|paroxetine|citalopram|escitalopram)\b/ },
	{ key: 'snris', pattern: /\b(snri|snris|venlafaxine|desvenlafaxine|duloxetine|milnacipran|levomilnacipran)\b/ },
	{ key: 'maois', pattern: /\b(maoi|maois|moclobemide|harmala|harmaline|harmine|ayahuasca)\b/ },
	{ key: 'first-generation-antihistamines', pattern: /\b(first[- ]generation antihistamine|diphenhydramine|doxylamine|promethazine|hydroxyzine|chlorpheniramine|dimenhydrinate|meclizine|cyclizine)\b/ },
	{ key: 'tricyclic-antidepressants', pattern: /\b(tricyclic antidepressant|tricyclics?|amitriptyline|imipramine|clomipramine|nortriptyline|desipramine|doxepin|trimipramine)\b/ },
	{ key: '2c-t-x', pattern: /\b2c-t-[a-z0-9-]*\b/ },
	{ key: '2c-x', pattern: /\b2c-[a-z0-9-]*\b/ },
	{ key: '5-meo-xxt', pattern: /\b5-meo-[a-z0-9-]*\b/ },
	{ key: 'nbomes', pattern: /\b(nbome|nboh|nbf|nbmd)\b/ },
	{ key: 'dox', pattern: /\bdo(b|c|i|m|et|ip|pr|n)\b/ },
];
export const tripSitClassRules = tripSitClassPatterns.map(({ key, pattern }) => ({ key, pattern: pattern.source }));

const tripSitComboKeysForAtom = (atom: UnknownRecord, tripSit: UnknownRecord) => {
	const keys = new Set<string>();
	const add = (value: unknown) => { const key = slugify(value); if (key) keys.add(key); };
	candidateTextForAtom(atom).forEach(add);
	const entry = findTripSitEntryForAtom(atom, tripSit);
	if (entry) {
		add(entry.slug);
		add(entry.name);
		add(entry.tripSitName);
		(entry.commonNames || []).forEach(add);
	}
	const haystack = [...keys, atom?.title || '', atom?.class || '', ...(atom?.aliases || []), ...(entry?.categories || [])].join(' ').toLowerCase();
	for (const { key, pattern } of tripSitClassPatterns) if (pattern.test(haystack)) keys.add(key);
	return keys;
};

export const combinationLookupForAtom = (atom: UnknownRecord, tripSit: UnknownRecord, pw: UnknownRecord) => {
	const pwEntry = findPwEntryForAtom(atom, pw);
	return {
		tripSitKeys: [...tripSitComboKeysForAtom(atom, tripSit)],
		tripSitDirectKeys: [...directTripSitKeysForAtom(atom, tripSit)],
		pwNames: pwEntry ? [...directPwNamesForAtom(atom, pwEntry)] : [],
		pwUrl: asText(pwEntry?.url),
		pwInteractions: pwEntry?.interactions || {},
	};
};

export const findTripSitCombo = (a: UnknownRecord, b: UnknownRecord, tripSit: UnknownRecord) => {
	const entries = tripSit?.entries || {};
	const matrix = tripSit?.combos || {};
	const keysA = tripSitComboKeysForAtom(a, tripSit);
	const keysB = tripSitComboKeysForAtom(b, tripSit);
	const directA = directTripSitKeysForAtom(a, tripSit);
	const directB = directTripSitKeysForAtom(b, tripSit);
	const withMatch = (combo: UnknownRecord, from: string, to: string, fromIsA: boolean): UnknownRecord => ({
		...combo,
		matchedFrom: from,
		matchedTo: to,
		matchedA: fromIsA ? from : to,
		matchedB: fromIsA ? to : from,
		matchType: (fromIsA ? directA.has(from) && directB.has(to) : directB.has(from) && directA.has(to)) ? 'exact' : 'class',
	});
	// Look for a direct entry in every source and both directions before falling back to a category.
	for (const scope of ['exact', 'class']) {
		for (const [source, target, forward] of [[keysA, keysB, true], [keysB, keysA, false]] as const) {
			for (const from of source) for (const to of target) {
				for (const combo of [matrix[from]?.[to], entries[from]?.combos?.[to]]) {
					if (!combo || !asText(combo.status)) continue;
					const match = withMatch(combo, from, to, forward);
					if (match.matchType === scope) return match;
				}
			}
		}
	}
	return null;
};

// Coverage means an interaction record, not just a factsheet. Count both ends, including one-way PW warnings.
const coverageCache = new WeakMap<object, { tripSit: unknown; pw: unknown; result: unknown[] }>();
export const atomsWithCombinationData = <T extends UnknownRecord>(atoms: T[], tripSit: UnknownRecord, pw: UnknownRecord): T[] => {
	const cached = Array.isArray(atoms) ? coverageCache.get(atoms) : undefined;
	if (cached && cached.tripSit === tripSit && cached.pw === pw) return cached.result as T[];
	const result = computeAtomsWithCombinationData(atoms, tripSit, pw);
	if (Array.isArray(atoms)) coverageCache.set(atoms, { tripSit, pw, result });
	return result;
};
const computeAtomsWithCombinationData = <T extends UnknownRecord>(atoms: T[], tripSit: UnknownRecord, pw: UnknownRecord): T[] => {
	const tripSitKeys = new Set<string>();
	const addCombos = (from: string, combos: UnknownRecord = {}) => {
		for (const [to, combo] of Object.entries(combos)) {
			if (!asText(combo?.status)) continue;
			tripSitKeys.add(from);
			tripSitKeys.add(to);
		}
	};
	for (const [from, combos] of Object.entries(tripSit?.combos || {})) addCombos(from, combos as UnknownRecord);
	for (const [from, entry] of Object.entries(tripSit?.entries || {})) addCombos(from, (entry as UnknownRecord)?.combos);
	const pwNames = new Set<string>();
	for (const entry of Object.values(pw?.entries || {}) as UnknownRecord[]) {
		const targets = ['dangerous', 'unsafe', 'uncertain'].flatMap((level) => entry?.interactions?.[level] || []).filter(asText);
		if (!targets.length) continue;
		[entry.pwSlug, entry.title, entry.name, ...(entry.commonNames || []), ...targets]
			.map(slugify).filter(Boolean).forEach((name) => pwNames.add(name));
	}
	return atoms.filter((atom) => [...tripSitComboKeysForAtom(atom, tripSit)].some((key) => tripSitKeys.has(key))
		|| [...directPwNamesForAtom(atom, findPwEntryForAtom(atom, pw) || {})].some((name) => pwNames.has(name)));
};

const categoryLabel = (key: unknown) => {
	const text = asText(key);
	const labels: Record<string, string> = {
		ssris: 'SSRIs', snris: 'SNRIs', maois: 'MAOIs', 'ghb/gbl': 'GHB/GBL',
		'2c-x': '2C-x', '2c-t-x': '2C-T-x', '5-meo-xxt': '5-MeO-xxT',
		nbomes: 'NBOMes', dox: 'DOx', mdma: 'MDMA', lsd: 'LSD', dmt: 'DMT',
		dxm: 'DXM', mxe: 'MXE', pcp: 'PCP',
	};
	return labels[text] || text.replace(/-/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
};

export const pairPresentation = (pair: UnknownRecord) => {
	const combo = pair?.tripSitCombo;
	const hasClassEvidence = Boolean(combo && combo.matchType !== 'exact');
	const classOnly = hasClassEvidence && !pair?.pwInteraction;
	const selectedTitle = `${asText(pair?.a?.title)} + ${asText(pair?.b?.title)}`;
	const categoryA = categoryLabel(combo?.matchedA || combo?.matchedFrom);
	const categoryB = categoryLabel(combo?.matchedB || combo?.matchedTo);
	const categoryTitle = `${categoryA} + ${categoryB}`;
	const mapping = hasClassEvidence ? `${asText(pair?.a?.title)} → ${categoryA}; ${asText(pair?.b?.title)} → ${categoryB}` : '';
	return {
		hasClassEvidence,
		classOnly,
		selectedTitle,
		categoryTitle,
		mapping,
		// Always show the substances the visitor picked; class-only ratings are marked by their badge.
		title: selectedTitle,
		meta: hasClassEvidence ? `${classOnly ? 'No pair-specific data in the loaded sources. ' : 'TripSit class mapping: '}${mapping}` : '',
	};
};

export const assessPair = (
	a: UnknownRecord,
	b: UnknownRecord,
	tripSit: UnknownRecord,
	pw: UnknownRecord,
) => {
	const tripSitCombo = findTripSitCombo(a, b, tripSit);
	const pwInteraction = findDirectPwInteraction(a, b, pw);
	return {
		tripSitCombo: tripSitCombo
			? ({ ...tripSitCombo, definition: tripSitDefinitionForStatus(tripSitCombo.status, tripSit) } as UnknownRecord)
			: null,
		pwInteraction,
		sourceSeverities: [
			tripSitCombo ? tripSitSeverity(tripSitCombo.status) : null,
			pwInteraction ? normalizeSeverity(pwInteraction.severity) : null,
		].filter(Boolean),
		rating_source: tripSitCombo && pwInteraction
			? 'multiple'
			: tripSitCombo
				? 'tripsit'
				: pwInteraction
					? 'psychonautwiki'
					: 'none',
	};
};

export const pairDataOrigins = (pair: UnknownRecord) => {
	const origins = new Set<string>();
	if (pair?.tripSitCombo) origins.add(pair.tripSitCombo.matchType === 'exact' ? 'tripsit-direct' : 'tripsit-matrix');
	if (pair?.pwInteraction) origins.add('psychonautwiki');
	if (!origins.size) origins.add('unrated');
	return origins;
};

const cardRiskMeta = (status: unknown, severity: unknown) => {
	const text = asText(status);
	const normalized = text.toLowerCase();
	if (normalized.includes('unrated')) return { label: 'Unrated', tone: 'risk-neutral' };
	if (normalized.includes('dangerous')) return { label: 'Dangerous', tone: 'risk-extreme' };
	if (normalized.includes('unsafe')) return { label: 'Unsafe', tone: 'risk-high' };
	if (normalized.includes('caution') || normalized.includes('unknown')) return { label: normalized.includes('unknown') ? 'Unknown risk' : 'Caution', tone: 'risk-moderate' };
	if (normalized.includes('low risk') || normalizeSeverity(severity) === 'low') return { label: 'Low risk', tone: 'risk-low' };
	const normalizedSeverity = normalizeSeverity(severity);
	return {
		label: { moderate: 'Caution', high: 'Unsafe', extreme: 'Dangerous' }[normalizedSeverity] || 'Low risk',
		tone: `risk-${normalizedSeverity}`,
	};
};

export const pairCardBadges = (pair: UnknownRecord) => {
	const badges: Array<{ label: string; tone: string; title?: string }> = [];
	if (pair?.tripSitCombo) {
		const scope = pair.tripSitCombo.matchType === 'exact' ? 'direct' : 'class';
		const status = asText(pair.tripSitCombo.status) || 'Unrated';
		badges.push({
			label: `TripSit ${scope === 'class' ? 'class rating' : 'direct'} · ${status}`,
			tone: cardRiskMeta(status, tripSitSeverity(status)).tone,
			title: 'Rating reported by TripSit.',
		});
	}
	if (pair?.pwInteraction) {
		const status = asText(pair.pwInteraction.status) || 'Uncertain';
		badges.push({
			label: `PsychonautWiki direct · ${status}`,
			tone: cardRiskMeta(status, pair.pwInteraction.severity).tone,
			title: 'Interaction reported by PsychonautWiki.',
		});
	}
	return badges.length ? badges : [{ label: 'Unrated', tone: 'risk-neutral' }];
};

export const canonicalPairKey = (a: UnknownRecord, b: UnknownRecord) => [getSlug(a), getSlug(b)].map(slugify).filter(Boolean).sort().join('|');

export const combinationEngine = {
	assessPair,
	atomsWithCombinationData,
	pairPresentation,
	candidateTextForAtom,
	canonicalPairKey,
	findDirectPwInteraction,
	findTripSitCombo,
	normalizeSeverity,
	pairDataOrigins,
	pairCardBadges,
	slugify,
	tripSitDefinitionForStatus,
	tripSitSeverity,
	uniqueStrings,
};
