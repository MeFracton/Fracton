import assert from 'node:assert/strict';
import test from 'node:test';
import {
	normalizeCheckInEnjoyment,
	normalizeCheckInIntensity,
	normalizeJournalCheckIn,
	normalizeJournalSummary,
	sortCheckInsChronologically,
} from '../src/lib/journal/check-ins.ts';

test('normalizes optional check-in fields without losing a note', () => {
	const checkIn = normalizeJournalCheckIn({
		timestamp: '2026-09-11T10:00:00.000Z',
		notesMarkdown: '# A note',
		intensity: '++',
		enjoyment: '2',
		effectIds: ['effectindex:euphoria', 'effectindex:euphoria', ''],
		effects: ['Euphoria', 'Euphoria'],
	}, 'fallback-id');

	assert.deepEqual(checkIn, {
		timestamp: '2026-09-11T10:00:00.000Z',
		notesMarkdown: '# A note',
		intensity: '++',
		enjoyment: 2,
		effectIds: ['effectindex:euphoria'],
		effects: ['Euphoria'],
		id: 'fallback-id',
	});
});

test('rejects invalid intensity and enjoyment values', () => {
	assert.equal(normalizeCheckInIntensity('+++++'), null);
	assert.equal(normalizeCheckInEnjoyment('3'), null);
	assert.equal(normalizeCheckInEnjoyment(null), null);
});

test('normalizes a summary with check-in fields but no timestamp', () => {
	const summary = normalizeJournalSummary({
		notesMarkdown: 'Overall calm and positive.',
		intensity: '++',
		enjoyment: '1',
		effectIds: ['effectindex:euphoria', 'effectindex:euphoria'],
		effects: ['Euphoria'],
		timestamp: '2026-09-11T10:00:00.000Z',
	});

	assert.deepEqual(summary, {
		notesMarkdown: 'Overall calm and positive.',
		intensity: '++',
		enjoyment: 1,
		effectIds: ['effectindex:euphoria'],
		effects: ['Euphoria'],
	});
	assert.equal(summary?.timestamp, undefined);
});

test('sorts check-ins newest first without mutating the stored array', () => {
	const original = [
		{ id: 'older', timestamp: '2026-09-10T10:00:00.000Z' },
		{ id: 'newer', timestamp: '2026-09-11T10:00:00.000Z' },
	];

	assert.deepEqual(sortCheckInsChronologically(original).map((item) => item.id), ['newer', 'older']);
	assert.deepEqual(original.map((item) => item.id), ['older', 'newer']);
});
