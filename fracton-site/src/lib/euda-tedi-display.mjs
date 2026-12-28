// Pure display-model helpers shared by the EUDA/TEDI and DIMS Stats views.

import { SAMPLE_SOURCE_CONFIG } from './sample-sources.mjs';

export const AGGREGATE_LOCATION_VALUES = Object.freeze({
	tedi: 'source|tedi',
	dims: 'source|dims',
	labs: 'source|labs',
});

/** The service behind `source|<id>`, or nothing for a group of sources or a place. */
export const serviceForLocation = (value = '') => {
	const id = /^source\|/.test(value) ? value.slice(7) : '';
	return ['individual', 'warning'].includes(SAMPLE_SOURCE_CONFIG[id]?.role) ? id : '';
};

export const aggregateSourceForLocation = (value = '') => {
	if (value === AGGREGATE_LOCATION_VALUES.dims) return 'dims';
	if (value === AGGREGATE_LOCATION_VALUES.labs || SAMPLE_SOURCE_CONFIG[serviceForLocation(value)]?.role === 'individual') return 'labs';
	if (value === AGGREGATE_LOCATION_VALUES.tedi || /^(country|city)\|/.test(value)) return 'tedi';
	return 'all';
};

export const tediLocationFilter = (value = '') => /^(country|city)\|/.test(value) ? value : '';

export const locationLabel = (value = '') => {
	if (!value) return 'All locations';
	if (value === AGGREGATE_LOCATION_VALUES.tedi) return 'All TEDI locations';
	if (value === AGGREGATE_LOCATION_VALUES.dims) return 'DIMS Netherlands';
	if (value === AGGREGATE_LOCATION_VALUES.labs) return 'Laboratory results';
	if (serviceForLocation(value)) return SAMPLE_SOURCE_CONFIG[serviceForLocation(value)].label;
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

export const normaliseAggregateMode = ({ view, requested = 'trend', canSoldAsView = false, canDistribution = false }) => {
	if (view === 'sold-as') return canSoldAsView && requested === 'composition' ? 'composition' : 'trend';
	if (view === 'content') return requested === 'distribution' && canDistribution ? 'distribution' : 'trend';
	return 'trend';
};
