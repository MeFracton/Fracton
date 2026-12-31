import { findSampleStatistics } from '../lib/sample-statistics.mjs';

const isElement = (value) => typeof Element !== 'undefined' && value instanceof Element;

const elementsWithin = (scope, selector) => {
	if (!scope || typeof scope.querySelectorAll !== 'function') return [];
	const matches = [];
	if (isElement(scope) && scope.matches(selector)) matches.push(scope);
	matches.push(...Array.from(scope.querySelectorAll(selector)));
	return matches;
};

const firstWithin = (scope, selector) => {
	if (isElement(scope) && scope.matches(selector)) return scope;
	return scope?.querySelector?.(selector) || null;
};

const parseJsonElement = (element) => {
	if (!element) return null;
	try {
		const value = JSON.parse(element.textContent || '');
		return value && typeof value === 'object' ? value : null;
	} catch {
		return null;
	}
};

export const readSampleStatisticsDataset = (scope = document) =>
	parseJsonElement(firstWithin(scope, '[data-sample-statistics-dataset]'));

const numberFrom = (value) => {
	const number = Number(value);
	return Number.isFinite(number) ? number : null;
};

const formatNumber = (value) => {
	const number = numberFrom(value);
	if (number === null) return '';
	return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(number);
};

const formatDate = (value) => {
	if (!value) return '';
	const timestamp = Date.parse(`${value}T00:00:00Z`);
	if (!Number.isFinite(timestamp)) return String(value);
	return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(timestamp));
};

const formatDateRange = (period, range) => {
	const from = period?.dateRange?.from || range?.startDate;
	const to = period?.dateRange?.to || range?.endDate;
	if (!from && !to) return 'No dated samples in this window';
	if (from && to && from !== to) return `${formatDate(from)} – ${formatDate(to)}`;
	return formatDate(from || to);
};

const setText = (root, selector, value) => {
	const element = root.querySelector(selector);
	if (element) element.textContent = value;
};

const measurementCoverage = (stat) => {
	if (!stat || !Number.isFinite(Number(stat.count))) return 'No tablet measurements';
	const count = Number(stat.count);
	return `${count.toLocaleString('en-GB')} tablet measurement${count === 1 ? '' : 's'}`;
};

const metricValue = (stat, field, unit) => {
	const value = formatNumber(stat?.[field]);
	return value ? `${value} ${unit}` : 'Not available';
};

const sourceEntriesFor = (payload, period) => {
	const sources = Array.isArray(payload?.sources) ? payload.sources : [];
	const counts = period?.sourceCounts && typeof period.sourceCounts === 'object' ? period.sourceCounts : {};
	const activeIds = Object.keys(counts).filter((id) => Number(counts[id]) > 0);
	const sourceById = new Map(sources.map((source) => [String(source?.id || ''), source]));
	const active = activeIds.map((id) => sourceById.get(id) || { id }).filter((source) => String(source?.label || source?.id || '').trim());
	if (active.length) return active;
	return (Array.isArray(payload?.entry?.sources) ? payload.entry.sources : [])
		.map((source) => sourceById.get(String(source?.id || '')) || source)
		.filter((source) => String(source?.label || source?.id || '').trim());
};

const updateSourceList = (root, payload, period) => {
	const element = root.querySelector('[data-sample-statistics-sources]');
	if (!element) return;
	element.replaceChildren();
	const sourceEntries = sourceEntriesFor(payload, period);
	if (!sourceEntries.length) {
		element.textContent = 'No eligible source in this window';
		return;
	}
	sourceEntries.forEach((source, index) => {
		if (index) element.append(document.createTextNode(' · '));
		const label = String(source?.label || source?.id || '').trim();
		const url = String(source?.url || '').trim();
		if (url) {
			const link = document.createElement('a');
			link.href = url;
			link.target = '_blank';
			link.rel = 'noopener noreferrer';
			link.textContent = label;
			element.append(link);
		} else element.append(document.createTextNode(label));
	});
};

const updateMetric = (root, key, stat, field, unit) => {
	const metric = root.querySelector(`[data-sample-statistics-metric="${key}"]`);
	if (!metric) return;
	const available = Boolean(stat && Number.isFinite(Number(stat[field])));
	metric.classList.toggle('is-unavailable', !available);
	const value = metric.querySelector('[data-sample-statistics-value]');
	if (value) value.textContent = available ? metricValue(stat, field, unit) : 'Not available';
};

const updateMeasure = (root, key, stat, unit) => {
	const measure = root.querySelector(`[data-sample-statistics-measure="${key}"]`);
	measure?.classList.toggle('is-unavailable', !stat);
	const coverage = measure?.querySelector('[data-sample-statistics-measure-coverage]');
	if (coverage) coverage.textContent = measurementCoverage(stat);
	updateMetric(root, `${key}-average`, stat, 'average', unit);
	updateMetric(root, `${key}-median`, stat, 'median', unit);
};

