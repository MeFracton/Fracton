import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { buildDoseNotices, doseNoteProse, doseNoticeTone } from '../src/lib/dose-notices.mjs';

const tripsit = JSON.parse(fs.readFileSync(new URL('../src/generated/reference-data.json', import.meta.url), 'utf8')).sources.tripsit.substances;
const notices = (name) => {
	const entry = tripsit.find((item) => item.name === name);
	assert.ok(entry, name);
	return buildDoseNotices([{
		source: 'tripsit', note: entry.doseNote, warnings: entry.doseWarnings, roas: entry.roas,
		opioid: (entry.categories || []).includes('opioid'),
	}]);
};

test('red is for serious harm and hard limits, whatever words the source uses', () => {
	for (const copy of [
		'The lethal dose for caffeine starts at approximately 3g.',
		'Deaths have been reported at 25mg/kg',
		'Past 125mg\'s it is reported to cause blackouts.',
		'There is a risk of blacking out at higher dosages.',
		'Do not exceed 1500ug.',
		'Maximum daily dose is 4g',
		'It is strongly recommended to not take greater than 300mg without a methaqualone tolerance.',
	]) assert.equal(doseNoticeTone(copy), 'caution', copy);
	for (const copy of [
		'There is limited information on this drug. Caution is advised.',
		'These doses are very tentative.',
		'Rapid onset. Depending on purity, dosage will vary',
		'Higher dosages may increase neurotoxic effects',
	]) assert.equal(doseNoticeTone(copy), 'info', copy);
});

test('an opioid whose strength is the problem is red', () => {
	assert.equal(doseNoticeTone('The drug is reported to be potent, caution is recommended.'), 'info');
	assert.equal(doseNoticeTone('The drug is reported to be potent, caution is recommended.', { opioid: true }), 'caution');
});

test('a dose table is not repeated in the card, but the sentence next to it is kept', () => {
	assert.equal(doseNoteProse('Oral Light: 0.25-0.5mg Common: 0.5-1.5mg Heavy: 2mg + | NOTE: Warning - higher doses increase the chances of blacking out'), 'Higher doses increase the chances of blacking out');
	assert.equal(doseNoteProse('Light: 0.5-1mg Common: 1-2mg Heavy: 2-4mg - Blacking out is reported to happen often above 4mg.'), 'Blacking out is reported to happen often above 4mg.');
	assert.equal(doseNoteProse('Common: 25-50mg Dangerous: 80mg+'), '');
	for (const entry of tripsit) for (const { paragraphs } of notices(entry.name)) for (const paragraph of paragraphs) {
		assert.doesNotMatch(paragraph, /\b(?:light|common|strong|heavy)\s*:/i, entry.name);
	}
});

test('each source gets one card per colour, red first, and keeps its dangerous level', () => {
	assert.deepEqual(notices('GHB'), [{ source: 'tripsit', tone: 'caution', paragraphs: [
		'7 g and up (oral) is listed as dangerous.',
		'Tends to induce heavy sedation roughly at 3g and higher.',
	] }]);
	assert.equal(notices('GBL')[0].paragraphs.length, 2);
	assert.deepEqual(notices('Alprazolam').map(({ paragraphs }) => paragraphs.length), [1]);
	assert.deepEqual(buildDoseNotices([
		{ source: 'psychonautwiki', note: 'These doses are tentative.' },
		{ source: 'tripsit', note: 'Do not exceed 5mg.' },
	]).map(({ tone }) => tone), ['caution', 'info']);
});

test('no dangerous level or note in the data is lost', () => {
	for (const entry of tripsit) {
		const found = notices(entry.name);
		if (entry.roas.some(({ dose }) => dose?.dangerous)) assert.ok(found.some(({ tone }) => tone === 'caution'), entry.name);
		if ((entry.doseNote || '').replace(/^note\s*[:,]\s*/i, '').trim()) assert.ok(found.length, entry.name);
	}
});
