// Loads the statistics from the server, only the files a choice needs. docs/sample-statistics.md describes them.
import { AGGREGATE_LOCATION_VALUES } from '../lib/euda-tedi-display.mjs';
import { createSubstanceResolver } from '../lib/sample-labels.mjs';
import { sampleStatisticsSubstanceKey } from '../lib/sample-statistics.mjs';
import { STATISTICS_FORMAT, openStatistics, statisticsFilesFor } from '../lib/sample-statistics-dataset.mjs';

// The apps have no server of their own.
const inApp = () => Boolean(window.Capacitor?.isNativePlatform?.() || window.__TAURI_INTERNALS__ || location.protocol === 'tauri:' || /(?:^|\.)tauri\.localhost$/i.test(location.hostname));
const server = () => !import.meta.env?.DEV && inApp() ? 'https://fracton.me' : '';
// What was opened before stays available without a connection.
const OFFLINE_COPY = 'fracton-sample-statistics';
const FRESH_FOR = 10 * 60_000;

const requestFile = async (name) => {
	const url = `${server()}/api/live-samples/statistics?file=${name}`;
	const copies = Promise.resolve(globalThis.caches?.open(OFFLINE_COPY)).catch(() => null), saved = copies.then((store) => store?.match(url)).catch(() => null);
	const stop = new AbortController();
	let timer = setTimeout(() => stop.abort(), 30_000);
	// With a copy at hand, a connection that hardly works isn't worth waiting for.
	void saved.then((copy) => { if (copy && timer) { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 6_000); } });
	try {
		const response = await fetch(url, { signal: stop.signal });
		if (response.status === 404) return null;
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const copy = response.clone(), file = await response.json();
		if (file.format !== STATISTICS_FORMAT) throw new Error('these statistics need another version of Fracton');
		void copies.then((store) => store?.put(url, copy)).catch(() => {});
		return file;
	} catch (error) {
		const file = await (await saved)?.json().catch(() => null);
		if (file?.format === STATISTICS_FORMAT) return file;
		throw stop.signal.aborted ? new Error('the server takes too long to answer') : error;
	} finally { clearTimeout(timer); timer = 0; }
};

const loaded = new Map();
export const loadStatisticsFile = (name) => {
	const known = loaded.get(name);
	if (known && Date.now() - known.at < FRESH_FOR) return known.file;
	const file = requestFile(name), entry = { at: Date.now(), file };
	loaded.set(name, entry);
	file.catch(() => { if (loaded.get(name) === entry) loaded.delete(name); });
	return file;
};

let indexPromise;
/** The list of substances to choose from; part of the app. */
export const loadSubstanceIndex = () => indexPromise ||= fetch(`${import.meta.env.BASE_URL}substance-search.json`).then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); }).catch((error) => { indexPromise = null; throw error; });

let last = null;
/** Everything one choice needs: its files, and what they hold ready for the calculations. */
export const loadStatistics = async ({ substance: written = '', ...rest }) => {
	const choice = { ...rest, substance: sampleStatisticsSubstanceKey(written) };
	const first = loadStatisticsFile('overview');
	// All laboratories together: the overview knows which ones have results. Everything else loads at the same time.
	const counts = !choice.substance && choice.location === AGGREGATE_LOCATION_VALUES.labs ? (await first)?.sources.counts : null;
	const [overview, ...files] = await Promise.all([first, ...statisticsFilesFor(choice, counts).map(loadStatisticsFile)]);
	if (!overview) throw new Error('HTTP 404');
	if (last && last.overview === overview && last.substance === choice.substance && last.files.length === files.length && last.files.every((file, i) => file === files[i])) return last;
	let context = openStatistics(overview, files);
	if (choice.substance && !files[0]) {
		// Another name for it, such as "molly" in a link, or a substance without results.
		const index = await loadSubstanceIndex(), resolver = createSubstanceResolver(index), substance = resolver.key(written);
		if (substance !== choice.substance) return loadStatistics({ ...choice, substance });
		context = { ...context, index, resolver };
	}
	return last = { overview, files, context, substance: choice.substance };
};
