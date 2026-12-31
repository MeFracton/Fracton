/**
 * The Samples filters, for the page and the server, so both always agree.
 * The server filters and sorts before it sends samples, and sends a small index
 * (one row per sample) from which the page counts what each filter option gives.
 */
import { compareBySubstance } from './sample-card-label.mjs';
import { PILL_COLOURS, pillColours } from './pill-colours.mjs';
import { sampleCountry, sampleLocationKey } from './sample-country.mjs';
import { matchingSampleTags, SAMPLE_TAG_OPTIONS } from './sample-tags.mjs';

export const recordDateInfo = (record) => {
	const match = String(record?.date || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const timestamp = Date.UTC(year, month - 1, day);
	const parsed = new Date(timestamp);
	if (!Number.isFinite(timestamp)
		|| parsed.getUTCFullYear() !== year
		|| parsed.getUTCMonth() !== month - 1
		|| parsed.getUTCDate() !== day) return null;
	return { key: `${match[1]}-${match[2]}`, timestamp };
};

export const sampleFormCategory = (value) => {
	const form = String(value || '').trim().toLowerCase();
	if (/\b(?:tablet|tablets|pill|pills|capsule|capsules|gelule)\b/u.test(form)) return 'tablet';
	if (/\b(?:powder|pulver|poudre)\b/u.test(form)) return 'powder';
	return 'other';
};

const EXACT_SAMPLE_AMOUNT_UNIT = /^(?:mg|ug|µg|μg|mcg|g|ng)(?:\s*\/\s*(?:tablet|tab|blotter|dose|unit))?$/iu;

export const hasExactSampleAmount = (record) => {
	const entries = [
		...(Array.isArray(record?.sampleDoses) ? record.sampleDoses : []),
		...(record?.sampleDose !== null && record?.sampleDose !== undefined && record?.sampleDose !== ''
			? [{ value: record.sampleDose, unit: record.sampleDoseUnit }]
			: []),
	];
	return entries.some((dose) => {
		const rawValue = dose?.value;
		const value = Number(rawValue);
		const unit = String(dose?.unit || '').trim();
		return rawValue !== null && rawValue !== undefined && String(rawValue).trim() !== ''
			&& unit && Number.isFinite(value) && EXACT_SAMPLE_AMOUNT_UNIT.test(unit);
	});
};

export const matchesLiveSampleForm = (record, filter = 'tablet') => {
	if (filter === 'all') return true;
	// Trimbos only publishes tablets but doesn't always label the form.
	const sourceId = String(record?.sourceId || '').trim().toLowerCase();
	if (filter === 'tablet' && sourceId === 'trimbos') return true;
	const category = sampleFormCategory(record?.form);
	if (category === filter) return true;
	// An exact amount without a form counts as a unit dose. Never overrides an explicit form.
	return filter === 'tablet'
		&& !String(record?.form || '').trim()
		&& hasExactSampleAmount(record);
};

export const matchesLiveSampleLocation = (record, location = '') => {
	const wanted = (Array.isArray(location) ? location : [location]).filter(Boolean);
	return !wanted.length || wanted.includes(sampleLocationKey(record?.location));
};

/** Record day as a UTC timestamp (0 when the record has no usable date). */
export const recordDayTs = (record) => recordDateInfo(record)?.timestamp ?? 0;

/** Filter by the resolved range without re-sorting (records are already newest first). */
export const recordsInRange = (records, { from = null, to = null } = {}, now = Date.now()) => {
	const upper = to ?? now;
	if (from === null && to === null) {
		return (records || []).filter((record) => {
			const ts = recordDayTs(record);
			return !ts || ts <= upper;
		});
	}
	return (records || []).filter((record) => {
		const ts = recordDayTs(record);
		return ts > 0 && (from === null || ts >= from) && ts <= upper;
	});
};

const FORMS = ['tablet', 'powder', 'other'];
const TAGS = SAMPLE_TAG_OPTIONS.map(({ value }) => value);
const COLOURS = PILL_COLOURS.map(({ value }) => value);
const DAY = 86_400_000;

/** A real sample photo stored with the record; drawings and structures don't count. */
export const hasSourcePhoto = (record) => record.imageType !== 'chemical-structure'
	&& record.imageType !== 'illustration'
	&& Boolean(record.imageLocalPath
		|| (Array.isArray(record.imageLocalSources) && record.imageLocalSources.length)
		|| (Array.isArray(record.imageAssets) && record.imageAssets.some((asset) => asset?.localPath)));

const bits = (values) => values.reduce((mask, value, index) => (value ? mask | (1 << index) : mask), 0);
const facetCache = new WeakMap();
/** Everything the filters look at, read once per record. */
export const sampleFacets = (record) => {
	let facets = facetCache.get(record);
	if (!facets) {
		const tags = matchingSampleTags(record);
		facets = {
			ts: recordDayTs(record),
			source: record.sourceId,
			country: sampleCountry(record).key,
			forms: bits(FORMS.map((form) => matchesLiveSampleForm(record, form))),
			tags: bits(TAGS.map((tag) => tags.includes(tag))),
			photo: hasSourcePhoto(record),
			// Only the pages of pills ask for it.
			get colours() { return bits(COLOURS.map((colour) => pillColours(record).includes(colour))); },
		};
		facetCache.set(record, facets);
	}
	return facets;
};

/**
 * A test for facets. `wanted`: { forms, tags, from, to, countries, sources, colours, photosOnly }, with `from`
 * and `to` as UTC days or null. `except` leaves one of 'tags', 'locations' or 'sources' out.
 */
export const sampleFilter = (wanted, except = '', now = Date.now()) => {
	const { from = null, to = null } = wanted;
	const forms = !wanted.forms?.length || wanted.forms.length >= FORMS.length ? 0 : bits(FORMS.map((form) => wanted.forms.includes(form)));
	const tags = except === 'tags' || !wanted.tags?.length ? 0 : bits(TAGS.map((tag) => wanted.tags.includes(tag)));
	const countries = except === 'locations' || !wanted.countries?.length ? null : new Set(wanted.countries);
	const colours = wanted.colours?.length ? bits(COLOURS.map((colour) => wanted.colours.includes(colour))) : 0;
	const sources = except === 'sources' || !wanted.sources?.length ? null : new Set(wanted.sources);
	const upper = to ?? now;
	const dated = from !== null || to !== null;
	return (facets) => (facets.ts ? (from === null || facets.ts >= from) && facets.ts <= upper : !dated)
		&& (!forms || Boolean(facets.forms & forms))
		&& (!tags || Boolean(facets.tags & tags))
		&& (!countries || countries.has(facets.country))
		&& (!sources || sources.has(facets.source))
		&& (!colours || Boolean(facets.colours & colours))
		&& (!wanted.photosOnly || facets.photo);
};

const isoDay = (ts) => new Date(ts).toISOString().slice(0, 10);
const dayFrom = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value || '') ? recordDateInfo({ date: value })?.timestamp ?? null : null);

