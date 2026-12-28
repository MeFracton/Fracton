import { classKeys, permitsLowClassRating, pwClassTargets, tripSitMapping } from './classes.ts';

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
	return firstEntryNamed(entries, pwEntryNames, [...directKeys, slugify(atom?.title)]);
};

const directPwNamesForAtom = (atom: UnknownRecord, entry: UnknownRecord) => new Set(uniqueStrings([
	atom?.pwSlug,
	asText(atom?.id).replace(/^pw:/, ''),
	getSlug(atom || {}),
	atom?.title,
	entry?.pwSlug,
	entry?.title,
	entry?.name,
	// PW uses "Mushrooms" as a target for its Psilocybin mushrooms page.
	entry?.pwSlug === 'psilocybin-mushrooms' ? 'mushrooms' : '',
	...(Array.isArray(entry?.commonNames) ? entry.commonNames : []),
]).map(slugify));

const findPwInteraction = (a: UnknownRecord, b: UnknownRecord, pw: UnknownRecord, includeClasses: boolean) => {
	const entryA = findPwEntryForAtom(a, pw);
	const entryB = findPwEntryForAtom(b, pw);
	if (!entryA && !entryB) return null;

	const levels = [
		{ key: 'dangerous', label: 'Dangerous', severity: 'extreme', rank: 3 },
		{ key: 'unsafe', label: 'Unsafe', severity: 'high', rank: 2 },
		{ key: 'uncertain', label: 'Uncertain', severity: 'moderate', rank: 1 },
	];
	const matches: UnknownRecord[] = [];
	const check = (sourceAtom: UnknownRecord, sourceEntry: UnknownRecord | null, targetAtom: UnknownRecord, targetEntry: UnknownRecord | null) => {
		if (!sourceEntry) return;
		const targetNames = directPwNamesForAtom(targetAtom, targetEntry || {});
		const classes = includeClasses ? pwClassTargets(identityForAtom(targetAtom)) : undefined;
		for (const level of levels) {
			for (const target of sourceEntry?.interactions?.[level.key] || []) {
				const key = slugify(target);
				if (!key) continue;
				const isClass = classes?.has(key) === true;
				if (!isClass && (!targetNames.has(key) || classKeys.has(key))) continue;
				matches.push({ ...level, from: sourceAtom.title, target: asText(target), url: sourceEntry.url || '',
					matchType: isClass ? 'class' : 'exact', mappedTitle: isClass ? targetAtom.title : '' });
			}
		}
	};
	check(a, entryA, b, entryB);
	check(b, entryB, a, entryA);
	if (!matches.length) return null;
	// Specific PW evidence takes priority over a broader group listing.
	const broad = (match: UnknownRecord) => ['depressants', 'antidepressants'].includes(slugify(match.target));
	matches.sort((left, right) => Number(left.matchType === 'class') - Number(right.matchType === 'class')
		|| right.rank - left.rank || Number(broad(left)) - Number(broad(right))
		|| left.target.localeCompare(right.target) || left.from.localeCompare(right.from));
	const primary = matches[0];
	// A second article can warn more strongly about the class. Keep both
	// scopes visible without upgrading a direct listing from the same article.
	const additionalClass = matches.find((match) => primary.matchType === 'exact'
		&& match.matchType === 'class' && match.rank > primary.rank
		&& !matches.some((direct) => direct.matchType === 'exact' && direct.from === match.from));
	return {
		additionalClass,
		matchType: primary.matchType,
		pair: [primary.from, primary.target],
		level: primary.key,
		status: primary.label,
		severity: primary.severity,
		matches,
		sourceEntries: uniqueStrings([entryA?.url, entryB?.url]).filter(Boolean),
	};
};

export const findDirectPwInteraction = (a: UnknownRecord, b: UnknownRecord, pw: UnknownRecord) =>
	findPwInteraction(a, b, pw, false);

// Search aliases can describe other substances ("syrup", "synthetic mushrooms",
// "not to be confused with ..."). Only resolve a source record by its own identity.
const identityForAtom = (atom: UnknownRecord) => slugify(getSlug(atom) || atom?.title);
const findTripSitEntryForAtom = (atom: UnknownRecord, tripSit: UnknownRecord) => {
	const entries = tripSit?.entries || {};
	const names = uniqueStrings([atom?.tripSitSlug, identityForAtom(atom), atom?.title]).map(slugify);
	for (const key of names) if (entries[key]) return entries[key];
	return firstEntryNamed(entries, tripSitEntryNames, names);
};