export const updateSampleStatistics = (root, payload, requestedRange) => {
	if (!root || !payload?.entry) return;
	const ranges = payload.ranges && typeof payload.ranges === 'object' ? payload.ranges : {};
	const defaultRange = payload.defaultRange && ranges[payload.defaultRange] ? payload.defaultRange : Object.keys(ranges)[0] || '1y';
	const rangeKey = ranges[requestedRange] ? requestedRange : defaultRange;
	const period = payload.entry.periods?.[rangeKey] || null;
	const range = ranges[rangeKey] || null;
	const select = root.querySelector('select[data-sample-statistics-range]');
	if (select && select.value !== rangeKey) select.value = rangeKey;
	root.querySelectorAll('button[data-sample-statistics-range]').forEach((button) => {
		const active = button.dataset.sampleStatisticsRange === rangeKey;
		button.classList.toggle('is-active', active);
		button.setAttribute('aria-selected', String(active));
		button.tabIndex = active ? 0 : -1;
	});

	setText(root, '[data-sample-statistics-period-label]', range?.label || rangeKey);
	setText(root, '[data-sample-statistics-sample-count]', period ? Number(period.sampleCount || 0).toLocaleString('en-GB') : '0');
	setText(root, '[data-sample-statistics-date-range]', formatDateRange(period, range));
	updateSourceList(root, payload, period);
	updateMeasure(root, 'amount', period?.amount, 'mg');
	root.dataset.sampleStatisticsRange = rangeKey;
};

export const bindSampleStatistics = (scope = document) => {
	elementsWithin(scope, '[data-sample-statistics]').forEach((root) => {
		const payload = parseJsonElement(firstWithin(root, '[data-sample-statistics-payload]'));
		if (!payload?.entry) return;
		const select = root.querySelector('select[data-sample-statistics-range]');
		const buttons = Array.from(root.querySelectorAll('button[data-sample-statistics-range]'));
		if (root.dataset.sampleStatisticsBound !== 'true') {
			root.dataset.sampleStatisticsBound = 'true';
			select?.addEventListener('change', () => updateSampleStatistics(root, payload, select.value));
			buttons.forEach((button) => button.addEventListener('click', () => updateSampleStatistics(root, payload, button.dataset.sampleStatisticsRange)));
		}
		const activeButton = buttons.find((button) => button.getAttribute('aria-selected') === 'true');
		updateSampleStatistics(root, payload, activeButton?.dataset.sampleStatisticsRange || select?.value || payload.defaultRange);
	});
};

const appendMeasure = (parent, key, label) => {
	const row = document.createElement('tr');
	row.className = 'sample-statistics__measure is-unavailable';
	row.dataset.sampleStatisticsMeasure = key;
	const heading = document.createElement('th');
	heading.scope = 'row';
	const labelElement = document.createElement('span');
	labelElement.textContent = label;
	const coverage = document.createElement('small');
	coverage.dataset.sampleStatisticsMeasureCoverage = '';
	coverage.textContent = 'No tablet measurements';
	heading.append(labelElement, coverage);
	row.append(heading);
	['average', 'median'].forEach((field) => {
		const metric = document.createElement('td');
		metric.className = 'sample-statistics__metric is-unavailable';
		metric.dataset.sampleStatisticsMetric = `${key}-${field}`;
		metric.dataset.sampleStatisticsColumnLabel = field === 'average' ? 'Average' : 'Median';
		const value = document.createElement('strong');
		value.dataset.sampleStatisticsValue = '';
		value.textContent = 'Not available';
		metric.append(value);
		row.append(metric);
	});
	parent.append(row);
};

const appendSourceLinks = (parent, payload) => {
	const sources = Array.isArray(payload?.sources) ? payload.sources : [];
	const entrySources = Array.isArray(payload?.entry?.sources) ? payload.entry.sources : [];
	const sourceById = new Map(sources.map((source) => [String(source?.id || ''), source]));
	entrySources.forEach((entrySource, index) => {
		if (index) parent.append(document.createTextNode(' · '));
		const source = sourceById.get(String(entrySource?.id || '')) || entrySource;
		const label = String(source?.label || entrySource?.label || source?.id || '').trim();
		const url = String(source?.url || '').trim();
		if (url) {
			const link = document.createElement('a');
			link.href = url;
			link.target = '_blank';
			link.rel = 'noopener noreferrer';
			link.textContent = label;
			parent.append(link);
		} else parent.append(document.createTextNode(label));
	});
};

