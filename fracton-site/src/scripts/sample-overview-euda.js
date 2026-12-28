import {
  allowsDims, allowsTedi, buildEudaDistribution, buildPreferredDetail, decodeEuda, decodeEudaLocations, detailRowsFor, dimsHasDetected,
  dimsHasMeasurement, dimsHasOutcome, dimsVisibleForRange, directMeasurementUnits, eudaSupported, unitSuffix,
} from '../lib/sample-dashboard.mjs';
import { buildSampleCards, buildSampleInsights } from '../lib/sample-insights.mjs';
import { createSubstanceResolver, reconcileSampleLabels } from '../lib/sample-labels.mjs';
import { SAMPLE_SOURCE_CONFIG } from '../lib/sample-sources.mjs';
import { sampleStatisticsSubstanceKey } from '../lib/sample-statistics.mjs';
import { sampleStatView } from '../lib/sample-stat-views.mjs';
import { decodeSampleOverview } from '../lib/sample-statistics-transport.mjs';
import { rankSearchItems, renderSubstanceResultCard } from '../lib/search/dosing-search';
import { DIMS_STATISTICS, dimsDetectedFor, dimsMeasurementFor, dimsMeasurementsFor, dimsOutcomeFor } from '../lib/dims-statistics.mjs';
import { AGGREGATE_LOCATION_VALUES, aggregateSourceForLocation, locationLabel, normaliseAggregateMode, serviceForLocation, tediLocationFilter } from '../lib/euda-tedi-display.mjs';
import { createStatColors, escape, number, periodLabel, periodText, safeLink, samples, sectionMarkup } from './sample-stat-sections.js';

