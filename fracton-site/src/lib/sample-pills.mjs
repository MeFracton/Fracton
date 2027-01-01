/**
 * Pill designs: every lab result for pills with the same logo, for /samples/pills/.
 * Some names are used for pills that look nothing alike. Those have a number each: "Louis Vuitton 1" is a rounded
 * rectangle and "Louis Vuitton 2" the letters cut out. The name alone (?pill=louis-vuitton) is all of them together,
 * with the results that have no photo to tell which one it was.
 * The server makes the list and the pages from the samples; the page only draws them.
 */
import { sampleShareCode } from './live-sample-utils.mjs';
import { PILL_COLOURS, pillColours } from './pill-colours.mjs';
import { PILL_COVERS } from './pill-covers.mjs';
import { PILL_DESIGN_CODES } from './pill-design-codes.mjs';
import { logoInTitle, logoOf } from './pill-names.mjs';
import { isPillReport } from './pill-reference.mjs';
import { sampleDanger, sampleNotice } from './sample-alerts.mjs';
import { cardTitle } from './sample-card-label.mjs';
import { sampleCountry } from './sample-country.mjs';
import { hasSourcePhoto } from './sample-filters.mjs';
import { foundSubstances, sameFoundSubstance } from './sample-tags.mjs';

const DAY = 86_400_000;
/** Pills that are measured in mg; the first is what a page shows when both were found equally often. */
const MEASURED = ['MDMA', '2C-B'];
/** The list warns about something dangerous for this many days, as long as an alert stays. */
const WARN_FOR = 90;

const designCache = new WeakMap();
/** The pill design of a sample as { slug, name, reported, base? }, or null. `base` is the name without its number (`pillNumber`, which the server adds, like `pillLogo` for a logo only the photo shows). Blotters and medicines without a logo have none. */
export const pillDesign = (record) => {
	if (!record || typeof record !== 'object') return null;
	if (!designCache.has(record)) {
		const design = isPillReport(record) ? logoOf(sampleShareCode(record.id), record.title, record.pillLogo) : null;
		// Druglab titles are what was found, not a logo. "Xanax" is both, and known.
		const substance = design && !design.known && [...foundSubstances(record).map(({ label }) => label), ...(record.claimedSubstances || [])].some((label) => sameFoundSubstance(label, design.reported));
		const number = Number(record.pillNumber) || 0;
		designCache.set(record, design && (design.byPhoto || !substance && record.sourceId !== 'druglab') ? { slug: number ? `${design.slug}-${number}` : design.slug, name: number ? `${design.name} ${number}` : design.name, ...(number ? { base: { slug: design.slug, name: design.name }, number } : {}), reported: design.reported, ...(design.byPhoto && !logoInTitle(record.title) ? { unnamed: true } : {}) } : null);
	}
	return designCache.get(record);
};

/** How many mg of a substance one pill had, or null. */
export const pillMilligrams = (record, substance) => {
	const values = (record.sampleDoses || []).filter((dose) => dose.unit === 'mg' && sameFoundSubstance(dose.substance || '', substance)).map((dose) => Number(dose.value)).filter((value) => value > 0 && value < 1000);
	return values.length ? Math.max(...values) : null;
};

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

const groupCache = new WeakMap();
/** slug -> samples, newest first like `records`. Made once per list. */
const designsIn = (records) => {
	let groups = groupCache.get(records);
	if (!groups) {
		groups = new Map();
		const groupOf = (slug, more) => groups.get(slug) || groups.set(slug, { slug, records: [], ...more }).get(slug);
		for (const record of records) {
			const design = pillDesign(record);
			if (!design) continue;
			const all = groupOf(design.base?.slug || design.slug);
			all.records.push(record);
			if (!design.number) continue;
			const one = groupOf(design.slug, { base: all, number: design.number });
			one.records.push(record);
			if (one.records.length === 1) (all.designs ||= []).push(one);
		}
		for (const group of groups.values()) {
			if (group.base) continue;
			// "Soundcloud" or "SoundCloud": the spelling used most, so the name doesn't change with every new sample.
			const names = new Map();
			for (const record of group.records) { const { base, name } = pillDesign(record); names.set(base?.name || name, (names.get(base?.name || name) || 0) + 1); }
			group.name = [...names].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
			group.designs?.sort((a, b) => a.number - b.number).forEach((one) => { one.name = `${group.name} ${one.number}`; });
		}
		groupCache.set(records, groups);
	}
	return groups;
};

