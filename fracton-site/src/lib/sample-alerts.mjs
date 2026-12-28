import { amountOf, comparedWithClaim, foundSubstances, sameFoundSubstance, substanceKeyOf } from './sample-tags.mjs';

export const SAMPLE_ALERT_DAYS = 90;
export const sampleAlertCutoff = (now = new Date()) => new Date(now.getTime() - SAMPLE_ALERT_DAYS * 86_400_000).toISOString().slice(0, 10);

/** Substances that can kill in small or normal doses, for when they turn up in something else. */
const DANGERS = [
	{ test: /\bPMM?A\b/u, about: 'More toxic than MDMA: one dose can already cause deadly overheating. It also kicks in slower, so people often take more.' },
	{ test: /nitazen|nitazepyn/iu, about: 'An extremely strong opioid. A tiny amount can stop someone’s breathing.' },
	{ test: /carfentan[iy]l/iu, about: 'Far stronger than fentanyl. An invisible amount can stop someone’s breathing.' },
	{ test: /fentan[iy]l/iu, about: 'An extremely strong opioid. A tiny amount can stop someone’s breathing.' },
	{ test: /brorphin|chlorphine/iu, about: 'An extremely strong opioid. A tiny amount can stop someone’s breathing.' },
	{ test: /nbome|nboh/iu, about: 'Active in tiny amounts and, unlike LSD, it can be deadly.' },
	{ test: /medetomidin|xylazin/iu, about: 'A strong animal sedative. It can cause long blackouts and a very slow heartbeat.' },
	{
		// bk-MDMB is butylone, a stimulant.
		test: /(?<!bk-)MDMB|EDMB|ADB-|5F-|[A-Z]INACA\b|(?<!semi-?)(?:synthetic|synthetischen?) cannabinoid|cannabinoïdes? de synth|cannabinoides? de synth/iu,
		generic: 'Synthetic cannabinoids',
		about: 'Much stronger than THC. It can cause seizures, collapse and death.',
	},
];

/** Well above both what laboratories usually measure and PsychonautWiki's common dose. */
export const STRONG = [
	{ name: 'MDMA', unit: 'mg', from: 250, form: /tab|pill/iu, item: 'pill', common: [80, 120], slug: 'mdma', route: 'oral' },
	{ name: '2C-B', unit: 'mg', from: 26, form: /tab|pill/iu, item: 'pill', common: [15, 25], slug: '2c-b', route: 'oral' },
	{ name: 'LSD', unit: 'µg', from: 250, form: /buvard|blotter|filz|tab/iu, item: 'blotter', common: [75, 150], slug: 'lsd', route: 'sublingual' },
];

