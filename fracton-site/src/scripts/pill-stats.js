// The Stats tab of one pill design: the same three questions, choices and charts as the Stats tab of Samples.
import { PILL_COLOURS, pillColourWord } from '../lib/pill-colours.mjs';
import { commonPillDose } from '../lib/sample-alerts.mjs';
import { pillContents } from '../lib/sample-pills.mjs';
import { SAMPLE_SOURCE_CONFIG } from '../lib/sample-sources.mjs';
import { sampleStatisticsSubstanceKey } from '../lib/sample-statistics.mjs';
import { warningCardHtml } from '../lib/warning-card.mjs';
import { count, dateText, day, escapeHtml, plural, shareText } from '../lib/client/pill-tiles.js';
import { drawStatChart, loadCharts, readWord } from './sample-stat-chart.js';
import { createStatColors, periodLabel, sectionMarkup, spreadColumns, toggleRows, watchColumns } from './sample-stat-sections.js';

const DAY = 86_400_000;
// Fewer results than this say too little for a point, a chart or a row.
const ENOUGH = 3;
const ENOUGH_FOR_SPREAD = 8;
// Labs write these in their own language.
const CITIES = { Zürich: 'Zurich', Genf: 'Geneva', Genève: 'Geneva', Wien: 'Vienna' };

const milligrams = (value) => `${value < 10 ? Math.round(value * 10) / 10 : Math.round(value)} mg`;
const month = (date) => dateText(date, { month: 'short', year: 'numeric' });
const average = (amounts) => amounts.reduce((sum, mg) => sum + mg, 0) / amounts.length;
const cityOf = ({ place, country }) => (place && place !== country ? CITIES[place] || place : '');
const placeText = (result) => [cityOf(result), result.country].filter(Boolean).join(', ');
const at = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
const keyOf = sampleStatisticsSubstanceKey;
const percentOf = (part, all) => part / all * 100;
const onlyPicked = ({ source }) => SAMPLE_SOURCE_CONFIG[source]?.role === 'warning';

/** Results in months, quarters, half years or years: the shortest that still has enough in most of them. */
const SIZES = [
	(date) => date.slice(0, 7),
	(date) => `${date.slice(0, 4)} Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`,
	(date) => `${date.slice(0, 4)} H${date.slice(5, 7) > '06' ? 2 : 1}`,
	(date) => date.slice(0, 4),
];
const periodsOf = (results, enough) => {
	const dated = results.filter(({ date }) => date);
	const dates = dated.map(({ date }) => date).sort();
	if (!dates.length) return [];
	const months = [];
	for (let [year, now] = [Number(dates[0].slice(0, 4)), Number(dates[0].slice(5, 7))]; ;) {
		const label = `${year}-${String(now).padStart(2, '0')}`;
		if (label > dates.at(-1).slice(0, 7)) break;
		months.push(`${label}-01`);
		now += 1;
		if (now > 12) [year, now] = [year + 1, 1];
	}
	let periods = [];
	for (const labelOf of SIZES) {
		const groups = new Map(months.map((date) => [labelOf(date), []]));
		for (const result of dated) groups.get(labelOf(result.date)).push(result);
		periods = [...groups].map(([label, inside]) => ({ label, results: inside }));
		if (periods.length <= 18 && periods.filter((period) => period.results.length >= enough).length >= periods.length * 0.7) break;
	}
	return periods;
};

