import { normalizeDoseUnit } from './dose-units.mjs';

const DOSE_TIERS = ['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous'];

export const doseBoundaries = (dose) => {
	if (!dose || typeof dose !== 'object') return {};
	const boundaries = {};
	for (const tier of DOSE_TIERS) {
		const value = dose[tier];
		if (typeof value === 'number' && Number.isFinite(value)) {
			boundaries[tier] = value;
			continue;
		}
		if (!value || typeof value !== 'object') continue;
		const min = typeof value.min === 'number' && Number.isFinite(value.min) ? value.min : null;
		const max = typeof value.max === 'number' && Number.isFinite(value.max) ? value.max : null;
		// Some sources store a single value (often Heavy with a trailing +) as an equal-ended range; keep it comparable.
		if (min !== null && max !== null && min === max) {
			boundaries[tier] = min;
			continue;
		}
		if (min !== null) boundaries[`${tier}.min`] = min;
		if (max !== null) boundaries[`${tier}.max`] = max;
	}
	return boundaries;
};

const median = (values) => {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const routeKey = (value) => {
	const key = String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
	const aliases = {
		intranasal: 'insufflated',
		nasal: 'insufflated',
		iv: 'intravenous',
		im: 'intramuscular',
		vapourized: 'vaporized',
		vapourised: 'vaporized',
	};
	return aliases[key] || key;
};

/** The names a route goes by, normalised so sources can be matched. */
export const doseRouteKeys = (route) => Array.from(new Set([
	route?.routeId,
	route?.route,
].map(routeKey).filter(Boolean)));

const matchingRoute = (routes, wantedKeys) => {
	if (!Array.isArray(routes) || !wantedKeys?.size) return null;
	return routes.find((route) => doseRouteKeys(route).some((key) => wantedKeys.has(key))) || null;
};

const inferredUnit = (source, route, wantedKeys, sourceEntries) => {
	const direct = normalizeDoseUnit(route?.unit);
	if (direct) return direct;
	for (const candidate of sourceEntries) {
		if (candidate.source === source) continue;
		const matching = matchingRoute(candidate.routes, wantedKeys);
		const unit = normalizeDoseUnit(matching?.unit);
		if (unit) return unit;
	}
	return null;
};

const doseLevelMedians = (boundaries) => {
	const valuesByLevel = new Map();
	for (const [boundary, value] of Object.entries(boundaries || {})) {
		const numeric = Number(value);
		if (!Number.isFinite(numeric) || numeric <= 0) continue;
		const level = boundary.split('.')[0];
		const values = valuesByLevel.get(level) || [];
		values.push(numeric);
		valuesByLevel.set(level, values);
	}
	return new Map(
		Array.from(valuesByLevel.entries())
			.map(([level, values]) => [level, median(values)])
			.filter(([, value]) => Number.isFinite(value)),
	);
};

const sameAmount = (left, right) => Math.abs(left - right) <= 1e-6 * Math.max(Math.abs(left), Math.abs(right));

/** Whether two sources list the same numbers for a level. Its median can match while the range doesn't. */
const sameLevel = (level, left, right, leftFactor, rightFactor, medianDiffers) => {
	const shared = Object.keys(left).filter((key) => key.split('.')[0] === level && Number.isFinite(Number(right[key])));
	return shared.length ? shared.every((key) => sameAmount(left[key] * leftFactor, right[key] * rightFactor)) : !medianDiffers;
};

const compareRoutePair = (left, right, wantedKeys, sourceEntries) => {
	const leftRoute = matchingRoute(left.routes, wantedKeys);
	const rightRoute = matchingRoute(right.routes, wantedKeys);
	if (!leftRoute || !rightRoute
		|| !leftRoute.boundaries || typeof leftRoute.boundaries !== 'object'
		|| !rightRoute.boundaries || typeof rightRoute.boundaries !== 'object') return null;

	const leftUnit = inferredUnit(left.source, leftRoute, wantedKeys, sourceEntries);
	const rightUnit = inferredUnit(right.source, rightRoute, wantedKeys, sourceEntries);
	if (!leftUnit || !rightUnit || leftUnit.family !== rightUnit.family) return null;

	const leftLevels = doseLevelMedians(leftRoute.boundaries);
	const rightLevels = doseLevelMedians(rightRoute.boundaries);
	const comparedBoundaries = Array.from(leftLevels.keys())
		.filter((level) => rightLevels.has(level))
		.map((level) => {
			const leftValue = leftLevels.get(level);
			const rightValue = rightLevels.get(level);
			if (!Number.isFinite(leftValue) || !Number.isFinite(rightValue)) return null;
			const leftComparable = leftValue * leftUnit.factor;
			const rightComparable = rightValue * rightUnit.factor;
			return {
				boundary: level,
				same: sameLevel(level, leftRoute.boundaries, rightRoute.boundaries, leftUnit.factor, rightUnit.factor, !sameAmount(leftComparable, rightComparable)),
				percentage: Math.abs(leftComparable - rightComparable)
					/ Math.min(leftComparable, rightComparable) * 100,
			};
		})
		.filter(Boolean);
	const percentage = median(comparedBoundaries.map((boundary) => boundary.percentage));
	if (!Number.isFinite(percentage)) return null;
	return {
		leftSource: left.source,
		rightSource: right.source,
		percentage,
		differingLevels: comparedBoundaries.filter(({ same }) => !same).map(({ boundary }) => boundary),
		comparedBoundaries,
	};
};

/* The selected source's disagreement with the comparable source that differs most. Routes match by name. */
export const calculateDoseDisagreement = (routesBySource, selectedSource, selectedRoute) => {
	if (!routesBySource || typeof routesBySource !== 'object' || !selectedSource || !selectedRoute) return null;
	const wantedKeys = new Set(doseRouteKeys(selectedRoute));
	if (!wantedKeys.size) return null;
	const sourceEntries = Object.entries(routesBySource)
		.filter(([, routes]) => Array.isArray(routes) && routes.length)
		.map(([source, routes]) => ({ source, routes }));
	const selectedEntry = sourceEntries.find(({ source }) => source === selectedSource);
	if (!selectedEntry || !matchingRoute(selectedEntry.routes, wantedKeys)) return null;

	// Score every source pair for this route, then keep the largest pair that includes the selected source.
	const pairComparisons = [];
	for (let leftIndex = 0; leftIndex < sourceEntries.length; leftIndex += 1) {
		for (let rightIndex = leftIndex + 1; rightIndex < sourceEntries.length; rightIndex += 1) {
			const comparison = compareRoutePair(
				sourceEntries[leftIndex],
				sourceEntries[rightIndex],
				wantedKeys,
				sourceEntries,
			);
			if (comparison) pairComparisons.push(comparison);
		}
	}
	const comparison = pairComparisons
		.filter(({ leftSource, rightSource }) => leftSource === selectedSource || rightSource === selectedSource)
		.sort((a, b) => b.percentage - a.percentage || b.differingLevels.length - a.differingLevels.length || b.comparedBoundaries.length - a.comparedBoundaries.length)[0];
	if (!comparison) return null;
	const boundaryNames = comparison.comparedBoundaries.map(({ boundary }) => boundary);
	const comparisonSource = comparison.leftSource === selectedSource
		? comparison.rightSource
		: comparison.leftSource;
	return {
		percentage: comparison.percentage,
		differingLevels: comparison.differingLevels,
		boundaryCount: boundaryNames.length,
		doseLevelCount: new Set(boundaryNames.map((boundary) => boundary.split('.')[0])).size,
		pairCount: boundaryNames.length,
		sourceCount: 2,
		selectedSource,
		comparisonSource,
		routeLabel: selectedRoute.route || selectedRoute.routeId || 'selected route',
	};
};