/** The filters as request parameters, without sources; empty when nothing is filtered or sorted. */
export const sampleFilterParams = ({ forms = [], tags = [], from = null, to = null, countries = [], colours = [], photosOnly = false, sort = 'newest' }) => {
	const params = new URLSearchParams();
	if (forms.length && forms.length < FORMS.length) params.set('forms', FORMS.filter((form) => forms.includes(form)).join(','));
	if (tags.length) params.set('tags', TAGS.filter((tag) => tags.includes(tag)).join(','));
	if (from !== null) params.set('from', isoDay(from));
	if (to !== null) params.set('to', isoDay(to));
	if (countries.length) params.set('countries', [...countries].sort().join(','));
	if (colours.length) params.set('colours', COLOURS.filter((colour) => colours.includes(colour)).join(','));
	if (photosOnly) params.set('photos', '1');
	if (sort !== 'newest') params.set('sort', sort);
	return params;
};

/** Reads those parameters back; null when there are none. Unknown values are ignored. */
export const readSampleFilterParams = (params) => {
	const list = (name) => String(params.get(name) || '').split(',').map((value) => value.trim()).filter(Boolean);
	const wanted = {
		forms: list('forms').filter((form) => FORMS.includes(form)),
		tags: list('tags').filter((tag) => TAGS.includes(tag)),
		from: dayFrom(params.get('from')),
		to: dayFrom(params.get('to')),
		countries: list('countries').slice(0, 300),
		colours: list('colours').filter((colour) => COLOURS.includes(colour)),
		photosOnly: params.get('photos') === '1',
		sort: ['oldest', 'substance'].includes(params.get('sort')) ? params.get('sort') : 'newest',
	};
	return [...sampleFilterParams(wanted)].length ? wanted : null;
};