/** Every result as a dot: when it was tested and how much was in it. */
const drawDots = (box, results, substance, signal) => {
	const points = results.filter(({ mg, date }) => mg !== undefined && date).map((result) => ({ ...result, at: Date.parse(result.date) }));
	const dose = commonPillDose(substance);
	const top = Math.max(...points.map(({ mg }) => mg), dose ? dose[1] : 0);
	const step = [5, 10, 20, 50, 100, 200, 500].find((size) => top / size <= 5) || 1000;
	const max = Math.ceil(top * 1.04 / step) * step;
	const first = Math.min(...points.map(({ at }) => at));
	const last = Math.max(...points.map(({ at }) => at));
	const space = Math.max((last - first) * 0.03, 20 * 86_400_000);
	const [from, to] = [first - space, last + space];
	const tip = document.createElement('div');
	tip.className = 'sample-pills__tip';
	tip.hidden = true;
	box.replaceChildren();
	let drawn = [];
	let width = 0;

	const draw = () => {
		width = box.clientWidth;
		if (!width) return;
		const height = box.clientHeight;
		const area = { left: 38, right: width - 6, top: 10, bottom: height - 24 };
		const x = (at) => area.left + (at - from) / (to - from) * (area.right - area.left);
		const y = (mg) => area.bottom - mg / max * (area.bottom - area.top);
		const lines = [];
		for (let mg = 0; mg <= max; mg += step) lines.push(`<line class="sample-pills__grid-line" x1="${area.left}" x2="${area.right}" y1="${y(mg)}" y2="${y(mg)}"/><text x="${area.left - 8}" y="${y(mg) + 4}" text-anchor="end">${mg}</text>`);
		const years = new Date(from).getUTCFullYear();
		const lastYear = new Date(to).getUTCFullYear();
		const starts = Array.from({ length: lastYear - years + 1 }, (_, index) => years + index).map((year) => ({ year, at: Date.UTC(year, 0, 1) })).filter(({ at }) => at >= from && at <= last);
		const every = Math.max(1, Math.ceil(starts.length / Math.max(1, Math.floor((area.right - area.left) / 52))));
		const labels = starts.length > 1
			? starts.filter((_, index) => (starts.length - 1 - index) % every === 0).map(({ year, at }) => `<text x="${x(at)}" y="${height - 6}" text-anchor="middle">${year}</text>`)
			: [`<text x="${area.left}" y="${height - 6}">${escapeHtml(month(new Date(first).toISOString().slice(0, 10)))}</text>`, last - first > 45 * 86_400_000 ? `<text x="${area.right}" y="${height - 6}" text-anchor="end">${escapeHtml(month(new Date(last).toISOString().slice(0, 10)))}</text>` : ''];
		drawn = points.map((point) => ({ point, x: x(point.at), y: y(point.mg) }));
		box.innerHTML = `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeHtml(`${plural(points.length, 'result', 'results')} from ${month(new Date(first).toISOString().slice(0, 10))} to ${month(new Date(last).toISOString().slice(0, 10))}. All of them are in the Samples tab.`)}">
			${dose ? `<rect class="sample-pills__dose" x="${area.left}" width="${area.right - area.left}" y="${y(dose[1])}" height="${y(dose[0]) - y(dose[1])}"/>` : ''}
			${lines.join('')}${labels.join('')}
			<g class="sample-pills__dots${points.length > 250 ? ' sample-pills__dots--many' : ''}">${drawn.map((dot) => `<circle cx="${dot.x.toFixed(1)}" cy="${dot.y.toFixed(1)}" r="4"/>`).join('')}</g>
			<circle class="sample-pills__picked" r="6" hidden/>
		</svg>`;
		box.append(tip);
		tip.hidden = true;
	};
	const hide = () => { tip.hidden = true; box.querySelector('.sample-pills__picked')?.setAttribute('hidden', ''); };
	const pick = (event) => {
		const touch = event.pointerType !== 'mouse';
		const frame = box.getBoundingClientRect();
		const [px, py] = [event.clientX - frame.left, event.clientY - frame.top];
		let nearest = null;
		for (const dot of drawn) { const distance = Math.hypot(dot.x - px, dot.y - py); if (distance < (touch ? 70 : 40) && (!nearest || distance < nearest.distance)) nearest = { ...dot, distance }; }
		if (!nearest) return hide();
		const { point } = nearest;
		tip.innerHTML = `<strong>${escapeHtml(milligrams(point.mg))} ${escapeHtml(substance)}</strong><span>${escapeHtml(day(point.date))}</span><span>${escapeHtml(placeText(point))}</span>`;
		tip.hidden = false;
		const picked = box.querySelector('.sample-pills__picked');
		picked.setAttribute('cx', nearest.x); picked.setAttribute('cy', nearest.y); picked.removeAttribute('hidden');
		// Above the finger, which covers the dot itself.
		const gap = touch ? 34 : 12;
		tip.style.left = `${Math.max(0, Math.min(width - tip.offsetWidth, nearest.x - tip.offsetWidth / 2))}px`;
		tip.style.top = `${nearest.y - tip.offsetHeight - gap < -60 ? nearest.y + gap : nearest.y - tip.offsetHeight - gap}px`;
	};
	// With a mouse it follows the pointer. By touch it follows the finger and stays when that is lifted.
	let held = false;
	box.addEventListener('pointerdown', (event) => { held = true; pick(event); }, { signal });
	box.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse' || held) pick(event); }, { signal });
	box.addEventListener('pointerup', () => { held = false; }, { signal });
	box.addEventListener('pointercancel', () => { held = false; hide(); }, { signal });
	box.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') hide(); }, { signal });
	box.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
	document.addEventListener('pointerdown', (event) => { if (!box.contains(event.target)) hide(); }, { signal });
	const observer = new ResizeObserver(() => { if (box.clientWidth !== width) draw(); });
	observer.observe(box);
	signal.addEventListener('abort', () => observer.disconnect(), { once: true });
	draw();
};

