/**
 * The experience timeline graph (ECharts), shared by the experience page,
 * the "Active now" card in graph style and the Journal appearance previews,
 * so every place draws exactly the same chart.
 *
 * Each dose is scaled against the midpoint of PsychonautWiki's common range
 * for its route; doses of one substance are added into one curve, so a redose
 * shows as a boost and a longer peak.
 */
// @ts-nocheck -- moved verbatim from the experience page's inline script.
import { escapeHtml } from '../client/html';
import { routeLabel as roaLabel } from './presentation';
import { combinedPhaseInfoAt, combinedPhaseTimeline, fillUnknownDoses, generateCurveData, interpolateY, isDoseUnknown, relativeDose, sumDoseCurves } from './experience-graph';
import { getEntryKeypoints } from './timing';
import { effectCatalog } from '../effect-catalog';

export const isLiveLoggable = (entry) => {
	if (!entry.liveLogEnabled) return false;
	const ingested = new Date(entry.time).getTime();
	if (Number.isNaN(ingested)) return false;
	if (entry.liveLog && entry.liveLog.baseline) return false;
	return true;
};

const normalizeEffectKey = effectCatalog.normalizeKey;

export const findPsychonautWikiEntry = (entry, index) => {
	const entries = index?.entries && typeof index.entries === 'object' ? index.entries : {};
	const hrefSlug = String(entry?.substanceHref || '').match(/\/substances\/([^/]+)/)?.[1] || '';
	const keys = [entry?.substanceSlug, entry?.pwSlug, entry?.substance, hrefSlug]
		.map(normalizeEffectKey)
		.filter(Boolean);
	for (const key of keys) {
		if (entries[key]) return entries[key];
	}
	return Object.values(entries).find((candidate) => {
		if (!candidate || typeof candidate !== 'object') return false;
		return [candidate.siteSlug, candidate.pwSlug, candidate.title, ...(Array.isArray(candidate.commonNames) ? candidate.commonNames : [])]
			.map(normalizeEffectKey)
			.some((key) => keys.includes(key));
	}) || null;
};

export const findPsychonautWikiRoute = (entry, index) => {
	if (!entry?.roa || !index?.entries) return null;
	const pwEntry = findPsychonautWikiEntry(entry, index);
	const roas = Array.isArray(pwEntry?.roas) ? pwEntry.roas : [];
	const normalizeRoute = (value) => {
		const name = String(value || '').trim().toLowerCase();
		return ({ iv: 'intravenous', im: 'intramuscular' })[name] || name;
	};
	const wanted = normalizeRoute(entry.roa);
	const wantedLabel = String(roaLabel(entry.roa) || '').toLowerCase();
	return roas.find((roa) => {
		const name = normalizeRoute(roa?.name);
		const label = String(roaLabel(roa?.name) || '').toLowerCase();
		return name === wanted || label === wantedLabel;
	}) || null;
};

/* One record per dose. routeFor gives the dose's PW route (range and fallback timing), colorFor its colour. */
export const prepareChartDoses = (entries, { routeFor, colorFor, substanceKeyFor }) => fillUnknownDoses((entries || [])
	.map((entry) => {
		if (entry?.time == null || String(entry.time).trim() === '') return null;
		const t0 = new Date(entry?.time).getTime();
		if (!Number.isFinite(t0)) return null;
		const route = routeFor(entry);
		const q = relativeDose(entry, route?.dose);
		let kp = null;
		try {
			kp = getEntryKeypoints(entry, { fallbackTiming: route?.duration || {}, requireCurve: true, fillMissingPhases: true });
		} catch { kp = null; }
		const key = substanceKeyFor(entry);
		return { entry, key, t0, color: colorFor(key), kp, q, curve: kp && q != null ? generateCurveData(kp, q) : [] };
	})
	.filter(Boolean));

const fmtElapsed = (ms) => {
	const totalMin = Math.max(0, Math.floor(ms / 60000));
	const h = Math.floor(totalMin / 60);
	const m = totalMin % 60;
	if (h === 0) return `${m}m`;
	return `${h}h ${String(m).padStart(2, '0')}m`;
};

