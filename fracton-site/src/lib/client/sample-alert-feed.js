import { liveSamplesServer } from './live-samples-server.ts';

const FRESH_FOR = 10 * 60_000;
let loaded = null;

/** The alerts the server made after its last refresh, shared by the Alerts tab and the page of one danger. */
export const loadAlertFeed = () => {
	if (loaded && Date.now() - loaded.at < FRESH_FOR) return loaded.value;
	const entry = { at: Date.now() };
	entry.value = fetch(`${liveSamplesServer()}/api/live-samples/alerts`, { headers: { Accept: 'application/json' } }).then((response) => {
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return response.json();
	});
	loaded = entry;
	entry.value.then((feed) => { entry.feed = feed; }, () => { if (loaded === entry) loaded = null; });
	return entry.value;
};
/** What was loaded before, without waiting: opening a danger and going back show at once. */
export const knownAlertFeed = () => loaded?.feed || null;

export const topicSlug = (topic) => String(topic || '').toLowerCase().replace(/α/gu, 'alpha').normalize('NFKD').replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');
export const topicPath = (topic, country = '') => `${import.meta.env?.BASE_URL || '/'}samples/alerts/?${new URLSearchParams({ topic: topicSlug(topic), ...(country && { country }) })}`;
