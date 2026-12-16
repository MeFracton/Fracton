export interface DoseRangeChartRow {
	tier: string;
	label: string;
	value: string;
}

interface DoseRangeChartOptions {
	rows: DoseRangeChartRow[];
	unit?: string;
	emptyMessage?: string;
}

const element = (tag: string, className: string, value?: string): HTMLElement => {
	const node = document.createElement(tag);
	node.className = className;
	if (value !== undefined) node.textContent = value;
	return node;
};

/** Render the same horizontal dose bands in sample details and journal entries. */
export const renderDoseRangeChart = (parent: HTMLElement, options: DoseRangeChartOptions): void => {
	const rows = (Array.isArray(options.rows) ? options.rows : []).filter((row) => String(row?.value || '').trim());
	const unit = String(options.unit || '').trim();
	const chart = element('div', 'dose-range-chart');
	chart.append(element('strong', 'dose-range-chart__title', `Dose ranges${unit ? ` (${unit})` : ''}`));
	if (!rows.length) {
		chart.append(element('p', 'dose-range-chart__empty', options.emptyMessage || 'No dose range is available for this source and route.'));
	} else {
		// Each tier keeps its source range readable, including open-ended values.
		const bands = element('div', 'dose-range-chart__bands');
		bands.setAttribute('role', 'list');
		bands.style.setProperty('--dose-tier-count', String(rows.length));
		for (const row of rows) {
			const tier = String(row.tier || '').toLowerCase().replace(/[^a-z-]/g, '');
			const band = element('div', `dose-range-chart__band${tier ? ` tier-${tier}` : ''}`);
			band.setAttribute('role', 'listitem');
			const label = String(row.label || row.tier || '');
			const value = String(row.value).trim();
			const displayValue = unit && value.toLowerCase().endsWith(unit.toLowerCase())
				? value.slice(0, -unit.length).trim() : value;
			band.setAttribute('aria-label', `${label}: ${value}`);
			band.append(
				element('span', 'dose-range-chart__value', displayValue),
				element('span', 'dose-range-chart__label', label),
			);
			bands.append(band);
		}
		chart.append(bands);
	}
	parent.replaceChildren(chart);
};