let dataPromise, eudaPromise, eudaLocationPromise, indexPromise;
const fetchJson = async (url) => { const response = await fetch(url); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); };
const loadData = (url) => dataPromise ||= fetchJson(url).then(async (raw) => {
  if (raw.encoding !== 'parts-v1') return decodeSampleOverview(raw);
  const records = [];
  for (let i = 0; i < raw.parts.length; i += 4) {
    const pages = await Promise.all(raw.parts.slice(i, i + 4).map((path) => fetchJson(new URL(path, new URL(url, location.href))).then(decodeSampleOverview)));
    pages.forEach((page) => records.push(...page.records));
  }
  return { ...raw, records };
}).catch((error) => { dataPromise = null; throw error; });
const loadEuda = (url) => eudaPromise ||= fetchJson(url).then(decodeEuda).catch((error) => { eudaPromise = null; throw error; });
const loadEudaLocations = (url) => eudaLocationPromise ||= fetchJson(url).then(decodeEudaLocations).catch((error) => { eudaLocationPromise = null; throw error; });
const loadIndex = () => indexPromise ||= fetchJson(`${import.meta.env.BASE_URL}substance-search.json`).catch((error) => { indexPromise = null; throw error; });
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
  const points = (detail?.labels || []).map((label, index) => ({ label, value: (detail.stacked ? detail.series : detail.series.slice(0, 1)).reduce((total, series) => { const value = series.points[index]?.value; return Number.isFinite(value) ? (total ?? 0) + value : total; }, null) })).filter(({ value }) => Number.isFinite(value));
  const span = element.nextElementSibling;
  if (points.length < 2) { element.innerHTML = ''; if (span) span.innerHTML = ''; return; }
  if (span) span.innerHTML = `<span>${escape(periodLabel(points[0].label))}</span><span>${escape(periodLabel(points.at(-1).label))}</span>`;
  const max = Math.max(...points.map(({ value }) => value), 1);
  const line = points.map(({ value }, index) => `${index / (points.length - 1) * 120},${27 - value / max * 25}`);
  element.innerHTML = `<path d="M0,28 L${line.join(' L')} L120,28 Z" fill="${color}" opacity=".12"/><polyline points="${line.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
};

// Some configured services have no imported results (yet). Once the records are in, those are left out.
const servicesOf = (role, data) => { const present = data && new Set(data.records.map((record) => record.sourceId)); return Object.values(SAMPLE_SOURCE_CONFIG).filter((source) => source.role === role && (present ? present.has(source.id) : source.status === 'available' && (role === 'warning' || source.eligible))); };
const option = (value, label) => `<option value="${escape(value)}">${escape(label)}</option>`;
const fillLocations = (select, locData, view, selected, data) => {
  if (view === 'warnings') select.innerHTML = option('', 'All warning services') + servicesOf('warning', data).map((source) => option(`source|${source.id}`, source.label)).join('');
  else {
    const countries = new Map();
    for (const [country, city] of locData?.locations || []) { if (!countries.has(country)) countries.set(country, []); countries.get(country).push(city); }
    select.innerHTML = `${option('', 'All locations')}<optgroup label="Reports">${option(AGGREGATE_LOCATION_VALUES.tedi, 'All EUDA/TEDI locations')}${option(AGGREGATE_LOCATION_VALUES.dims, 'DIMS Netherlands')}</optgroup><optgroup label="Laboratory results">${option(AGGREGATE_LOCATION_VALUES.labs, 'All laboratories')}${servicesOf('individual', data).map((source) => option(`source|${source.id}`, source.label)).join('')}</optgroup>${[...countries].map(([country, cities]) => `<optgroup label="${escape(country)}">${option(`country|${country}`, `All ${country}`)}${cities.map((city) => option(`city|${country}|${city}`, city)).join('')}</optgroup>`).join('')}`;
  }
  const found = [...select.options].some((entry) => entry.value === selected);
  select.value = found ? selected : '';
  return select.value;
};
const sourceRow = (link, text) => `<div class="sample-stats-source">${link}<span>${escape(text)}</span></div>`;

/** Search box with the substance list below it, shared by the tab and the detail pages. */
const bindPicker = ({ input, results, body, backLabel, getIndex, currentName, onPick, onClear }) => {
  const sync = () => { if (input) input.value = currentName(); };
  const close = () => { sync(); input?.blur(); results.hidden = true; body.hidden = false; };
  const show = () => {
    const index = getIndex();
    if (!index) return;
    const query = input.value.trim() === currentName() ? '' : input.value.trim();
    const items = query ? rankSearchItems(index, query, { titleFields: ['title'], slugFields: ['pwSlug', 'tripSitSlug'], aliasFields: ['aliases'], searchFields: ['title', 'aliases', 'class'] }).map((result) => result.item) : index;
    results.hidden = false; body.hidden = true;
    results.innerHTML = `<button type="button" class="sample-stat-detail__cancel" data-stats-cancel>${escape(backLabel)}</button>${items.slice(0, 80).map((item) => renderSubstanceResultCard({ title: item.title, href: item.href, tags: item.tags, meta: item.class, element: 'button', attributes: { 'data-stats-choose': sampleStatisticsSubstanceKey(item.title) } })).join('') || '<p class="sample-stats-message">No substances found.</p>'}`;
  };
  results.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-stats-choose]');
    if (choice) onPick(choice.dataset.statsChoose);
    if (choice || event.target.closest('[data-stats-cancel]')) close();
  });
  input?.addEventListener('focus', () => { input.select(); show(); });
  input?.addEventListener('input', () => { if (!input.value.trim()) onClear(); show(); });
  input?.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  return { sync, close };
};

let overviewInstalled = false, detailInstalled = false;
export const installSampleOverview = () => {
  if (overviewInstalled) return; overviewInstalled = true;
  onPages(() => {
    const root = document.querySelector('[data-sample-overview]');
    if (!root || root.dataset.bound) return; root.dataset.bound = 'true';
    const $ = (selector) => root.querySelector(selector);
    const shell = root.closest('[data-samples-shell]');
    const select = $('[data-stats-location]'), sections = $('[data-stats-sections]'), clear = $('[data-stats-clear]');
    const params = new URLSearchParams(location.search);
    const state = { substance: params.get('substance')?.trim() || '', location: params.get('location')?.trim() || '' };
    let started = false, index = null, resolver = null, euda = null, loc = null, data = null, colorOf = null;
    const nameOf = () => state.substance ? resolver?.name(state.substance) || state.substance : '';
    $('[data-stats-method-toggle]')?.addEventListener('click', (event) => { const panel = $('[data-stats-method-panel]'); panel.hidden = !panel.hidden; event.currentTarget.setAttribute('aria-expanded', String(!panel.hidden)); });

    const syncLinks = () => {
      const url = new URL(location.href);
      for (const field of ['substance', 'location']) state[field] ? url.searchParams.set(field, state[field]) : url.searchParams.delete(field);
      history.replaceState(history.state, '', url);
      root.querySelectorAll('[data-stats-card]').forEach((card) => {
        const link = new URL(card.href, location.href);
        for (const field of ['substance', 'location']) state[field] && !(field === 'location' && card.dataset.statsCard === 'warnings') ? link.searchParams.set(field, state[field]) : link.searchParams.delete(field);
        card.href = `${link.pathname}${link.search}`;
      });
    };
    const setCard = (key, value, hint, detail, color) => {
      const card = $(`[data-stats-value="${key}"]`);
      card.textContent = value; card.classList.toggle('sample-stat-card__value--muted', value === '—' || value === '…');
      $(`[data-stats-hint="${key}"]`).textContent = hint;
      drawSpark($(`[data-stats-spark="${key}"]`), detail, color);
    };
    const render = () => {
      if (!resolver || !euda || !loc) return;
      const key = state.substance, scope = aggregateSourceForLocation(state.location), place = state.location ? locationLabel(state.location) : '';
      const context = { data, euda, loc, resolver, key, location: state.location };
      const cards = buildSampleCards(context);
      const color = key ? colorOf(key) : accentColor();
      const about = (...parts) => parts.filter(Boolean).join(' · ');
      const wait = (detail) => detail ? '' : 'Loading…';
      const activity = cards.activity.now;
      setCard('total', activity ? number(activity.total) : '…', wait(activity) || about(key ? `sold as${activity.euda ? '' : ' or containing'} ${nameOf()}` : 'samples', rangeText(activity.labels), place), cards.activity.trend, color);
      const content = cards.content.now, summary = content?.summary || {};
      const average = Number.isFinite(summary.average) && summary.n >= 5 ? summary.average : summary.dimsValue;
      const subject = resolver.name(cards.subject), unit = content?.unit || cards.unit;
      setCard('content', content ? Number.isFinite(average) ? amount(average, unit) : '—' : '…',
        wait(content) || (Number.isFinite(average) ? about(`average ${subject} ${unit === '%' ? 'purity' : unit === 'mg/tablet' ? 'per tablet' : unit === 'µg/blotter' ? 'per blotter' : 'strength'}`, rangeText(content.labels), summary.n ? `${number(summary.n)} measured` : '') : `not enough ${subject} measured`), cards.content.trend, colorOf(cards.subject));
      const sold = cards.soldAs.now, rate = sold?.summary?.presentRate;
      setCard('soldas', sold ? Number.isFinite(rate) ? `${sold.summary.approximate ? '≈' : ''}${number(rate)}%` : '—' : '…',
        wait(sold) || (Number.isFinite(rate) ? about('contained what they were sold as', rangeText(sold.labels), Number.isFinite(sold.summary.n) ? samples(sold.summary.n) : '') : 'no results that can be compared'), cards.soldAs.trend, color);
      const warnings = cards.warnings.now;
      setCard('warnings', warnings ? number(warnings.total) : '…', wait(warnings) || about(key ? `naming ${nameOf()}` : 'published', rangeText(warnings.labels), place && 'all locations'), cards.warnings.trend, '#ff7043');
      const tools = { colorOf, isListed: resolver.isListed };
      sections.innerHTML = buildSampleInsights(context).map((section) => sectionMarkup(section, tools)).join('');
      clear.hidden = !key; clear.textContent = `Show all substances instead of ${nameOf()}`;
      const count = (role) => servicesOf(role, data).map((source) => sourceRow(safeLink(source.url, source.label), data ? number(data.records.filter((record) => record.sourceId === source.id).length) : '')).join('');
      $('[data-stats-sources]').innerHTML = `<p>Reports with totals</p>${sourceRow(safeLink(euda.url, euda.source), `${number(euda.activity.reduce((total, row) => total + row.samples, 0))} · ${euda.activity[0].period.slice(0, 4)}–${euda.activity.at(-1).period.slice(0, 4)}`)}${sourceRow(safeLink(DIMS_STATISTICS.source.url, DIMS_STATISTICS.source.label), `${number(DIMS_STATISTICS.report.sampleCount)} · 2025`)}<p>Laboratory results, one by one</p>${count('individual')}<p>Warning services</p>${count('warning')}`;
      root.dataset.scope = scope;
    };
    const setLocation = (value) => { state.location = value; select.value = value; syncLinks(); render(); };
    const setSubstance = (value) => { state.substance = value; picker.sync(); syncLinks(); render(); };
    const picker = bindPicker({ input: $('[data-stats-search]'), results: $('[data-stats-results]'), body: $('[data-stats-overview-body]'), backLabel: 'Back to statistics', getIndex: () => index, currentName: nameOf, onPick: setSubstance, onClear: () => { if (state.substance) { state.substance = ''; syncLinks(); render(); } } });
    select.addEventListener('change', () => setLocation(select.value));
    clear.addEventListener('click', () => setSubstance(''));
    const toTop = () => root.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    sections.addEventListener('click', (event) => {
      const pick = event.target.closest('[data-stats-pick]'), go = event.target.closest('[data-stats-go]');
      if (pick && pick.dataset.statsPick !== state.substance) { setSubstance(pick.dataset.statsPick); toTop(); }
      if (go?.dataset.statsGoView) {
        const link = new URL($(`[data-stats-card="${go.dataset.statsGoView}"]`).href); link.searchParams.set('location', go.dataset.statsGo);
        const anchor = Object.assign(document.createElement('a'), { href: `${link.pathname}${link.search}` }); root.append(anchor); anchor.click(); anchor.remove();
      } else if (go) { setLocation(go.dataset.statsGo); toTop(); }
    });
    const load = async () => {
      if (started || (shell && shell.dataset.activeTab !== 'stats')) return; started = true;
      const status = $('[data-stats-status]');
      try {
        // The reports are small, so they are on screen while the laboratory results still load.
        [euda, loc, index] = await Promise.all([loadEuda(root.dataset.eudaUrl), loadEudaLocations(root.dataset.eudaLocationUrl), loadIndex()]);
        if (!root.isConnected) return;
        resolver = createSubstanceResolver(index); colorOf = createStatColors(index, sampleStatisticsSubstanceKey);
        if (state.substance) state.substance = resolver.key(state.substance);
        state.location = fillLocations(select, loc, 'activity', state.location);
        $('[data-stats-location-wrap]').hidden = false;
        picker.sync(); syncLinks(); render();
        status.textContent = 'Loading laboratory results and warnings…';
        const records = await loadData(root.dataset.url);
        if (!root.isConnected) return;
        data = reconcileSampleLabels(records, resolver);
        state.location = fillLocations(select, loc, 'activity', state.location, data); syncLinks();
        render(); status.hidden = true;
      } catch (error) { status.hidden = false; status.textContent = `Some statistics could not load. Reopen this page to try again. (${error.message})`; started = false; }
    };
    const observer = new MutationObserver(load); if (shell) observer.observe(shell, { attributes: true, attributeFilter: ['data-active-tab'] });
    const themeObserver = new MutationObserver(render); themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
    document.addEventListener('astro:before-swap', () => { observer.disconnect(); themeObserver.disconnect(); }, { once: true }); load();
  });
};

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
    body = `<div class="sample-stat-detail__dims-value"><strong>${escape(amount(item.value, item.unit))}</strong><span>${escape(item.note)}</span></div>${bands ? `<div class="sample-stat-detail__dims-grid">${bands.bands.map((band) => `<div><strong>${number(band.percentage)}%</strong><span>${escape(band.label)}, as MDMA base</span></div>`).join('')}</div>` : ''}<p class="sample-stat-detail__dims-note">${item.derived ? `The report gives <strong>${escape(amount(item.originalValue, item.originalUnit))}</strong> ${escape(item.originalBasis)}. Fracton multiplies that by ${escape(item.derived.conversionFactor)} to show ${escape(item.derived.basis)}.` : `Shown as reported: ${escape(item.originalBasis)}.`}</p>`;
  } else if (state.view === 'sold-as') {
    const entries = [...dimsDetectedFor(key), ...dimsOutcomeFor(key).filter((item) => item.kind === 'additional-content')];
    if (!entries.length) return '';
    body = `<ul class="sample-stat-detail__dims-list">${entries.map((item) => `<li><strong>${item.approximate ? '≈' : ''}${number(item.percentage)}%</strong><span>${escape(item.label)}<small>of ${escape(item.denominator)}</small></span></li>`).join('')}</ul>`;
  }
  return body && `<section class="sample-stat-detail__dims-snapshot"><div class="sample-stat-detail__dims-heading"><span>${safeLink(dims.source.url, `${dims.source.label} · 2025`)}</span><small>${number(dims.report.visitorCount)} visitors · ${number(dims.report.sampleCount)} samples</small></div>${body}</section>`;
};

const SECTION_VIEWS = {
  activity: /^(?:handed-in|places|services|reports)$/,
  content: /^(?:strength|strength-places-.*|measured-.*)$/,
  'sold-as': /^(?:as-sold|also-found|instead.*|turned-up)$/,
  warnings: /^(?:warned|warning-services)$/,
};
const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
export const installSampleStatisticsDetail = () => {
  if (detailInstalled) return; detailInstalled = true;
  onPages(async () => {
    const root = document.querySelector('[data-sample-stat-detail]');
    if (!root || root.dataset.bound) return; root.dataset.bound = 'true';
    const $ = (selector) => root.querySelector(selector);
    const params = new URLSearchParams(location.search);
    const state = { view: sampleStatView(params.get('view')).id, substance: params.get('substance') || '', range: ['6m', '1y', 'all'].includes(params.get('range')) ? params.get('range') : 'all', unit: params.get('unit') || 'mg/tablet', unitExplicit: Boolean(params.get('unit')), contentView: ['composition', 'distribution'].includes(params.get('mode')) ? params.get('mode') : 'trend', location: params.get('location') || '' };
    // These two need a substance. One nobody picked doesn't come along to the other statistics.
    let picked = Boolean(state.substance);
    if (['content', 'sold-as'].includes(state.view) && !picked) state.substance = 'mdma';
    $('[data-stats-title]').textContent = sampleStatView(state.view).label;
    const select = $('[data-stats-location]'), sections = $('[data-stats-sections]');
    let dataset, euda, locData, index, resolver, colorOf, chart, ec, current, disposed = false, resize, themeObserver;
    const nameOf = () => state.substance ? resolver?.name(state.substance) || state.substance : '';
    const updateLinks = () => {
      const carry = (link, withLocation) => {
        const url = new URL(link.href, location.href);
        for (const [field, value] of [['substance', picked && state.substance], ['location', withLocation && state.location]]) value ? url.searchParams.set(field, value) : url.searchParams.delete(field);
        link.href = `${url.pathname}${url.search}${url.hash}`;
      };
      const warnings = state.view === 'warnings';
      carry($('[data-stats-back]'), !warnings);
      root.querySelectorAll('[data-stats-view-link]').forEach((link) => {
        carry(link, !warnings && link.dataset.statsViewLink !== 'warnings');
        link.dataset.statsViewLink === state.view ? link.setAttribute('aria-current', 'page') : link.removeAttribute('aria-current');
      });
    };
    const updateUrl = () => {
      const url = new URL(location.href);
      const values = { substance: state.substance, range: state.range !== 'all' && state.range, location: state.location, mode: state.contentView !== 'trend' && state.contentView, unit: state.view === 'content' && (state.unitExplicit || state.unit !== 'mg/tablet') && state.unit };
      for (const [field, value] of Object.entries(values)) value ? url.searchParams.set(field, value) : url.searchParams.delete(field);
      history.replaceState(history.state, '', url);
      updateLinks();
    };
    const setActive = (attribute, value) => root.querySelectorAll(`[${attribute}]`).forEach((button) => { const active = button.getAttribute(attribute) === value; button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; });
    const syncControls = () => {
      const key = state.substance, scope = aggregateSourceForLocation(state.location), service = serviceForLocation(state.location), labs = scope === 'labs';
      const reported = eudaSupported(key) && !labs;
      const units = reported ? new Set(key === 'mdma' ? ['mg/tablet', '%'] : ['%'])
        : new Set([...directMeasurementUnits(dataset, key, service), ...(labs ? [] : dimsMeasurementsFor(key).map((item) => item.unit))]);
      // The unit with the most results comes first.
      if (!units.has(state.unit) || (!reported && !state.unitExplicit)) state.unit = [...units][0] || state.unit;
      const canOthers = reported || (!labs && dimsVisibleForRange(state.range) && (dimsHasDetected(key) || dimsHasOutcome(key)));
      const kind = state.unit === 'mg/tablet' ? 'tablet-content' : 'purity';
      const canDistribution = state.view === 'content' && reported && allowsTedi(state.location) && detailRowsFor(euda, locData, key, { unit: state.unit, location: tediLocationFilter(state.location) }).some((row) => row.distributionKind === kind && Array.isArray(row.distribution) && row.distribution.some(Number.isFinite));
      state.contentView = normaliseAggregateMode({ view: state.view, requested: state.contentView, canSoldAsView: canOthers, canDistribution });
      $('[data-stats-content-view]').hidden = state.view !== 'sold-as' || !canOthers;
      $('[data-stats-content-distribution-view]').hidden = !canDistribution;
      $('[data-stats-content-mode]').hidden = state.view !== 'content' || units.size < 2;
      root.querySelectorAll('[data-stats-measure]').forEach((button) => { button.hidden = !units.has(button.dataset.statsMeasure); });
      setActive('data-stats-period', state.range); setActive('data-stats-measure', state.unit);
      setActive('data-stats-content-view-button', state.contentView); setActive('data-stats-content-distribution-button', state.contentView);
      updateUrl();
    };
    const asRowsView = () => ['composition', 'distribution'].includes(current.contentView);
    const theme = () => { const css = getComputedStyle(document.documentElement); const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback; return { text: read('--fracton-text', '#e5e7eb'), axis: read('--fracton-text-muted', '#9ca3af'), line: read('--fracton-surface-muted', '#333'), bg: read('--fracton-surface-nav', '#121620'), border: read('--fracton-border', '#3a4250') }; };
    const seriesColor = (series) => series.source === 'dims' ? DIMS_COLOR : !series.key || series.key === 'total' ? (current.series.length > 1 && !series.source ? theme().text : accentColor()) : colorOf(String(series.key).replace(/-(?:tedi|dims)$/, ''));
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
      }).join('')}${current.stacked && rows.length > 1 ? `<div><span>Together</span><b>${valueText(rows.reduce((total, { point }) => total + point.value, 0))}</b></div>` : ''}</div>`;
    };
    const shortLabel = (series) => series.source === 'dims' ? 'DIMS Netherlands' : series.source === 'tedi' ? 'EUDA/TEDI' : state.view === 'sold-as' && state.contentView === 'trend' ? series.dashed ? 'Only that' : 'Contained it' : ['activity', 'warnings'].includes(state.view) && (!series.key || series.key === 'total' || current.series.length === 1) ? state.view === 'warnings' ? 'All warnings' : 'All samples' : series.key && resolver.isListed(series.key) && state.view !== 'sold-as' && state.view !== 'content' && !state.substance ? resolver.name(series.key) : series.label;

    const sourcesText = () => (current.sources || []).map((source) => {
      if (source.key === 'tedi') return sourceRow(safeLink(euda.url, euda.source), Number.isFinite(source.count) ? number(source.count) : '');
      if (source.key === 'dims') return sourceRow(safeLink(DIMS_STATISTICS.source.url, DIMS_STATISTICS.source.label), '2025 report');
      return sourceRow(safeLink(SAMPLE_SOURCE_CONFIG[source.key]?.url, source.label), number(source.count));
    }).join('');
    const methodText = () => {
      const parts = [];
      const tedi = current.sources?.some((source) => source.key === 'tedi'), dims = current.sources?.some((source) => source.key === 'dims');
      if (state.view === 'activity') parts.push('These are samples people chose to hand in. They do not show how much of a drug is used or sold.');
      if (state.view === 'warnings') parts.push('Services only publish warnings for strong, unexpected or worrying samples, so this does not show how common something is. One warning can name several substances.');
      if (tedi) parts.push('EUDA/TEDI adds up drug-checking services in several European countries per half-year. Which services take part changes, so part of a rise or fall comes from that. Its samples can also be in the laboratory results, so the two are never added together.');
      if (tedi && state.view === 'content') parts.push('Averages count every place by its number of measurements. TEDI does not say whether amounts are base or salt.');
      if (tedi && state.view === 'sold-as' && state.contentView === 'trend') parts.push('“Contained it” includes samples with something else in them too.');
      if (dims) parts.push(state.view === 'activity' ? 'DIMS only publishes a total for 2025, so half of it is drawn in each half-year. Earlier years are missing, not zero.' : 'DIMS only publishes one figure for 2025, which is drawn at both half-years. It stays a separate line because it does not say how many samples were measured.');
      if (current.directFallback) parts.push(state.view === 'content' ? 'Single results that measured an amount or purity. A point needs at least 5 of them; estimates and ratios are left out.' : state.view === 'sold-as' ? 'Single results that name what the sample was sold as. A point needs at least 20 of them.' : 'Single results from laboratories that publish them one by one. Each sample counts once.');
      return parts.join(' ');
    };
    const render = () => {
      if (!dataset || disposed) return;
      const key = state.substance, name = nameOf(), unit = () => current.unit || state.unit;
      current = buildPreferredDetail(dataset, euda, locData, state, DIMS_STATISTICS, resolver);
      current.stacked = state.view === 'activity' && current.series.some((series) => series.source === 'dims') && current.series.length > 1;
      const place = state.location ? locationLabel(state.location) : '';
      const summary = current.summary || {}, period = rangeText(current.labels);
      const snapshot = dimsSnapshotMarkup(key, state);
      picker.sync();
      $('[data-stats-status]').hidden = true;
      $('[data-stats-dims-snapshot]').innerHTML = snapshot; $('[data-stats-dims-snapshot]').hidden = !snapshot;
      const about = (...parts) => escape(parts.filter(Boolean).join(' · '));
      const mini = (label, value) => `<div><span class="dosely-section-label">${escape(label)}</span><strong>${escape(value)}</strong></div>`;
      const others = current.contentView !== 'composition' ? [] : current.labels.map((label, i) => { const point = current.series[0].points[i]; return { key: point.key || resolver.key(label), label, value: point.value, count: Number.isFinite(point.n) ? point.n : undefined, approximate: point.approximate, detail: point.denominatorLabel ? `of ${point.denominatorLabel}` : '' }; }).filter((row) => row.key !== key).sort((a, b) => b.value - a.value);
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
        caption = about(`average ${name} ${unit() === '%' ? 'purity' : unit() === 'mg/tablet' ? 'per tablet' : 'strength'}`, period, place || (current.euda ? 'EUDA/TEDI' : ''));
        facts = [Number.isFinite(summary.n) && mini('Measured', samples(summary.n)), measured && !snapshot && Number.isFinite(summary.dimsValue) && mini('DIMS Netherlands 2025', amount(summary.dimsValue, unit())), measured && Number.isFinite(summary.median) && mini('Half are below', amount(summary.median, unit())), Number.isFinite(summary.min) && summary.n >= 5 && mini('Lowest to highest', `${number(summary.min)}–${amount(summary.max, unit())}`)].filter(Boolean).join('');
      } else if (state.view === 'sold-as') {
        headline = Number.isFinite(summary.presentRate) ? `${summary.approximate ? '≈' : ''}${number(summary.presentRate)}%` : '—';
        caption = about(`of samples sold as ${name} contained it`, period, place);
        facts = [Number.isFinite(summary.onlyRate) && mini('Contained nothing else', `${number(summary.onlyRate)}%`), Number.isFinite(summary.n) && mini('Compared', samples(summary.n))].filter(Boolean).join('');
      } else {
        headline = number(current.total);
        caption = about(state.view === 'warnings' ? key ? `warnings naming ${name}` : 'published warnings' : key ? `samples sold as${current.euda ? '' : ' or containing'} ${name}` : 'tested samples', period, place);
        if (current.sources?.length > 1) facts = current.sources.slice(0, 6).map((source) => mini(source.key === 'tedi' ? 'EUDA/TEDI' : source.label, number(source.count))).join('');
      }
      $('[data-stats-headline]').innerHTML = `<strong>${headline}</strong><span>${caption}</span>`;
      $('[data-stats-summary]').innerHTML = facts;
      $('[data-stats-detail-sources]').innerHTML = sourcesText();
      $('[data-stats-method]').textContent = methodText();
      const tools = { colorOf, isListed: resolver.isListed };
      const shown = buildSampleInsights({ data: dataset, euda, loc: locData, resolver, key, location: state.view === 'warnings' ? '' : state.location, warningService: state.view === 'warnings' ? serviceForLocation(state.location) : '' })
        .filter((section) => SECTION_VIEWS[state.view].test(section.id) && !(snapshot && section.source === 'DIMS Netherlands') && !(state.contentView === 'composition' && section.id === 'also-found'));
      sections.innerHTML = shown.map((section) => sectionMarkup(section, tools)).join('');

      const yearly = onlyYearly(current) && !asRowsView();
      const hasPoints = !yearly && current.series.some((series) => series.points.some((point) => Number.isFinite(point.value)));
      // Years before the first point with enough results would only be empty space.
      const start = current.labels.findIndex((_, i) => current.series.some((series) => Number.isFinite(series.points[i]?.value)));
      if (start > 0 && !asRowsView()) current = { ...current, labels: current.labels.slice(start), series: current.series.map((series) => ({ ...series, points: series.points.slice(start) })) };
      const asRows = hasPoints && (current.contentView === 'composition' || current.contentView === 'distribution');
      $('[data-stats-bars]').hidden = !asRows; $('[data-stats-chart]').hidden = !hasPoints || asRows;
      $('[data-stats-table]').hidden = !hasPoints || asRows;
      if (asRows) {
        const points = current.series[0].points;
        $('[data-stats-bars]').innerHTML = sectionMarkup(current.contentView === 'distribution'
          ? { id: 'bands', kind: 'histogram', title: unit() === '%' ? 'Share per purity band' : 'Share per tablet strength', source: 'EUDA/TEDI', substance: key, unit: unit(), rows: current.labels.map((label, i) => ({ label: label.replace(/\.0(?=%| )|\.9(?=%| )/g, '').replace(/%| mg/g, '').replace(' to ', '–').replace('300–1000', '300+'), share: points[i].value })) }
          : { id: 'others', kind: 'share', title: 'Other substances found', source: current.dims ? 'DIMS Netherlands' : 'EUDA/TEDI', overlap: true, rows: others }, tools);
      }
      $('[data-stats-chart-hint]').textContent = asRows ? '' : yearly ? 'The report has one figure for all of 2025, so there is no line to draw.' : hasPoints
        ? `${canHover() ? 'Hover over' : 'Hold'} the chart to see each period${current.labels.length > 24 ? '; drag the handles below it to see other years' : ''}.`
        : current.total > 0 ? 'There are results, but too few per period for a reliable line.' : 'No results for this choice.';
      const legend = hasPoints && !asRows && current.series.length > 1 ? current.series : [];
      $('[data-stats-legend]').innerHTML = legend.map((series) => `<span class="dosing-chart-legend__item" style="--legend-color:${escape(seriesColor(series))}"><span class="dosing-chart-legend__dot${series.dashed ? ' sample-stat-detail__dot--open' : ''}" aria-hidden="true"></span><span class="dosing-chart-legend__label">${escape(shortLabel(series))}</span></span>`).join('');
      if (!hasPoints || asRows) { chart?.dispose(); chart = null; return; }
      $('[data-stats-table-body]').innerHTML = `<table><thead><tr><th scope="col">Period</th>${current.series.map((series) => `<th scope="col">${escape(shortLabel(series))}</th>`).join('')}</tr></thead><tbody>${current.labels.map((label, i) => [label, i]).reverse().filter(([, i]) => current.series.some((series) => Number.isFinite(series.points[i]?.value))).map(([label, i]) => `<tr><th scope="row">${escape(periodLabel(label))}</th>${current.series.map((series) => `<td>${Number.isFinite(series.points[i]?.value) ? escape(valueText(series.points[i].value)) : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      if (!chart) chart = ec.init($('[data-stats-chart]'), null, { renderer: 'svg' });
      const t = theme(), dense = current.labels.length > 24, bars = state.view === 'activity' && current.labels.length <= 24 && !current.directFallback;
      chart.setOption({
        animationDuration: 350,
        grid: { left: 4, right: 10, top: 14, bottom: dense ? 48 : 28, containLabel: true },
        tooltip: { trigger: 'axis', triggerOn: canHover() ? 'mousemove' : 'none', confine: true, axisPointer: { type: bars ? 'shadow' : 'line' }, backgroundColor: t.bg, borderColor: t.border, borderWidth: 1, textStyle: { color: t.text }, extraCssText: 'border-radius:12px;box-shadow:0 10px 24px rgba(0,0,0,.3);max-width:calc(100vw - 48px);', formatter: (items) => tooltip(items?.[0]?.dataIndex || 0) },
        xAxis: { type: 'category', boundaryGap: bars, data: current.labels, axisTick: { show: false }, axisLabel: { color: t.axis, fontSize: 11, hideOverlap: true, formatter: periodLabel }, axisLine: { lineStyle: { color: t.border } } },
        yAxis: { type: 'value', min: 0, max: current.unit === '%' ? 100 : undefined, minInterval: 1, axisLabel: { color: t.axis, fontSize: 11, formatter: (value) => current.unit === '%' ? `${value}%` : number(value) }, splitLine: { lineStyle: { color: t.line } } },
        dataZoom: dense ? [{ type: 'slider', height: 18, bottom: 4, startValue: Math.max(0, current.labels.length - 36), endValue: current.labels.length - 1, labelFormatter: (_, label) => periodLabel(label), borderColor: t.border, textStyle: { color: t.axis }, dataBackground: { lineStyle: { color: t.axis }, areaStyle: { color: t.line } } }] : [],
        series: current.series.map((series, i) => {
          const color = seriesColor(series), data = series.points.map((point) => Number.isFinite(point.value) ? point.value : null);
          if (bars) return { id: `${series.key}-${i}`, name: shortLabel(series), type: 'bar', stack: current.stacked ? 'samples' : undefined, data, barMaxWidth: 34, itemStyle: { color, borderColor: t.bg, borderWidth: current.stacked ? 1 : 0, borderRadius: i === current.series.length - 1 || !current.stacked ? [4, 4, 0, 0] : 0 } };
          const dashed = series.dashed || series.source === 'dims';
          return { id: `${series.key}-${i}`, name: shortLabel(series), type: 'line', data, connectNulls: state.view === 'content' && !dashed && current.directFallback, showSymbol: current.labels.length <= 24 || data.filter((value) => value !== null).length < 24, symbol: 'circle', symbolSize: 6, lineStyle: { color, width: 2, type: dashed ? 'dashed' : 'solid' }, itemStyle: { color }, areaStyle: current.series.length === 1 ? { color, opacity: 0.12 } : undefined };
        }),
      }, { notMerge: true, replaceMerge: ['series', 'dataZoom'] });
      if (!canHover()) { chart.__dosingHoldTooltipContent = tooltip; window.dosingBindHoldTooltip?.(chart); }
      chart.resize();
    };
    const refresh = () => { syncControls(); render(); };
    const pick = (key) => { state.substance = key; picked = true; state.unitExplicit = false; refresh(); };
    const picker = bindPicker({ input: $('[data-stats-search]'), results: $('[data-stats-results]'), body: $('[data-stats-detail-body]'), backLabel: 'Back to graph', getIndex: () => index, currentName: nameOf, onPick: pick, onClear: () => { if (['content', 'sold-as'].includes(state.view)) return; state.substance = ''; picked = false; refresh(); } });
    updateLinks();
    const bindPills = (attribute, field) => root.querySelectorAll(`[${attribute}]`).forEach((button) => button.addEventListener('click', () => { state[field] = button.getAttribute(attribute); if (field === 'unit') state.unitExplicit = true; refresh(); }));
    bindPills('data-stats-period', 'range'); bindPills('data-stats-measure', 'unit'); bindPills('data-stats-content-view-button', 'contentView'); bindPills('data-stats-content-distribution-button', 'contentView');
    select.addEventListener('change', () => { state.location = select.value; refresh(); });
    sections.addEventListener('click', (event) => {
      const substance = event.target.closest('[data-stats-pick]'), go = event.target.closest('[data-stats-go]');
      if (substance) pick(substance.dataset.statsPick);
      if (go) { state.location = select.value = go.dataset.statsGo; refresh(); }
      if (substance || go) $('[data-stats-headline]').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    document.addEventListener('astro:before-swap', () => { disposed = true; resize?.disconnect(); themeObserver?.disconnect(); chart?.dispose(); }, { once: true });
    try {
      const [data, eudaData, locationData, searchIndex, module] = await Promise.all([loadData(root.dataset.url), loadEuda(root.dataset.eudaUrl), loadEudaLocations(root.dataset.eudaLocationUrl), loadIndex(), import('../lib/client/echarts')]);
      if (disposed) return;
      euda = eudaData; locData = locationData; index = searchIndex; ec = module.echarts;
      resolver = createSubstanceResolver(index); colorOf = createStatColors(index, sampleStatisticsSubstanceKey);
      dataset = reconcileSampleLabels(data, resolver);
      if (state.substance) state.substance = resolver.key(state.substance);
      state.location = fillLocations(select, locData, state.view, state.location, dataset);
      $('[data-stats-location-wrap]').hidden = false;
      refresh();
      resize = new ResizeObserver(() => chart?.resize()); resize.observe($('[data-stats-chart]'));
      themeObserver = new MutationObserver(render); themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
    } catch (error) { if (!disposed) { $('[data-stats-status]').hidden = false; $('[data-stats-status]').textContent = `Statistics could not load (${error.message}). Reopen this page to try again.`; } }
  });
};
