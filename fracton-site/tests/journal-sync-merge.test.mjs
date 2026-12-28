import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { convertDoseAmount } from '../src/lib/dose-units.mjs';

// Bundle the TypeScript modules in memory so the tests use the real code.
const load = async (entry) => {
	const bundle = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'browser', write: false, sourcemap: false });
	return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
};
const { mergeJournals, fingerprints } = await load('src/lib/sync/journal-sync.ts');
const { recordJournalEdits } = await load('src/lib/journal/edit-history.ts');

const entry = (overrides = {}) => ({ id: 'e1', time: '2026-12-01T20:00', substance: 'MDMA', substanceSlug: 'mdma', dose: 100, unit: 'mg', notes: '', ...overrides });
const journal = (experiences, extra = {}) => ({ experiences, ...extra });
const experience = (entries, overrides = {}) => ({ id: 'x1', name: 'Night out', entries, checkIns: [], ...overrides });
const clone = (value) => structuredClone(value);

test('converting a typed dose keeps its meaning across units', () => {
	assert.equal(convertDoseAmount('1', 'g', 'mg'), 1000);
	assert.equal(convertDoseAmount(0.3, 'g', 'mg'), 300);
	assert.equal(convertDoseAmount(100, 'µg', 'mg'), 0.1);
	assert.equal(convertDoseAmount(100, 'μg', 'mg'), 0.1);
	assert.equal(convertDoseAmount(1, 'mg', 'mL'), null);
});

test('saving records which fields changed and which experiences were removed', () => {
	const before = journal([experience([entry()]), experience([], { id: 'x2', name: 'Other' })]);
	const after = clone(before);
	after.experiences[0].entries[0].notes = 'felt fine';
	after.experiences.pop();
	recordJournalEdits(before, after, '2026-12-02T10:00:00.000Z');
	assert.deepEqual(after.experiences[0].entries[0]._edited, { notes: '2026-12-02T10:00:00.000Z' });
	assert.deepEqual(after.deletedExperiences, { x2: '2026-12-02T10:00:00.000Z' });
	// Nothing to compare against (a failed read): nothing is recorded as deleted.
	const fresh = journal([]);
	recordJournalEdits(null, fresh);
	assert.equal(fresh.deletedExperiences, undefined);
});

test('edits to different fields of one entry on two devices both survive', () => {
	const base = journal([experience([entry()])]);
	const local = clone(base);
	local.experiences[0].entries[0].notes = 'felt fine';
	recordJournalEdits(base, local, '2026-12-02T10:00:00.000Z');
	const remote = clone(base);
	remote.experiences[0].entries[0].dose = 120;
	recordJournalEdits(base, remote, '2026-12-02T11:00:00.000Z');

	const conflicts = { count: 0 };
	const merged = mergeJournals(local, remote, fingerprints(base), { since: '2026-12-01T00:00:00.000Z', conflicts });
	const result = merged.experiences[0].entries[0];
	assert.equal(result.notes, 'felt fine');
	assert.equal(result.dose, 120);
	assert.equal(conflicts.count, 0);
});

test('the same field edited on both devices keeps the newer edit and counts a conflict', () => {
	const base = journal([experience([entry()])]);
	const local = clone(base);
	local.experiences[0].entries[0].dose = 110;
	recordJournalEdits(base, local, '2026-12-02T12:00:00.000Z');
	const remote = clone(base);
	remote.experiences[0].entries[0].dose = 90;
	recordJournalEdits(base, remote, '2026-12-02T09:00:00.000Z');

	const conflicts = { count: 0 };
	const merged = mergeJournals(local, remote, fingerprints(base), { since: '2026-12-01T00:00:00.000Z', conflicts });
	assert.equal(merged.experiences[0].entries[0].dose, 110);
	assert.equal(conflicts.count, 1);
	// Seen from the other device, the same newer edit wins.
	const other = mergeJournals(remote, local, fingerprints(base), { since: '2026-12-01T00:00:00.000Z' });
	assert.equal(other.experiences[0].entries[0].dose, 110);
});

test('deleting the last experience does not bring it back on the next sync', () => {
	const base = journal([experience([entry()])]);
	const local = journal([]);
	recordJournalEdits(base, local, '2026-12-02T10:00:00.000Z');
	const merged = mergeJournals(local, clone(base), fingerprints(base));
	assert.equal(merged.experiences.length, 0);
	assert.ok(merged.deletedExperiences.x1);
});

test('a journal that failed to load does not wipe the other device', () => {
	const base = journal([experience([entry()])]);
	const merged = mergeJournals(journal([]), clone(base), fingerprints(base));
	assert.equal(merged.experiences.length, 1);
});

test('an experience deleted on one device stays deleted after a normal sync', () => {
	const base = journal([experience([entry()]), experience([entry({ id: 'e2' })], { id: 'x2', name: 'Other' })]);
	const local = clone(base);
	local.experiences.pop();
	recordJournalEdits(base, local, '2026-12-02T10:00:00.000Z');
	const merged = mergeJournals(local, clone(base), fingerprints(base));
	assert.deepEqual(merged.experiences.map((item) => item.id), ['x1']);
});

test('a stale copy of the file can neither delete nor revert what it never saw', () => {
	const synced = journal([experience([entry({ notes: 'old' })])]);
	const base = fingerprints(synced);
	// This device added an entry and edited a note, then the other device's older copy won in the cloud.
	const local = recordJournalEdits(clone(synced), journal([experience([entry({ notes: 'new' }), entry({ id: 'e2', dose: 50 })])]), '2026-12-20T10:00:00Z');
	const stale = clone(synced);
	const remoteKnown = new Set(Object.keys(fingerprints(stale)));
	const merged = mergeJournals(local, stale, base, { since: '2026-12-19T00:00:00Z', remoteKnown });
	assert.deepEqual(merged.experiences[0].entries.map((item) => [item.id, item.notes]), [['e1', 'new'], ['e2', '']]);
	// Once the file has held the entry, a real removal elsewhere still carries over.
	const removed = mergeJournals(local, stale, fingerprints(local), { remoteKnown: new Set([...remoteKnown, 'e:x1:e2']) });
	assert.deepEqual(removed.experiences[0].entries.map((item) => item.id), ['e1']);
});