const fmtEta = (ms) => {
	const m = Math.max(0, Math.ceil(ms / 60000));
	if (m < 60) return `${m}m`;
	const h = Math.floor(m / 60);
	const mm = m % 60;
	return mm === 0 ? `${h}h` : `${h}h ${mm}m`;
};

const getNextPhaseInfo = (kp, t) => {
	const { t0, t1, t2, t3, t4 } = kp;
	if (t < t0) return null;
	if (t4 != null && t >= t4) return null;
	if (t1 != null && t < t1) return { phase: 'Onset', nextLabel: 'Come up', eta: t1 - t };
	if (t2 != null && t < t2) return { phase: 'Come up', nextLabel: 'Peak', eta: t2 - t };
	if (t3 != null && t < t3) return { phase: 'Peak', nextLabel: 'Offset', eta: t3 - t };
	if (t4 != null && t < t4) return { phase: 'Offset', nextLabel: 'Baseline', eta: t4 - t };
	if (t3 != null && t >= t3) return { phase: 'Offset', nextLabel: null, eta: null };
	if (t2 != null && t >= t2) return { phase: 'Peak', nextLabel: null, eta: null };
	if (t1 != null && t >= t1) return { phase: 'Come up', nextLabel: null, eta: null };
	return { phase: 'Onset', nextLabel: null, eta: null };
};

/** How many x-axis intervals fit the chart width without labels touching. */
const xAxisSplitNumber = (width?: number): number => {
	if (!width || !Number.isFinite(width) || width <= 0) return 5;
	return Math.max(2, Math.min(8, Math.floor(width / 64)));
};

