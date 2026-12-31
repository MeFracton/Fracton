import { allowsDims, dimsVisibleForRange, unitSuffix } from '../lib/sample-dashboard.mjs';
import { buildSampleCards, buildSampleCategory } from '../lib/sample-insights.mjs';
import { SAMPLE_SOURCE_CONFIG } from '../lib/sample-sources.mjs';
import { sampleStatisticsSubstanceKey } from '../lib/sample-statistics.mjs';
import { sampleStatView } from '../lib/sample-stat-views.mjs';
import { readyCategory } from '../lib/sample-statistics-dataset.mjs';
import { rankSearchItems, renderSubstanceResultCard } from '../lib/search/dosing-search';
import { DIMS_STATISTICS, dimsDetectedFor, dimsMeasurementFor, dimsOutcomeFor } from '../lib/dims-statistics.mjs';
import { AGGREGATE_LOCATION_VALUES, locationLabel, serviceForLocation } from '../lib/euda-tedi-display.mjs';
import { createStatColors, escape, number, periodLabel, periodText, safeLink, samples, sectionMarkup, spreadColumns, toggleRows, watchColumns } from './sample-stat-sections.js';
import { chartTheme, drawStatChart, loadCharts, readWord } from './sample-stat-chart.js';
import { loadStatistics, loadStatisticsFile, loadSubstanceIndex } from './sample-statistics-store.js';

// Lets the screen update (also in a tab nobody is looking at) between two heavy steps.
const pause = () => new Promise((resolve) => { requestAnimationFrame(() => setTimeout(resolve)); setTimeout(resolve, 60); });
const onPages = (fn) => { document.addEventListener('astro:page-load', fn); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true }); else fn(); };

