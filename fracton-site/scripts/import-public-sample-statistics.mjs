import { parseDocument } from 'htmlparser2';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { commitImportedSource } from './live-sample-storage.mjs';
import { normalizeSampleEvidence } from '../src/lib/sample-statistics.mjs';

const walk = (node, predicate) => [ ...(predicate(node) ? [node] : []), ...(node.children || []).flatMap((child) => walk(child, predicate)) ];
const cls = (node, name) => (node.attribs?.class || '').split(/\s+/).includes(name);
const content = (node) => node?.type === 'text' ? node.data : (node?.children || []).map(content).join(node?.name === 'br' ? ' ' : '');
const text = (node) => content(node).replace(/\s+/g, ' ').trim();
const has = (node, name) => walk(node, (n) => cls(n, name))[0];
const cells = (node) => (node.children || []).filter((n) => n.name === 'td');
const isoDate = (value) => { const m = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[1]}-${m[2]}` : ''; };
const labels = (values) => values.map((s) => s.trim()).filter((s) => s && !/^(?:unknown|uncertain.*|microcrystalline cellulose|cellulose|sugar|lactose|mannitol|sorbitol|inositol|starch|dimethyl sulfone|msm|silica|water|inert|inactive|not detected)$/i.test(s));
const unknown = (v) => /^unknown(?:, unknown)?$/i.test(v) ? '' : v;

export const parseGydtStatistics = (html, url) => {
	const doc = parseDocument(html);
	const table = walk(doc, (n) => n.attribs?.id === 'custom-table')[0];
	if (!table) throw new Error('GYDT result table missing; refusing to import changed markup.');
	return walk(table, (n) => n.name === 'tr' && cells(n).some((c) => cls(c, 'soldas'))).map((row) => {
		const description = text(has(row, 'description'));
		const date = isoDate(text(has(row, 'date')));
		const code = description.match(/Code:\s*(.*)$/)?.[1] || '';
		const result = has(row, 'result');
		const detected = labels(walk(result, (n) => n.name === 'tr').map((r) => text(cells(r)[0])));
		const soldAs = text(has(row, 'soldas')).replace(/^Sold as:\s*/i, '');
		const physicalDescription = description.match(/Description:\s*(.*?)(?=Code:|$)/)?.[1]?.trim() || '';
		const imageIdentity = walk(has(row, 'image') || {}, (n) => n.name === 'img')[0]?.attribs?.src || '';
		if (!date) throw new Error(`GYDT row missing a date: ${text(has(row, 'date'))}`);
		if (!code && !imageIdentity) return null; // no defensible identity: never invent a sample
		// The publisher's code can be reused; date + code + source image identity
		// distinguish submissions. Images are never imported or displayed here.
		const identity = createHash('sha256').update([date, code, imageIdentity].join('|')).digest('hex');
		const record = { id: `gydt:${identity}`, sourceId: 'gydt', sourceRecordId: identity, sourceLabel: 'Get Your Drugs Tested', sourceUrl: url,
			statisticsOnly: true, kind: 'sample', title: code, date, location: unknown(text(has(row, 'location'))),
			physicalDescription, form: physicalDescription.match(/\b(powder|tablet|crystal|chunk|liquid|capsule|blotter|rock)\b/i)?.[1]?.toLowerCase() || '',
			analysisMethod: 'FTIR + test strips', claimedSubstances: labels([unknown(soldAs)]), detectedSubstances: [...new Set(detected)],
			claimedText: soldAs, detectedText: detected.join('; '), testStrips: [...text(has(row, 'fentstrip')).matchAll(/(Fentanyl|Benzodiazepine|LSD):\s*(Positive|Negative|Inconclusive)/gi)].map((m) => ({ substance: m[1], result: m[2].toLowerCase() })),
		};
		record.statisticsEvidence = normalizeSampleEvidence(record);
		if (/uncertain|unknown|inconclusive/i.test(text(result)) || record.testStrips.some((strip) => strip.result !== 'negative')) record.statisticsEvidence.detectionKnown = false;
		// Class-level strip positives remain separately preserved; do not invent an
		// exact fentanyl analogue or call a negative strip an absence guarantee.
		return record;
	}).filter(Boolean);
};

export const parseDrugsDataStatistics = (html) => {
	const doc = parseDocument(html);
	const rows = walk(doc, (n) => cls(n, 'sample-row'));
	if (!rows.length) throw new Error('DrugsData result rows missing; refusing changed/blocked markup.');
	return rows.flatMap((row) => {
		const td = cells(row), source = td.at(-1);
		const sourceLink = walk(source || {}, (n) => n.name === 'a' && /about_data_sources/.test(n.attribs?.href || ''))[0];
		if (!/^(?:DrugsData(?:\.org)?|EcstasyData(?:\.org)?)(?:\s*\(.*\))?$/i.test(text(sourceLink))) return []; // first-party only; no syndication
		const id = row.attribs.id?.match(/^sample(\d+)$/)?.[1];
		if (!id) throw new Error('DrugsData source ID missing.');
		const names = walk(has(row, 'Substance') || {}, (n) => n.name === 'li').map(text);
		const detected = labels(names);
		const soldAs = text(has(row, 'sold-as')).replace(/^Sold as:\s*/i, '');
		const dateCell = has(row, 'td-datepub');
		const dateText = text(has(row, 'table-tested-date')).replace(/^\(Tested:\s*|\)$/g, '') || text(dateCell).split('(')[0].trim();
		const stamp = Date.parse(dateText);
		const date = Number.isFinite(stamp) ? new Date(stamp).toISOString().slice(0, 10) : '';
		const title = text(has(row, 'sample-name')).replace(/Sold as:.*$/, '').trim();
		return [{ id: `drugsdata:${id}`, sourceId: 'drugsdata', sourceRecordId: id, sourceLabel: 'DrugsData', sourceUrl: `https://www.drugsdata.org/view.php?id=${id}`, statisticsOnly: true, title, kind: 'sample', date,
			location: text(td.at(-2)), claimedText: soldAs, claimedSubstances: labels([unknown(soldAs)]), detectedText: detected.join('; '), detectedSubstances: detected, analysisMethod: 'GC/MS',
			// Amounts on this archive are generally relative ratios, never purity.
		}];
	});
};