const directTripSitKeysForAtom = (atom: UnknownRecord, tripSit: UnknownRecord) => {
	const entry = findTripSitEntryForAtom(atom, tripSit);
	const names = [identityForAtom(atom), asText(atom?.id).replace(/^pw:/, ''), atom?.tripSitSlug, atom?.pwSlug, atom?.title,
		entry?.slug, entry?.name, entry?.tripSitName, ...(entry?.commonNames || [])];
	return new Set(names.map(slugify).filter((key) => key && !classKeys.has(key)));
};

const tripSitComboKeysForAtom = (atom: UnknownRecord, tripSit: UnknownRecord, direct = directTripSitKeysForAtom(atom, tripSit)) => {
	const keys = new Set(direct);
	const mapping = tripSitMapping(identityForAtom(atom));
	if (mapping) keys.add(mapping.key);
	return keys;
};

export const combinationLookupForAtom = (atom: UnknownRecord, tripSit: UnknownRecord, pw: UnknownRecord) => {
	const pwEntry = findPwEntryForAtom(atom, pw);
	return {
		tripSitKeys: [...tripSitComboKeysForAtom(atom, tripSit)],
		tripSitDirectKeys: [...directTripSitKeysForAtom(atom, tripSit)],
		pwNames: [...directPwNamesForAtom(atom, pwEntry || {})],
		pwClasses: [...(pwClassTargets(identityForAtom(atom)) || [])],
		pwUrl: asText(pwEntry?.url),
		pwInteractions: pwEntry?.interactions || {},
	};
};

export const findTripSitCombo = (a: UnknownRecord, b: UnknownRecord, tripSit: UnknownRecord) => {
	const entries = tripSit?.entries || {};
	const matrix = tripSit?.combos || {};
	const directA = directTripSitKeysForAtom(a, tripSit);
	const directB = directTripSitKeysForAtom(b, tripSit);
	const keysA = tripSitComboKeysForAtom(a, tripSit, directA);
	const keysB = tripSitComboKeysForAtom(b, tripSit, directB);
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
					if (match.matchType !== scope) continue;
					if (scope === 'class' && /^low risk\b/i.test(asText(combo.status))) {
						const idA = identityForAtom(a);
						const idB = identityForAtom(b);
						if (!permitsLowClassRating(idA, idB, match.matchedB)
							|| !permitsLowClassRating(idB, idA, match.matchedA)) continue;
					}
					return match;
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
		// Common names can be shared (MDA and Salvinorin A both use "Sally").
		// Only the owning entry or an actual interaction target establishes coverage.
		[entry.pwSlug, entry.title, entry.name, ...targets]
			.map(slugify).filter(Boolean).forEach((name) => pwNames.add(name));
	}
	return atoms.filter((atom) => [...tripSitComboKeysForAtom(atom, tripSit)].some((key) => tripSitKeys.has(key))
		|| [...(pwClassTargets(identityForAtom(atom)) || [])].some((key) => pwNames.has(key))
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
	const tripSitClass = Boolean(combo && combo.matchType !== 'exact');
	const pwMatch = pair?.pwInteraction?.additionalClass
		|| (pair?.pwInteraction?.matchType === 'class' ? pair.pwInteraction.matches[0] : null);
	const pwClass = Boolean(pwMatch);
	const hasClassEvidence = tripSitClass || pwClass;
	const classOnly = hasClassEvidence && (!combo || tripSitClass) && (!pair?.pwInteraction || pair.pwInteraction.matchType === 'class');
	const selectedTitle = `${asText(pair?.a?.title)} + ${asText(pair?.b?.title)}`;
	const categoryA = categoryLabel(combo?.matchedA || combo?.matchedFrom);
	const categoryB = categoryLabel(combo?.matchedB || combo?.matchedTo);
	const categoryTitle = !tripSitClass && pwClass ? `${pwMatch.from} + ${pwMatch.target}` : `${categoryA} + ${categoryB}`;
	const tripSitMappingText = `${asText(pair?.a?.title)} → ${categoryA}; ${asText(pair?.b?.title)} → ${categoryB}`;
	const pwMappingText = pwClass ? `${pwMatch.mappedTitle} → ${pwMatch.target}` : '';
	const mapping = tripSitClass && pwClass
		? `TripSit (${tripSitMappingText}). PsychonautWiki (${pwMappingText})`
		: tripSitClass ? tripSitMappingText : pwMappingText;
	const source = tripSitClass ? 'TripSit' : 'PsychonautWiki';
	return {
		hasClassEvidence,
		classOnly,
		selectedTitle,
		categoryTitle,
		mapping,
		// Always show the substances the visitor picked; class-only ratings are marked by their badge.
		title: selectedTitle,
		meta: hasClassEvidence ? `${classOnly ? 'No pair-specific data in the loaded sources. ' : source + ' class mapping: '}${mapping}` : '',
	};
};