export const createSampleStatisticsElement = ({ target, dataset, compact = false, expandable = false } = {}) => {
	if (typeof document === 'undefined' || !dataset) return null;
	const key = String(target || '').trim();
	const entry = findSampleStatistics(dataset, key);
	if (!entry) return null;
	const payload = {
		entry,
		ranges: dataset.ranges || {},
		sources: dataset.sources || [],
		defaultRange: dataset.defaultRange || '1y',
	};
	const root = document.createElement(expandable ? 'details' : 'section');
	root.className = `dosely-surface-card sample-statistics${compact ? ' sample-statistics--compact' : ''}`;
	root.dataset.sampleStatistics = '';
	root.dataset.sampleStatisticsTarget = entry.label;
	const headingId = `sample-statistics-${entry.key}-${compact ? 'modal' : 'card'}-title`;
	root.setAttribute('aria-labelledby', headingId);

	const header = document.createElement('div');
	header.className = 'sample-statistics__header';
	const heading = document.createElement(compact ? 'h3' : 'h2');
	heading.className = 'dosely-section-label sample-statistics__title';
	heading.id = headingId;
	heading.textContent = 'Sample statistics';
	const rangeNav = document.createElement('nav');
	rangeNav.className = 'dosely-segmented-control__nav sample-statistics__range-nav';
	rangeNav.setAttribute('aria-label', 'Statistics period');
	const rangePills = document.createElement('div');
	rangePills.className = 'dosely-segmented-control sample-statistics__range-pills';
	rangePills.setAttribute('role', 'tablist');
	rangePills.setAttribute('aria-label', 'Statistics period');
	Object.entries(payload.ranges).forEach(([rangeKey, range]) => {
		const button = document.createElement('button');
		button.type = 'button';
		button.role = 'tab';
		button.className = 'dosely-segmented-control__button sample-statistics__range-pill';
		button.dataset.sampleStatisticsRange = rangeKey;
		button.textContent = rangeKey === 'all' ? 'All' : range.label || rangeKey;
		button.setAttribute('aria-label', range.label || rangeKey);
		button.setAttribute('aria-selected', String(rangeKey === payload.defaultRange));
		button.tabIndex = rangeKey === payload.defaultRange ? 0 : -1;
		rangePills.append(button);
	});
	rangeNav.append(rangePills);
	if (expandable) {
		const disclosure = document.createElement('summary');
		disclosure.className = 'sample-statistics__disclosure';
		heading.textContent = `Sample statistics · ${entry.label}`;
		disclosure.append(heading);
		root.append(disclosure);
		header.append(rangeNav);
	} else {
		header.append(heading, rangeNav);
	}

	const summary = document.createElement('p');
	summary.className = 'sample-statistics__summary';
	summary.setAttribute('aria-live', 'polite');
	const sampleCount = document.createElement('strong');
	sampleCount.dataset.sampleStatisticsSampleCount = '';
	sampleCount.textContent = '0';
	const sampleLabel = document.createElement('span');
	sampleLabel.textContent = 'tested samples';
	const summarySeparator = document.createElement('span');
	summarySeparator.className = 'sample-statistics__summary-separator';
	summarySeparator.setAttribute('aria-hidden', 'true');
	summarySeparator.textContent = '·';
	const periodLabel = document.createElement('span');
	periodLabel.className = 'fracton-sr-only';
	periodLabel.dataset.sampleStatisticsPeriodLabel = '';
	const dateRange = document.createElement('span');
	dateRange.dataset.sampleStatisticsDateRange = '';
	summary.append(sampleCount, sampleLabel, summarySeparator, dateRange, periodLabel);

	const scopeNote = document.createElement('p');
	scopeNote.className = 'sample-statistics__scope-note';
	const scopeIcon = document.createElement('span');
	scopeIcon.className = 'sample-statistics__scope-icon';
	scopeIcon.setAttribute('aria-hidden', 'true');
	scopeIcon.textContent = 'i';
	const scopeCopy = document.createElement('span');
	scopeCopy.textContent = 'We use data from just two sources: Energy Control and Drug Lab France, since the other sources only show results for substances that have a warning attached to them.';
	scopeNote.append(scopeIcon, scopeCopy);

	const table = document.createElement('table');
	table.className = 'sample-statistics__table';
	const caption = document.createElement('caption');
	caption.className = 'fracton-sr-only';
	caption.textContent = 'Average and median measurements from tested samples';
	const tableHead = document.createElement('thead');
	const headerRow = document.createElement('tr');
	['Measure', 'Average', 'Median'].forEach((label) => {
		const cell = document.createElement('th');
		cell.scope = 'col';
		cell.textContent = label;
		headerRow.append(cell);
	});
	tableHead.append(headerRow);
	const tableBody = document.createElement('tbody');
	appendMeasure(tableBody, 'amount', 'Amount per tablet');
	table.append(caption, tableHead, tableBody);

	const sources = document.createElement('p');
	sources.className = 'sample-statistics__sources';
	sources.append(Object.assign(document.createElement('span'), { className: 'sample-statistics__sources-label', textContent: 'Complete-result sources: ' }));
	const sourceList = document.createElement('span');
	sourceList.dataset.sampleStatisticsSources = '';
	appendSourceLinks(sourceList, payload);
	sources.append(sourceList);

	const footer = document.createElement('footer');
	footer.className = 'sample-statistics__footer';
	footer.append(sources);

	const payloadElement = document.createElement('script');
	payloadElement.type = 'application/json';
	payloadElement.dataset.sampleStatisticsPayload = '';
	payloadElement.textContent = JSON.stringify(payload).replace(/</g, '\\u003c');
	root.append(header, summary, scopeNote, table, footer, payloadElement);
	bindSampleStatistics(root);
	return root;
};