/** What a numbered design looks like, such as "Hexagon". */
const lookOf = ({ base, number }) => PILL_DESIGN_CODES[base?.slug]?.[number - 1]?.[0] || '';
/** Results of a name with more designs whose photo is missing or unclear. */
const unsortedIn = (group) => (group?.designs ? group.records.filter((record) => !pillDesign(record).number) : []);

const contains = (record, substance) => foundSubstances(record).some(({ label }) => sameFoundSubstance(label, substance));
// One fake Xanax with 2C-B in it doesn't make that what these pills are: at least a third must contain it.
const measuredIn = (records) => MEASURED
	.map((substance) => ({ substance, count: records.filter((record) => contains(record, substance)).length * 3 >= records.length ? records.filter((record) => pillMilligrams(record, substance) !== null).length : 0 }))
	.sort((a, b) => b.count - a.count)[0];
/** What the strength of these pills is given in: MDMA for nearly all. */
export const pillSubstance = (records) => measuredIn(records).substance;

/** `usual` is the average. { substance, usual, low, high, measured, recent } in mg: from the last two years when that is enough results, otherwise from all of them. */
const strengthOf = (records, now) => {
	const { substance, count } = measuredIn(records);
	if (!count) return {};
	const cutoff = new Date(now - 730 * DAY).toISOString().slice(0, 10);
	const all = records.map((record) => ({ date: record.date || '', mg: pillMilligrams(record, substance) })).filter(({ mg }) => mg !== null);
	const recent = all.filter(({ date }) => date >= cutoff);
	const amounts = (recent.length >= 3 ? recent : all).map(({ mg }) => mg);
	return { substance, usual: Math.round(average(amounts)), low: Math.round(Math.min(...amounts)), high: Math.round(Math.max(...amounts)), measured: amounts.length, recent: recent.length >= 3 };
};

/** Every sample of one design, newest first. The same list each time, so what is worked out from it can be kept. */
export const pillRecords = (records, slug) => designsIn(records).get(slug)?.records || [];

/** [{ name, count }] of what was found, most first. "Caffeine + Amphetamine" and "Amphetamine + Caffeine" are the same. */
export const pillContents = (titles, substance) => {
	const contents = new Map();
	for (const title of titles) {
		const parts = title.split(' + ');
		const key = parts.map((part) => part.toLowerCase()).sort().join('+');
		// What these pills are known for goes first.
		const isMain = (part) => Number(part === substance);
		const known = contents.get(key);
		contents.set(key, { name: known?.name || parts.sort((a, b) => isMain(b) - isMain(a)).join(' + '), count: (known?.count || 0) + 1 });
	}
	return [...contents.values()].sort((a, b) => b.count - a.count);
};

const photoOf = (record) => (hasSourcePhoto(record) ? record.imageLocalPath || record.imageLocalSources?.[0] || '' : '');

/** The chosen photo or else the newest, and the newest one of another lab for when it doesn't load. */
const photosOf = (records, slug) => {
	const chosen = PILL_COVERS[slug];
	const first = (chosen && records.find((record) => sampleShareCode(record.id) === chosen && photoOf(record))) || records.find(photoOf);
	const second = first && records.find((record) => record.sourceId !== first.sourceId && photoOf(record));
	return [first, second].filter(Boolean).map(photoOf);
};

/** Every design for the list, most results first. A name with numbered designs is not in it itself. */
export const makePillList = (records, now = Date.now()) => [...designsIn(records).values()].filter(({ designs }) => !designs).map((group) => {
	const { slug, name, records: results, base } = group;
	const { strength: { substance, usual, low, high, measured }, main, resultOf } = subjectOf(results, now);
	// Results where nothing was identified can't say what was in the pill.
	const outcomes = results.map((record) => ({ date: record.date || '', outcome: resultOf(record).outcome })).filter(({ outcome }) => outcome);
	const yearAgo = new Date(now - 365 * DAY).toISOString().slice(0, 10);
	const recent = outcomes.filter(({ date }) => date >= yearAgo);
	const lastYear = recent.length >= 3;
	const counted = lastYear ? recent : outcomes;
	const cutoff = new Date(now - WARN_FOR * DAY).toISOString().slice(0, 10);
	// A dangerous one without a photo can be any of the designs.
	const danger = [...results, ...unsortedIn(base)].filter(({ date }) => date && date >= cutoff).map(sampleDanger).find(Boolean);
	return {
		slug,
		name,
		...(base ? { of: base.slug, look: lookOf(group) } : {}),
		results: results.length,
		latest: results.find((record) => record.date)?.date.slice(0, 10) || '',
		photos: photosOf(results, slug),
		...(counted.length ? { main, only: counted.filter(({ outcome }) => outcome === 'only').length, identified: counted.length, lastYear } : {}),
		...(substance ? { substance, usual, low, high, measured } : {}),
		...(danger ? { danger: danger.name } : {}),
	};
}).sort((a, b) => b.results - a.results || a.name.localeCompare(b.name));