/** Columns of equal width around most of the results, with the few far below and above in the outer two. */
const spreadOf = (amounts) => {
	const sorted = [...amounts].sort((a, b) => a - b);
	const [low, high] = [at(sorted, 0.05), at(sorted, 0.95)];
	const step = [1, 2, 5, 10, 20, 25, 50, 100, 200].find((size) => Math.floor(high / size) - Math.floor(low / size) < 6) || 500;
	const [first, last] = [Math.floor(low / step) * step, Math.floor(high / step) * step];
	const rows = [];
	for (let from = first; from <= last; from += step) {
		const inside = sorted.filter((mg) => (from === first || mg >= from) && (from === last || mg < from + step)).length;
		const below = from === first && sorted[0] < first;
		const above = from === last && sorted.at(-1) >= last + step;
		rows.push({ share: inside / sorted.length * 100, label: below && above ? 'All' : below ? `<${from + step}` : above ? `${from}+` : step === 1 ? `${from}` : `${from}–${from + step - 1}` });
	}
	return { rows, summary: { median: Math.round(at(sorted, 0.5)), low: Math.round(at(sorted, 0.1)), high: Math.round(at(sorted, 0.9)), max: Math.round(sorted.at(-1)) } };
};

const groupedBy = (results, nameOf) => {
	const groups = new Map();
	for (const result of results) { const name = nameOf(result); if (name) groups.set(name, [...(groups.get(name) || []), result]); }
	return [...groups].map(([label, inside]) => ({ label, inside })).sort((a, b) => b.inside.length - a.inside.length || a.label.localeCompare(b.label));
};
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const COLOUR_NOTE = 'What the lab wrote down or, without that, the colour in its photo. A pill between two colours counts for both.';
const list = new Intl.ListFormat('en');