const request = async (url) => {
	const response = await fetch(url, { signal: AbortSignal.timeout(45_000), headers: { 'User-Agent': 'Fracton drug-checking statistics importer (source attribution preserved)', Accept: 'text/html' } });
	if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
	return response.text();
};

export const importPublicStatistics = async (sourceId, { maxPages = Infinity } = {}) => {
	if (!['gydt', 'drugsdata'].includes(sourceId)) throw new Error('Unknown public statistics source');
	const base = sourceId === 'gydt' ? 'https://getyourdrugstested.com/test-results-archive/' : 'https://www.drugsdata.org/results.php?source=1&max=500';
	const first = await request(base);
	const count = sourceId === 'gydt' ? Number(first.match(/Page 1 of\s*([\d,]+)/)?.[1]?.replace(/,/g, '')) : Number(first.match(/gTotalEntriesFound = (\d+)/)?.[1]);
	if (!count) throw new Error('Source pagination total unavailable');
	const pages = Math.min(maxPages, sourceId === 'gydt' ? count : Math.ceil(count / 500));
	let cursor = 1, completed = 0;
	const records = [], failures = [];
	console.log(`${sourceId}: inspecting ${pages} public archive pages; no images downloaded.`);
	const worker = async () => {
		while (cursor <= pages) {
			const page = cursor++;
			const url = sourceId === 'gydt' ? page === 1 ? base : `${base}page/${page}/` : `${base}&start=${(page - 1) * 500}`;
			try {
				const html = page === 1 ? first : await request(url);
				records.push(...(sourceId === 'gydt' ? parseGydtStatistics(html, url) : parseDrugsDataStatistics(html)));
			} catch (error) { failures.push({ sourceKey: url, message: String(error.message) }); if (failures.length <= 3) console.error(error.message); }
			completed++;
			if (completed % 25 === 0 || completed === pages) console.log(`${sourceId}: ${completed}/${pages} pages; ${records.length} original records; ${failures.length} failed pages`);
			await new Promise((resolve) => setTimeout(resolve, 500));
		}
	};
	await Promise.all([worker(), worker(), worker()]);
	if (!records.length) throw new Error('No original records could be imported');
	const result = await commitImportedSource({ sourceId, records, failures, options: { mode: pages === (sourceId === 'gydt' ? count : Math.ceil(count / 500)) ? 'full' : 'partial', statisticsOnly: true } });
	console.log(JSON.stringify({ sourceId, pages, discovered: records.length, new: result.newCount, updated: result.updatedCount, failures: result.failures.length }));
	return result;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try { await importPublicStatistics(process.argv[2], { maxPages: Number(process.argv[3]) || Infinity }); }
	catch (error) { console.error(error.message); process.exitCode = 1; }
}