/** What pills are about: { strength, contents, main, resultOf(record) }, the last with the `mg` and `outcome` of one of them. */
const subjectOf = (records, now) => {
	const strength = strengthOf(records, now);
	const contents = pillContents(records.map(cardTitle), strength.substance);
	// What these pills usually are. Pills whose amount is never measured, such as Xanax, have one too.
	const main = strength.substance || contents.map(({ name }) => name.split(' + ')[0]).find((name) => name !== 'Unknown substance');
	const outcomeOf = (record) => {
		const title = cardTitle(record);
		if (!main || title === 'Unknown substance') return '';
		return title.toLowerCase() === main.toLowerCase() ? 'only' : contains(record, main) ? 'more' : 'absent';
	};
	return {
		strength,
		contents,
		main,
		resultOf: (record) => {
			const mg = strength.substance ? pillMilligrams(record, strength.substance) : null;
			const outcome = outcomeOf(record);
			return { ...(outcome ? { outcome } : {}), ...(mg === null ? {} : { mg }) };
		},
	};
};

/** Everything one pill page shows, or null when no sample has this design. */
export const makePillPage = (records, slug, now = Date.now()) => {
	const group = designsIn(records).get(slug);
	if (!group) return null;
	const { strength, contents, main, resultOf } = subjectOf(group.records, now);
	const all = group.base || group;
	const names = new Map();
	for (const record of group.records) {
		const reported = pillDesign(record).reported.replace(/\s*\/\s*/gu, ' / ');
		names.set(reported.toLowerCase(), { name: reported, count: (names.get(reported.toLowerCase())?.count || 0) + 1 });
	}
	// The pink ones can be 2C-B and the green ones MDMA. Then the statistics of green are about MDMA.
	const byColour = {};
	for (const { value } of PILL_COLOURS) {
		const inside = group.records.filter((record) => pillColours(record).includes(value));
		const own = inside.length ? subjectOf(inside, now) : null;
		if (own?.main && own.main.toLowerCase() !== main?.toLowerCase()) byColour[value] = { main: own.main, substance: own.strength.substance, recent: own.strength.recent, results: Object.fromEntries(inside.map((record) => [sampleShareCode(record.id), own.resultOf(record)])) };
	}
	return {
		slug,
		name: group.name,
		// The other designs with this name, to switch between them.
		...(all.designs ? {
			look: lookOf(group),
			of: { slug: all.slug, name: all.name, results: all.records.length },
			designs: all.designs.map((one) => ({ slug: one.slug, number: one.number, look: lookOf(one), results: one.records.length, photos: photosOf(one.records, one.slug) })),
		} : {}),
		main,
		// Not "Blue Punisher" or a one-time typo: only names someone would not expect here, such as "Calavera" for Skull.
		also: [...names.values()].filter(({ name, count }) => (count > 1 || count * 4 >= group.records.length) && !name.toLowerCase().includes(all.name.toLowerCase())).sort((a, b) => b.count - a.count)
			.map(({ name }) => name)
			// "Eule / Panama, Stern" says no more than "Eule / Panama".
			.filter((name, index, all) => !all.slice(0, index).some((other) => name.toLowerCase().startsWith(other.toLowerCase())))
			.slice(0, 8),
		// Results whose lab gave no name; the logo was read from the photo.
		unnamed: group.records.filter((record) => pillDesign(record).unnamed).length,
		...strength,
		contents,
		...(Object.keys(byColour).length ? { byColour } : {}),
		results: group.records.map((record) => {
			const danger = sampleDanger(record);
			const notice = sampleNotice(record);
			const colours = pillColours(record);
			return {
				code: sampleShareCode(record.id),
				id: record.id,
				date: String(record.date || '').slice(0, 10),
				name: pillDesign(record).reported,
				found: cardTitle(record),
				...resultOf(record),
				place: String(record.location || '').split(/\s*\(|\s+Analyse\b/u)[0].trim(),
				country: sampleCountry(record).label,
				source: record.sourceId,
				...(colours.length ? { colours } : {}),
				...(photoOf(record) ? { photo: photoOf(record) } : {}),
				...(danger ? { danger: danger.label, about: danger.about } : {}),
				...(notice ? { notice: notice.name, about: notice.about } : {}),
			};
		}),
	};
};
