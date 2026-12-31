// The line and bar chart of the Stats pages: the four behind the Stats tab and the one of a pill.
import { periodLabel, number } from './sample-stat-sections.js';

export const loadCharts = () => import('../lib/client/echarts').then((module) => module.echarts);
export const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
/** What to tell someone to do. A narrow screen always says "Hold": that also works with a mouse. */
export const readWord = () => canHover() && window.matchMedia('(min-width: 50rem)').matches ? 'Hover over' : 'Hold';

export const chartTheme = () => {
	const css = getComputedStyle(document.documentElement);
	const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
	return { text: read('--fracton-text', '#e5e7eb'), axis: read('--fracton-text-muted', '#9ca3af'), line: read('--fracton-surface-muted', '#333'), bg: read('--fracton-surface-nav', '#121620'), border: read('--fracton-border', '#3a4250') };
};

/** Each series is { id, name, color, dashed, connect, points: [{ value }] }; periods from `newerFrom` on are not complete yet. */
export const drawStatChart = (chart, { labels, series, bars = false, isPercent = false, newerFrom = Infinity, tooltip }) => {
	const t = chartTheme();
	const dense = labels.length > 24;
	chart.setOption({
		animationDuration: 350,
		grid: { left: 4, right: 10, top: 14, bottom: dense ? 48 : 28, containLabel: true },
		tooltip: { trigger: 'axis', triggerOn: canHover() ? 'mousemove' : 'none', confine: true, axisPointer: { type: bars ? 'shadow' : 'line' }, backgroundColor: t.bg, borderColor: t.border, borderWidth: 1, textStyle: { color: t.text }, extraCssText: 'border-radius:12px;box-shadow:0 10px 24px rgba(0,0,0,.3);max-width:calc(100vw - 48px);', formatter: (items) => tooltip(items?.[0]?.dataIndex || 0) },
		xAxis: { type: 'category', boundaryGap: bars, data: labels, axisTick: { show: false }, axisLabel: { color: t.axis, fontSize: 11, hideOverlap: true, formatter: periodLabel }, axisLine: { lineStyle: { color: t.border } } },
		yAxis: { type: 'value', min: 0, max: isPercent ? 100 : undefined, minInterval: 1, axisLabel: { color: t.axis, fontSize: 11, formatter: (value) => isPercent ? `${value}%` : number(value) }, splitLine: { lineStyle: { color: t.line } } },
		dataZoom: dense ? [{ type: 'slider', height: 18, bottom: 4, startValue: Math.max(0, labels.length - 36), endValue: labels.length - 1, labelFormatter: (_, label) => periodLabel(label), borderColor: t.border, textStyle: { color: t.axis }, dataBackground: { lineStyle: { color: t.axis }, areaStyle: { color: t.line } } }] : [],
		series: series.map(({ id, name, color, dashed, connect, points }) => {
			const data = points.map((point, index) => !Number.isFinite(point.value) ? null : index >= newerFrom ? { value: point.value, ...(bars ? { itemStyle: { color, opacity: 0.45 } } : { symbol: 'emptyCircle', symbolSize: 8 }) } : point.value);
			if (bars) return { id, name, type: 'bar', data, barMaxWidth: 34, itemStyle: { color, borderRadius: [4, 4, 0, 0] } };
			return { id, name, type: 'line', data, connectNulls: Boolean(connect), showSymbol: labels.length <= 24 || data.filter((value) => value !== null).length < 24, symbol: 'circle', symbolSize: 6, lineStyle: { color, width: 2, type: dashed ? 'dashed' : 'solid' }, itemStyle: { color }, areaStyle: series.length === 1 ? { color, opacity: 0.12 } : undefined };
		}),
	}, { notMerge: true, replaceMerge: ['series', 'dataZoom'] });
	if (!canHover()) { chart.__dosingHoldTooltipContent = tooltip; window.dosingBindHoldTooltip?.(chart); }
	chart.resize();
};
