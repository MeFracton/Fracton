import { buildDoseScale, doseScalePosition } from '../dose-scale.mjs';
import { escapeHtml } from './html';

export interface DoseRangeChartRow {
	tier: string;
	label: string;
	value: string;
}

interface DoseRangeChartOptions {
	rows: DoseRangeChartRow[];
	unit?: string;
	/** Amounts to mark on the bar, in the same unit as the rows. */
	doses?: number[];
	/** A scale already lined up with other bars. Built from the rows when left out. */
	scale?: ReturnType<typeof buildDoseScale>;
	emptyMessage?: string;
}

const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
const amount = (value: number) => String(Number(value.toPrecision(4)));
const tierClass = (tier: string) => {
	const key = String(tier || '').toLowerCase().replace(/[^a-z-]/g, '');
	return key ? ` tier-${key}` : '';
};
const nonEmptyRows = (rows: DoseRangeChartRow[]) => (Array.isArray(rows) ? rows : []).filter((row) => String(row?.value || '').trim());

export const doseUnitLabel = (unit: unknown) => String(unit || '').trim().replace(/^(?:ug|mcg)\b/i, 'µg');

/** Which names stay when there isn't room for all of them. */
const NAME_ORDER = ['common', 'heavy', 'light', 'dangerous', 'strong', 'threshold'];

/** Tiers that don't form one rising scale keep their source text, in columns or, when it is long, in rows. */
const columnsHtml = (rows: DoseRangeChartRow[], unit: string) => `<div class="dose-range-chart__bands${rows.some((row) => String(row.value).trim().length > 16) ? ' is-list' : ''}" style="--dose-tier-count:${rows.length}">${rows.map((row) => {
	const value = String(row.value).trim();
	const shown = unit && value.toLowerCase().endsWith(unit.toLowerCase()) ? value.slice(0, -unit.length).trim() : value;
	return `<div class="dose-range-chart__band${tierClass(row.tier)}"><span class="dose-range-chart__value">${escapeHtml(shown)}</span><span class="dose-range-chart__label">${escapeHtml(row.label || row.tier)}</span></div>`;
}).join('')}</div>`;

/** The horizontal dose bar as HTML, so pages can include it before any script runs. */
export const doseRangeChartHtml = (options: DoseRangeChartOptions): string => {
	const rows = nonEmptyRows(options.rows);
	const unit = String(options.unit || '').trim();
	const unitLabel = doseUnitLabel(unit);
	if (!rows.length) {
		return `<div class="dose-range-chart"><p class="dose-range-chart__empty">${escapeHtml(options.emptyMessage || 'No dose range is available for this source and route.')}</p></div>`;
	}
	const scale = options.scale === undefined ? buildDoseScale(rows, unit) : options.scale;
	const doses = [...new Set((options.doses || []).filter((dose) => Number.isFinite(dose) && dose > 0))].sort((a, b) => a - b);
	// The source's own ranges, since the bar only shows where each tier starts.
	const label = `Dose ranges. ${rows.map((row) => `${row.label || row.tier}: ${String(row.value).trim()}`).join(', ')}.${scale && doses.length ? ` Marked: ${doses.map(amount).join(', ')} ${unitLabel}.` : ''}`;
	const numbers = `<div class="dose-range-chart__numbers">${unitLabel ? `<span class="dose-range-chart__unit">${escapeHtml(unitLabel)}</span>` : ''}${(scale?.ticks || []).map((tick: { value: number; at: number }) => `<span class="dose-range-chart__number" style="left:${percent(tick.at)}">${amount(tick.value)}</span>`).join('')}</div>`;
	const picture = (content: string) => `<div class="dose-range-chart"><div class="dose-range-chart__picture" role="img" aria-label="${escapeHtml(label)}">${numbers}${content}</div></div>`;
	if (!scale) return picture(columnsHtml(rows, unit));

	const names = scale.segments.map((segment, index) => {
		// The striped start is too narrow for a name.
		if (!segment.label || segment.kind === 'below') return '';
		const before = scale.segments[index - 1];
		// A narrow threshold borrows the stripes' room for its long name.
		const from = segment.tier === 'threshold' && segment.share < 0.18 && before?.kind === 'below' ? before.at : segment.at;
		const marked = doses.some((dose) => dose >= segment.from && (segment.to == null || dose < segment.to));
		// A long fade would push its name far from the colour, so centre it on the solid part.
		const width = segment.kind === 'open' ? Math.min(segment.share, 0.26) : segment.share;
		return `<span class="dose-range-chart__name" style="left:${percent((from + segment.at + width) / 2)}" data-rank="${marked ? -1 : NAME_ORDER.indexOf(segment.tier)}">${escapeHtml(segment.label)}</span>`;
	}).join('');
	// Several measured amounts would clutter the bar, so only the lowest and highest are marked.
	const marks = (doses.length > 3 ? [doses[0], doses[doses.length - 1]] : doses).map((dose) => percent(doseScalePosition(scale, dose) ?? 0));
	// Cut the bar open around each marker, so any card colour shows through.
	const mask = marks.length
		? ` style="mask-image:linear-gradient(90deg, ${marks.map((at) => `#000 calc(${at} - 5px), #0000 calc(${at} - 5px) calc(${at} + 5px), #000 calc(${at} + 5px)`).join(', ')})"` : '';
	const segments = scale.segments.map((segment) => `<span class="dose-range-chart__segment is-${segment.kind}${tierClass(segment.tier)}" style="width:${percent(segment.share)}"></span>`).join('');
	return picture(`<div class="dose-range-chart__bar"><div class="dose-range-chart__track"${mask}>${segments}</div>${marks.map((at) => `<span class="dose-range-chart__marker" style="left:${at}"></span>`).join('')}</div><div class="dose-range-chart__names">${names}</div>`);
};

