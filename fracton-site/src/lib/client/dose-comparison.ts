import { calculateDoseDisagreement, doseRouteKeys } from '../dose-disagreement.mjs';
import { alignDoseScales, buildDoseScale, convertDoseScale } from '../dose-scale.mjs';
import { SOURCE_INFO, SOURCE_INFO_DIALOG_ID } from '../source-badges';
import { doseRangeChartHtml, doseUnitLabel, type DoseRangeChartRow } from './dose-range-chart';
import { escapeHtml } from './html';

/** The Dose card's bars: every source for one route, on one shared scale. */
export interface DoseRoute {
	route: string;
	routeId?: string;
	unit?: string;
	notes?: string;
	formulation?: string;
	boundaries?: Record<string, number>;
	rows: DoseRangeChartRow[];
}
export interface DoseSource { source: string; routes: DoseRoute[] }
export interface DoseRouteGroup {
	key: string;
	label: string;
	entries: Array<{ source: string; route: DoseRoute }>;
	/** Sources that list doses for this substance, but not for this route. */
	missing: string[];
}

const sourceLabel = (source: string) => (Object.hasOwn(SOURCE_INFO, source) ? SOURCE_INFO[source as keyof typeof SOURCE_INFO].label : source);
const listing = new Intl.ListFormat('en', { type: 'conjunction' });

/** One group per route: routes with your own values first, then those most sources cover. */
export const groupDoseRoutes = (sources: DoseSource[]): DoseRouteGroup[] => {
	const groups: Array<DoseRouteGroup & { keys: Set<string> }> = [];
	for (const { source, routes } of sources) {
		for (const route of routes) {
			const keys: string[] = doseRouteKeys(route);
			let group = groups.find((item) => keys.some((key) => item.keys.has(key)));
			if (!group) {
				const label = String(route.route || route.routeId || `Route ${groups.length + 1}`).split(' · ')[0];
				group = { key: keys[0] || String(groups.length), label, entries: [], missing: [], keys: new Set() };
				groups.push(group);
			}
			for (const key of keys) group.keys.add(key);
			group.entries.push({ source, route });
		}
	}
	const coverage = ({ entries }: DoseRouteGroup) => {
		const covering = new Set(entries.map(({ source }) => source));
		return covering.size + (covering.has('custom') ? sources.length : 0);
	};
	return groups.sort((left, right) => coverage(right) - coverage(left)).map(({ key, label, entries }) => ({
		key,
		label,
		entries,
		missing: sources.map(({ source }) => source).filter((source) => !entries.some((entry) => entry.source === source)),
	}));
};

/** The two sources that differ most for this route, or null when nothing can be compared. */
export const doseGroupDisagreement = (sources: DoseSource[], group: DoseRouteGroup | undefined) => {
	if (!group) return null;
	const bySource = Object.fromEntries(sources.map(({ source, routes }) => [source, routes]));
	const largest = group.entries
		.map(({ source, route }) => calculateDoseDisagreement(bySource, source, route))
		.filter((result) => result !== null)
		.sort((left, right) => right.percentage - left.percentage || right.differingLevels.length - left.differingLevels.length)[0];
	if (!largest) return null;
	const percentage = Math.round(largest.percentage);
	const pair = `${sourceLabel(largest.selectedSource)} and ${sourceLabel(largest.comparisonSource)}`;
	const levels = `${largest.doseLevelCount} shared dose ${largest.doseLevelCount === 1 ? 'level' : 'levels'}`;
	const differing = listing.format(largest.differingLevels.map((level) => level.charAt(0).toUpperCase() + level.slice(1)));
	const method = 'Compatible units are converted first. Only dose levels that both sources list are compared';
	if (!largest.differingLevels.length) {
		return { label: 'Sources agree', explanation: `For ${group.label}, the sources list the same numbers for every dose level they share. ${method}.` };
	}
	if (!percentage) {
		return { label: 'Sources differ slightly', explanation: `For ${group.label}, ${pair} mostly match across ${levels}, but give different numbers for ${differing}. ${method}. See Exact ranges for each source’s own numbers.` };
	}
	return {
		label: `Sources differ ~${percentage}%`,
		explanation: `For ${group.label}, ${pair} are the furthest apart: about ${percentage}%, across ${levels}. They give different numbers for ${differing}. ${method}, and a range counts as the median of its ends. Each level uses |a - b| / min(a, b), then Fracton takes the median of those levels, so one level can differ more than this.`,
	};

};

