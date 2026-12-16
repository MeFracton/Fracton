// Pure display-model helpers shared by the EUDA/TEDI and DIMS Stats views.

export const AGGREGATE_LOCATION_VALUES = Object.freeze({
	tedi: 'source|tedi',
	dims: 'source|dims',
});

export const aggregateSourceForLocation = (value = '') => {
	if (value === AGGREGATE_LOCATION_VALUES.dims) return 'dims';
	if (value === AGGREGATE_LOCATION_VALUES.tedi || /^(country|city)\|/.test(value)) return 'tedi';
	return 'all';
};

export const tediLocationFilter = (value = '') => /^(country|city)\|/.test(value) ? value : '';

export const locationLabel = (value = '') => {
	if (!value) return 'All locations';
	if (value === AGGREGATE_LOCATION_VALUES.tedi) return 'All TEDI locations';
	if (value === AGGREGATE_LOCATION_VALUES.dims) return 'DIMS Netherlands';
	const [kind, country, ...cityParts] = String(value).split('|');
	return kind === 'country' ? country : `${cityParts.join('|')}, ${country}`;
};

const periodSortValue = (label) => {
	const match = String(label).match(/^(\d{4})[ -]H([12])$/);
	return match ? Number(match[1]) * 2 + Number(match[2]) : Number.POSITIVE_INFINITY;
};

const sortLabels = (labels) => [...new Set(labels)].sort((a, b) => periodSortValue(a) - periodSortValue(b) || String(a).localeCompare(String(b)));

const annualSemesterLabels = (period, labels) => {
	const match = String(period).match(/^(\d{4})\s+annual$/i);
	if (!match) return [];
	const year = match[1];
	const hyphenated = labels.some((label) => String(label).includes('-H'));
	return hyphenated ? [`${year}-H1`, `${year}-H2`] : [`${year} H1`, `${year} H2`];
};

export const appendSeparateSeries = (labels, series, period, entry) => {
	const nextLabels = [...labels, period];
	const nextSeries = series.map((current) => ({
		...current,
		points: [...current.points, { value: null, n: null }],
	}));
	return {
		labels: nextLabels,
		series: [...nextSeries, {
			...entry,
			points: [...labels.map(() => ({ value: null, n: null })), ...entry.points],
		}],
	};
};

export const appendAnnualSeriesAcrossSemesters = (labels, series, annualPeriod, entry, { splitCount = false } = {}) => {
	const annualLabels = annualSemesterLabels(annualPeriod, labels);
	if (annualLabels.length !== 2) return appendSeparateSeries(labels, series, annualPeriod, entry);

	const nextLabels = sortLabels([...labels, ...annualLabels]);
	const alignSeries = (current) => {
		const pointsByLabel = new Map(labels.map((label, index) => [label, current.points[index] || { value: null, n: null }]));
		return {
			...current,
			points: nextLabels.map((label) => pointsByLabel.get(label) || { value: null, n: null }),
		};
	};
	const annualPoint = entry.points?.[0] || { value: null, n: null };
	const allocatedPoint = () => ({
		...annualPoint,
		value: splitCount && Number.isFinite(annualPoint.value) ? annualPoint.value / 2 : annualPoint.value,
		n: splitCount && Number.isFinite(annualPoint.n) ? annualPoint.n / 2 : annualPoint.n,
		annualAllocation: 'equal-half',
	});
	const points = nextLabels.map((label) => annualLabels.includes(label) ? allocatedPoint() : { value: null, n: null });
	return { labels: nextLabels, series: [...series.map(alignSeries), { ...entry, points }] };
};

const usablePoint = (point) => point && Number.isFinite(point.value);

const aggregatePoint = (entries, mode) => {
	if (!entries.length) return { value: null, n: null };
	if (entries.length === 1) {
		return {
			...entries[0].point,
			aggregateMethod: 'single source',
			aggregateSources: entries.map(({ source, label, point }) => ({ source, label, ...point })),
		};
	}

	const values = entries.map(({ point }) => point.value);
	if (mode === 'sum') {
		const hasCounts = entries.every(({ point }) => Number.isFinite(point.n));
		return {
			value: values.reduce((sum, value) => sum + value, 0),
			n: hasCounts ? entries.reduce((sum, { point }) => sum + point.n, 0) : null,
			aggregateMethod: 'sum of source counts',
			aggregateSources: entries.map(({ source, label, point }) => ({ source, label, ...point })),
			annualAllocation: entries.some(({ point }) => point.annualAllocation === 'equal-half') ? 'equal-half' : undefined,
		};
	}

	const hasComparableWeights = entries.every(({ point }) => Number.isFinite(point.n) && point.n > 0);
	const n = hasComparableWeights ? entries.reduce((sum, { point }) => sum + point.n, 0) : null;
	const value = hasComparableWeights
		? entries.reduce((sum, { point }) => sum + point.value * point.n, 0) / n
		: values.reduce((sum, current) => sum + current, 0) / values.length;
	return {
		value,
		n,
		aggregateMethod: hasComparableWeights ? 'measurement-weighted mean' : 'equal-source mean (DIMS denominator unavailable)',
		aggregateSources: entries.map(({ source, label, point }) => ({ source, label, ...point })),
		annualAllocation: entries.some(({ point }) => point.annualAllocation === 'equal-half') ? 'equal-half' : undefined,
	};
};

export const combineAggregateSeries = (labels, series, { key = 'aggregate', source = 'aggregate', label = 'All locations — EUDA/TEDI + DIMS aggregate', mode = 'weighted-mean' } = {}) => ({
	labels: [...labels],
	series: [{
		key,
		source,
		label,
		points: labels.map((period, index) => aggregatePoint(
			series
				.map((entry) => ({ source: entry.source || entry.key, label: entry.label, point: entry.points?.[index] }))
				.filter(({ point }) => usablePoint(point)),
			mode,
		)),
	}],
});

export const normaliseAggregateMode = ({ view, requested = 'trend', canSoldAsView = false, canDistribution = false }) => {
	if (view === 'sold-as') return canSoldAsView && requested === 'composition' ? 'composition' : 'trend';
	if (view === 'content') return requested === 'distribution' && canDistribution ? 'distribution' : 'trend';
	return 'trend';
};