export const buildExperienceChartOption = (entryData: any[], options: { getChart?: () => any } = {}): any => {
	const graphChart = options.getChart?.() ?? null;
	const resolveCss = (name, fallback) => {
		try {
			const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
			return v || fallback;
		} catch { return fallback; }
	};
	const isDark = (() => {
		const root = document.documentElement;
		const mode = String(root.getAttribute('data-theme') || '').toLowerCase();
		if (mode === 'dark') return true;
		if (mode === 'light') return false;
		return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
	})();
	const theme = {
		axisLine: resolveCss('--fracton-border', isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.24)'),
		axisLabel: resolveCss('--fracton-text-muted', isDark ? 'rgba(255,255,255,0.55)' : 'rgba(15,23,42,0.66)'),
		splitLine: resolveCss('--fracton-surface-muted', isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.10)'),
		tooltipBg: resolveCss('--fracton-surface-nav', resolveCss('--fracton-bg', isDark ? '#121620' : '#ffffff')),
		tooltipBorder: resolveCss('--fracton-border', isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.16)'),
		tooltipText: resolveCss('--fracton-text', isDark ? '#d1d5db' : '#111827'),
		tooltipTitle: resolveCss('--fracton-text-accent', resolveCss('--fracton-text', isDark ? '#f3f4f6' : '#0f172a')),
		axisPointer: resolveCss('--fracton-text-subtle', isDark ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.22)'),
		nowLabel: resolveCss('--fracton-text-accent', resolveCss('--fracton-text', isDark ? 'rgba(255,255,255,0.8)' : 'rgba(15,23,42,0.74)')),
		nowLine: resolveCss('--fracton-text-subtle', isDark ? 'rgba(255,255,255,0.45)' : 'rgba(15,23,42,0.38)'),
	};

	const now = Date.now();
	const curveTimes = entryData.flatMap((dose) => dose.curve.length ? [dose.curve[0][0], dose.curve[dose.curve.length - 1][0]] : []);
	const chartStart = Math.min(...curveTimes);
	const nowShare = (now - chartStart) / ((Math.max(...curveTimes) - chartStart) || 1);
	// Centred on its dot, the time label would be cut off at the first and last minutes.
	const nowLabelSide = nowShare < 0.08 ? { align: 'left', nudge: -6 } : nowShare > 0.92 ? { align: 'right', nudge: 6 } : { align: 'center', nudge: 0 };
	const substances = new Map();
	for (const dose of entryData) {
		if (!substances.has(dose.key)) {
			substances.set(dose.key, { key: dose.key, name: dose.entry.substance, color: dose.color, entries: [] });
		}
		substances.get(dose.key).entries.push(dose);
	}
	const substanceData = [...substances.values()].map((substance) => {
		substance.entries.sort((a, b) => a.t0 - b.t0);
		const contributions = substance.entries.filter((dose) => dose.curve.length && dose.q > 0);
		const data = sumDoseCurves(contributions.map((dose) => dose.curve), substance.entries.map((dose) => dose.t0));
		const phaseTimeline = combinedPhaseTimeline(data, contributions.map((dose) => dose.kp));
		const liveEntries = contributions.filter((dose) => isLiveLoggable(dose.entry)
			&& now >= dose.t0 && now <= dose.curve[dose.curve.length - 1][0]);
		return {
			...substance,
			data,
			phaseTimeline,
			hasCurve: contributions.length > 0,
			liveEntry: liveEntries.length ? substance.entries[0] : null,
		};
	});
	const formatRelativeDose = (value) => value.toLocaleString(undefined, { maximumSignificantDigits: 3 }) + '×';
	const pad = (n) => String(n).padStart(2, '0');
	const fmtTime = (ms) => {
		const d = new Date(ms);
		return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
	};
	const formatTooltipAtTime = (time) => {
		if (!Number.isFinite(time)) return '';
		let html = `<div style="margin-bottom:4px;font-weight:600;color:${theme.tooltipTitle}">${fmtTime(time)}</div>`;
		for (const substance of substanceData) {
			const activeDoses = substance.entries.filter((dose) => {
				const end = dose.kp?.t4;
				return (end != null && time >= dose.t0 && time <= end) || Math.abs(time - dose.t0) < 60000;
			});
			if (!activeDoses.length) continue;
			const hasScaledDose = activeDoses.some((dose) => dose.curve.length);
			const incomplete = activeDoses.some((dose) => !dose.curve.length);
			// An unknown dose is drawn as a common one: say so next to the number.
			const unknown = activeDoses.filter((dose) => isDoseUnknown(dose.entry)).length;
			const note = unknown
				? (unknown === activeDoses.length ? ' (dose unknown)' : ' (one or more doses unknown)')
				: incomplete ? ' (known doses)' : '';
			const total = hasScaledDose
				? formatRelativeDose(interpolateY(substance.data, time)) + note
				: 'Not scaled';
			const phase = combinedPhaseInfoAt(substance.phaseTimeline, time)?.phase;
			const swatch = `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${substance.color};margin-right:6px;vertical-align:middle;"></span>`;
			html += `<div style="margin-top:6px;font-weight:600">${swatch}${escapeHtml(substance.name)}: ${total}${phase ? ` · ${phase}` : ''}</div>`;
		}
		return html;
	};
	if (graphChart) graphChart.__dosingHoldTooltipContent = formatTooltipAtTime;

	// Every vertex comes from the sum, so the maximum covers overlaps, not just single peaks.
	const highestCombined = substanceData.reduce((highest, substance) =>
		substance.data.reduce((peak, [, value]) => Math.max(peak, value), highest), 0);
	const yAxisMax = Math.max(1, highestCombined) * 1.25;
	const estimatedChartHeight = window.matchMedia?.('(min-width: 50rem)').matches ? 300 : 260;
	const estimatedPlotHeight = Math.max(160, estimatedChartHeight - 12 - 28);
	const labelOverlapY = (30 / estimatedPlotHeight) * yAxisMax;
	const liveLabelOffsets = new Map();
	const liveCandidates = substanceData.filter((substance) => substance.liveEntry)
		.map((substance) => ({ key: substance.key, y: interpolateY(substance.data, now) }))
		.sort((a, b) => a.y - b.y);
	let previousLabelY = -Infinity;
	let stackIndex = 0;
	let maxLiveLabelOffset = 0;
	for (const candidate of liveCandidates) {
		stackIndex = candidate.y - previousLabelY <= labelOverlapY ? stackIndex + 1 : 0;
		const offset = stackIndex * 24;
		liveLabelOffsets.set(candidate.key, offset);
		maxLiveLabelOffset = Math.max(maxLiveLabelOffset, offset);
		previousLabelY = candidate.y;
	}

	const series = [];
	for (const substance of substanceData) {
		const { data, color, key, name, liveEntry, hasCurve } = substance;
		const phaseTimes = new Set(substance.phaseTimeline.slice(1)
			.filter((change) => change.phase)
			.map((change) => change.time));
		const markerCounts = new Map();
		const doseMarkers = substance.entries.map((dose) => {
			const sameTimeIndex = markerCounts.get(dose.t0) || 0;
			markerCounts.set(dose.t0, sameTimeIndex + 1);
			return {
				name: `${name} · ${isDoseUnknown(dose.entry) ? 'Dose unknown' : `${dose.entry.dose} ${dose.entry.unit || ''}`} · ${roaLabel(dose.entry.roa)} · ${fmtTime(dose.t0)}`,
				coord: [dose.t0, interpolateY(data, dose.t0)],
				symbol: 'circle',
				symbolSize: 9,
				symbolOffset: [sameTimeIndex * 10, 0],
				// Hollow: the height isn't based on a recorded amount.
				itemStyle: { color: dose.curve.length && !isDoseUnknown(dose.entry) ? color : theme.tooltipBg, borderColor: color, borderWidth: 2 },
				label: { show: false },
			};
		});
		const baseSeries = {
			id: `substance-${key}`,
			type: 'line',
			name,
			smooth: 0,
			symbol: 'none',
			emphasis: { disabled: true },
			lineStyle: { color, width: 2.5, opacity: hasCurve ? 1 : 0 },
			areaStyle: { color, opacity: hasCurve ? 0.15 : 0 },
			markLine: phaseTimes.size ? {
				symbol: 'none',
				label: { show: false },
				silent: true,
				data: [...phaseTimes].map((time) => ({
					xAxis: time,
					lineStyle: { color, opacity: 0.25, type: 'dotted', width: 1 },
				})),
			} : undefined,
			markPoint: { data: doseMarkers },
			data,
		};
		if (!liveEntry) {
			series.push(baseSeries);
			continue;
		}

		const yNow = interpolateY(data, now);
		const labelOffset = liveLabelOffsets.get(key) || 0;
		const past = data.filter(([time]) => time < now).concat([[now, yNow]]);
		const future = [[now, yNow]].concat(data.filter(([time]) => time > now));
		series.push({
			...baseSeries,
			markPoint: {
				data: [...doseMarkers, {
					coord: [now, yNow],
					symbol: 'circle',
					symbolSize: 11,
					itemStyle: { color, borderColor: theme.tooltipBg, borderWidth: 2 },
					label: {
						show: true,
						formatter: fmtElapsed(now - liveEntry.t0),
						position: 'top',
						distance: 10,
						align: nowLabelSide.align,
						offset: [nowLabelSide.nudge, -labelOffset],
						backgroundColor: color,
						color: '#fff',
						padding: [4, 8],
						borderRadius: 999,
						fontSize: 10,
						fontWeight: 700,
					},
				}],
			},
			data: past,
		});
		series.push({
			...baseSeries,
			id: `substance-${key}-future`,
			silent: true,
			lineStyle: { color, width: 2.5, opacity: 0.35 },
			areaStyle: { color, opacity: 0.05 },
			markLine: undefined,
			markPoint: undefined,
			data: future,
		});
	}

	return {
		backgroundColor: 'transparent',
		animation: true,
		animationDuration: 350,
		animationEasing: 'cubicInOut',
		grid: {
			left: 10,
			right: 10,
			top: 12 + maxLiveLabelOffset,
			bottom: 28,
			containLabel: false,
		},
		tooltip: {
			trigger: 'none',
			triggerOn: 'none',
			confine: true,
			position: (point, _params, _element, _rect, size) => {
				const inset = 16;
				const gap = 20;
				const [viewWidth, viewHeight] = size.viewSize;
				const [width, height] = size.contentSize;
				const x = point[0] + gap + width <= viewWidth - inset
					? point[0] + gap : point[0] - width - gap;
				const y = point[1] + gap + height <= viewHeight - inset
					? point[1] + gap : point[1] - height - gap;
				return [
					Math.max(inset, Math.min(x, viewWidth - width - inset)),
					Math.max(inset, Math.min(y, viewHeight - height - inset)),
				];
			},
			backgroundColor: theme.tooltipBg,
			borderColor: theme.tooltipBorder,
			borderWidth: 1,
			textStyle: { color: theme.tooltipText, fontSize: 12, fontFamily: 'inherit' },
			axisPointer: { snap: false, lineStyle: { color: theme.axisPointer } },
			extraCssText: `border-radius:12px; box-sizing:border-box; max-width:calc(100% - 32px); white-space:normal; overflow-wrap:anywhere; box-shadow:0 10px 24px ${isDark ? 'rgba(0,0,0,.42)' : 'rgba(0,0,0,.14)'};`,
			formatter: (params) => {
				if (!params || !params.length) return '';
				const firstPoint = params.find((p) => Array.isArray(p?.data) && p.data.length >= 2);
				if (!firstPoint) return '';
				const activeChart = graphChart;
				const heldTime = activeChart?.__dosingHoldAxisValue;
				const t = Number.isFinite(heldTime) ? heldTime : Number(firstPoint.data[0]);
				return formatTooltipAtTime(t);
			},
		},
		xAxis: {
			type: 'time',
			axisPointer: {
				show: true,
				snap: false,
				triggerTooltip: false,
				label: { show: false },
				lineStyle: { color: theme.axisPointer },
			},
			axisLine: { lineStyle: { color: theme.axisLine } },
			// Fewer ticks on narrow charts: one label per ~64px.
			splitNumber: xAxisSplitNumber(options.getChart?.()?.getWidth?.()),
			axisLabel: {
				color: theme.axisLabel,
				fontSize: 10,
				hideOverlap: true,
				// The outer labels sit on the edge of the chart: turn them inwards instead of cutting them in half.
				alignMinLabel: 'left',
				alignMaxLabel: 'right',
				formatter: (v) => fmtTime(v),
			},
			splitLine: { show: true, lineStyle: { color: theme.splitLine } },
		},
		yAxis: {
			type: 'value',
			show: false,
			min: 0,
			max: yAxisMax,
			splitNumber: 4,
			axisLine: { show: false },
			axisTick: { show: false },
			axisLabel: { show: false },
			splitLine: { show: false },
		},
		dataZoom: [{ type: 'inside' }],
		series,
	};
};

