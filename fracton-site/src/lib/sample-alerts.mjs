import { isPillReport } from './pill-reference.mjs';
import { amountOf, comparedWithClaim, foundSubstances, sameFoundSubstance, substanceKeyOf } from './sample-tags.mjs';

export const SAMPLE_ALERT_DAYS = 90;
export const sampleAlertCutoff = (now = new Date()) => new Date(now.getTime() - SAMPLE_ALERT_DAYS * 86_400_000).toISOString().slice(0, 10);

const OPIOID = /heroin|diamorphin|(?:^|[^o])morphin|codein|oxycod|hydrocod|oxymorph|hydromorph|methadon|buprenorphin|tapentadol|tramadol|desmetramadol|O-DSMT|pethidin|opio?id|opium|mitragyn|kratom|noroxymorphone|fentan[iy]l|nitazen|nitazepyn|brorphin|chlorphine/iu;
const BENZO = /zolam|zepam|chlordiazepox|benzodiazep|zopiclon|zolpidem/iu;
const NO_TOLERANCE = 'Even a “common” dose can kill someone who doesn’t use opioids every day.';
/**
 * Red: the amount people normally take can be deadly. Everything else that is not what someone expects,
 * or is much stronger, is yellow. The colour follows from what was found, never from which lab found it.
 * The Alerts tab groups by `topic`. `common`: said when the amount was measured, because the dose scale
 * next to it can say "common". `surprise`: only when it was sold as something else.
 */
const DANGERS = [
	{ topic: 'PMMA', test: /\bPMM?A\b/u, about: 'More toxic than MDMA: one dose can already cause deadly overheating. It also kicks in slower, so people often take more.', common: 'Even doses that are “common” for it have killed people.' },
	{ topic: 'Nitazenes', test: /nitazen|nitazepyn/iu, about: 'An extremely strong opioid. A tiny amount can stop someone’s breathing.', common: NO_TOLERANCE },
	{ topic: 'Carfentanil', test: /carfentan[iy]l/iu, about: 'Far stronger than fentanyl. An invisible amount can stop someone’s breathing.', common: NO_TOLERANCE },
	{ topic: 'Fentanyl', test: /fentan[iy]l/iu, about: 'An extremely strong opioid. A tiny amount can stop someone’s breathing.', common: NO_TOLERANCE },
	{ topic: 'Strong opioids', test: /brorphin|chlorphine/iu, about: 'An extremely strong opioid. A tiny amount can stop someone’s breathing.', common: NO_TOLERANCE },
	{ topic: 'NBOMe', test: /nbome|nboh/iu, about: 'Active in tiny amounts and, unlike LSD, it can be deadly.', common: 'Even “common” doses have killed people.' },
	{ topic: 'Animal sedatives', test: /medetomidin|xylazin/iu, about: 'A strong animal sedative. It can cause long blackouts and a very slow heartbeat, and naloxone doesn’t reverse it.' },
	{
		topic: 'Synthetic cannabinoids',
		// bk-MDMB is butylone, a stimulant.
		test: /(?<!bk-)MDMB|EDMB|ADB-|5F-|[A-Z]INACA\b|(?<!semi-?)(?:synthetic|synthetischen?) cannabinoid|cannabinoïdes? de synth|cannabinoides? de synth/iu,
		generic: 'Synthetic cannabinoids',
		about: 'Much stronger than THC. It can cause seizures, collapse and death.',
	},
	{
		topic: 'MDPV, α-PVP and similar',
		test: /\bMDPV\b|P(?:V|Hi?)P\b|pyrovaleron/iu,
		surprise: true,
		unlessSoldAs: /^alpha$|monkey dust|flakka/iu,
		about: 'A few milligrams is already a full dose. Taking as much as you would of MDMA, 3-MMC or 4-MMC can cause psychosis, deadly overheating and heart problems.',
	},
	{
		topic: 'Unexpected opioids',
		test: /heroin|diamorphin|(?:^|[^o])morphin|oxycod|hydrocod|oxymorph|hydromorph|methadon|buprenorphin|tapentadol/iu,
		surprise: true,
		unlessSoldAs: OPIOID,
		about: 'An opioid in something that wasn’t sold as one. For someone who never takes opioids, a normal amount can stop their breathing.',
	},
	{
		topic: 'Opioids with a benzo in them',
		test: BENZO,
		surprise: true,
		when: (record, found) => found.some((label) => OPIOID.test(label)),
		about: 'Opioids and benzos strengthen each other. Together they can stop someone’s breathing at doses that would be fine separately.',
	},
	{
		topic: 'Benzo pills with a very high dose',
		test: BENZO,
		surprise: true,
		when: (record, found, label) => VERY_HIGH.some(({ name, from }) => {
			const amount = name.test(label) && isPillReport(record) && amountOf(record, { label });
			return amount && amount.unit === 'mg' && amount.value >= from;
		}),
		about: 'Four times a common dose of this benzo, or more, in one pill. It can make someone pass out for many hours, and with alcohol, opioids or GHB it can stop their breathing.',
	},
];
/** Four times the highest common dose in the dose data, in mg. */
const VERY_HIGH = [
	{ name: /^flualprazolam/iu, from: 2 },
	{ name: /^clonazolam/iu, from: 1.6 },
	{ name: /^flubromazolam/iu, from: 1.6 },
	{ name: /^bromazolam/iu, from: 8 },
	{ name: /^etizolam/iu, from: 8 },
];
/** Yellow, the most important first. All of these only when they were sold as something else. */
const NOTICES = [
	{ topic: 'NEP', test: /^(?:NEP|N-?ethyl(?:nor)?pentedrone|ethyl-?pentedrone)\b/iu, about: 'Up to three times as strong as 3-MMC or 4-MMC, so the usual amount of those can be far too much. That can cause anxiety, restlessness and a racing heart.' },
	{ topic: 'Unexpected benzos', test: BENZO, about: 'Benzos differ a lot: some work in much smaller amounts or last much longer. Go by the doses of what’s really in it, not by the name on it. With alcohol, opioids or GHB, any benzo can stop someone’s breathing.' },
	{ topic: '4-CMC and 3-CMC', test: /^(?:[234]-?CMC|clephedrone)\b/iu, about: 'You need less of it than of 3-MMC, 4-MMC or MDMA, so the usual amount of those can be too much. It may also damage nerve cells, but there is little research on it.' },
];
const OTHER_SWAPS = { topic: 'Other swaps', about: 'A different drug than it was sold as, so the strength, the effects and what you can’t combine it with are different too.' };
// Cuts and by-products: a disappointment, not a danger.
const MILD = /^(?:caffeine|(?:lido|pro|benzo|tetra)caine|paracetamol|acetaminophen|creatine|ibuprofen|ketoprofen|(?:[12]-|beta-|β-)?(?:PEA|phenethylamine)|cannabis|CBDA?|CBN|CBG|THCA?)$/iu;
// One turns into the other, or it is the same plant.
const SAME_FAMILY = [/^G[HB][BL]$/iu, /mitragyn|kratom/iu];