/** The source's badge. Its "?" also holds the source's own note about these doses. */
const badgeHtml = (source: string, route: DoseRoute, routeLabel: string) => {
	const key = escapeHtml(source);
	const label = escapeHtml(sourceLabel(source));
	const note = [route.notes, route.formulation && `Formulation: ${route.formulation}`].filter(Boolean).join('\n\n');
	const noteAttributes = note ? ` data-source-info-note="${escapeHtml(note)}" data-source-info-note-title="${escapeHtml(`${routeLabel} doses`)}"` : '';
	return `<button type="button" class="source-badge source-badge--button source-badge--${key} source-badge--compact" data-source-badge="${key}" data-source-info="${key}"${noteAttributes} data-info-dialog-open="${SOURCE_INFO_DIALOG_ID}" aria-haspopup="dialog" aria-expanded="false" aria-label="${label}: about this source">${label}</button>`;
};

const withoutUnit = (value: string, unit = '') => {
	const text = String(value || '').trim();
	return unit && text.toLowerCase().endsWith(unit.toLowerCase()) ? text.slice(0, -unit.length).trim() : text;
};

/** Every source's own numbers, including limits ("< 20") and overlaps a bar can't show. */
const exactRangesHtml = (group: DoseRouteGroup, open: boolean) => {
	const tiers = ['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous']
		.map((tier) => ({ tier, cells: group.entries.map(({ route }) => route.rows.find((row) => row.tier === tier)) }))
		.filter(({ cells }) => cells.some(Boolean));
	const heads = group.entries.map(({ source, route }) => `<th scope="col">${escapeHtml(sourceLabel(source))}<small>${escapeHtml(doseUnitLabel(route.unit))}</small></th>`).join('');
	const body = tiers.map(({ tier, cells }) => `<tr><th scope="row">${escapeHtml(cells.find(Boolean)?.label || tier)}</th>${cells.map((row, index) => `<td>${row ? escapeHtml(withoutUnit(row.value, group.entries[index].route.unit)) : '<span aria-label="Not listed">–</span>'}</td>`).join('')}</tr>`).join('');
	return `<details class="dose-comparison__exact" data-dose-exact${open ? ' open' : ''}>
		<summary>Exact ranges<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>
		<table><thead><tr><td></td>${heads}</tr></thead><tbody>${body}</tbody></table>
	</details>`;
};

export const doseComparisonHtml = (group: DoseRouteGroup | undefined, { exactOpen = false } = {}): string => {
	if (!group) return '<p class="dosing-empty">None of the sources you use lists doses for this substance.</p>';
	const own = group.entries.map(({ route }) => buildDoseScale(route.rows, route.unit || ''));
	// Show every source in the first one's unit when it converts (g next to mg); otherwise it keeps its own.
	const base = group.entries[own.findIndex(Boolean)]?.route.unit || '';
	const converted = own.map((scale, index) => {
		const unit = group.entries[index].route.unit || '';
		return !scale || unit === base ? scale : convertDoseScale(scale, unit, base);
	});
	const comparable = converted.flatMap((scale) => (scale ? [scale] : []));
	const aligned = comparable.length > 1 ? alignDoseScales(comparable) : comparable;
	let next = 0;
	const bars = group.entries.map(({ source, route }, index) => {
		const scale = converted[index] ? aligned[next++] : own[index];
		const profile = String(route.route || '').split(' · ')[1] || '';
		return `<section class="dose-comparison__source">
			<div class="dose-comparison__head">${badgeHtml(source, route, group.label)}${profile ? `<span class="dose-comparison__profile">${escapeHtml(profile)}</span>` : ''}</div>
			${doseRangeChartHtml({ rows: route.rows, unit: converted[index] ? base : route.unit, scale })}
		</section>`;
	}).join('');
	const missing = group.missing.length
		? `<p class="dose-comparison__missing">${escapeHtml(listing.format(group.missing.map(sourceLabel)))} ${group.missing.length > 1 ? 'list' : 'lists'} no doses for this route.</p>` : '';
	return `<div class="dose-comparison">${bars}${missing}${exactRangesHtml(group, exactOpen)}</div>`;
};