/** Hide labels that would run into each other, keeping the most useful ones. */
const fitLabels = (picture: HTMLElement): void => {
	const frame = picture.getBoundingClientRect();
	if (!frame.width) return;
	const fit = (labels: HTMLElement[], taken: DOMRect[] = []) => {
		for (const label of labels) {
			label.hidden = false;
			label.style.translate = '';
			let box = label.getBoundingClientRect();
			// Nudge a label back inside when it sits against an end of the bar.
			const nudge = Math.max(0, frame.left - box.left) - Math.max(0, box.right - frame.right);
			if (nudge) {
				label.style.translate = `${nudge}px`;
				box = label.getBoundingClientRect();
			}
			label.hidden = taken.some((other) => box.left < other.right + 4 && box.right > other.left - 4);
			if (!label.hidden) taken.push(box);
		}
	};
	const numbers = picture.querySelector<HTMLElement>('.dose-range-chart__numbers');
	if (numbers) {
		const ticks = [...numbers.querySelectorAll<HTMLElement>('.dose-range-chart__number')];
		const unit = numbers.querySelector<HTMLElement>('.dose-range-chart__unit');
		numbers.classList.remove('has-unit-above');
		fit(ticks.reverse());
		// A long unit ("mg/kg of body weight") gets its own line instead of covering a number.
		if (unit && ticks.length) {
			numbers.classList.toggle('has-unit-above', ticks[0].getBoundingClientRect().right + 6 > unit.getBoundingClientRect().left);
		}
	}
	const rank = (name: HTMLElement) => Number(name.dataset.rank);
	fit([...picture.querySelectorAll<HTMLElement>('.dose-range-chart__name')].sort((a, b) => rank(a) - rank(b)));
};

/** Fit the labels of every bar in here once it is on screen, and again whenever its width changes. */
export const fitDoseRangeCharts = (parent: ParentNode): void => {
	if (typeof ResizeObserver !== 'function') return;
	parent.querySelectorAll<HTMLElement>('.dose-range-chart__picture').forEach((picture) => new ResizeObserver(() => fitLabels(picture)).observe(picture));
};

/** Render the same horizontal dose bar in sample details and journal entries. */
export const renderDoseRangeChart = (parent: HTMLElement, options: DoseRangeChartOptions): void => {
	parent.innerHTML = doseRangeChartHtml(options);
	fitDoseRangeCharts(parent);
};
