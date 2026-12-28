const text = (value) => value == null ? '' : String(value).trim();
const key = (value) => text(value).normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, ' ').trim();
const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

const TOPICS = [
	{ id: 'urgent', title: 'Overdose & urgent signs', tone: 'caution' },
	{ id: 'health', title: 'Health risks' },
	{ id: 'precautions', title: 'Precautions' },
	{ id: 'dependence', title: 'Dependence & withdrawal' },
	{ id: 'tolerance', title: 'Tolerance' },
];

// Only standalone safety statements; interactions stay on the combinations page.
const antidoteCopy = /\b(?:naloxone|rescue breathing)\b/i;
const interactionCopy = /\b(?:combin\w*|mix(?:ing|ed)?|interact\w*|concomitant|co[ -]?(?:administr\w*|ingest\w*|consum\w*|use)|polydrug|poly[ -]?substance|potentiat\w*|synerg\w*|maois?|ssris?|snris?|cyp\d\w*|enzyme inhibitors?|other depressants|other stimulants|certain medicines|psychiatric medication)\b/i;
const otherSectionCopy = /\b(?:reagent|drug[ -]?checking|test (?:kits?|strips?)|ft[ -]?ir|gc[ -]?ms|lc[ -]?ms|purity|adulter\w*|mislabel\w*|misrepresent\w*|pill logos?|immunoassay|urine quantitation)\b/i;
const testStripLimitationCopy = /\btest strips?\b/i;
const limitationPhraseCopy = /\b(?:cannot (?:exclude|establish|detect|rule out|confirm|guarantee)|does not (?:detect|exclude|rule out)|different family|narrow question|false negative|little the two have in common)\b/i;
const editorialCopy = /\b(?:schema|placeholder|numeric(?:al)? (?:timeline|model|values?|curve)|profile (?:format|structure)|listed doses|dose[ -]?listed|this (?:profile|article)|informed this profile)\b/i;
const uncertainNumbers = /\b(?:placeholder|heuristic|speculative|hypothetical|illustrative|inferred|no (?:direct |controlled )?human data|not (?:well[ -]?)?validated|not established|unvalidated)\b/i;
const missingCopy = /^(?:unknown|not (?:known|available|established|reported|listed)|no (?:data|information)(?: available)?|n\/?a|none)[.!]?$/i;

const isTestStripLimitation = (sentence) => testStripLimitationCopy.test(sentence) && limitationPhraseCopy.test(sentence);

const mentionsInteraction = (sentence, profile) => {
	// Mentions of antidotes in overdose advice are treatment information, even in mixed-exposure warnings.
	if (antidoteCopy.test(sentence)) return false;
	if (interactionCopy.test(sentence)) return true;
	// Test-strip limitation warnings (e.g., fentanyl test strips missing nitazenes) are not interaction listings.
	if (isTestStripLimitation(sentence)) return false;
	const copy = ` ${key(sentence)} `;
	const ownNames = [profile?.name, profile?.slug, ...(profile?.commonNames || [])].map(key).filter(Boolean);
	const names = Object.values(profile?.interactions || {}).flat()
		.flatMap((entry) => text(typeof entry === 'string' ? entry : entry?.name).split(/[,/()]|\s+(?:and|or)\s+/i))
		.map((name) => key(name).replace(/^other /, '')).filter(Boolean);
	return names.some((name) => !ownNames.some((own) => ` ${own} `.includes(` ${name} `)) && copy.includes(` ${name} `));
};