/** Well above both what laboratories usually measure and PsychonautWiki's common dose. */
export const STRONG = [
	{ name: 'MDMA', unit: 'mg', from: 250, form: /tab|pill/iu, item: 'pill', common: [80, 120], heavy: 150, slug: 'mdma', route: 'oral' },
	{ name: '2C-B', unit: 'mg', from: 26, form: /tab|pill/iu, item: 'pill', common: [15, 25], heavy: 45, slug: '2c-b', route: 'oral' },
	{ name: 'LSD', unit: 'µg', from: 250, form: /buvard|blotter|filz|tab/iu, item: 'blotter', common: [75, 150], slug: 'lsd', route: 'sublingual' },
];

const clean = (label) => String(label).replace(/\s*\/\s*clephedrone$/iu, '').replace(/\s*\((?:amount|menge)[^)]*\)/iu, '').replace(/^(medetomidin|xylazin)$/iu, '$1e').replace(/^benzodiazepine? \((.+)\)$/iu, '$1').trim();
const listed = (labels) => labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}` : labels[0] || '';
const unitOf = (unit) => /^(?:ug|µg|μg|mcg)$/iu.test(unit || '') ? 'µg' : String(unit || '').toLowerCase();

const readRecord = (record) => {
	const found = foundSubstances(record).map(({ label }) => clean(label));
	const claimed = (record?.claimedSubstances || []).map(clean).filter((label) => !/^(?:unknown|unidentified)\b/iu.test(label));
	const compared = comparedWithClaim(record, foundSubstances(record));
	return {
		found,
		claimed,
		soldAs: listed(claimed),
		// Not in it according to the seller. A warning list only has pills with something wrong, also when it doesn't say what they were sold as.
		surprising: compared ? compared.other.map(({ label }) => clean(label)) : !claimed.length && record?.sourceId === 'trimbos' ? found : [],
		swapped: Boolean(compared && !compared.asSold.length),
		mostlyOther: Boolean(compared?.mostlyOther),
	};
};
const withName = (rule, matches) => {
	// "synthetic cannabinoid CBDA" is two results the source ran together.
	const named = matches.filter((label) => !/cannabino/iu.test(label));
	return { ...rule, name: rule.generic && !named.length ? rule.generic : named[0], matches };
};
/** `always`: also when it was sold as exactly that. */
const dangerIn = (record, { found, claimed, surprising }, always) => {
	const soldAs = claimed.join(', ');
	for (const danger of DANGERS) {
		const matches = (danger.surprise ? surprising : found).filter((label) => danger.test.test(label) && (!danger.when || danger.when(record, found, label)));
		if (!matches.length || danger.unlessSoldAs?.test(soldAs) || (!always && danger.test.test(soldAs) && !danger.when)) continue;
		return withName(danger, matches);
	}
	return null;
};
const noticeIn = ({ surprising }) => {
	for (const notice of NOTICES) {
		const matches = surprising.filter((label) => notice.test.test(label));
		if (matches.length) return { ...withName(notice, matches), rank: NOTICES.indexOf(notice) };
	}
	return null;
};
const swapIn = ({ surprising, swapped, claimed }) => {
	if (!swapped) return null;
	const matches = surprising.filter((label) => !MILD.test(label) && !SAME_FAMILY.some((family) => family.test(label) && claimed.some((claim) => family.test(claim))));
	return matches.length ? { ...withName(OTHER_SWAPS, matches), name: matches[0], rank: NOTICES.length + STRONG.length } : null;
};

/** [80, 120] for MDMA: what one dose usually is, in mg. */
export const commonPillDose = (substance) => STRONG.find(({ name }) => name === substance)?.common || null;
/** 'strong' for 130 mg MDMA: the same levels as on a sample's card, or '' for a substance pills aren't rated by. */
export const pillDoseTier = (substance, mg) => {
	const rule = STRONG.find(({ name, item }) => name === substance && item === 'pill');
	if (!rule || !mg) return '';
	return mg < rule.common[0] ? 'light' : mg < rule.common[1] ? 'common' : mg < rule.heavy ? 'strong' : 'heavy';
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

/** The red warning on a sample, or null. Unlike an alert, some dangers don't depend on what it was sold as. */
export const sampleDanger = (record) => {
	const danger = dangerIn(record, readRecord(record), true);
	if (!danger) return null;
	const rated = danger.common && foundSubstances(record).some((entry) => {
		const amount = danger.matches.includes(clean(entry.label)) && amountOf(record, entry);
		return amount && /^(?:mg|ug|µg|μg|mcg)$/iu.test(amount.unit || '');
	});
	return {
		name: danger.name,
		label: `${danger.name} ${danger.name === danger.generic ? 'are' : 'is'} dangerous`,
		about: danger.about,
		text: `${danger.about}${rated ? ` ${danger.common}` : ''}`,
	};
};

/** The yellow one, for a swap that changes how much is too much. Null when the sample has a red warning. */
export const sampleNotice = (record) => {
	const read = readRecord(record);
	if (dangerIn(record, read, true)) return null;
	const notice = noticeIn(read);
	return notice && {
		name: notice.name,
		label: read.swapped ? `${listed(notice.matches)}, not ${read.soldAs}` : read.mostlyOther ? `More ${listed(notice.matches)} than ${read.soldAs}` : `${listed(notice.matches)} in it too`,
		about: notice.about,
	};
};

const NO_NAME = /^(?:no|sin|without|kein)\s(?:logo|imprint)|^(?:logo|unknown|unidentified|round|tablets?|pills?|blotters?|felt|untitled)\b/iu;
/** "The Punisher (MDMA)" -> "The Punisher": what is on the pill or blotter, or '' when the title names no design. */
export const sampleDesign = (record) => {
	if (!record || (!/blotter|buvard|filz|felt/iu.test(record.form || '') && !isPillReport(record))) return '';
	const name = String(record?.title || '').replace(/\s+sold as\b.*$|\s*\(.*$|\s+\d+(?:[.,]\d+)?\s*(?:mg|µg|ug)\b.*$/giu, '').trim();
	if (name.length > 40 || !/\p{L}.*\p{L}|\d{3}/u.test(name) || /[,+]/u.test(name) || NO_NAME.test(name)) return '';
	const substances = [...(record.detectedSubstances || []), ...(record.claimedSubstances || [])];
	return substances.some((label) => sameFoundSubstance(name, label)) ? '' : name;
};

/**
 * What makes one lab result worth a warning, or null. Text only, so escape it before using it as HTML.
 * `topic` and `about` are for the group it belongs to, `name` and `detail` for its own row in there.
 */
export const sampleAlert = (record) => {
	const alert = alertFor(record);
	if (!alert) return null;
	const design = sampleDesign(record);
	return { ...alert, name: design ? `“${design}”` : '' };
};
const measured = (record, label) => {
	const amount = amountOf(record, { label });
	return amount && /^(?:mg|ug|µg|μg|mcg)$/iu.test(amount.unit || '') ? `${label} ${Number(amount.value.toFixed(1))} ${unitOf(amount.unit)}` : label;
};
const alertFor = (record) => {
	const read = readRecord(record);
	const { found, soldAs, surprising } = read;
	const official = record?.sourceId === 'trimbos';
	// Found in something sold as exactly that is no surprise, except on an official warning list.
	const danger = dangerIn(record, read, official);
	const different = danger ? null : noticeIn(read) || swapIn(read);
	const match = danger || different;
	const level = danger ? 'danger' : 'different';
	// Everything on the Trimbos Red Alert list is an official warning.
	if (official) {
		const contents = match ? match.matches.slice(0, 2) : (surprising.length ? surprising : found).slice(0, 2);
		const redAlert = !/gave no Red Alert/u.test(record.description || '');
		const swapped = soldAs && (surprising.length || danger) && !match?.test?.test(soldAs) ? soldAs : '';
		return {
			// Without the contents nobody can say it is less dangerous.
			level: match || found.length ? level : 'danger',
			topic: match?.topic || 'Other pill warnings',
			about: match?.about || 'Official warnings from Trimbos in the Netherlands. Open one to see what was wrong with the pill.',
			rank: match?.rank ?? NOTICES.length + STRONG.length + 1,
			detail: [listed(contents), swapped ? `sold as ${swapped}` : '', redAlert && !danger ? 'official Dutch warning' : ''].filter(Boolean).join(', '),
			label: `${/\b(?:tablet|pill)\b/iu.test(record.title) ? record.title : `“${record.title}” pill`}${contents.length ? ` with ${listed(contents)}` : ''}`,
			text: [redAlert ? 'Official Dutch warning.' : 'Listed by Trimbos, no Red Alert.', swapped ? `Sold as ${swapped}.` : '', match?.about || (found.length ? '' : 'See the original warning for what is in it.')].filter(Boolean).join(' '),
		};
	}
	if (match) {
		// Paper soaked in synthetic cannabinoids: what it was on, not what it was sold as.
		const onPaper = /^paper$/iu.test(soldAs);
		const generic = match.name === match.generic;
		const contents = generic ? match.name : listed(match.matches.slice(0, 2).map((label) => (danger || match.topic === OTHER_SWAPS.topic ? label : measured(record, label))));
		const others = found.filter((label) => !match.matches.includes(label) && !/^(?:freies|delta|thca|cbda|cbn)\b/iu.test(label));
		return {
			level,
			topic: match.topic,
			about: match.about,
			rank: match.rank,
			detail: onPaper ? `${contents} on paper` : soldAs ? `${contents}, sold as ${soldAs}` : others.length ? `${contents}, with ${others[0]}` : contents,
			label: onPaper ? `${match.name} found on paper` : soldAs ? `${match.name} sold as ${soldAs}` : others.length ? `${match.name} found with ${others[0]}` : `${match.name} found`,
			text: match.about,
		};
	}
	const strong = strongDose(record);
	return strong && {
		level: 'strong',
		rank: NOTICES.length + STRONG.findIndex(({ name }) => name === strong.name),
		topic: `${strong.name} ${strong.item}s`,
		about: `A common dose is ${strong.common.join(' to ')} ${strong.unit}. These had more than that in one ${strong.item}.`,
		detail: `${strong.amount} ${strong.unit}`,
		label: `${sampleDesign(record) ? `“${sampleDesign(record)}” ` : ''}${strong.name} ${strong.item} with ${strong.amount} ${strong.unit}`,
		text: `A common dose is ${strong.common.join(' to ')} ${strong.unit}.`,
	};
};

/** One group per danger, the most important first, then the one with the newest alert. An older server sends no topics or ranks. */
export const groupSampleAlerts = (entries) => {
	const groups = new Map();
	for (const entry of entries) {
		const topic = entry.alert.topic || entry.alert.label;
		if (!groups.has(topic)) groups.set(topic, { topic, about: entry.alert.about || entry.alert.text, rank: entry.alert.rank ?? 0, entries: [] });
		groups.get(topic).entries.push(entry);
	}
	return [...groups.values()].sort((a, b) => a.rank - b.rank);
};

const SAME_VISIT = 60 * 60_000;
/**
 * Which alerts are new since the last visit. Samples get their test date, not the day they were
 * published, so this remembers the alerts themselves. Coming back within an hour is the same visit.
 */
export const alertVisit = (saved, ids, now = Date.now()) => {
	const valid = Array.isArray(saved?.latest) && Array.isArray(saved?.before);
	const before = !valid ? ids : now - saved.at > SAME_VISIT ? saved.latest : saved.before;
	const known = new Set(before);
	return { fresh: new Set(ids.filter((id) => !known.has(id))), saved: { before, latest: ids, at: now } };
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