let echartsPromise = null;
export const loadChartLibrary = () => {
	echartsPromise = echartsPromise || import('../client/echarts').then((module) => module.echarts);
	return echartsPromise;
};

/** Draw (or redraw) the chart into an element. Returns the chart instance. */
export const renderExperienceChart = async (element, entryData, existing = null) => {
	const echarts = await loadChartLibrary();
	let chart = existing && !existing.isDisposed?.() && existing.getDom?.() === element ? existing : null;
	if (existing && existing !== chart && !existing.isDisposed?.()) existing.dispose();
	chart = chart || echarts.init(element, null, { renderer: 'canvas' });
	chart.setOption(buildExperienceChartOption(entryData, { getChart: () => chart }), { notMerge: true });
	window.dosingBindHoldTooltip?.(chart);
	requestAnimationFrame(() => {
		if (chart.isDisposed?.()) return;
		chart.resize();
		// The first option may have been built before the element had its width.
		chart.setOption({ xAxis: { splitNumber: xAxisSplitNumber(chart.getWidth()) } });
	});
	return chart;
};

export const experienceChart = { buildOption: buildExperienceChartOption, render: renderExperienceChart, prepareDoses: prepareChartDoses, findRoute: findPsychonautWikiRoute, findEntry: findPsychonautWikiEntry, isLiveLoggable };