// SubstanceWiki notes are markdown articles: headings, inline links, and a run of source links after
// each paragraph. Keep the prose only.
const markdownLink = /\[([^\]]+)\]\((?:[^()\s]|\([^()\s]*\))+\)/g;
const plainBlock = (block) => block
	.replace(/^\s{0,3}#{1,6}\s.*$/, '')
	// Trailing source links: "[Study](…) · [Guide](…)".
	.replace(new RegExp(`(?:\\s*(?:·\\s*)?${markdownLink.source})+\\s*$`), '')
	.replace(markdownLink, '$1')
	.replace(/(\*\*|__)(.+?)\1/g, '$2')
	.replace(/`([^`]+)`/g, '$1')
	.trim();

const sentences = (value) => text(value)
	.split(/\n+|\s*[•●]\s*/u)
	.map(plainBlock)
	.flatMap((block) => [...segmenter.segment(block)].map(({ segment }) => segment.trim()))
	.map((sentence) => sentence.replace(/^(?:[-*]\s+|\d+[.)]\s*)/, '').trim())
	.filter(Boolean);

const sameCopy = (first, second) => {
	const a = key(first);
	const b = key(second);
	if (a === b) return true;
	if (!a || !b || Math.min(a.length, b.length) < 50) return false;
	// Keep different quantities even when the surrounding wording is identical.
	if (JSON.stringify(a.match(/\d+(?: \d+)*/g)) !== JSON.stringify(b.match(/\d+(?: \d+)*/g))) return false;
	const aw = new Set(a.split(' '));
	const bw = new Set(b.split(' '));
	const common = [...aw].filter((word) => bw.has(word)).length;
	return common / Math.max(aw.size, bw.size) >= 0.94;
};

const uniqueCopy = (values, existing = []) => {
	const result = [];
	for (const value of values.map(text).filter(Boolean)) {
		if (![...existing, ...result].some((other) => sameCopy(value, other))) result.push(value);
	}
	return result;
};

const sourceParagraphs = (value) => uniqueCopy(sentences(value)
	.filter((sentence) => !interactionCopy.test(sentence) && !editorialCopy.test(sentence) && !missingCopy.test(sentence)))
	.join(' ');

const urgentSafetyPattern = /\b(?:overdos\w*|poisoning|naloxone|rescue breathing|emergency (?:services|signs|care|help)|unresponsive|respiratory depression|call an? ambulance|lethal(?:\s+(?:effects?|doses?|toxicity|overdos\w*))?|fatal(?:\s+(?:effects?|doses?|toxicity|overdos\w*))?)\b|\b(?:seek|obtain|get)\b.{0,30}\b(?:urgent|emergency|medical)\b/i;

const safetyTopicPatterns = [
	{ id: 'urgent', pattern: urgentSafetyPattern },
	{ id: 'dependence', pattern: /\b(?:withdrawal|dependen\w*|addict\w*|compuls\w*|habit[ -]?form\w*|abuse liability)\b/i },
	{ id: null, pattern: /\b(?:tolerance|tachyphylaxis)\b/i },
	{ id: 'health', pattern: /\b(?:toxic\w*|damag\w*|injur\w*|cystitis|uropathy|bladder|kidney|liver|cardiovascular|hypertension|pregnan\w*|breast[ -]?feed\w*|cancer|hyperthermi\w*|overheat\w*|hyponatr\w*|rhabdomyolysis|contraindicat\w*|psychosis|seizures?|epilepsy|bipolar|sleep apnea|copd)\b|\b(?:people|patients) with\b|\bpersistent perceptual\b/i },
	{ id: 'precautions', pattern: /\b(?:driv\w*|cycling|swimming|bathing|machinery|heights|sober|sitter|supervision|hazardous|cool[ -]?down|cool breaks?|ambient temperature|hydration|sip|fluids|overhydrat\w*|sleep deprivation|redosing)\b/i },
];

export const substanceSafetyRules = {
	topics: TOPICS,
	interaction: interactionCopy.source,
	otherSection: otherSectionCopy.source,
	editorial: editorialCopy.source,
	missing: missingCopy.source,
	classifications: safetyTopicPatterns.map(({ id, pattern }) => ({ id, pattern: pattern.source })),
};

const safetyTopic = (sentence) => {
	if (editorialCopy.test(sentence)) return null;
	if (interactionCopy.test(sentence) && !antidoteCopy.test(sentence)) return null;
	if (otherSectionCopy.test(sentence)) {
		if (urgentSafetyPattern.test(sentence)) return 'urgent';
		if (isTestStripLimitation(sentence)) return 'precautions';
		return null;
	}
	return safetyTopicPatterns.find(({ pattern }) => pattern.test(sentence))?.id ?? null;
};

const leansOnPrevious = /^(?:this|that|these|those|it|they|such|both|the same|another|also|however|but|so)\b/i;
const makeRecord = (name = '') => ({ name, rows: [], paragraphs: [] });
const meaningful = (record) => record.rows.length > 0 || record.paragraphs.length > 0;
const hoursLabel = (hours) => hours >= 24 && hours % 24 === 0
	? `${hours / 24} ${hours === 24 ? 'day' : 'days'}`
	: `${hours} ${hours === 1 ? 'hour' : 'hours'}`;

export function buildSubstanceSafety({ psychonautwiki, tripsit, substanceWikiProfiles = [] }) {
	const topics = TOPICS.map((topic) => ({ ...topic, variants: [] }));
	const add = (id, source, records) => {
		const profiles = records.filter(meaningful);
		if (profiles.length) topics.find((topic) => topic.id === id).variants.push({ source, sources: [source], profiles });
	};

	if (psychonautwiki) {
		const dependence = makeRecord();
		const addiction = text(psychonautwiki.addictionPotential);
		if (addiction && !missingCopy.test(addiction)) dependence.paragraphs.push(addiction);
		add('dependence', 'psychonautwiki', [dependence]);
		const tolerance = makeRecord();
		for (const [field, label] of [['full', 'Full tolerance'], ['half', 'Half tolerance'], ['zero', 'Return to baseline']]) {
			const value = text(psychonautwiki.tolerance?.[field]);
			if (value && !missingCopy.test(value)) tolerance.rows.push({ label, value });
		}
		const cross = uniqueCopy(psychonautwiki.crossTolerances || []);
		if (cross.length) tolerance.rows.push({ label: 'Cross-tolerance with', value: cross.join(', ') });
		add('tolerance', 'psychonautwiki', [tolerance]);
	}

	if (tripsit) {
		const grouped = Object.fromEntries(TOPICS.map(({ id }) => [id, makeRecord()]));
		for (const field of ['warning', 'avoid']) {
			for (const sentence of sentences(tripsit[field])) {
				if (mentionsInteraction(sentence, tripsit)) continue;
				const id = safetyTopic(sentence) || (field === 'warning' ? 'health' : 'precautions');
				grouped[id].paragraphs.push(sentence);
			}
		}
		for (const { id } of TOPICS) {
			grouped[id].paragraphs = uniqueCopy(grouped[id].paragraphs);
			add(id, 'tripsit', [grouped[id]]);
		}
	}

	const swRecords = Object.fromEntries(TOPICS.map(({ id }) => [id, []]));
	for (const profile of substanceWikiProfiles) {
		const grouped = Object.fromEntries(TOPICS.map(({ id }) => [id, makeRecord(substanceWikiProfiles.length > 1 ? profile.name : '')]));
		const dependence = sourceParagraphs(profile.addictionPotential);
		if (dependence) grouped.dependence.paragraphs.push(dependence);
		const tolerance = profile.tolerance || {};
		const toleranceCopy = sourceParagraphs(tolerance.notes);
		if (toleranceCopy) grouped.tolerance.paragraphs.push(toleranceCopy);

		// Don't turn class models, placeholders or zero values into recovery times; keep the source text.
		const quantitative = !uncertainNumbers.test(text(tolerance.notes))
			&& !/unknown|qualitative|heuristic|placeholder/i.test(text(tolerance.model?.type))
			&& !/low|anecdotal|theoretical/i.test(text(tolerance.data_quality));
		if (quantitative) {
			for (const [field, label] of [['full_tolerance', 'Full tolerance (estimate)'], ['half_tolerance', 'Half tolerance (estimate)'], ['baseline_tolerance', 'Baseline tolerance (estimate)']]) {
				const estimate = tolerance.baselines?.[field];
				if (typeof estimate?.hours === 'number' && Number.isFinite(estimate.hours) && estimate.hours > 0 && estimate.confidence !== 0) {
					grouped.tolerance.rows.push({ label, value: hoursLabel(estimate.hours) });
				}
			}
		}
		const cross = uniqueCopy((tolerance.cross_tolerances || []).map((entry) => entry.substance));
		if (cross.length) grouped.tolerance.rows.push({ label: 'Cross-tolerance with', value: cross.join(', ') });

		const structured = [...sentences(dependence), ...sentences(toleranceCopy)];
		for (const sentence of uniqueCopy(sentences(profile.notes), structured)) {
			if (mentionsInteraction(sentence, profile)) continue;
			// Picked out of a longer article: skip sentences that only make sense after the one before.
			if (leansOnPrevious.test(sentence)) continue;
			const id = safetyTopic(sentence);
			if (!id) continue;
			// Keep withdrawal notes only when the dependence text does not already cover them.
			if (id === 'dependence' && dependence && (!/withdrawal/i.test(sentence) || /withdrawal/i.test(dependence))) continue;
			grouped[id].paragraphs.push(sentence);
		}
		for (const { id } of TOPICS) {
			grouped[id].paragraphs = uniqueCopy(grouped[id].paragraphs);
			// Keep longer review articles scannable without cutting concise risk lists.
			if (id === 'health' || id === 'precautions') grouped[id].paragraphs = grouped[id].paragraphs.slice(0, 6);
			swRecords[id].push(grouped[id]);
		}
	}
	for (const { id } of TOPICS) add(id, 'substancewiki', swRecords[id]);

	const dependenceTopic = topics.find(({ id }) => id === 'dependence');
	if (!dependenceTopic.variants.length && tripsit?.categories?.includes('habit-forming')) {
		const record = makeRecord();
		record.paragraphs.push('Habit-forming');
		add('dependence', 'tripsit', [record]);
	}

	for (const topic of topics) {
		// Identical copy gets joint attribution, not another source tab or card.
		const unique = [];
		for (const variant of topic.variants) {
			const signature = variant.profiles.flatMap((profile) => [
				...profile.rows.map(({ label, value }) => `${key(label)}: ${key(value)}`),
				...profile.paragraphs.map(key),
			]).sort().join('|');
			const existing = unique.find((entry) => entry.signature === signature);
			if (existing) existing.variant.sources.push(variant.source);
			else unique.push({ signature, variant });
		}
		topic.variants = unique.map(({ variant }) => variant);
	}
	return topics.filter((topic) => topic.variants.length);
}