export const assessPair = (
	a: UnknownRecord,
	b: UnknownRecord,
	tripSit: UnknownRecord,
	pw: UnknownRecord,
) => {
	const tripSitCombo = findTripSitCombo(a, b, tripSit);
	const pwInteraction = findPwInteraction(a, b, pw, true);
	const unavailable = [tripSit?.unavailable, pw?.unavailable].filter(Boolean).join(' and ');
	return {
		unavailable,
		tripSitCombo: tripSitCombo
			? ({ ...tripSitCombo, definition: tripSitDefinitionForStatus(tripSitCombo.status, tripSit) } as UnknownRecord)
			: null,
		pwInteraction,
		sourceSeverities: [
			tripSitCombo ? tripSitSeverity(tripSitCombo.status) : null,
			pwInteraction ? normalizeSeverity(pwInteraction.additionalClass?.severity || pwInteraction.severity) : null,
		].filter(Boolean),
		rating_source: tripSitCombo && pwInteraction
			? 'multiple'
			: tripSitCombo
				? 'tripsit'
				: pwInteraction
					? 'psychonautwiki'
					: unavailable ? 'unavailable' : 'none',
	};
};

export const pairDataOrigins = (pair: UnknownRecord) => {
	const origins = new Set<string>();
	if (pair?.tripSitCombo) origins.add(pair.tripSitCombo.matchType === 'exact' ? 'tripsit-direct' : 'tripsit-matrix');
	if (pair?.pwInteraction) origins.add('psychonautwiki');
	if (!origins.size) origins.add(pair?.unavailable ? 'unavailable' : 'unrated');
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
	// Each source gets two badges: where the rating comes from (orange for a class
	// rating, green for a direct pair) and the rating itself in its risk colour.
	// Kept apart so a class rating can't be read as part of how safe the pair is.
	const badges: Array<{ label: string; tone: string; title?: string; key?: string }> = [];
	const add = (source: string, scope: 'direct' | 'class', status: string, tone: string, title: string, key: string) => {
		badges.push({
			label: `${source} ${scope === 'class' ? 'class rating' : 'direct pair'}`,
			tone: scope === 'class' ? 'scope-class' : 'scope-direct',
			title: scope === 'class'
				? 'Rated for the substances\' classes, not for these exact substances.'
				: 'Rated for these exact substances.',
			key: `${key}-scope`,
		});
		badges.push({ label: status, tone, title, key: `${key}-status` });
	};
	if (pair?.tripSitCombo) {
		const status = asText(pair.tripSitCombo.status) || 'Unrated';
		add('TripSit', pair.tripSitCombo.matchType === 'exact' ? 'direct' : 'class', status, cardRiskMeta(status, tripSitSeverity(status)).tone, 'Rating reported by TripSit.', 'tripsit');
	}
	if (pair?.pwInteraction) {
		const extra = pair.pwInteraction.additionalClass;
		if (extra) add('PsychonautWiki', 'class', extra.label, cardRiskMeta(extra.label, extra.severity).tone, `${extra.from} + ${extra.target}`, 'pw-extra');
		const status = asText(pair.pwInteraction.status) || 'Uncertain';
		add('PsychonautWiki', pair.pwInteraction.matchType === 'class' ? 'class' : 'direct', status, cardRiskMeta(status, pair.pwInteraction.severity).tone, 'Interaction reported by PsychonautWiki.', 'pw');
	}
	if (pair?.unavailable) badges.push({ label: pair.unavailable + ' unavailable', tone: 'risk-neutral' });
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
