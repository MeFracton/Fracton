import test from 'node:test';
import assert from 'node:assert/strict';
import { englishRedAlertColour, englishRedAlertDescription, englishRedAlertName } from '../scripts/trimbos-english.mjs';

test('describes Trimbos pills in English', () => {
	const cases = {
		'Een ronde, tweekleurige pil zonder breuklijn met Red Bull logo.': 'A round, two-coloured tablet without a score line with Red Bull logo.',
		'Een ronde grijze pil zonder breuklijn of logo.': 'A round grey tablet without a score line or logo.',
		'Pil in de vorm van een hoofd van een gorilla en aan de andere kant een breuklijn.': 'Tablet in the shape of the head of a gorilla and on the other side a score line.',
		'Pil in schildvorm met aan ene zijde opschrift Club 555 en aan andere zijde een breuklijn.': 'Tablet in the shape of a shield with on one side the text Club 555 and on the other side a score line.',
		'Pil in de vorm van een hoofd, met aan de andere zijde een breuklijn. Van deze pil is ook een groene variant met dezelfde inhoud.': 'Tablet in the shape of a head, with on the other side a score line. There is also a green variant with the same contents.',
		'Een blauwe vijfhoekige punisher met een breuklijn. Let op: er zijn heel veel verschillende Punishers': 'A blue pentagonal punisher with a score line. Note: there are many different Punishers.',
	};
	for (const [dutch, english] of Object.entries(cases)) assert.equal(englishRedAlertDescription(dutch), english);
	assert.equal(englishRedAlertDescription(''), '');
});

test('translates colours, and names only when they describe the pill', () => {
	assert.equal(englishRedAlertColour('roze/groen en goud/blauw'), 'pink/green and gold/blue');
	assert.equal(englishRedAlertColour('Driekleurig: grijs/roze/blauw'), 'grey/pink/blue');
	assert.equal(englishRedAlertColour('Groen (er is ook een roze variant)'), 'green (there is also a pink variant)');
	assert.equal(englishRedAlertName('Ronde pil zonder logo'), 'Round tablet without a logo');
	assert.equal(englishRedAlertName('Roze Farao'), 'Pink Pharaoh');
	assert.equal(englishRedAlertName('La Casa de Papel'), 'La Casa de Papel');
	assert.equal(englishRedAlertName('Red Bull'), 'Red Bull');
});