const DIMS_COLOR = '#c98500';
const accentColor = () => getComputedStyle(document.documentElement).getPropertyValue('--dosing-accent-foreground').trim() || '#42a5f5';
const amount = (value, unit) => number(value) + unitSuffix(unit).replace(' / tablet', '').replace(' / blotter', '');
const rangeText = (labels = []) => {
  const shown = labels.filter(Boolean);
  if (!shown.length) return '';
  const [first, last] = [shown[0], shown.at(-1)];
  if (/^\d{4} H1$/.test(first) && /^\d{4} H2$/.test(last)) return first.slice(0, 4) === last.slice(0, 4) ? first.slice(0, 4) : `${first.slice(0, 4)}–${last.slice(0, 4)}`;
  return periodText(`${first}|${last}`);
};
// DIMS gives one figure for a whole year: nothing to draw a line through.
const onlyYearly = (detail) => { const points = (detail?.series || []).flatMap((series) => series.points).filter((point) => Number.isFinite(point?.value)); return points.length > 0 && points.every((point) => point.annualAllocation); };
const drawSpark = (element, detail, color) => {
  if (!element) return;
  if (onlyYearly(detail)) detail = null;
  const points = (detail?.labels || []).map((label, index) => ({ label, value: detail.series[0]?.points[index]?.value })).filter(({ value }) => Number.isFinite(value));
  const span = element.nextElementSibling;
  if (points.length < 2) { element.innerHTML = ''; if (span) span.innerHTML = ''; return; }
  if (span) span.innerHTML = `<span>${escape(periodLabel(points[0].label))}</span><span>${escape(periodLabel(points.at(-1).label))}</span>`;
  const max = Math.max(...points.map(({ value }) => value), 1);
  const line = points.map(({ value }, index) => `${index / (points.length - 1) * 120},${27 - value / max * 25}`);
  element.innerHTML = `<path d="M0,28 L${line.join(' L')} L120,28 Z" fill="${color}" opacity=".12"/><polyline points="${line.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
};

// Some configured services have no imported results (yet); those are left out.
const servicesOf = (role, counts) => Object.values(SAMPLE_SOURCE_CONFIG).filter((source) => source.role === role && counts[source.id]);
const option = (value, label) => `<option value="${escape(value)}">${escape(label)}</option>`;
const fillLocations = (select, locations, view, selected, counts) => {
  if (view === 'warnings') select.innerHTML = option('', 'All warning services') + servicesOf('warning', counts).map((source) => option(`source|${source.id}`, source.label)).join('');
  else {
    const countries = new Map();
    for (const [country, city] of locations) { if (!countries.has(country)) countries.set(country, []); countries.get(country).push(city); }
    select.innerHTML = `${option('', 'All locations')}<optgroup label="Reports">${option(AGGREGATE_LOCATION_VALUES.tedi, 'All EUDA/TEDI locations')}${option(AGGREGATE_LOCATION_VALUES.dims, 'DIMS Netherlands')}</optgroup><optgroup label="Laboratory results">${option(AGGREGATE_LOCATION_VALUES.labs, 'All laboratories')}${servicesOf('individual', counts).map((source) => option(`source|${source.id}`, source.label)).join('')}</optgroup>${[...countries].map(([country, cities]) => `<optgroup label="${escape(country)}">${option(`country|${country}`, `All ${country}`)}${cities.map((city) => option(`city|${country}|${city}`, city)).join('')}</optgroup>`).join('')}`;
  }
  const found = [...select.options].some((entry) => entry.value === selected);
  select.value = found ? selected : '';
  return select.value;
};
const sourceRow = (link, text) => `<div class="sample-stats-source">${link}<span>${escape(text)}</span></div>`;

/** Search box with the substance list below it, shared by the tab and the detail pages. */
const bindPicker = ({ input, clear, results, body, backLabel, currentName, onPick, onClear }) => {
  let index = null;
  const sync = () => { if (input) input.value = currentName(); if (clear) clear.hidden = !currentName(); };
  const close = () => { sync(); input?.blur(); results.hidden = true; body.hidden = false; };
  const show = () => {
    results.hidden = false; body.hidden = true;
    if (!index) {
      results.innerHTML = '<p class="sample-stats-message">Loading substances…</p>';
      loadSubstanceIndex().then((items) => { index = items; if (!results.hidden) show(); }, () => { results.innerHTML = '<p class="sample-stats-message">The substances could not load. Check your connection and try again.</p>'; });
      return;
    }
    const query = input.value.trim() === currentName() ? '' : input.value.trim();
    const items = query ? rankSearchItems(index, query, { titleFields: ['title'], slugFields: ['pwSlug', 'tripSitSlug'], aliasFields: ['aliases'], searchFields: ['title', 'aliases', 'class'] }).map((result) => result.item) : index;
    results.innerHTML = `<button type="button" class="sample-stat-detail__cancel" data-stats-cancel>${escape(backLabel)}</button>${items.slice(0, 80).map((item) => renderSubstanceResultCard({ title: item.title, href: item.href, tags: item.tags, meta: item.class, element: 'button', attributes: { 'data-stats-choose': sampleStatisticsSubstanceKey(item.title) } })).join('') || '<p class="sample-stats-message">No substances found.</p>'}`;
  };
  results.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-stats-choose]');
    if (choice) onPick(choice.dataset.statsChoose);
    if (choice || event.target.closest('[data-stats-cancel]')) close();
  });
  clear?.addEventListener('click', () => { onClear(); close(); });
  input?.addEventListener('focus', () => { input.select(); show(); });
  input?.addEventListener('input', () => { if (!input.value.trim()) onClear(); show(); });
  input?.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  return { sync, close };
};

let overviewInstalled = false, detailInstalled = false;
// What was chosen when the detail page was opened, kept while switching between its views.
let openedWith;
export const installSampleOverview = () => {
  if (overviewInstalled) return; overviewInstalled = true;
  onPages(() => {
    const root = document.querySelector('[data-sample-overview]');
    if (!root || root.dataset.bound) return; root.dataset.bound = 'true';
    const $ = (selector) => root.querySelector(selector);
    const shell = root.closest('[data-samples-shell]'), select = $('[data-stats-location]'), status = $('[data-stats-status]');
    const params = new URLSearchParams(location.search);
    const state = { substance: params.get('substance')?.trim() || '', location: params.get('location')?.trim() || '' };
    let started = false, drawn = null, turn = 0;
    const nameOf = () => state.substance ? drawn?.from.resolver.name(state.substance) || state.substance : '';

    const syncLinks = () => {
      const url = new URL(location.href);
      for (const field of ['substance', 'location']) state[field] ? url.searchParams.set(field, state[field]) : url.searchParams.delete(field);
      history.replaceState(history.state, '', url);
      root.querySelectorAll('[data-stats-card]').forEach((card) => {
        const link = new URL(card.href, location.href);
        // Warnings are per service, not per place.
        for (const [field, value] of [['substance', state.substance], ['location', card.dataset.statsCard === 'warnings' ? '' : state.location]]) value ? link.searchParams.set(field, value) : link.searchParams.delete(field);
        card.href = `${link.pathname}${link.search}`;
      });
    };
    const setCard = (key, value, hint, detail, color) => {
      const card = $(`[data-stats-value="${key}"]`);
      card.textContent = value; card.classList.toggle('sample-stat-card__value--muted', value === '—');
      $(`[data-stats-hint="${key}"]`).textContent = hint;
      drawSpark($(`[data-stats-spark="${key}"]`), detail, color);
    };
    const paint = () => {
      if (!drawn) return;
      const { cards, from: { resolver, colorOf } } = drawn;
      const key = state.substance, place = state.location ? locationLabel(state.location) : '', color = key ? colorOf(key) : accentColor();
      const about = (...parts) => parts.filter(Boolean).join(' · ');
      const activity = cards.activity.now;
      // Until TEDI publishes a half-year, only a few services are in it. A line would show that as a fall.
      const { newerFrom, ...counted } = cards.activity.trend || {}, activityTrend = newerFrom ? { labels: counted.labels.slice(0, newerFrom), series: counted.series.map((series) => ({ points: series.points.slice(0, newerFrom) })) } : cards.activity.trend;
      setCard('activity', number(activity.total), about(key ? `sold as${activity.euda ? '' : ' or containing'} ${nameOf()}` : 'samples', rangeText(activity.labels), place), activityTrend, color);
      const content = cards.content.now, summary = content.summary || {};
      const average = Number.isFinite(summary.average) && summary.n >= 5 ? summary.average : summary.dimsValue;
      const subject = resolver.name(cards.subject), unit = content.unit || cards.unit;
      setCard('content', Number.isFinite(average) ? amount(average, unit) : '—',
        Number.isFinite(average) ? about(`average ${subject} ${unit === '%' ? 'purity' : unit === 'mg/tablet' ? 'per tablet' : unit === 'µg/blotter' ? 'per blotter' : 'strength'}`, rangeText(content.labels), summary.n ? `${number(summary.n)} measured` : '') : `not enough ${subject} measured`, cards.content.trend, colorOf(cards.subject));
      const sold = cards.soldAs.now, rate = sold?.summary?.presentRate;
      setCard('sold-as', Number.isFinite(rate) ? `${sold.summary.approximate ? '≈' : ''}${number(rate)}%` : '—',
        Number.isFinite(rate) ? about('contained what they were sold as', rangeText(sold.labels), Number.isFinite(sold.summary.n) ? samples(sold.summary.n) : '') : 'no results that can be compared', cards.soldAs.trend, color);
      const warnings = cards.warnings.now;
      setCard('warnings', number(warnings.total), about(key ? `naming ${nameOf()}` : 'published', rangeText(warnings.labels), place && 'all locations'), cards.warnings.trend, '#ff7043');
    };
    const fail = (error) => { root.removeAttribute('aria-busy'); status.hidden = false; status.textContent = `Some statistics could not load. Check your connection and reopen this tab to try again. (${error.message})`; };
    // The search and location answer at once; the numbers follow when they are there.
    const update = async () => {
      const run = ++turn;
      picker.sync(); select.value = state.location; syncLinks(); root.setAttribute('aria-busy', 'true');
      const waiting = setTimeout(() => { if (run === turn) { status.hidden = false; status.textContent = 'Loading results…'; } }, 400);
      try {
        const { context, overview, substance } = await loadStatistics({ ...state });
        await pause();
        // Something else was chosen in the meantime.
        if (run !== turn || !root.isConnected) return;
        state.substance = substance;
        const from = { ...context, colorOf: createStatColors(context.index, sampleStatisticsSubstanceKey) };
        // Without a filter the cards are ready-made. Warnings are per service, so a place doesn't change them.
        const cards = substance || state.location ? buildSampleCards({ ...context, key: substance, location: state.location }) : overview.cards;
        drawn = { from, cards: substance ? cards : { ...cards, warnings: overview.cards.warnings } };
        if ($('[data-stats-location-wrap]').hidden) { state.location = fillLocations(select, context.locations, 'activity', state.location, context.sources.counts); $('[data-stats-location-wrap]').hidden = false; }
        picker.sync(); syncLinks(); paint(); root.removeAttribute('aria-busy'); status.hidden = true;
      } catch (error) { if (run === turn) fail(error); } finally { clearTimeout(waiting); }
    };
    const set = (values) => { Object.assign(state, values); return update(); };
    const picker = bindPicker({ input: $('[data-stats-search]'), clear: $('[data-stats-clear]'), results: $('[data-stats-results]'), body: $('[data-stats-overview-body]'), backLabel: 'Back to statistics', currentName: nameOf, onPick: (substance) => set({ substance }), onClear: () => { if (state.substance) set({ substance: '' }); } });
    select.addEventListener('change', () => set({ location: select.value }));
    // Someone about to choose something: start loading before the tap is finished.
    root.addEventListener('pointerdown', (event) => {
      if (!started) return;
      if (event.target.closest('[data-stats-search-wrap]')) loadSubstanceIndex().catch(() => {});
      const card = event.target.closest('[data-stats-card]');
      if (card) { loadCharts().catch(() => {}); if (!state.substance && !state.location) loadStatisticsFile(`categories/${card.dataset.statsCard}`).catch(() => {}); }
    }, { passive: true });
    const load = () => {
      if (started || (shell && shell.dataset.activeTab !== 'stats')) return;
      started = true; void update();
    };
    const observer = new MutationObserver(load); if (shell) observer.observe(shell, { attributes: true, attributeFilter: ['data-active-tab'] });
    // Another theme only needs new colours, not new numbers.
    const themeObserver = new MutationObserver(paint); themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
    document.addEventListener('astro:before-swap', () => { observer.disconnect(); themeObserver.disconnect(); }, { once: true }); load();
  });
};

// What the Dutch report says, for whoever chose it. Everywhere else it is part of the shared result.
const dimsSnapshotMarkup = (key, state) => {
  if (!allowsDims(state.location) || !dimsVisibleForRange(state.range)) return '';
  const dims = DIMS_STATISTICS;
  let body = '';
  if (state.view === 'activity') {
    const mix = dims.sampleMix.filter((item) => !key || item.key === key);
    if (!mix.length) return '';
    body = `<p class="sample-stat-detail__dims-lead">Share of all samples in the Dutch yearly report, rounded as published.</p><div class="sample-stat-detail__dims-grid">${mix.map((item) => `<div><strong>${number(item.percentage)}%</strong><span>${escape(item.label)}</span></div>`).join('')}</div>${key ? '' : `<div class="sample-stat-detail__dims-nps"><span>New substances named in the report</span><small>${escape(dims.nps.join(' · '))}</small></div>`}`;
  } else if (state.view === 'content') {
    const item = dimsMeasurementFor(key, state.unit);
    if (!item) return '';
    const bands = state.unit === 'mg/tablet' && dims.distributions[key];
    body = `<p class="sample-stat-detail__dims-lead">${escape(item.note)}</p>${bands ? `<div class="sample-stat-detail__dims-grid">${bands.bands.map((band) => `<div><strong>${number(band.percentage)}%</strong><span>${escape(band.label)}, as MDMA base</span></div>`).join('')}</div>` : ''}<p class="sample-stat-detail__dims-note">${item.derived ? `The report gives <strong>${escape(amount(item.originalValue, item.originalUnit))}</strong> ${escape(item.originalBasis)}. Fracton multiplies that by ${escape(item.derived.conversionFactor)} to show ${escape(item.derived.basis)}.` : `Shown as reported: ${escape(item.originalBasis)}.`}</p>`;
  } else if (state.view === 'sold-as') {
    const entries = [...dimsDetectedFor(key), ...dimsOutcomeFor(key).filter((item) => item.kind === 'additional-content')];
    if (!entries.length) return '';
    body = `<ul class="sample-stat-detail__dims-list">${entries.map((item) => `<li><strong>${item.approximate ? '≈' : ''}${number(item.percentage)}%</strong><span>${escape(item.label)}<small>of ${escape(item.denominator)}</small></span></li>`).join('')}</ul>`;
  }
  return body && `<section class="sample-stat-detail__dims-snapshot"><div class="sample-stat-detail__dims-heading"><span>${safeLink(dims.source.url, `${dims.source.label} · 2025`)}</span><small>${number(dims.report.visitorCount)} visitors · ${number(dims.report.sampleCount)} samples</small></div>${body}</section>`;
};

export const installSampleStatisticsDetail = () => {
  if (detailInstalled) return; detailInstalled = true;
  onPages(async () => {
    const root = document.querySelector('[data-sample-stat-detail]');
    if (!root || root.dataset.bound) return; root.dataset.bound = 'true';
    const $ = (selector) => root.querySelector(selector);
    const params = new URLSearchParams(location.search);
    const state = { view: sampleStatView(params.get('view')).id, substance: params.get('substance') || '', range: ['6m', '1y', 'all'].includes(params.get('range')) ? params.get('range') : 'all', unit: params.get('unit') || 'mg/tablet', unitExplicit: Boolean(params.get('unit')), contentView: ['composition', 'distribution'].includes(params.get('mode')) ? params.get('mode') : 'trend', location: params.get('location') || '' };
    $('[data-stats-title]').textContent = sampleStatView(state.view).label;
    const select = $('[data-stats-location]'), sections = $('[data-stats-sections]');
    const expanded = new Set();
    let from, model, chart, ec, current, shown = [], disposed = false, turn = 0;
    const resolver = { key: (value) => from.resolver.key(value), name: (value) => from.resolver.name(value), isListed: (value) => from.resolver.isListed(value) }, colorOf = (key) => from.colorOf(key);
    const nameOf = () => state.substance ? from?.resolver.name(state.substance) || state.substance : '';
    const updateLinks = () => {
      const carry = (link, withLocation) => {
        const url = new URL(link.href, location.href);
        for (const [field, value] of [['substance', state.substance], ['location', withLocation && state.location]]) value ? url.searchParams.set(field, value) : url.searchParams.delete(field);
        link.href = `${url.pathname}${url.search}${url.hash}`;
      };
      const warnings = state.view === 'warnings';
      root.querySelectorAll('[data-stats-view-link]').forEach((link) => {
        carry(link, !warnings && link.dataset.statsViewLink !== 'warnings');
        link.dataset.statsViewLink === state.view ? link.setAttribute('aria-current', 'page') : link.removeAttribute('aria-current');
      });
    };
    // One step back, as Back does. With another substance or place chosen here, the overview opens with that instead.
    const chosen = () => JSON.stringify([state.substance.toLowerCase(), state.view === 'warnings' ? '' : state.location]);
    let opened = openedWith;
    openedWith = undefined;
    root.querySelectorAll('[data-stats-view-link]').forEach((link) => link.addEventListener('click', () => { openedWith = opened; }));
    $('[data-stats-back]').addEventListener('click', () => {
      const url = new URL(`${import.meta.env.BASE_URL}samples/?tab=stats`, location.href);
      if (state.substance) url.searchParams.set('substance', state.substance);
      if (state.location && state.view !== 'warnings') url.searchParams.set('location', state.location);
      if (!opened || chosen() === opened) window.__dosingBack(url.pathname + url.search);
      else window.__dosingNav(url.pathname + url.search, { history: 'replace', transition: 'back' });
    });
    const updateUrl = () => {
      const url = new URL(location.href);
      const values = { substance: state.substance, range: state.range !== 'all' && state.range, location: state.location, mode: state.contentView !== 'trend' && state.contentView, unit: state.view === 'content' && (state.unitExplicit || state.unit !== 'mg/tablet') && state.unit };
      for (const [field, value] of Object.entries(values)) value ? url.searchParams.set(field, value) : url.searchParams.delete(field);
      history.replaceState(history.state, '', url);
      updateLinks();
    };
    const setActive = (attribute, value) => root.querySelectorAll(`[${attribute}]`).forEach((button) => { const active = button.getAttribute(attribute) === value; button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; });
    const syncControls = () => {
      setActive('data-stats-period', state.range); setActive('data-stats-measure', state.unit);
      setActive('data-stats-content-view-button', state.contentView); setActive('data-stats-content-distribution-button', state.contentView);
      picker.sync(); select.value = state.location; updateUrl();
    };
    const asRowsView = () => ['composition', 'distribution'].includes(current.contentView);
    const seriesColor = (series) => series.source === 'dims' ? DIMS_COLOR : !series.key || series.key === 'total' ? (current.series.length > 1 && !series.source && state.view !== 'sold-as' ? chartTheme().text : accentColor()) : colorOf(String(series.key).replace(/-(?:tedi|dims)$/, ''));
    const labelOf = (id) => SAMPLE_SOURCE_CONFIG[id]?.label || id, newerNames = () => new Intl.ListFormat('en').format((current.newerSources || []).map(labelOf));
    const valueText = (value) => state.view === 'activity' || state.view === 'warnings' ? number(Math.round(value)) : amount(value, current.unit);
    const tooltip = (indexValue) => {
      const i = Math.max(0, Math.min(current.labels.length - 1, Math.round(indexValue)));
      const rows = current.series.map((series) => ({ series, point: series.points[i] })).filter(({ point }) => Number.isFinite(point?.value));
      if (!rows.length) return '';
      const counts = state.view === 'activity' || state.view === 'warnings';
      return `<div class="sample-stats-tooltip"><strong>${escape(periodLabel(current.labels[i]))}</strong>${rows.map(({ series, point }) => {
        const notes = [
          !counts && Number.isFinite(point.n) ? `${samples(point.n)}${point.cities ? ` · ${number(point.cities)} ${point.cities === 1 ? 'place' : 'places'}` : ''}` : counts && point.cities ? `${number(point.cities)} ${point.cities === 1 ? 'place' : 'places'}` : '',
          Number.isFinite(point.median) ? `half are below ${amount(point.median, current.unit)} · ${number(point.min)}–${amount(point.max, current.unit)}` : '',
          point.annualAllocation ? counts ? 'Half of the total for all of 2025' : 'One figure for all of 2025' : '',
          Number.isFinite(point.originalValue) && point.conversionFactor ? `reported as ${amount(point.originalValue, point.originalUnit)} ${point.originalBasis}` : '',
        ].filter(Boolean);
        return `<div><span><i style="background:${escape(seriesColor(series))}"></i>${escape(shortLabel(series))}</span><b>${point.approximate ? '≈' : ''}${escape(valueText(point.value))}</b></div>${notes.map((note) => `<small>${escape(note)}</small>`).join('')}`;
      }).join('')}${i >= current.newerFrom ? `<small>Only ${escape(newerNames())} so far</small>` : ''}</div>`;
    };
    const shortLabel = (series) => series.source === 'dims' ? 'DIMS Netherlands' : state.view === 'sold-as' && state.contentView === 'trend' ? series.dashed ? 'Only that' : 'Contained it' : ['activity', 'warnings'].includes(state.view) && (!series.key || series.key === 'total' || current.series.length === 1) ? state.view === 'warnings' ? 'All warnings' : 'All samples' : series.key && resolver.isListed(series.key) && state.view !== 'sold-as' && state.view !== 'content' && !state.substance ? resolver.name(series.key) : series.label;

    // Every service behind this page: those in the graph with their counts, then the others the lists use.
    const sourcesText = () => {
      const { tedi, reports = [] } = from.sources, used = new Map((current.sources || []).map((source) => [source.key, source.count]));
      for (const section of shown) for (const source of section.sources || []) if (!used.has(source)) used.set(source, null);
      const rows = [...used].map(([key, count]) => key === 'tedi' ? sourceRow(safeLink(tedi.url, tedi.label), Number.isFinite(count) ? number(count) : '')
        : sourceRow(safeLink(key === 'dims' ? DIMS_STATISTICS.source.url : SAMPLE_SOURCE_CONFIG[key]?.url, labelOf(key)), key === 'dims' && state.view !== 'activity' ? '2025 report' : Number.isFinite(count) ? number(count) : ''));
      // Their year runs from April to March, so they don't fit in the half-years above.
      if (state.view === 'activity' && !state.substance && !state.location) rows.push(...reports.map((report) => sourceRow(safeLink(report.url, report.label), `${number(report.count)}, not counted above`)));
      return rows.join('');
    };
    const methodText = () => {
      const parts = [], uses = (key) => current.sources?.some((source) => source.key === key) || shown.some((section) => section.sources?.includes(key));
      if (state.view === 'activity') parts.push('These are samples people chose to hand in. They do not show how much of a drug is used or sold.');
      if (state.view === 'warnings') parts.push('Services only publish warnings for strong, unexpected or worrying samples, so this does not show how common something is. One warning can name several substances. Warnings are not used for averages or for how often something was what it was sold as.');
      if (uses('tedi')) parts.push('EUDA/TEDI adds up drug-checking services in several European countries per half-year. Which services take part changes, so part of a rise or fall comes from that.');
      if (uses('tedi') && !state.location) parts.push('Results that other services publish themselves are added when TEDI has nothing from their country for that half-year, so no sample is counted twice.');
      if (current.euda && state.view === 'content') parts.push('Averages count every place by its number of measurements. TEDI does not say whether amounts are base or salt.');
      if (state.view === 'sold-as' && state.contentView === 'trend') parts.push('“Contained it” includes samples with something else in them too.');
      if (uses('dims') && state.view === 'activity') parts.push('The Dutch report only has a total for 2025, so half of it is in each half-year. Other years are missing, not zero.');
      if (current.directFallback) parts.push(state.view === 'content' ? 'A point needs at least 5 measured samples; estimates and ratios are left out.' : state.view === 'sold-as' ? 'A point needs at least 20 samples.' : 'Each sample counts once.');
      return parts.join(' ');
    };
    const paint = () => {
      if (!model || disposed) return;
      const key = state.substance, name = model.subject ? resolver.name(model.subject) : '', unit = () => current.unit || state.unit;
      current = { ...model.detail };
      const place = state.location ? locationLabel(state.location) : '';
      const summary = current.summary || {}, period = rangeText(current.labels);
      const snapshot = state.location === AGGREGATE_LOCATION_VALUES.dims || (current.dims && !current.euda) ? dimsSnapshotMarkup(key, state) : '';
      $('[data-stats-content-view]').hidden = !model.controls.canOthers;
      $('[data-stats-content-distribution-view]').hidden = !model.controls.canDistribution;
      $('[data-stats-content-mode]').hidden = state.view !== 'content' || model.controls.units.length < 2;
      root.querySelectorAll('[data-stats-measure]').forEach((button) => { button.hidden = !model.controls.units.includes(button.dataset.statsMeasure); });
      $('[data-stats-dims-snapshot]').innerHTML = snapshot; $('[data-stats-dims-snapshot]').hidden = !snapshot;
      const about = (...parts) => escape(parts.filter(Boolean).join(' · '));
      const mini = (label, value) => `<div><span class="dosely-section-label">${escape(label)}</span><strong>${escape(value)}</strong></div>`;
      const others = current.contentView !== 'composition' ? [] : current.labels.map((label, i) => { const point = current.series[0].points[i]; return { key: point.key || resolver.key(label), label, value: point.value, count: Number.isFinite(point.n) ? point.n : undefined, approximate: point.approximate, detail: point.denominatorLabel ? `of ${point.denominatorLabel}` : '' }; }).filter((row) => row.key !== key).sort((a, b) => b.value - a.value);
      // The number on the card counts the last year, the graph starts with all of them.
      const recent = model.latest, recently = (value) => recent && rangeText(recent.labels) && rangeText(recent.labels) !== period && value ? mini(/^\d{4}$/.test(rangeText(recent.labels)) ? `In ${rangeText(recent.labels)}` : rangeText(recent.labels), value) : '';
      let headline = '—', caption = '', facts = '';
      if (state.view === 'sold-as' && state.contentView === 'composition') {
        const [most] = others;
        headline = most ? `${most.approximate ? '≈' : ''}${number(most.value)}%` : '—';
        caption = most ? about(`of samples sold as ${name} contained ${most.label}, more than any other substance`, Number.isFinite(summary.n) ? samples(summary.n) : '2025', place) : about(`no other substances reported in ${name}`, place);
      } else if (state.view === 'content' && current.contentView === 'distribution') {
        headline = number(summary.n); caption = about(`${name} samples measured`, place);
      } else if (state.view === 'content') {
        const measured = Number.isFinite(summary.average) && summary.n >= 5, value = measured ? summary.average : summary.dimsValue;
        headline = Number.isFinite(value) ? escape(amount(value, unit())) : '—';
        caption = about(`average ${name} ${unit() === '%' ? 'purity' : unit() === 'mg/tablet' ? 'per tablet' : 'strength'}`, period, place);
        facts = [recently(recent?.summary?.n >= 5 && Number.isFinite(recent.summary.average) && amount(recent.summary.average, unit())), summary.n > 0 && mini('Samples measured', number(summary.n)), current.dutch && mini('Netherlands 2025', amount(current.dutch.value, unit())), measured && Number.isFinite(summary.median) && mini('Half are below', amount(summary.median, unit())), Number.isFinite(summary.min) && summary.n >= 5 && mini('Lowest to highest', `${number(summary.min)}–${amount(summary.max, unit())}`)].filter(Boolean).join('');
      } else if (state.view === 'sold-as') {
        headline = Number.isFinite(summary.presentRate) ? `${summary.approximate ? '≈' : ''}${number(summary.presentRate)}%` : '—';
        caption = about(key ? `of samples sold as ${name} contained it` : 'of samples contained what they were sold as', period, place);
        facts = [recently(Number.isFinite(recent?.summary?.presentRate) && !summary.approximate && `${number(recent.summary.presentRate)}%`), Number.isFinite(summary.onlyRate) && mini('Contained nothing else', `${number(summary.onlyRate)}%`), current.dutch && mini('Netherlands 2025', `${current.dutch.approximate ? '≈' : ''}${number(current.dutch.value)}%`), summary.n > 0 && mini('Samples compared', number(summary.n))].filter(Boolean).join('');
      } else {
        headline = number(current.total);
        caption = about(state.view === 'warnings' ? key ? `warnings naming ${name}` : 'published warnings' : key ? `samples sold as${current.euda ? '' : ' or containing'} ${name}` : 'tested samples', period, place);
        facts = recently(recent && number(recent.total));
      }
      $('[data-stats-headline]').innerHTML = `<strong>${headline}</strong><span>${caption}</span>`;
      $('[data-stats-summary]').innerHTML = facts;
      const tools = { colorOf, isListed: resolver.isListed };
      shown = model.sections.filter((section) => !(snapshot && section.sources.every((source) => source === 'dims')) && !(state.contentView === 'composition' && section.id === 'also-found'));
      drawSections();
      $('[data-stats-detail-sources]').innerHTML = sourcesText();
      $('[data-stats-method]').textContent = methodText();

      const yearly = onlyYearly(current) && !asRowsView();
      const hasPoints = !yearly && current.series.some((series) => series.points.some((point) => Number.isFinite(point.value)));
      // Years before the first point with enough results would only be empty space.
      const start = current.labels.findIndex((_, i) => current.series.some((series) => Number.isFinite(series.points[i]?.value)));
      if (start > 0 && !asRowsView()) current = { ...current, labels: current.labels.slice(start), series: current.series.map((series) => ({ ...series, points: series.points.slice(start) })), newerFrom: current.newerFrom > start ? current.newerFrom - start : undefined };
      const asRows = hasPoints && (current.contentView === 'composition' || current.contentView === 'distribution');
      $('[data-stats-bars]').hidden = !asRows; $('[data-stats-chart]').hidden = !hasPoints || asRows;
      $('[data-stats-table]').hidden = !hasPoints || asRows;
      if (asRows) {
        const points = current.series[0].points;
        $('[data-stats-bars]').innerHTML = sectionMarkup(current.contentView === 'distribution'
          ? { id: 'bands', kind: 'histogram', title: unit() === '%' ? 'Share per purity band' : 'Share per tablet strength', substance: model.subject, unit: unit(), rows: current.labels.map((label, i) => ({ label: label.replace(/\.0(?=%| )|\.9(?=%| )/g, '').replace(/%| mg/g, '').replace(' to ', '–').replace('300–1000', '300+'), share: points[i].value })) }
          : { id: 'others', kind: 'share', title: 'Other substances found', overlap: true, rows: others }, tools);
      }
      const newer = hasPoints && !asRows && current.newerFrom ? ` ${state.view === 'activity' ? 'Lighter bars' : 'Open points'} only have ${newerNames()} so far, because TEDI hasn't published those months yet.` : '';
      const american = hasPoints && !asRows && state.view === 'sold-as' && current.sources.find((source) => source.key === 'drugsdata')?.count >= current.total * 0.1 && current.euda ? ' Until the first half of 2024 this includes American samples, which differ from European ones, so part of the change after that comes from that.' : '';
      const year = DIMS_STATISTICS.report.from.slice(0, 4), dutch = hasPoints && state.view === 'activity' && current.euda && current.labels[0] < year && current.sources.find((source) => source.key === 'dims');
      const netherlands = dutch ? ` ${year} is so high because it includes the Netherlands: its ${number(dutch.count)} samples are only known for that year.` : '';
      $('[data-stats-chart-hint]').textContent = asRows ? '' : yearly ? 'The report has one figure for all of 2025, so there is no line to draw.' : hasPoints
        ? `${readWord()} the chart to see each period${current.labels.length > 24 ? '; drag the handles below it to see other years' : ''}.${netherlands}${newer}${american}`
        : current.total > 0 ? 'There are results, but too few per period for a reliable line.' : state.view === 'sold-as' && !key ? 'This source only reports this per substance. Choose one above.' : 'No results for this choice.';
      const legend = hasPoints && !asRows && current.series.length > 1 ? current.series : [];
      $('[data-stats-legend]').innerHTML = legend.map((series) => `<span class="dosing-chart-legend__item" style="--legend-color:${escape(seriesColor(series))}"><span class="dosing-chart-legend__dot${series.dashed ? ' sample-stat-detail__dot--open' : ''}" aria-hidden="true"></span><span class="dosing-chart-legend__label">${escape(shortLabel(series))}</span></span>`).join('');
      if (!hasPoints || asRows) { chart?.dispose(); chart = null; return; }
      $('[data-stats-table-body]').innerHTML = `<table><thead><tr><th scope="col">Period</th>${current.series.map((series) => `<th scope="col">${escape(shortLabel(series))}</th>`).join('')}</tr></thead><tbody>${current.labels.map((label, i) => [label, i]).reverse().filter(([, i]) => current.series.some((series) => Number.isFinite(series.points[i]?.value))).map(([label, i]) => `<tr><th scope="row">${escape(periodLabel(label))}</th>${current.series.map((series) => `<td>${Number.isFinite(series.points[i]?.value) ? escape(valueText(series.points[i].value)) : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      if (!ec) return;
      if (!chart) chart = ec.init($('[data-stats-chart]'), null, { renderer: 'svg' });
      drawStatChart(chart, {
        labels: current.labels, isPercent: current.unit === '%', newerFrom: current.newerFrom, tooltip,
        bars: state.view === 'activity' && current.labels.length <= 24 && !current.directFallback,
        series: current.series.map((series, i) => {
          const dashed = series.dashed || series.source === 'dims';
          return { id: `${series.key}-${i}`, name: shortLabel(series), color: seriesColor(series), points: series.points, dashed, connect: state.view === 'content' && !dashed && current.directFallback };
        }),
      });
    };
    const drawSections = () => { sections.innerHTML = shown.map((section) => sectionMarkup(section, { colorOf, isListed: resolver.isListed, collapse: true, expanded })).join(''); spreadColumns(sections); };
    const status = $('[data-stats-status]');
    const busy = (on) => { on ? root.setAttribute('aria-busy', 'true') : root.removeAttribute('aria-busy'); };
    const fail = (error) => { busy(false); if (disposed) return; status.hidden = false; status.textContent = `Statistics could not load. Check your connection and reopen this page to try again. (${error.message})`; };
    // The buttons answer at once; the numbers follow when they are there.
    const refresh = async () => {
      const run = ++turn;
      syncControls(); expanded.clear(); busy(true);
      const waiting = setTimeout(() => { if (run === turn && !disposed) { status.hidden = false; status.textContent = 'Loading results…'; } }, 400);
      try {
        const { context, files, substance } = await loadStatistics({ ...state });
        await pause();
        if (run !== turn || disposed) return;
        state.substance = substance; from = { ...context, colorOf: createStatColors(context.index, sampleStatisticsSubstanceKey) };
        model = files[0]?.choices ? readyCategory(files[0], state) : buildSampleCategory(context, state);
        state.unit = model.controls.unit; state.contentView = model.controls.contentView;
        if ($('[data-stats-location-wrap]').hidden) { state.location = fillLocations(select, from.locations, state.view, state.location, from.sources.counts); $('[data-stats-location-wrap]').hidden = false; }
        opened ??= chosen();
        syncControls(); paint(); status.hidden = true; busy(false);
      } catch (error) { if (run === turn) fail(error); } finally { clearTimeout(waiting); }
    };
    const pick = (key) => { Object.assign(state, { substance: key, unit: 'mg/tablet', unitExplicit: false }); return refresh(); };
    const picker = bindPicker({ input: $('[data-stats-search]'), clear: $('[data-stats-clear]'), results: $('[data-stats-results]'), body: $('[data-stats-detail-body]'), backLabel: 'Back to graph', currentName: nameOf, onPick: pick, onClear: () => { if (state.substance) pick(''); } });
    updateLinks();
    const bindPills = (attribute, field) => root.querySelectorAll(`[${attribute}]`).forEach((button) => button.addEventListener('click', () => { state[field] = button.getAttribute(attribute); if (field === 'unit') state.unitExplicit = true; refresh(); }));
    bindPills('data-stats-period', 'range'); bindPills('data-stats-measure', 'unit'); bindPills('data-stats-content-view-button', 'contentView'); bindPills('data-stats-content-distribution-button', 'contentView');
    select.addEventListener('change', () => { state.location = select.value; refresh(); });
    root.addEventListener('click', (event) => {
      const more = event.target.closest('[data-stats-more]'), substance = event.target.closest('[data-stats-pick]'), go = event.target.closest('[data-stats-go]');
      if (more) toggleRows(more, expanded);
      if (substance) pick(substance.dataset.statsPick);
      if (go) { state.location = go.dataset.statsGo; refresh(); }
      if (substance || go) $('[data-stats-headline]').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    const resize = new ResizeObserver(() => chart?.resize()); resize.observe($('[data-stats-chart]'));
    // Another theme or width only needs new colours and columns, not new numbers.
    const columns = watchColumns(sections, drawSections);
    const themeObserver = new MutationObserver(paint); themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
    document.addEventListener('astro:before-swap', () => { disposed = true; resize.disconnect(); columns.disconnect(); themeObserver.disconnect(); chart?.dispose(); }, { once: true });
    loadCharts().then((echarts) => { ec = echarts; paint(); }, fail);
    refresh();
  });
};