const sortedLists = new WeakMap();
/** `records` is newest first. Each order is made once per list. */
const inOrder = (records, sort) => {
	if (sort === 'newest') return records;
	let orders = sortedLists.get(records);
	if (!orders) sortedLists.set(records, orders = {});
	orders[sort] ||= sort === 'oldest' ? [...records].reverse() : [...records].sort(compareBySubstance);
	return orders[sort];
};
export const filterSamples = (records, wanted) => {
	const matches = sampleFilter(wanted);
	return inOrder(records, wanted.sort || 'newest').filter((record) => matches(sampleFacets(record)));
};

/* The index: columns of small numbers, which compress far better than one object per sample. */
const lookup = () => {
	const values = [], positions = new Map();
	return { values, at: (key, value = key) => {
		if (!positions.has(key)) { positions.set(key, values.length); values.push(value); }
		return positions.get(key);
	} };
};
/** `withColours` is for the results of one pill. */
export const makeSampleIndex = (records, withColours = false) => {
	const sources = lookup(), countries = lookup(), kinds = lookup();
	const days = [], rows = [];
	let previous = 0;
	for (const record of records) {
		const facets = sampleFacets(record);
		const day = facets.ts / DAY;
		days.push(previous - day);
		previous = day;
		const kind = [sources.at(facets.source), countries.at(facets.country, [facets.country, sampleCountry(record).label]), facets.forms, facets.tags, facets.photo ? 1 : 0, ...(withColours ? [facets.colours] : [])];
		rows.push(kinds.at(kind.join(), kind));
	}
	return { version: 1, tags: TAGS, sources: sources.values, countries: countries.values, kinds: kinds.values, days, rows };
};

/** The rows of an index as facets, or null for something else (an older server doesn't make one). */
export const readSampleIndex = (index) => {
	if (index?.version !== 1 || !Array.isArray(index.rows) || index.rows.length !== index.days?.length || String(index.tags) !== String(TAGS)) return null;
	const kinds = index.kinds.map(([source, country, forms, tags, photo, colours = 0]) => ({ source: index.sources[source], country: index.countries[country][0], forms, tags, photo: Boolean(photo), colours }));
	let day = 0;
	const rows = index.rows.map((kind, position) => {
		day -= index.days[position];
		return { ...kinds[kind], ts: day * DAY };
	});
	return { rows, countries: index.countries.map(([value, label]) => ({ value, label })) };
};

/** How many rows each option of one filter gives together with the other filters. */
export const countSampleOptions = (rows, step, wanted) => {
	const counts = new Map();
	const add = (value) => counts.set(value, (counts.get(value) || 0) + 1);
	const matches = sampleFilter(wanted, step);
	for (const row of rows) {
		if (!matches(row)) continue;
		if (step === 'sources') add(row.source);
		else if (step === 'locations') add(row.country);
		else TAGS.forEach((tag, index) => { if (row.tags & (1 << index)) add(tag); });
	}
	return counts;
};
