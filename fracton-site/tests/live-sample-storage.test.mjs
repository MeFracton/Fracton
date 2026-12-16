import assert from 'node:assert/strict';
import test from 'node:test';

import {
	contentHashFor,
	sourceIdentityFor,
} from '../scripts/live-sample-storage.mjs';
import { tripTalksArchivePageUrlsFor } from '../scripts/live-samples-gateway.mjs';

test('persisted source identity prefers the upstream stable identifier', () => {
	const base = {
		sourceId: 'druglab',
		sourceRecordId: 'https://druglab.fr/echantillon/2026-1234/',
		id: 'druglab:old-local-id',
	};
	assert.equal(sourceIdentityFor(base), 'druglab:https://druglab.fr/echantillon/2026-1234/');
	assert.equal(sourceIdentityFor({ ...base, title: 'changed title' }), sourceIdentityFor(base));
});

test('content hashes change for application-relevant source content only', () => {
	const base = {
		sourceId: 'trimbos',
		sourceRecordId: 'entry-1',
		title: 'Green tablet',
		date: '2026-08-01',
		detectedText: 'MDMA: 120 mg',
		imageOriginalSources: ['https://drugsredalert.nl/image.jpg'],
	};
	assert.equal(contentHashFor(base), contentHashFor({ ...base, lastCheckedAt: '2026-08-14T00:00:00.000Z' }));
	assert.notEqual(contentHashFor(base), contentHashFor({ ...base, detectedText: 'MDMA: 125 mg' }));
});

test('TripTalks incremental page limits preserve newest-first overlap scans', () => {
	const urls = tripTalksArchivePageUrlsFor(38, '', 16);
	assert.equal(urls.length, 16);
	assert.match(urls[0], /triptalks\.at\/warnungen\/graz\/?$/);
	assert.match(urls.at(-1), /page-16\//);
});