/** Fills the Stats tab of `root`, and again after every choice. `chooseColour` is for a row of a colour; the page then calls `showColour`. */
export const showPillStats = (root, pill, signal, colour, chooseColour) => {
	const $ = (name) => root.querySelector(`[data-pills-${name}]`);
	// What these pills are; useColour() changes them when the chosen colour is something else.
	let { substance, main } = pill;
	const names = [...new Set(pill.contents.flatMap(({ name }) => name.split(' + ')))];
	const substanceColor = createStatColors(names.map((title) => ({ title, pwSlug: title.toLowerCase().replace(/[^a-z0-9]+/gu, '-') })), keyOf);
	// The bars of colours have that colour.
	const colorOf = (key) => PILL_COLOURS.find(({ value }) => `colour|${value}` === key)?.hex || substanceColor(key);
	const expanded = new Set();
	const tools = { colorOf, isListed: () => false, collapse: true, expanded };
	const sections = $('sections');
	const [chartBox, dotsBox, spreadBox, select] = [$('chart'), $('dots'), $('spread'), $('place')];
	const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--dosing-accent-foreground').trim() || '#42a5f5';

	const isMeasured = ({ mg }) => mg !== undefined;
	// What each view counts. A result where nothing was identified can't say what was in the pill.
	const VIEWS = {
		contents: { use: ({ outcome }) => outcome, kinds: [] },
		strength: { use: isMeasured, kinds: ['average', 'dots', 'spread'] },
		tested: { use: () => true, kinds: [] },
	};
	// What someone chose, and what is shown: a small place may not have every view or timeframe.
	const chosen = { view: 'contents', place: '', period: '', kind: 'average', colour };
	let state = { ...chosen };
	/** The results with the chosen colour. */
	let pills = pill.results;
	const useColour = () => {
		const own = pill.byColour?.[chosen.colour];
		({ substance, main } = own || pill);
		pills = chosen.colour ? pill.results.filter(({ colours }) => colours?.includes(chosen.colour)) : pill.results;
		if (own) pills = pills.map(({ mg, outcome, ...result }) => ({ ...result, ...own.results[result.code] }));
	};
	const pillWord = () => (state.colour ? `${pillColourWord(state.colour)} pill` : 'pill');

	const buttonsOf = (name) => [...root.querySelectorAll(`[data-pills-${name}]`)];
	const groups = { view: buttonsOf('view'), period: buttonsOf('period'), kind: buttonsOf('chart-kind') };
	const valueOf = (button) => button.dataset.pillsView || button.dataset.pillsPeriod || button.dataset.pillsChartKind;
	/** Shows only the choices that have something to show, and another one when the chosen one is not there. */
	const offer = (name, values) => {
		if (!values.includes(state[name])) state[name] = values.at(name === 'period' ? -1 : 0) || state[name];
		for (const button of groups[name]) {
			const active = valueOf(button) === state[name];
			button.hidden = !values.includes(valueOf(button));
			button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
		}
		groups[name][0].parentElement.hidden = values.length < 2;
	};

	const inPlace = (results) => {
		const [kind, country, city] = state.place.split('|');
		return !kind ? results : results.filter((result) => result.country === country && (!city || cityOf(result) === city));
	};
	const inPeriod = (results, period) => {
		if (period === 'all') return results;
		const cutoff = new Date(Date.now() - Number(period) * 365 * DAY).toISOString().slice(0, 10);
		return results.filter(({ date }) => date && date >= cutoff);
	};
	const placeName = () => state.place.split('|').slice(1).reverse().join(', ');
	const fillPlaces = () => {
		const option = (value, label, inside) => `<option value="${escapeHtml(value)}">${escapeHtml(label)} (${count(inside.length)})</option>`;
		const countries = groupedBy(pills, ({ country }) => country);
		select.innerHTML = option('', 'All countries', pills) + countries.map(({ label, inside }) => {
			const cities = groupedBy(inside, cityOf);
			return `<optgroup label="${escapeHtml(label)}">${option(`country|${label}`, cities.length > 1 ? `All ${label}` : label, inside)}${cities.length > 1 ? cities.map((city) => option(`city|${label}|${city.label}`, city.label, city.inside)).join('') : ''}</optgroup>`;
		}).join('');
		$('place-wrap').hidden = countries.length < 2 && groupedBy(pills, cityOf).length < 2;
		// The chosen place may have no pill of this colour.
		if (![...select.options].some(({ value }) => value === chosen.place)) chosen.place = '';
		select.value = chosen.place;
	};

	// Countries, or the cities of the chosen country. A row is a button that chooses it.
	const places = (results) => {
		const [kind, country] = state.place.split('|');
		if (kind === 'city') return [];
		return kind ? groupedBy(results, cityOf).map((row) => ({ ...row, location: `city|${country}|${row.label}` })) : groupedBy(results, (result) => result.country).map((row) => ({ ...row, location: `country|${row.label}` }));
	};
	const byColour = (results) => PILL_COLOURS.map(({ value, label }) => ({ label, location: `colour|${value}`, inside: results.filter(({ colours }) => colours?.includes(value)) })).filter(({ inside }) => inside.length).sort((a, b) => b.inside.length - a.inside.length);
	const placeWord = () => (state.place ? 'city' : 'country');
	/** Some labs only publish what was strong or unexpected; their numbers say less about all pills. */
	const pickedNote = (rows) => {
		const labels = rows.filter(({ inside }) => inside.filter(onlyPicked).length > inside.length / 2).map(({ label }) => (label === 'Netherlands' ? 'the Netherlands' : label));
		return labels.length ? `Labs in ${list.format(labels)} mostly publish pills that were strong, unexpected or dangerous, so this says less about all pills there.` : '';
	};

	const sectionsOf = (results, period) => {
		const parts = [];
		const add = (section) => { if (section.rows.length > (section.least || 0)) parts.push({ period, n: results.length, ...section }); };
		const rows = places(results);
		if (state.view === 'strength') {
			const averages = (all) => all.filter(({ inside }) => inside.length >= ENOUGH).map(({ label, inside, location }) => ({ label: capital(label), location, key: location.startsWith('colour|') ? location : undefined, value: Math.round(average(inside.map(({ mg }) => mg))), unit: 'mg/tablet', n: inside.length })).sort((a, b) => b.value - a.value);
			add({ id: 'strength-places', kind: 'amount', title: `Average by ${placeWord()}`, rows: averages(rows), least: 1, note: pickedNote(rows.filter(({ inside }) => inside.length >= ENOUGH)) });
			if (!state.colour) add({ id: 'strength-colours', kind: 'amount', title: 'Average by colour', rows: averages(byColour(results)), least: 1, n: results.filter(({ colours }) => colours).length, note: COLOUR_NOTE });
		} else if (state.view === 'contents') {
			const all = inPeriod(inPlace(pills), state.period);
			add({ id: 'contents', kind: 'share', title: 'What was in them', n: all.length, rows: pillContents(all.map(({ found }) => found), main).map(({ name, count: value }) => ({ key: name === 'Unknown substance' ? '' : keyOf(name.split(' + ')[0]), label: name === 'Unknown substance' ? 'Not identified' : name, value: percentOf(value, all.length), count: value })) });
			add({ id: 'contents-places', kind: 'share', title: `Contained ${main}, by ${placeWord()}`, least: 1, note: pickedNote(rows.filter(({ inside }) => inside.length >= ENOUGH)), rows: rows.filter(({ inside }) => inside.length >= ENOUGH).map(({ label, inside, location }) => ({ label, location, value: Math.round(percentOf(inside.filter(({ outcome }) => outcome !== 'absent').length, inside.length)), detail: `of ${plural(inside.length, 'sample', 'samples')}` })).sort((a, b) => b.value - a.value) });
		} else {
			add({ id: 'countries', kind: 'count', title: `Samples by ${placeWord()}`, rows: rows.map(({ label, inside, location }) => ({ label, location, count: inside.length })), note: 'Labs that publish more show up more. It doesn’t mean the pill is more common there.' });
			if (!state.colour) add({ id: 'colours', kind: 'count', title: 'Samples by colour', n: results.filter(({ colours }) => colours).length, least: 1, rows: byColour(results).map(({ label, location, inside }) => ({ label, location, key: location, count: inside.length })), note: COLOUR_NOTE });
			add({ id: 'labs', kind: 'count', title: 'Tested by', rows: groupedBy(results, ({ source }) => SAMPLE_SOURCE_CONFIG[source]?.label || source).map(({ label, inside }) => ({ label, count: inside.length })) });
		}
		const unnamed = pill.unnamed ? `${plural(pill.unnamed, 'result', 'results')} came without a name. The logo was recognised in the photo.` : '';
		return parts.map((section) => sectionMarkup(section, tools)).join('')
			+ (state.view === 'tested' && !state.place && !state.colour && (pill.also.length || unnamed) ? `<section class="sample-stat-section"><h2 class="dosely-section-label">What labs call it</h2><p class="sample-pills__names">${escapeHtml([pill.of?.name || pill.name, ...pill.also].join(' · '))}</p>${unnamed ? `<p class="sample-stat-section__note">${escapeHtml(unnamed)}</p>` : ''}</section>` : '');
	};

	let echarts = null;
	let chart = null;
	let dotsLife = null;
	let drawn = [[], ''];
	const drawSections = () => { sections.innerHTML = sectionsOf(...drawn); spreadColumns(sections); };
	const tooltipOf = (labels, series, notes) => (value) => {
		const index = Math.max(0, Math.min(labels.length - 1, Math.round(value)));
		const rows = series.filter(({ points }) => Number.isFinite(points[index]?.value));
		return `<div class="sample-stats-tooltip"><strong>${escapeHtml(periodLabel(labels[index]))}</strong>${rows.map(({ name, color, text, points }) => `<div><span><i style="background:${escapeHtml(color)}"></i>${escapeHtml(name)}</span><b>${escapeHtml(text(points[index].value))}</b></div>`).join('')}${notes(index).map((note) => `<small>${escapeHtml(note)}</small>`).join('')}</div>`;
	};

	/** The line or bars over time. Returns nothing when there are too few results for one. */
	const timelineOf = (results) => {
		const periods = periodsOf(results, ENOUGH);
		const labels = periods.map(({ label }) => label);
		const measured = periods.map(({ results: inside }) => plural(inside.length, 'sample', 'samples'));
		const few = (value) => ({ results: inside }) => ({ value: inside.length >= ENOUGH ? value(inside) : null });
		let series;
		let notes = (index) => [measured[index]];
		if (state.view === 'strength') {
			series = [{ id: 'average', name: `Average ${substance}`, color: colorOf(keyOf(substance)), connect: true, text: milligrams, points: periods.map(few((inside) => Math.round(average(inside.map(({ mg }) => mg))))) }];
			notes = (index) => { const amounts = periods[index].results.map(({ mg }) => mg); return [measured[index], amounts.length < ENOUGH ? 'Too few for an average' : `${milligrams(Math.min(...amounts)).replace(' mg', '')}–${milligrams(Math.max(...amounts))}`]; };
		} else if (state.view === 'contents') {
			const share = (test) => periods.map(few((inside) => Math.round(percentOf(inside.filter(test).length, inside.length))));
			const color = colorOf(keyOf(main));
			series = [
				{ id: 'present', name: `Contained ${main}`, color, connect: true, text: (value) => `${value}%`, points: share(({ outcome }) => outcome !== 'absent') },
				{ id: 'only', name: 'Only that', color, connect: true, dashed: true, text: (value) => `${value}%`, points: share(({ outcome }) => outcome === 'only') },
			];
		} else {
			series = [{ id: 'samples', name: 'Samples', color: accent(), text: count, points: periods.map(({ results: inside }) => ({ value: inside.length })) }];
			notes = () => [];
		}
		if (series[0].points.filter(({ value }) => value !== null).length < 2) return null;
		// Years before the first point would only be empty space.
		const start = series[0].points.findIndex(({ value }) => value !== null);
		if (start > 0) return { labels: labels.slice(start), series: series.map((one) => ({ ...one, points: one.points.slice(start) })), notes: (index) => notes(index + start) };
		return { labels, series, notes };
	};

	const show = () => {
		if (signal.aborted) return;
		state = { ...chosen };
		offer('view', Object.keys(VIEWS).filter((view) => inPlace(pills).some(VIEWS[view].use)));
		// Until someone chooses: all pills, and the strength of the last two years.
		state.period ||= state.view === 'strength' && pill.recent ? '2' : 'all';
		const use = VIEWS[state.view].use;
		const here = inPlace(pills).filter(use);
		offer('period', ['0.5', '1', '2', 'all'].filter((period, index, all) => {
			const size = inPeriod(here, period).length;
			return period === 'all' || size >= ENOUGH && size < here.length && size !== inPeriod(here, all[index + 1]).length;
		}));
		const results = inPeriod(here, state.period);
		const timeline = timelineOf(results);
		const kinds = VIEWS[state.view].kinds.filter((kind) => (kind === 'average' ? timeline : kind === 'dots' ? results.filter(({ date }) => date).length >= ENOUGH : results.length >= ENOUGH_FOR_SPREAD));
		offer('kind', kinds);
		const kind = kinds.length ? state.kind : '';

		const amounts = results.map(({ mg }) => mg);
		const dates = results.map(({ date }) => date).filter(Boolean).sort();
		const time = dates.length ? [...new Set([month(dates[0]), month(dates.at(-1))])].join(' – ') : '';
		const headline = (value, ...about) => { $('headline').innerHTML = `<strong>${escapeHtml(value)}</strong><span>${escapeHtml([...about, time, placeName()].filter(Boolean).join(' · '))}</span>`; };
		const mini = (label, value) => `<div><span class="dosely-section-label">${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
		const last = dates.length && mini('Last tested', month(dates.at(-1)));
		let facts = [];
		if (!results.length) headline('—', 'no results for this choice');
		else if (state.view === 'strength') {
			headline(milligrams(average(amounts)), amounts.length === 1 ? `${substance} in the one ${pillWord()} that was measured` : `average ${substance} per ${pillWord()}`);
			// The spread has these numbers itself.
			if (amounts.length > 1 && kind !== 'spread') facts = [mini('Lowest to highest', `${milligrams(Math.min(...amounts)).replace(' mg', '')}–${milligrams(Math.max(...amounts))}`), mini('Half are below', milligrams(at([...amounts].sort((a, b) => a - b), 0.5))), mini('Pills measured', count(amounts.length)), last];
		} else if (state.view === 'contents') {
			const share = (test) => shareText(results.filter(test).length, results.length);
			if (results.length === 1) headline(results[0].found, `in the one ${pillWord()} that was tested`);
			else headline(share(({ outcome }) => outcome === 'only'), `of these ${pillWord()}s contained only ${main}`);
			if (results.length > 1) facts = [mini(`${main} and something else`, share(({ outcome }) => outcome === 'more')), mini(`No ${main} in it`, share(({ outcome }) => outcome === 'absent')), mini('Samples compared', count(results.length)), last];
		} else {
			headline(count(results.length), `tested ${state.colour ? pillWord() : 'sample'}${results.length === 1 ? '' : 's'}`);
			facts = [mini('First tested', month(dates[0] || '')), last, mini('Countries', count(groupedBy(results, ({ country }) => country).length)), mini('Labs', count(groupedBy(results, ({ source }) => source).length))];
			if (!dates.length) facts = facts.slice(2);
		}
		$('summary').innerHTML = facts.filter(Boolean).join('');

		dotsLife?.abort();
		dotsLife = null;
		const line = timeline && (state.view !== 'strength' || kind === 'average') ? timeline : null;
		chartBox.hidden = !line;
		dotsBox.hidden = kind !== 'dots';
		spreadBox.hidden = kind !== 'spread';
		const notes = [];
		const legend = line && line.series.length > 1 ? line.series : [];
		$('legend').innerHTML = legend.map(({ name, color, dashed }) => `<span class="dosing-chart-legend__item" style="--legend-color:${escapeHtml(color)}"><span class="dosing-chart-legend__dot${dashed ? ' sample-stat-detail__dot--open' : ''}" aria-hidden="true"></span><span class="dosing-chart-legend__label">${escapeHtml(name)}</span></span>`).join('');
		if (line) {
			notes.push(`${readWord()} the chart to see each period.`);
			if (echarts) {
				chart ||= echarts.init(chartBox, null, { renderer: 'svg' });
				drawStatChart(chart, { labels: line.labels, series: line.series, bars: state.view === 'tested', isPercent: state.view === 'contents', tooltip: tooltipOf(line.labels, line.series, line.notes) });
			}
		}
		if (kind === 'dots') {
			dotsLife = new AbortController();
			const dose = commonPillDose(substance);
			dotsBox.style.setProperty('--dot-color', colorOf(keyOf(substance)));
			drawDots(dotsBox, results.filter(({ date }) => date), substance, dotsLife.signal);
			notes.push(`Each dot is one tested pill. ${readWord() === 'Hold' ? 'Touch one, or slide over the chart, to see it.' : 'Hover over one to see it.'}${dose ? ` The grey band is what one dose usually is, ${dose[0]}–${dose[1]} mg.` : ''}`);
		}
		if (kind === 'spread') spreadBox.innerHTML = sectionMarkup({ id: 'spread', kind: 'histogram', title: `mg ${substance} per pill`, n: amounts.length, substance: keyOf(substance), unit: 'mg/tablet', axis: 'mg per pill', ...spreadOf(amounts) }, tools);
		if (!line && !kind && results.length) notes.push('Too few results to draw a chart.');
		if (state.place && results.length && state.view !== 'tested') notes.push(pickedNote([{ label: state.place.split('|')[1], inside: results }]));
		$('hint').textContent = notes.filter(Boolean).join(' ');
		drawn = [results, dates.length ? `${dates[0].slice(0, 7)}|${dates.at(-1).slice(0, 7)}` : ''];
		drawSections();
	};

	for (const [name, buttons] of Object.entries(groups)) for (const button of buttons) button.addEventListener('click', () => { chosen[name] = valueOf(button); expanded.clear(); show(); }, { signal });
	const choosePlace = (place) => { chosen.place = place; select.value = place; expanded.clear(); show(); };
	select.addEventListener('change', () => choosePlace(select.value), { signal });
	sections.addEventListener('click', (event) => {
		const more = event.target.closest('[data-stats-more]');
		const go = event.target.closest('[data-stats-go]');
		if (more) toggleRows(more, expanded);
		if (!go) return;
		const [kind, chosenColour] = go.dataset.statsGo.split('|');
		if (kind === 'colour') chooseColour(chosenColour);
		else choosePlace(go.dataset.statsGo);
		$('headline').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
	}, { signal });

	// Everything risky that was ever found, whatever is chosen, red first. Four benzos with the same risk are one warning.
	const dangers = new Map();
	for (const result of [...pill.results.filter(({ danger }) => danger), ...pill.results.filter(({ notice }) => notice)]) dangers.set(result.about, [...(dangers.get(result.about) || []), result]);
	const labelOf = (found) => {
		if (found[0].notice) return `${list.format([...new Set(found.map(({ notice }) => notice))])} found`;
		const labels = [...new Set(found.map(({ danger }) => danger))];
		const dangerous = labels.map((label) => label.replace(/ (?:is|are) dangerous$/u, ''));
		return dangerous.length === 1 ? labels[0] : `${list.format(dangerous)} are dangerous`;
	};
	$('dangers').innerHTML = [...dangers].map(([about, found]) => warningCardHtml({ label: labelOf(found), body: escapeHtml(about), tone: found[0].notice ? 'warn' : 'danger', footer: escapeHtml(`Found in ${count(found.length)} of ${plural(pill.results.length, 'result', 'results')}${found[0].date ? `, last in ${month(found[0].date)}` : ''}`) })).join('');

	useColour();
	fillPlaces();
	$('stats').hidden = false;
	show();
	const resize = new ResizeObserver(() => chart?.resize());
	resize.observe(chartBox);
	const columns = watchColumns(sections, drawSections);
	const theme = new MutationObserver(show);
	theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
	signal.addEventListener('abort', () => { dotsLife?.abort(); resize.disconnect(); columns.disconnect(); theme.disconnect(); chart?.dispose(); }, { once: true });
	loadCharts().then((module) => { echarts = module; show(); }, () => { if (!signal.aborted) $('hint').textContent = 'The chart could not load. Check your connection and open this page again.'; });
	return {
		showColour: (next) => {
			if (next === chosen.colour) return;
			chosen.colour = next;
			expanded.clear();
			useColour();
			fillPlaces();
			show();
		},
	};
};