const clean = (label) => String(label).replace(/\s*\((?:amount|menge)[^)]*\)/iu, '').replace(/^(medetomidin|xylazin)$/iu, '$1e').replace(/^benzodiazepine? \((.+)\)$/iu, '$1').trim();
const listed = (labels) => labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}` : labels[0] || '';
const unitOf = (unit) => /^(?:ug|µg|μg|mcg)$/iu.test(unit || '') ? 'µg' : String(unit || '').toLowerCase();

const dangerIn = (found, claimed = '') => {
	for (const danger of DANGERS) {
		const matches = found.filter((label) => danger.test.test(label));
		if (!matches.length || danger.test.test(claimed)) continue;
		// "synthetic cannabinoid CBDA" is two results the source ran together.
		const named = matches.filter((label) => !/cannabino/iu.test(label));
		return { ...danger, name: danger.generic && !named.length ? danger.generic : named[0], matches };
	}
	return null;
};

const strongDose = (record) => {
	for (const rule of STRONG) {
		if (!rule.form.test(record?.form || '')) continue;
		const amounts = (record?.sampleDoses || [])
			.filter((dose) => Number.isFinite(dose.value) && unitOf(dose.unit) === rule.unit && sameFoundSubstance(String(dose.substance).replace(/\*.*$/u, ''), rule.name))
			.map((dose) => dose.value);
		const amount = Math.max(0, ...amounts);
		if (amount >= rule.from) return { ...rule, amount: Math.round(amount) };
	}
	return null;
};

/**
 * The warning at the top of an opened sample, or null. Unlike an alert it does not matter what the
 * sample was sold as: "100 mg, common" must not read as a suggestion.
 */
export const sampleDanger = (record) => {
	const found = foundSubstances(record);
	const danger = dangerIn(found.map(({ label }) => clean(label)));
	if (!danger) return null;
	const rated = found.some((entry) => {
		const amount = danger.matches.includes(clean(entry.label)) && amountOf(record, entry);
		return amount && /^(?:mg|ug|µg|μg|mcg)$/iu.test(amount.unit || '');
	});
	return {
		label: `${danger.name} ${danger.name === danger.generic ? 'are' : 'is'} dangerous`,
		text: `${danger.about}${rated ? ' A label like “common” below only compares the amount with doses people report. It doesn’t mean it’s safe to take.' : ''}`,
	};
};

/** What makes one lab result worth a warning, or null. Text only, so escape it before using it as HTML. */
export const sampleAlert = (record) => {
	const found = foundSubstances(record).map(({ label }) => clean(label));
	const claimed = (record?.claimedSubstances || []).map(clean);
	const soldAs = listed(claimed);
	const official = record?.sourceId === 'trimbos';
	// Found in something sold as exactly that is no surprise, except on an official warning list.
	const danger = dangerIn(found, official ? '' : claimed.join(', '));
	// Everything on the Trimbos Red Alert list is an official warning.
	if (official) {
		const surprise = found.filter((label) => !claimed.some((claim) => sameFoundSubstance(claim, label)));
		const contents = danger ? [danger.name] : (surprise.length ? surprise : found).slice(0, 2);
		return {
			level: 'danger',
			label: `“${record.title}” pill${contents.length ? ` with ${listed(contents)}` : ''}`,
			text: [/gave no Red Alert/u.test(record.description || '') ? 'Listed by Trimbos, no Red Alert.' : 'Official Dutch warning.', soldAs && surprise.length ? `Sold as ${soldAs}.` : '', danger?.about || (found.length ? '' : 'See the original warning for what is in it.')].filter(Boolean).join(' '),
		};
	}
	if (danger) {
		const others = found.filter((label) => !danger.matches.includes(label) && !/^(?:freies|delta|thca|cbda|cbn)\b/iu.test(label));
		return {
			level: 'danger',
			label: soldAs ? `${danger.name} sold as ${soldAs}` : others.length ? `${danger.name} found with ${others[0]}` : `${danger.name} found`,
			text: danger.about,
		};
	}
	const strong = strongDose(record);
	return strong && {
		level: 'strong',
		label: `${strong.name} ${strong.item} with ${strong.amount} ${strong.unit}`,
		text: `A common dose is ${strong.common.join(' to ')} ${strong.unit}.`,
	};
};

/**
 * Everything the Alerts tab shows, made by the server after each sample refresh. Swaps are counted
 * per country here, because they need all recent results and the app only gets the alerts.
 */
export const sampleAlertFeed = (records, countryOf, now = new Date()) => {
	const cutoff = sampleAlertCutoff(now);
	const recent = records.filter((record) => record.date >= cutoff).sort((a, b) => b.date.localeCompare(a.date));
	const countries = new Map();
	for (const record of recent) {
		const { key, label } = countryOf(record);
		if (!key) continue;
		if (!countries.has(key)) countries.set(key, { key, label, records: [] });
		countries.get(key).records.push(record);
	}
	return {
		alerts: recent.flatMap((record) => {
			const alert = sampleAlert(record);
			return alert ? [{ alert, record }] : [];
		}),
		countries: [...countries.values()].map(({ key, label }) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label)),
		swaps: Object.fromEntries([['', recent], ...[...countries.values()].map((country) => [country.key, country.records])]
			.map(([key, group]) => [key, sampleSwaps(group)])
			.filter(([, swaps]) => swaps.length)),
	};
};

/**
 * Substances that often turned out to be something else. Counts only: some laboratories
 * mostly publish the results that stand out, so a percentage would mislead.
 */
export const sampleSwaps = (records, { minimum = 8, laboratories = 2 } = {}) => {
	const groups = new Map();
	const names = new Map();
	const nameFor = (label) => {
		const short = clean(label).split(/\s*[(/]/u)[0].trim();
		const key = substanceKeyOf(short);
		const counts = names.get(key) || names.set(key, new Map()).get(key);
		counts.set(short, (counts.get(short) || 0) + 1);
		return key;
	};
	for (const record of records) {
		const compared = comparedWithClaim(record, foundSubstances(record));
		if (!compared || compared.asSold.length || record.claimedSubstances.length !== 1) continue;
		const key = nameFor(record.claimedSubstances[0]);
		const group = groups.get(key) || groups.set(key, { key, count: 0, sources: new Set(), found: new Map() }).get(key);
		group.count += 1;
		group.sources.add(record.sourceId);
		const main = nameFor(compared.other[0].label);
		group.found.set(main, (group.found.get(main) || 0) + 1);
	}
	const title = (key) => [...names.get(key)].sort((a, b) => b[1] - a[1])[0][0];
	return [...groups.values()]
		.filter((group) => group.count >= minimum && group.sources.size >= laboratories)
		.sort((a, b) => b.count - a.count)
		.map((group) => ({
			name: title(group.key),
			count: group.count,
			found: [...group.found].sort((a, b) => b[1] - a[1]).filter(([, count], index) => !index || count > 2).slice(0, 2).map(([key, count]) => ({ name: title(key), count })),
		}));
};
