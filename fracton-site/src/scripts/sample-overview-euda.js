import {
  allowsDims,
  allowsTedi,
  buildAliasMap,
  buildEudaContent,
  buildPreferredDetail,
  decodeEuda,
  decodeEudaLocations,
  detailRowsFor,
  dimsHasDetected,
  dimsHasMeasurement,
  dimsHasOutcome,
  dimsVisibleForRange,
  directMeasurementUnits,
  eudaSupported,
  reconcileDatasetAliases,
  sampleOverviewHighlights,
  unitSuffix,
} from '../lib/sample-dashboard.mjs';
import { buildSampleHome, buildSampleDetail, sampleStatisticsSubstanceKey } from '../lib/sample-statistics.mjs';
import { sampleStatView } from '../lib/sample-stat-views.mjs';
import { decodeSampleOverview } from '../lib/sample-statistics-transport.mjs';
import { rankSearchItems, renderSubstanceResultCard } from '../lib/search/dosing-search';
import { getOrAssignSubstanceColor } from '../lib/preferences/substance-colors';
import { DIMS_STATISTICS, dimsDetectedFor, dimsMeasurementFor, dimsMeasurementsFor, dimsOutcomeFor } from '../lib/dims-statistics.mjs';
import {
  AGGREGATE_LOCATION_VALUES,
  aggregateSourceForLocation,
  locationLabel,
  normaliseAggregateMode,
  tediLocationFilter,
} from '../lib/euda-tedi-display.mjs';

const escape = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const number = (n) => Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: n > 0 && n < 1 ? 3 : 1 }) : '—';
const round = (n, digits = 1) => Number.isFinite(n) ? Number(n.toFixed(digits)) : null;
const safeLink = (url, label) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? `<a href="${escape(u.href)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>` : escape(label); } catch { return escape(label); } };

let dataPromise, eudaPromise, eudaLocationPromise, indexPromise;
const fetchJson = async (url) => { const response = await fetch(url); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); };
const loadData = (url) => dataPromise ||= fetchJson(url).then(async (raw) => {
  if (raw.encoding === 'parts-v1') {
    const records = [];
    for (let i = 0; i < raw.parts.length; i += 4) {
      const pages = await Promise.all(raw.parts.slice(i, i + 4).map((path) => fetchJson(new URL(path, new URL(url, location.href))).then(decodeSampleOverview)));
      pages.forEach((page) => records.push(...page.records));
    }
    return { ...raw, records };
  }
  return decodeSampleOverview(raw);
}).catch((error) => { dataPromise = null; throw error; });
const loadEuda = (url) => eudaPromise ||= fetchJson(url).then(decodeEuda).catch((error) => { eudaPromise = null; throw error; });
const loadEudaLocations = (url) => eudaLocationPromise ||= fetchJson(url).then(decodeEudaLocations).catch((error) => { eudaLocationPromise = null; throw error; });
const loadIndex = () => indexPromise ||= fetchJson(`${import.meta.env.BASE_URL}substance-search.json`);
const onPages = (fn) => { document.addEventListener('astro:page-load', fn); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true }); else fn(); };
const sourceList = (dataset, sources) => sources.map((s) => `<div class="sample-stats-source">${safeLink(dataset.sources[s.key]?.url, s.label)}<span>n=${number(s.count)}</span></div>`).join('');
const eudaSource = (euda, n, suffix = '') => `<div class="sample-stats-source">${safeLink(euda.url, euda.source)}<span>${Number.isFinite(n) ? `n=${number(n)}` : ''}${suffix ? `${Number.isFinite(n) ? ' · ' : ''}${escape(suffix)}` : ''}</span></div>`;
const dimsSource = (n = null, suffix = '') => `<div class="sample-stats-source">${safeLink(DIMS_STATISTICS.source.url, DIMS_STATISTICS.source.label)}<span>${Number.isFinite(n) ? `n=${number(n)}` : ''}${suffix ? `${Number.isFinite(n) ? ' · ' : ''}${escape(suffix)}` : ''}</span></div>`;
const sourceDetails = (dataset, euda, sources, location = '') => (sources || []).map((source) => {
  if (source.key === 'tedi') return eudaSource(euda, source.count, location || '');
  if (source.key === 'dims') return dimsSource(source.count, Number.isFinite(source.count) ? '2025 annual report' : '2025 annual report · 17,585 submitted samples');
  return sourceList(dataset, [source]);
}).join('');
// Draws one line of a detail, with its first and last period underneath.
const spark = (element, detail, color) => {
  if (!element) return;
  const points = (detail?.series?.[0]?.points || []).map((point, index) => ({ value: point?.value, label: detail.labels?.[index] || '' })).filter(({ value }) => Number.isFinite(value));
  const span = element.nextElementSibling;
  if (span) span.innerHTML = points.length < 2 ? '' : `<span>${escape(points[0].label)}</span><span>${escape(points.at(-1).label)}</span>`;
  drawSpark(element, points.map(({ value }) => value), color);
};
const drawSpark = (element, values, color) => {
  if (values.length < 2) { element.innerHTML = ''; return; }
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => `${i / (values.length - 1) * 120},${27 - v / max * 25}`);
  element.innerHTML = `<path d="M0,28 L${points.join(' L')} L120,28 Z" fill="${color}" opacity=".12"/><polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
};

// The only sold-as and concentration series in the TEDI tables.
const displayMeasurement = (value, unit) => number(value) + unitSuffix(unit);
const dimsSnapshotMarkup = (dims, key, state, current) => {
  if (!dims || !allowsDims(state.location) || !dimsVisibleForRange(state.range)) return '';
  const title = `${dims.source.label} · ${dims.report.period}`;
  let body = '';
  if (state.view === 'activity') {
    const mix = dims.sampleMix.filter((item) => !key || item.key === key);
    if (!mix.length) return '';
    const nps = !key ? `<div class="sample-stat-detail__dims-nps"><span>New psychoactive substances listed in the report</span><small>${escape(dims.nps.join(' · '))}</small></div>` : '';
    body = `<p class="sample-stat-detail__dims-lead">Reported share of the DIMS submitted-sample cohort; these rounded shares are not reconstructed into counts. This is a yearly report, not quarter or semester data.</p><div class="sample-stat-detail__dims-grid">${mix.map((item) => `<div><strong>${number(item.percentage)}%</strong><span>${escape(item.label)}</span></div>`).join('')}</div>${nps}`;
  } else if (state.view === 'content') {
    const item = current?.dimsMeasurement || dimsMeasurementFor(key, state.unit);
    if (!item) return '';
    const conversion = item.derived
      ? `<p class="sample-stat-detail__dims-note">DIMS reports content/concentration on the base form. Fracton converts this value to ${escape(item.derived.basis)} for comparison. Original DIMS value: <strong>${escape(displayMeasurement(item.originalValue, item.originalUnit))}</strong>. Derived comparison value: <strong>${escape(displayMeasurement(item.value, item.unit))}</strong> (×${escape(item.derived.conversionFactor)}). This is a yearly report, not quarter or semester data.</p>`
      : `<p class="sample-stat-detail__dims-note">DIMS reports this value on the ${escape(item.originalBasis)}. No salt normalization is applied. The source is a yearly report, not quarter or semester data.</p>`;
    body = `<div class="sample-stat-detail__dims-value"><strong>${escape(displayMeasurement(item.value, item.unit))}</strong><span>${escape(item.note)}</span></div>${conversion}`;
  } else if (state.view === 'sold-as') {
    const detected = dimsDetectedFor(key);
    const outcomes = dimsOutcomeFor(key).filter((item) => item.kind === 'additional-content');
    if (!detected.length && !outcomes.length) return '';
    const entries = [...detected.map((item) => ({ label: item.label, percentage: item.percentage, approximate: item.approximate, denominator: item.denominator })), ...outcomes.map((item) => ({ label: item.label, percentage: item.percentage, approximate: item.approximate, denominator: item.denominator }))];
    body = `<p class="sample-stat-detail__dims-lead">Reported DIMS findings; each percentage uses the denominator stated in the report and is not pooled with TEDI.</p><ul class="sample-stat-detail__dims-list">${entries.map((item) => `<li><strong>${item.approximate ? '≈' : ''}${number(item.percentage)}%</strong><span>${escape(item.label)}<small>${escape(item.denominator)}</small></span></li>`).join('')}</ul>`;
  }
  if (!body) return '';
  return `<section class="sample-stat-detail__dims-snapshot"><div class="sample-stat-detail__dims-heading"><span>${safeLink(dims.source.url, title)}</span><small>${number(dims.report.visitorCount)} visitors · ${number(dims.report.sampleCount)} submitted samples</small></div>${body}</section>`;
};
export { buildDimsComposition, buildDimsContent, buildDimsSoldAs, buildEudaContent, buildEudaDistribution, buildPreferredDetail } from '../lib/sample-dashboard.mjs';

let overviewInstalled = false, detailInstalled = false;
export const installSampleOverview = () => {
  if (overviewInstalled) return; overviewInstalled = true;
  onPages(() => {
    const root = document.querySelector('[data-sample-overview]');
    if (!root || root.dataset.bound) return; root.dataset.bound = 'true';
    const shell = root.closest('[data-samples-shell]');
    const searchInput = root.querySelector('[data-stats-search]');
    const searchResults = root.querySelector('[data-stats-results]');
    const overviewBody = root.querySelector('[data-stats-overview-body]');
    const locationSelect = root.querySelector('[data-stats-location]');
    const locationWrap = root.querySelector('[data-stats-location-wrap]');
    const statCards = Array.from(root.querySelectorAll('[data-stats-card]'));
    const methodToggle = root.querySelector('[data-stats-method-toggle]');
    const methodPanel = root.querySelector('[data-stats-method-panel]');
    if (methodToggle && methodPanel) methodToggle.addEventListener('click', () => { const open = methodPanel.hidden; methodPanel.hidden = !open; methodToggle.setAttribute('aria-expanded', String(open)); });
    let started = false, index = null, locData = null, canonicalize = (value) => sampleStatisticsSubstanceKey(value), renderCards = () => {};
    const params = new URLSearchParams(location.search);
    let selectedSubstance = params.get('substance')?.trim() || '';
    let selectedLocation = params.get('location')?.trim() || '';
    const indexByKey = new Map();
    const labelFor = (key) => indexByKey.get(key)?.title || key;
    const updateUrl = () => {
      const url = new URL(location.href);
      selectedSubstance ? url.searchParams.set('substance', selectedSubstance) : url.searchParams.delete('substance');
      selectedLocation ? url.searchParams.set('location', selectedLocation) : url.searchParams.delete('location');
      history.replaceState(history.state, '', url);
    };
    const updateCardLinks = () => {
      statCards.forEach((card) => {
        if (!(card instanceof HTMLAnchorElement)) return;
        const url = new URL(card.href, location.href);
        selectedSubstance ? url.searchParams.set('substance', selectedSubstance) : url.searchParams.delete('substance');
        selectedLocation ? url.searchParams.set('location', selectedLocation) : url.searchParams.delete('location');
        card.href = `${url.pathname}${url.search}${url.hash}`;
      });
    };
    const populateLocations = () => {
      if (!(locationSelect instanceof HTMLSelectElement) || !(locationWrap instanceof HTMLElement) || !locData?.locations?.length) {
        if (locationWrap instanceof HTMLElement) locationWrap.hidden = true;
        return;
      }
      const groups = new Map();
      for (const [country, city] of locData.locations) {
        if (!groups.has(country)) groups.set(country, []);
        groups.get(country).push(city);
      }
      const tediLocations = [...groups.entries()]
        .map(([country, cities]) => `<optgroup label="${escape(country)}"><option value="country|${escape(country)}">All ${escape(country)}</option>${cities.map((city) => `<option value="city|${escape(country)}|${escape(city)}">${escape(city)}</option>`).join('')}</optgroup>`)
        .join('');
      locationSelect.innerHTML = `<option value="">All locations</option><optgroup label="Aggregate sources"><option value="${AGGREGATE_LOCATION_VALUES.tedi}">All TEDI locations</option><option value="${AGGREGATE_LOCATION_VALUES.dims}">DIMS Netherlands</option></optgroup>${tediLocations}`;
      if ([...locationSelect.options].some((option) => option.value === selectedLocation)) locationSelect.value = selectedLocation;
      else {
        selectedLocation = '';
        locationSelect.value = '';
      }
      locationWrap.hidden = false;
    };
    const syncSearchInput = () => {
      if (searchInput instanceof HTMLInputElement) searchInput.value = selectedSubstance ? labelFor(sampleStatisticsSubstanceKey(selectedSubstance)) : '';
    };
    const closePicker = () => {
      syncSearchInput();
      if (searchInput instanceof HTMLInputElement) searchInput.blur();
      if (searchResults instanceof HTMLElement) searchResults.hidden = true;
      if (overviewBody instanceof HTMLElement) overviewBody.hidden = false;
    };
    const syncTypedSubstance = () => {
      if (!(searchInput instanceof HTMLInputElement) || !index) return;
      const typedKey = sampleStatisticsSubstanceKey(searchInput.value);
      const item = indexByKey.get(typedKey);
      if (!item) return;
      const nextSubstance = canonicalize(item.title);
      if (!nextSubstance || nextSubstance === selectedSubstance) return;
      selectedSubstance = nextSubstance;
      updateUrl();
      updateCardLinks();
      renderCards();
    };
    const showPicker = () => {
      if (!(searchInput instanceof HTMLInputElement) || !(searchResults instanceof HTMLElement) || !(overviewBody instanceof HTMLElement) || !index) return;
      const query = searchInput.value.trim();
      const items = query ? rankSearchItems(index, query, { titleFields: ['title'], slugFields: ['pwSlug', 'tripSitSlug'], aliasFields: ['aliases'], searchFields: ['title', 'aliases', 'class'] }).map((result) => result.item) : index;
      searchResults.hidden = false;
      overviewBody.hidden = true;
      searchResults.innerHTML = '<button type="button" class="sample-stat-detail__cancel" data-stats-cancel>Back to statistics</button>' + (items.slice(0, 80).map((item) => renderSubstanceResultCard({ title: item.title, href: item.href, tags: item.tags, meta: item.class, element: 'button', attributes: { 'data-stats-pick': sampleStatisticsSubstanceKey(item.title) } })).join('') || '<p class="sample-stats-message">No substances found.</p>');
      searchResults.querySelector('[data-stats-cancel]')?.addEventListener('click', closePicker);
      searchResults.querySelectorAll('[data-stats-pick]').forEach((button) => button.addEventListener('click', () => {
        selectedSubstance = button.dataset.statsPick || '';
        syncSearchInput();
        updateUrl();
        updateCardLinks();
        closePicker();
        renderCards();
      }));
    };
    if (searchInput instanceof HTMLInputElement) {
      searchInput.addEventListener('input', () => {
        if (!searchInput.value.trim() && selectedSubstance) {
          selectedSubstance = '';
          updateUrl();
          updateCardLinks();
          renderCards();
        }
        syncTypedSubstance();
        showPicker();
      });
      searchInput.addEventListener('focus', showPicker);
      searchInput.addEventListener('keydown', (event) => { if (event.key === 'Escape') closePicker(); });
    }
    locationSelect?.addEventListener('change', () => {
      if (!(locationSelect instanceof HTMLSelectElement)) return;
      selectedLocation = locationSelect.value || '';
      updateUrl();
      updateCardLinks();
      renderCards();
    });
    syncSearchInput();
    updateCardLinks();
    const load = async () => {
      if (started || shell?.dataset.activeTab !== 'stats') return; started = true;
      try {
        const [data, euda, locationData, searchIndex] = await Promise.all([
          loadData(root.dataset.url),
          loadEuda(root.dataset.eudaUrl),
          root.dataset.eudaLocationUrl ? loadEudaLocations(root.dataset.eudaLocationUrl).catch(() => null) : Promise.resolve(null),
          loadIndex(),
        ]);
        if (!root.isConnected) return;
        index = Array.isArray(searchIndex) ? searchIndex : [];
        locData = locationData;
        const aliasMap = buildAliasMap(index);
        canonicalize = reconcileDatasetAliases(data, aliasMap);
        selectedSubstance = canonicalize(selectedSubstance);
        for (const item of index) {
          const canonical = sampleStatisticsSubstanceKey(item.title);
          if (canonical && !indexByKey.has(canonical)) indexByKey.set(canonical, item);
          for (const value of [item.title, item.pwSlug, item.tripSitSlug, ...(item.aliases || [])]) {
            const alias = sampleStatisticsSubstanceKey(value);
            const key = aliasMap.get(alias) || canonical || alias;
            if (key && !indexByKey.has(key)) indexByKey.set(key, item);
          }
        }
        populateLocations();
        syncSearchInput();
        updateUrl();
        updateCardLinks();
        const set = (key, value) => { root.querySelector(`[data-stats-value="${key}"]`).textContent = value; };
        const direct = buildSampleHome(data);
        const contentValue = root.querySelector('[data-stats-value="content"]');
        const contentHint = root.querySelector('[data-stats-hint="content"]');
        const sourceLabel = (detail) => detail?.aggregate ? 'All locations aggregate' : detail?.dims ? 'DIMS Netherlands' : detail?.euda ? 'EUDA/TEDI' : 'direct samples';
        const colorFor = (key) => getOrAssignSubstanceColor(key);
        const denominatorLabel = (detail) => Number.isFinite(detail?.summary?.n ?? detail?.total) ? `n=${number(detail.summary?.n ?? detail.total)}` : detail?.dims ? '2025 annual' : 'n=—';
        const locationSuffix = () => selectedLocation ? ` · ${locationLabel(selectedLocation)}` : '';
        const updateSources = (activity) => {
          const sourceLabelText = selectedLocation ? locationLabel(selectedLocation) : 'all locations';
          const primary = selectedLocation === AGGREGATE_LOCATION_VALUES.dims
            ? dimsSource(DIMS_STATISTICS.report.sampleCount, '2025 annual report')
            : eudaSource(euda, activity?.total, selectedLocation ? sourceLabelText : 'latest 12 months');
          const allLocationNote = selectedLocation
            ? ''
            : '<p>All locations combines the EUDA/TEDI and DIMS Netherlands cohorts into one displayed line where the measures are comparable. DIMS has no real semester or quarter breakdown.</p>';
          root.querySelector('[data-stats-sources]').innerHTML = `<p>Primary aggregate statistics · ${escape(sourceLabelText)}</p>${primary}${allLocationNote}<p>Selected warning feeds</p>${sourceList(data, direct.warnings.sources)}`;
        };
        const preferredDirectUnit = (key) => {
          const dimsUnit = dimsMeasurementsFor(key)[0]?.unit;
          if (dimsUnit) return dimsUnit;
          const units = directMeasurementUnits(data, key);
          return units.has('%') ? '%' : units.has('mg/tablet') ? 'mg/tablet' : '%';
        };
        renderCards = () => {
          const key = sampleStatisticsSubstanceKey(selectedSubstance);
          if (!key) {
            const { activity, trend, expected, expectedTrend } = sampleOverviewHighlights(euda, locData, selectedLocation);
            const mdma = buildEudaContent(euda, locData, 'mdma', '1y', 'mg/tablet', selectedLocation);
            const contentAverage = mdma?.summary?.average ?? mdma?.summary?.dimsValue;
            const contentUnit = mdma?.unit || 'mg/tablet';
            set('total', number(activity?.total || 0));
            set('warnings', number(direct.warnings.count));
            set('soldas', Number.isFinite(expected?.value) ? `${number(round(expected.value, 1))}%` : 'Explore');
            set('content', Number.isFinite(contentAverage) ? displayMeasurement(contentAverage, contentUnit).replace(' / tablet', '') : '—');
            root.querySelector('[data-stats-hint="total"]').textContent = `${sourceLabel(activity)} · latest 12 months${locationSuffix()}`;
            root.querySelector('[data-stats-hint="warnings"]').textContent = selectedLocation ? 'Selected warning feeds · all locations' : 'Selected warning feeds';
            root.querySelector('[data-stats-hint="soldas"]').textContent = expected
              ? `Sold as expected · ${sourceLabel({ euda: true })} · n=${number(expected.n)}${locationSuffix()}`
              : 'Sold as expected · no DIMS Netherlands total';
            if (Number.isFinite(contentAverage)) {
              contentHint.textContent = `MDMA tablets · ${sourceLabel(mdma)} · ${denominatorLabel(mdma)}${locationSuffix()}`;
              contentValue.style.color = colorFor('mdma');
            } else contentValue.style.color = '';
            const accentColor = getComputedStyle(document.documentElement).getPropertyValue('--dosing-accent-foreground').trim() || '#42a5f5';
            spark(root.querySelector('[data-stats-spark="total"]'), trend, accentColor);
            spark(root.querySelector('[data-stats-spark="warnings"]'), buildSampleDetail(data, { view: 'warnings', substance: '', range: 'all' }), '#ff7043');
            spark(root.querySelector('[data-stats-spark="content"]'), buildEudaContent(euda, locData, 'mdma', 'all', 'mg/tablet', selectedLocation), colorFor('mdma'));
            spark(root.querySelector('[data-stats-spark="soldas"]'), expectedTrend, accentColor);
            updateSources(activity);
            return;
          }
          const name = labelFor(key);
          const activity = buildPreferredDetail(data, euda, locData, { view: 'activity', substance: key, range: '1y', location: selectedLocation });
          const unit = eudaSupported(key) ? (key === 'mdma' ? 'mg/tablet' : '%') : preferredDirectUnit(key);
          const content = buildPreferredDetail(data, euda, locData, { view: 'content', substance: key, range: '1y', unit, contentView: 'trend', location: selectedLocation });
          const soldAs = buildPreferredDetail(data, euda, locData, { view: 'sold-as', substance: key, range: '1y', location: selectedLocation });
          const warnings = buildSampleDetail(data, { view: 'warnings', substance: key, range: 'all' });
          const activityColor = colorFor(key);
          const contentAverage = content?.summary?.average ?? content?.summary?.dimsValue;
          const contentUnit = content?.unit || unit;
          const contentN = content?.summary?.n ?? content?.total ?? 0;
          const soldAsRate = soldAs?.summary?.presentRate;
          const soldAsN = soldAs?.summary?.n ?? soldAs?.total ?? 0;

          set('total', number(activity?.total || 0));
          set('warnings', number(warnings?.total || 0));
          set('soldas', Number.isFinite(soldAsRate) ? `${soldAs?.summary?.approximate ? '≈' : ''}${number(soldAsRate)}%` : 'Explore');
          set('content', Number.isFinite(contentAverage) ? displayMeasurement(contentAverage, contentUnit).replace(' / tablet', '') : '—');
          root.querySelector('[data-stats-hint="total"]').textContent = `${name} · ${sourceLabel(activity)} · latest 12 months`;
          root.querySelector('[data-stats-hint="total"]').textContent += locationSuffix();
          root.querySelector('[data-stats-hint="warnings"]').textContent = `${name} · published alerts${selectedLocation ? ' · all locations' : ''}`;
          root.querySelector('[data-stats-hint="soldas"]').textContent = `${name} · sold as expected · ${sourceLabel(soldAs)} · ${denominatorLabel(soldAs)}${locationSuffix()}`;
          contentHint.textContent = `${name} ${contentUnit === '%' ? 'purity' : contentUnit === 'mg/tablet' ? 'tablet content' : contentUnit} · ${sourceLabel(content)} · ${denominatorLabel(content)}${locationSuffix()}`;
          contentValue.style.color = activityColor;
          const history = (options) => buildPreferredDetail(data, euda, locData, { substance: key, range: 'all', location: selectedLocation, ...options });
          spark(root.querySelector('[data-stats-spark="total"]'), history({ view: 'activity' }), activityColor);
          spark(root.querySelector('[data-stats-spark="warnings"]'), warnings, '#ff7043');
          spark(root.querySelector('[data-stats-spark="soldas"]'), history({ view: 'sold-as' }), activityColor);
          spark(root.querySelector('[data-stats-spark="content"]'), history({ view: 'content', unit: contentUnit, contentView: 'trend' }), activityColor);
          updateSources(activity);
        };
        renderCards();
        root.querySelector('[data-stats-status]').hidden = true;
      } catch (error) { root.querySelector('[data-stats-status]').textContent = `Statistics could not load. Reopen this page to retry. (${error.message})`; started = false; }
    };
    const observer = new MutationObserver(load); if (shell) observer.observe(shell, { attributes: true, attributeFilter: ['data-active-tab'] });
    document.addEventListener('astro:before-swap', () => observer.disconnect(), { once: true }); load();
  });
};

const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
export const installSampleStatisticsDetail = () => {
  if (detailInstalled) return; detailInstalled = true;
  onPages(async () => {
    const root = document.querySelector('[data-sample-stat-detail]');
    if (!root || root.dataset.bound) return; root.dataset.bound = 'true';
    const $ = (s) => root.querySelector(s);
    const searchInput = $('[data-stats-search]');
    const backLink = $('[data-stats-back]');
    const params = new URLSearchParams(location.search);
    const state = { view: sampleStatView(params.get('view')).id, substance: params.get('substance') || '', range: ['6m','1y','all'].includes(params.get('range')) ? params.get('range') : 'all', unit: params.get('unit') || 'mg/tablet', unitExplicit: Boolean(params.get('unit')), contentView: params.get('mode') === 'composition' ? 'composition' : params.get('mode') === 'distribution' ? 'distribution' : 'trend', location: params.get('location') || '' };
    // These two need a substance. One nobody picked doesn't come along to the other statistics.
    let picked = Boolean(state.substance);
    if (['content','sold-as'].includes(state.view) && !picked) state.substance = 'mdma';
    $('[data-stats-title]').textContent = sampleStatView(state.view).label;
    let dataset, euda, locData, index, chart, ec, current, disposed = false, resize, themeObserver;
    const indexByKey = new Map(), detectedLabels = new Map();
    const findItem = (key) => indexByKey.get(key);
    const labelFor = (key) => findItem(key)?.title || detectedLabels.get(key) || key;
    const syncSearchInput = () => {
      if (searchInput instanceof HTMLInputElement) searchInput.value = state.substance ? labelFor(sampleStatisticsSubstanceKey(state.substance)) : '';
    };
    const updateBackLink = () => {
      if (!(backLink instanceof HTMLAnchorElement)) return;
      const url = new URL(backLink.href, location.href);
      state.substance && picked ? url.searchParams.set('substance', state.substance) : url.searchParams.delete('substance');
      backLink.href = `${url.pathname}${url.search}${url.hash}`;
    };
    // The other statistics keep the chosen substance and place.
    const updateViewLinks = () => root.querySelectorAll('[data-stats-view-link]').forEach((link) => {
      const url = new URL(link.href, location.href);
      for (const [field, value] of [['substance', picked && state.substance], ['location', state.location]]) value ? url.searchParams.set(field, value) : url.searchParams.delete(field);
      link.href = `${url.pathname}${url.search}`;
      link.dataset.statsViewLink === state.view ? link.setAttribute('aria-current', 'page') : link.removeAttribute('aria-current');
    });
    const colorFor = (key) => {
      if (key === 'total' || key === 'tedi' || key === 'dims') return getComputedStyle(document.documentElement).getPropertyValue('--dosing-accent-foreground').trim() || '#42a5f5';
      const baseKey = String(key).replace(/-(?:aggregate|dims-detected|distribution|tedi|dims)$/, '');
      const item = findItem(baseKey);
      const slug = item?.href?.match(/\/substances\/([^/]+)/)?.[1] || item?.pwSlug || baseKey;
      return getOrAssignSubstanceColor(slug);
    };
    const compositionColor = (label) => {
      const key = sampleStatisticsSubstanceKey(label);
      return findItem(key) ? colorFor(key) : getOrAssignSubstanceColor(key || `detected-content-${String(label).toLowerCase()}`);
    };
    const updateUrl = () => {
      const url = new URL(location.href);
      state.substance ? url.searchParams.set('substance', state.substance) : url.searchParams.delete('substance');
      state.range !== 'all' ? url.searchParams.set('range', state.range) : url.searchParams.delete('range');
      state.location ? url.searchParams.set('location', state.location) : url.searchParams.delete('location');
      if (state.view === 'sold-as' && state.contentView === 'composition') url.searchParams.set('mode', 'composition');
      else if (state.view === 'content' && state.contentView === 'distribution') url.searchParams.set('mode', 'distribution');
      else url.searchParams.delete('mode');
      if (state.view === 'content' && state.unit !== 'mg/tablet') url.searchParams.set('unit', state.unit); else url.searchParams.delete('unit');
      history.replaceState(history.state, '', url);
      updateBackLink();
      updateViewLinks();
    };
    syncSearchInput();
    updateBackLink();
    updateViewLinks();
    const populateLocations = () => {
      const select = $('[data-stats-location]');
      if (!(select instanceof HTMLSelectElement) || !locData) return;
      const groups = new Map();
      for (const [country, city] of locData.locations) { if (!groups.has(country)) groups.set(country, []); groups.get(country).push(city); }
      const tediLocations = [...groups.entries()].map(([country, cities]) => `<optgroup label="${escape(country)}"><option value="country|${escape(country)}">All ${escape(country)}</option>${cities.map((city) => `<option value="city|${escape(country)}|${escape(city)}">${escape(city)}</option>`).join('')}</optgroup>`).join('');
      select.innerHTML = `<option value="">All locations</option><optgroup label="Aggregate sources"><option value="${AGGREGATE_LOCATION_VALUES.tedi}">All TEDI locations</option><option value="${AGGREGATE_LOCATION_VALUES.dims}">DIMS Netherlands</option></optgroup>${tediLocations}`;
      if ([...select.options].some((option) => option.value === state.location)) select.value = state.location; else { state.location = ''; select.value = ''; }
    };
    const syncControls = () => {
      const key = sampleStatisticsSubstanceKey(state.substance);
      const canDimsSoldAs = dimsVisibleForRange(state.range) && (dimsHasDetected(key) || dimsHasOutcome(key));
      const canSoldAsView = eudaSupported(key) || canDimsSoldAs;
      const canDimsActivity = !key || DIMS_STATISTICS.sampleMix.some((item) => item.key === key);
      const canDimsContent = dimsHasMeasurement(key);
      const canUseLocation = state.view !== 'warnings' && (state.view === 'activity'
        ? !key || eudaSupported(key) || canDimsActivity
        : state.view === 'content'
          ? eudaSupported(key) || canDimsContent
          : state.view === 'sold-as'
            ? canSoldAsView
            : false);
      if (!canUseLocation) state.location = '';
      $('[data-stats-location-wrap]').hidden = !canUseLocation;
      let units;
      if (eudaSupported(key)) units = new Set(key === 'mdma' ? ['mg/tablet', '%'] : ['%']);
      else units = new Set([...directMeasurementUnits(dataset, key), ...dimsMeasurementsFor(key).map((item) => item.unit)]);
      if (!units.has(state.unit)) {
        const dimsUnit = dimsMeasurementsFor(key)[0]?.unit;
        const next = [dimsUnit, 'mg/tablet', '%', 'µg/blotter', 'mg/ml'].find((unit) => unit && units.has(unit));
        if (next) state.unit = next;
      } else if (!eudaSupported(key) && !state.unitExplicit) {
        const dimsUnit = dimsMeasurementsFor(key)[0]?.unit;
        if (dimsUnit && units.has(dimsUnit)) state.unit = dimsUnit;
      }
      const distributionKind = state.unit === 'mg/tablet' ? 'tablet-content' : 'purity';
      const canDistribution = state.view === 'content' && allowsTedi(state.location) && eudaSupported(key) && detailRowsFor(euda, locData, key, { unit: state.unit, location: tediLocationFilter(state.location) }).some((row) => row.distributionKind === distributionKind && Array.isArray(row.distribution) && row.distribution.some(Number.isFinite));
      state.contentView = normaliseAggregateMode({ view: state.view, requested: state.contentView, canSoldAsView, canDistribution });
      $('[data-stats-content-view]').hidden = state.view !== 'sold-as' || !canSoldAsView;
      $('[data-stats-content-distribution-view]').hidden = !canDistribution;
      $('[data-stats-content-mode]').hidden = state.view !== 'content' || units.size < 2;
      root.querySelectorAll('[data-stats-measure]').forEach((button) => { button.hidden = !units.has(button.dataset.statsMeasure); });
      root.querySelectorAll('[data-stats-period]').forEach((button) => { const active = button.dataset.statsPeriod === state.range; button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; });
      root.querySelectorAll('[data-stats-measure]').forEach((button) => { const active = button.dataset.statsMeasure === state.unit; button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; });
      root.querySelectorAll('[data-stats-content-view-button]').forEach((button) => { const active = button.dataset.statsContentViewButton === state.contentView; button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; });
      root.querySelectorAll('[data-stats-content-distribution-button]').forEach((button) => { const active = button.dataset.statsContentDistributionButton === state.contentView; button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; });
      updateUrl();
    };
    const theme = () => { const css = getComputedStyle(document.documentElement); const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback; return { text: read('--fracton-text','#e5e7eb'), axis: read('--fracton-text-muted','#9ca3af'), line: read('--fracton-surface-muted','#333'), bg: read('--fracton-surface-nav','#121620'), border: read('--fracton-border','#3a4250') }; };
      const tooltip = (indexValue) => {
        const i = Math.max(0, Math.min(current.labels.length - 1, Math.round(indexValue)));
        const rows = current.series.map((s) => ({ s, p: s.points[i] })).filter(({ p }) => p && p.value !== null);
        if (!rows.length) return '';
        const valueUnit = current.contentView === 'distribution' ? '%' : unitSuffix(current.unit);
        return `<div class="sample-stats-tooltip"><strong>${escape(current.labels[i])}</strong>${rows.map(({ s, p }) => {
          const prefix = p.approximate ? '≈' : '';
          const sourceColor = current.contentView === 'composition' ? compositionColor(current.labels[i]) : colorFor(s.key);
          const aggregateSources = Array.isArray(p.aggregateSources) ? p.aggregateSources : [];
          const dimsPoint = p.source === 'dims' ? p : aggregateSources.find((source) => source.source === 'dims');
          const denominator = current.contentView === 'composition' && Number.isFinite(p.n)
            ? `<small>Detected in ${number(p.n)} of ${number(p.submitted)} submitted samples</small>`
          : p.denominatorLabel
            ? `<small>${escape(p.denominatorLabel)}${Number.isFinite(p.n) ? ` · n=${number(p.n)}` : ''}</small>`
            : Number.isFinite(p.n)
              ? `<small>n=${number(p.n)}${p.cities ? ` · ${number(p.cities)} reporting ${p.cities === 1 ? 'location' : 'locations'}` : ''}</small>`
              : '';
          const provenancePoint = Number.isFinite(dimsPoint?.originalValue) ? dimsPoint : p;
          const provenance = provenancePoint.source === 'dims' && Number.isFinite(provenancePoint.originalValue)
            ? provenancePoint.conversionFactor
              ? `<small>Original DIMS value: ${escape(displayMeasurement(provenancePoint.originalValue, provenancePoint.originalUnit))} · ${escape(provenancePoint.originalBasis)} · derived ×${escape(provenancePoint.conversionFactor)}</small>`
              : `<small>Original DIMS value: ${escape(displayMeasurement(provenancePoint.originalValue, provenancePoint.originalUnit))} · ${escape(provenancePoint.originalBasis)} · no conversion applied</small>`
            : '';
          const annualAllocation = (p.annualAllocation === 'equal-half' || dimsPoint?.annualAllocation === 'equal-half')
            ? '<small>DIMS 2025 annual report · not semester/quarter data · half of the annual figure allocated evenly to this half-year</small>'
            : '';
          const sourceBreakdown = aggregateSources.length > 1
            ? `<small>${aggregateSources.map((source) => `${escape(source.source === 'tedi' ? 'EUDA/TEDI' : source.source === 'dims' ? 'DIMS Netherlands' : source.label || source.source)}: ${number(source.value)}${escape(valueUnit)}${Number.isFinite(source.n) ? ` (n=${number(source.n)})` : ''}`).join(' · ')}</small>`
            : '';
          const aggregateMethod = aggregateSources.length > 1 && p.aggregateMethod
            ? `<small>Combined line: ${escape(p.aggregateMethod)}.</small>`
            : '';
          return `<div><span><i style="background:${escape(sourceColor)}"></i>${escape(s.label)}</span><b>${prefix}${number(p.value)}${escape(valueUnit)}</b></div>${denominator}${sourceBreakdown}${aggregateMethod}${annualAllocation}${provenance}`;
        }).join('')}</div>`;
      };
    const render = () => {
      if (!dataset || !euda || !locData || disposed) return;
      current = buildPreferredDetail(dataset, euda, locData, state, DIMS_STATISTICS);
      const key = sampleStatisticsSubstanceKey(state.substance);
      const name = state.substance ? labelFor(key) : 'All substances';
      const snapshot = dimsSnapshotMarkup(DIMS_STATISTICS, key, state, current);
      syncSearchInput();
      $('[data-stats-status]').hidden = true;
      const sources = [...(current.sources || [])];
      if (snapshot && !sources.some((source) => source.key === 'dims')) sources.push({ key: 'dims', label: DIMS_STATISTICS.source.label, count: null });
      $('[data-stats-detail-sources]').innerHTML = sourceDetails(dataset, euda, sources, state.location ? locationLabel(state.location) : '');
      const dimsSnapshot = $('[data-stats-dims-snapshot]');
      if (dimsSnapshot) { dimsSnapshot.innerHTML = snapshot; dimsSnapshot.hidden = !snapshot; }
      const summary = current.summary || {};
      const mini = (label, value) => `<div><span class="dosely-section-label">${escape(label)}</span><strong>${escape(value)}</strong></div>`;
      const measuredAverage = Number.isFinite(summary.average) && summary.n >= 5;
      if (state.view === 'sold-as' && current.contentView === 'composition') {
        $('[data-stats-headline]').innerHTML = `<strong style="color:${escape(colorFor(current.key))}">${current.dims ? 'DIMS' : number(summary.n)}</strong><span>${current.dims ? 'Reported detected contents in the DIMS Netherlands cohort' : 'Other detected contents in submitted samples; selected substance excluded'}${state.location ? ` · ${escape(locationLabel(state.location))}` : ''}</span>`;
        $('[data-stats-summary]').innerHTML = mini('Other substances shown', number(current.labels.length)) + mini('View', current.dims ? 'Reported findings' : 'Detection frequency');
        $('[data-stats-method]').textContent = current.dims
          ? 'DIMS reports these findings for the denominators named in the 2025 annual report. DIMS Netherlands is a separate submitted-sample cohort and is shown alongside, never pooled with, EUDA/TEDI.'
          : 'EUDA/TEDI Table 4 reports how often substances other than the selected substance were identified in samples sold as that drug. The selected substance is excluded so the chart makes additional detected contents visible. A single sample can contain several identified substances, so these percentages can add to more than 100%. Fracton therefore uses a ranked frequency chart rather than a pie/donut chart, which would incorrectly imply mutually exclusive parts of one whole.';
      } else if (state.view === 'content' && current.contentView === 'distribution') {
        const distributionLabel = current.distributionKind === 'tablet-content' ? 'tablet-content' : 'purity';
        $('[data-stats-headline]').innerHTML = `<strong style="color:${escape(colorFor(current.key))}">${number(summary.n)}<small> measurements</small></strong><span>Published ${distributionLabel} distribution for ${escape(name)}${state.location ? ` · ${escape(locationLabel(state.location))}` : ''}</span>`;
        $('[data-stats-summary]').innerHTML = mini('Bands', number(current.labels.length)) + mini('Weighting denominator', 'n.deciles');
        $('[data-stats-method]').textContent = 'EUDA/TEDI publishes these distribution bands as percentages with a measurement denominator n.deciles. Fracton combines location rows using those published denominators and does not reconstruct counts from rounded percentages. This is a TEDI series; DIMS is not included in the band calculation.';
      } else if (state.view === 'content') {
        const primaryValue = measuredAverage ? summary.average : summary.dimsValue;
        const primaryUnit = current.unit || state.unit;
        const primaryLabel = current.aggregate
          ? `All locations aggregate ${name} ${primaryUnit === '%' ? 'purity' : primaryUnit === 'mg/tablet' ? 'content' : 'concentration'}`
          : measuredAverage
            ? `Average ${name} ${primaryUnit === '%' ? 'purity' : primaryUnit === 'mg/tablet' ? 'content' : 'concentration'}`
            : current.dims ? `DIMS Netherlands ${dimsVisibleForRange(state.range) ? '2025 annual value' : 'value'}` : `Median ${name}`;
        $('[data-stats-headline]').innerHTML = `<strong style="color:${escape(colorFor(current.key))}">${Number.isFinite(primaryValue) ? number(primaryValue) : '—'}<small>${escape(unitSuffix(primaryUnit).trim())}</small></strong><span>${primaryLabel}${state.location ? ` · ${escape(locationLabel(state.location))}` : ''}</span>`;
        $('[data-stats-summary]').innerHTML = current.euda && Number.isFinite(summary.n)
          ? current.aggregate
            ? mini('TEDI measurements', number(summary.n)) + mini('DIMS denominator', 'Not published')
            : mini('Measured samples', number(summary.n)) + mini('Reporting periods', number(current.labels.length))
          : mini('Reported value', Number.isFinite(primaryValue) ? displayMeasurement(primaryValue, primaryUnit) : '—') + mini('Cohort', '17,585 submitted samples');
        $('[data-stats-method]').textContent = current.euda && current.dims
          ? current.aggregate
            ? 'All locations uses one combined line. EUDA/TEDI city values are combined with their published measurement n; the DIMS value is added as a second source observation at 2025 H1 and H2. Because the DIMS report does not publish a comparable measurement denominator, the combined content/purity point uses an equal-source mean rather than pretending to be a sample-weighted mean. DIMS publishes a yearly report, not semester or quarter observations; its annual value is allocated equally to 2025 H1 and H2 only for timeline comparison. DIMS reports content/concentration on the base form; the displayed comparison value is derived with the disclosed factor, while the original report value remains available below.'
            : 'EUDA/TEDI values are reported aggregate means weighted by the published measurement n. The DIMS Netherlands annual series is a separate cohort on the same chart, not part of the TEDI average. DIMS publishes a yearly report, not semester or quarter observations; its annual value is shown at both 2025 H1 and H2 with an equal-half allocation for timeline comparison. DIMS reports content/concentration on the base form; the displayed comparison value is derived with the disclosed factor, while the original report value remains available below.'
          : current.euda
            ? 'EUDA/TEDI aggregate data is preferred here. City-level means are combined by reporting semester and weighted by the published measurement n. Direct Fracton sample datasets are not added to this calculation, preventing duplicate use of samples that may already be in TEDI. The source publishes means and distribution bands, not individual measurements, so Fracton does not invent medians or ranges.'
            : current.dims
              ? 'DIMS Netherlands publishes this annual submitted-sample statistic on the reported basis. It is not semester or quarter data; any H1/H2 positions are an equal-half allocation for timeline comparison. Where a clear salt comparison is appropriate, Fracton displays a separately labelled derived equivalent and retains the original DIMS value; DIMS is not pooled with TEDI.'
              : 'EUDA/TEDI does not publish a dedicated concentration series for this substance. Fracton therefore shows eligible direct individual-result data as a separate fallback. TEDI aggregate totals are not added to it, so the same observations are never counted twice in this calculation.';
      } else if (state.view === 'sold-as') {
        const rate = summary.presentRate;
        $('[data-stats-headline]').innerHTML = `<strong style="color:${escape(colorFor(current.key))}">${summary.approximate ? '≈' : ''}${number(rate)}<small>%</small></strong><span>${current.dims ? `DIMS Netherlands — ${escape(summary.label || 'reported sold-as finding')}` : `Sold as ${escape(name)} and contained ${escape(name)}`}${state.location ? ` · ${escape(locationLabel(state.location))}` : ''}</span>`;
        $('[data-stats-summary]').innerHTML = current.dims
          ? mini('Reported samples', 'Not published') + mini('Denominator', summary.denominator || 'DIMS 2025 cohort')
          : mini('Expected only', `${number(summary.onlyRate)}%`) + mini('Reported samples', number(summary.n));
        $('[data-stats-method]').textContent = current.dims
          ? 'This is a DIMS Netherlands 2025 yearly-report finding for the stated denominator, not semester or quarter data. The report does not provide a full sample-level series here, so Fracton does not invent a count or combine it with TEDI.'
          : current.euda
            ? 'EUDA/TEDI aggregate sold-as figures are preferred here. Fracton uses the percentages exactly as published and weights city-level rows by the published eligible n; rounded percentages are never converted back into exact counts. Direct sample datasets are not pooled into this EUDA-backed result. For MDMA, powder and tablet rows are combined only at the aggregate rate level.'
            : 'EUDA/TEDI does not publish a dedicated sold-as series for this substance. Fracton therefore uses eligible direct individual-result records as a separate fallback. Warning-selected feeds are excluded and no TEDI aggregate rows are pooled into the fallback.';
      } else {
        $('[data-stats-headline]').innerHTML = `<strong>${number(current.total)}</strong><span>${state.view === 'warnings' ? 'published warnings' : current.aggregate ? 'All locations · combined EUDA/TEDI + DIMS submitted samples' : current.dims && !current.euda ? 'DIMS Netherlands · annual submitted samples' : current.dims ? 'EUDA/TEDI samples · DIMS annual reference shown separately' : current.euda ? `EUDA/TEDI submitted samples${state.location ? ` · ${escape(locationLabel(state.location))}` : ''}` : 'tested samples'}</span>`;
        $('[data-stats-summary]').innerHTML = '';
        $('[data-stats-method]').textContent = state.view === 'warnings'
          ? 'Selected warning publications only, not general submitted-sample rates. A warning is not necessarily a single sample.'
          : current.euda
            ? current.aggregate
              ? 'All locations shows one aggregate line combining EUDA/TEDI and DIMS Netherlands submitted-sample counts. Counts are added by source; DIMS publishes a yearly report, not semester or quarter counts, so half of its annual total is allocated to each of 2025 H1 and H2 for timeline comparison. Changing TEDI participation means the result describes samples submitted to participating services, not total European drug use.'
              : 'EUDA/TEDI is the primary activity source on this view. Counts are aggregated city-level submissions received by TEDI for each reporting semester; changing participation means they should not be read as a representative measure of total European drug use. The DIMS Netherlands yearly-report figure is allocated equally to 2025 H1 and H2 only for timeline comparison when the all-location aggregate is selected.'
            : current.dims
              ? 'DIMS Netherlands publishes an annual submitted-sample total, not semester or quarter counts. The displayed H1/H2 positions are equal halves of that yearly total; selected-substance shares remain percentages because the report does not publish exact counts for them.'
            : 'EUDA/TEDI does not publish a dedicated submitted-sample series for this substance. Fracton therefore shows eligible direct individual-result records separately, without adding TEDI aggregate totals or warning-selected feeds.';
      }
      $('[data-stats-values]').innerHTML = '';
      const hasPoints = current.series.some((s) => s.points.some((p) => p.value !== null));
      $('[data-stats-chart]').hidden = !hasPoints;
      $('[data-stats-chart-hint]').textContent = hasPoints
        ? current.contentView === 'composition'
          ? current.dims ? 'Percentages reported by DIMS for the stated denominators; these findings are not pooled with TEDI.' : 'Percent of submitted samples with each other substance detected; the selected substance is excluded.'
          : current.contentView === 'distribution'
            ? 'Published percentage in each TEDI purity/content band; bars are weighted by n.deciles.'
          : current.aggregate
            ? 'Combined EUDA/TEDI + DIMS line; hover for the source breakdown and the DIMS annual-report allocation note.'
            : current.labels.length > 18
              ? `${canHover() ? 'Hover' : 'Hold'} to inspect · drag the lower handles to change the window`
              : canHover() ? 'Hover over the chart to inspect a point.' : 'Hold the chart to inspect a point.'
        : current.total > 0
          ? 'Eligible records exist, but there are not enough samples in this period to display this statistic reliably.'
          : current.euda || current.dims
            ? 'No eligible results in this period/location.'
            : 'No eligible direct results in this period.';
      const legendItems = current.contentView === 'composition'
        ? current.labels.map((label) => ({ label, color: compositionColor(label) }))
        : current.series.map((s) => ({ label: s.label, color: colorFor(s.key) }));
      $('[data-stats-legend]').innerHTML = hasPoints ? legendItems.map((item) => `<span class="dosing-chart-legend__item" style="--legend-color:${escape(item.color)}"><span class="dosing-chart-legend__dot" aria-hidden="true"></span><span class="dosing-chart-legend__label">${escape(item.label)}</span></span>`).join('') : '';
      if (!hasPoints) { if (chart) { chart.dispose(); chart = null; } return; }
      if (!chart) chart = ec.init($('[data-stats-chart]'), null, { renderer: 'svg' });
      const t = theme();
      let holdTooltip = tooltip;
      if (current.contentView === 'distribution') {
        const values = current.series[0].points.map((p) => ({ value: p.value, itemStyle: { color: colorFor(current.series[0].key) } }));
        chart.setOption({ animationDuration:350, grid:{left:8,right:12,top:18,bottom:54,containLabel:true}, tooltip:{trigger:'axis',triggerOn:'none',confine:true,axisPointer:{type:'shadow'},backgroundColor:t.bg,borderColor:t.border,borderWidth:1,textStyle:{color:t.text},extraCssText:'border-radius:12px;box-shadow:0 10px 24px rgba(0,0,0,.3);max-width:calc(100vw - 48px);',formatter:(items)=>tooltip(items?.[0]?.dataIndex || 0)}, xAxis:{type:'category',data:current.labels,axisTick:{show:false},axisLabel:{color:t.axis,fontSize:10,interval:0,rotate:current.labels.length > 4 ? 24 : 0},axisLine:{lineStyle:{color:t.border}}}, yAxis:{type:'value',min:0,max:100,axisLabel:{color:t.axis,fontSize:11,formatter:'{value}%'},splitLine:{lineStyle:{color:t.line}}}, dataZoom:[], series:[{id:'distribution',name:current.series[0].label,type:'bar',data:values,barMaxWidth:38,emphasis:{focus:'series'}}] }, { notMerge:true, replaceMerge:['series','dataZoom'] });
      } else if (current.contentView === 'composition') {
        const labels = [...current.labels].reverse();
        const values = [...current.series[0].points].reverse().map((p, index) => ({ value: p.value, itemStyle: { color: compositionColor(labels[index]) } }));
        const compositionMax = Math.max(...values.map((item) => Number(item.value)).filter(Number.isFinite), 0.01);
        const compositionTooltip = (items) => {
          const item = items?.[0];
          const label = item?.name ?? item?.axisValue;
          const sourceIndex = current.labels.indexOf(label);
          return tooltip(sourceIndex >= 0 ? sourceIndex : current.labels.length - 1 - (item?.dataIndex || 0));
        };
        holdTooltip = () => {
          const point = chart.__dosingHoldPoint;
          if (!point) return '';
          const categoryValue = chart.convertFromPixel({ yAxisIndex: 0 }, point.y);
          const numericIndex = Number(categoryValue);
          const categoryIndex = Number.isFinite(numericIndex) ? Math.round(numericIndex) : labels.indexOf(String(categoryValue));
          const label = labels[categoryIndex];
          const sourceIndex = current.labels.indexOf(label);
          return sourceIndex >= 0 ? tooltip(sourceIndex) : '';
        };
        chart.setOption({ animationDuration:350, grid:{left:0,right:8,top:12,bottom:28,containLabel:false}, tooltip:{trigger:'axis',triggerOn:'none',confine:true,axisPointer:{type:'shadow'},backgroundColor:t.bg,borderColor:t.border,borderWidth:1,textStyle:{color:t.text},extraCssText:'border-radius:12px;box-shadow:0 10px 24px rgba(0,0,0,.3);max-width:calc(100vw - 48px);',formatter:compositionTooltip}, xAxis:{type:'value',min:0,max:compositionMax,axisLabel:{color:t.axis,fontSize:11,formatter:'{value}%'},splitLine:{lineStyle:{color:t.line}}}, yAxis:{type:'category',data:labels,axisTick:{show:false},axisLabel:{show:false},axisLine:{show:false}}, dataZoom:[], series:[{id:'composition',name:current.series[0].label,type:'bar',data:values,barMaxWidth:30,emphasis:{focus:'series'}}] }, { notMerge:true, replaceMerge:['series','dataZoom'] });
      } else {
        const dense = current.labels.length > 18;
        chart.setOption({ animationDuration:350, grid:{left:8,right:12,top:18,bottom:dense?48:32,containLabel:true}, tooltip:{trigger:'axis',triggerOn:'none',confine:true,axisPointer:{type:'line'},backgroundColor:t.bg,borderColor:t.border,borderWidth:1,textStyle:{color:t.text},extraCssText:'border-radius:12px;box-shadow:0 10px 24px rgba(0,0,0,.3);max-width:calc(100vw - 48px);',formatter:(items)=>tooltip(items?.[0]?.dataIndex || 0)}, xAxis:{type:'category',data:current.labels,axisTick:{show:false},axisLabel:{color:t.axis,fontSize:11,hideOverlap:true},axisLine:{lineStyle:{color:t.border}}}, yAxis:{type:'value',min:0,max:current.unit==='%'?100:undefined,minInterval:current.unit==='samples'?1:undefined,axisLabel:{color:t.axis,fontSize:11,formatter:number},splitLine:{lineStyle:{color:t.line}}}, dataZoom:dense?[{type:'slider',height:18,bottom:4,startValue:Math.max(0,current.labels.length-24),endValue:current.labels.length-1,borderColor:t.border,textStyle:{color:t.axis},dataBackground:{lineStyle:{color:t.axis},areaStyle:{color:t.line}}}]:[], series:current.series.map((s,i)=>({id:`${s.key}-${i}`,name:s.label,type:'line',data:s.points.map((p)=>p.value),connectNulls:false,smooth:false,showSymbol:current.labels.length<24,symbol:'circle',symbolSize:5,lineStyle:{color:colorFor(s.key),width:s.key==='total'?2:2.5,type:s.dashed||s.source==='dims'?'dashed':'solid'},itemStyle:{color:colorFor(s.key)},areaStyle:current.series.length===1 && s.source!=='dims'?{color:colorFor(s.key),opacity:.12}:undefined,emphasis:{focus:'series'}})) }, { notMerge:true, replaceMerge:['series','dataZoom'] });
      }
      if (canHover()) chart.setOption({ tooltip: { triggerOn: 'mousemove' } });
      else { chart.__dosingHoldTooltipContent = holdTooltip; window.dosingBindHoldTooltip?.(chart); }
      chart.resize();
    };
    const closePicker = () => { syncSearchInput(); searchInput?.blur(); $('[data-stats-results]').hidden=true; $('[data-stats-detail-body]').hidden=false; chart?.resize(); };
    const showPicker = () => {
      const query = $('[data-stats-search]').value.trim();
      const items = query ? rankSearchItems(index,query,{titleFields:['title'],slugFields:['pwSlug','tripSitSlug'],aliasFields:['aliases'],searchFields:['title','aliases','class']}).map((r)=>r.item) : index;
      $('[data-stats-results]').hidden=false; $('[data-stats-detail-body]').hidden=true;
      $('[data-stats-results]').innerHTML='<button type="button" class="sample-stat-detail__cancel" data-stats-cancel>Back to graph</button>' + (items.slice(0,80).map((item)=>renderSubstanceResultCard({title:item.title,href:item.href,tags:item.tags,meta:item.class,element:'button',attributes:{'data-stats-pick':sampleStatisticsSubstanceKey(item.title)}})).join('') || '<p class="sample-stats-message">No substances found.</p>');
      $('[data-stats-cancel]').addEventListener('click', closePicker);
      $('[data-stats-results]').querySelectorAll('[data-stats-pick]').forEach((button)=>button.addEventListener('click',()=>{ state.substance=button.dataset.statsPick; picked=true; closePicker(); syncControls(); render(); }));
    };
    const bindPills = (attr, field) => root.querySelectorAll(`[${attr}]`).forEach((button)=>button.addEventListener('click',()=>{ state[field]=button.getAttribute(attr); if (field === 'unit') state.unitExplicit = true; syncControls(); render(); }));
    bindPills('data-stats-period','range'); bindPills('data-stats-measure','unit'); bindPills('data-stats-content-view-button','contentView'); bindPills('data-stats-content-distribution-button','contentView');
    $('[data-stats-location]').addEventListener('change',(event)=>{ state.location=event.currentTarget.value || ''; syncControls(); render(); });
    searchInput?.addEventListener('input',()=>{ if (searchInput instanceof HTMLInputElement && !searchInput.value.trim()) { state.substance=''; syncControls(); render(); } if(index)showPicker(); });
    searchInput?.addEventListener('focus',()=>{if(index)showPicker();}); searchInput?.addEventListener('keydown',(event)=>{if(event.key==='Escape')closePicker();});
    document.addEventListener('astro:before-swap',()=>{disposed=true;resize?.disconnect();themeObserver?.disconnect();chart?.dispose();},{once:true});
    try {
      const [data, eudaData, locationData, searchIndex, module] = await Promise.all([loadData(root.dataset.url), loadEuda(root.dataset.eudaUrl), loadEudaLocations(root.dataset.eudaLocationUrl), loadIndex(), import('../lib/client/echarts')]);
      if (disposed) return;
      dataset=data; euda=eudaData; locData=locationData; index=searchIndex; ec=module.echarts;
      const aliasMap = buildAliasMap(index);
      const canonicalize = reconcileDatasetAliases(dataset, aliasMap);
      if (state.substance) state.substance = canonicalize(state.substance);
      for (const item of index) {
        const canonical = sampleStatisticsSubstanceKey(item.title);
        if (canonical && !indexByKey.has(canonical)) indexByKey.set(canonical, item);
        for (const value of [item.title,item.pwSlug,item.tripSitSlug,...(item.aliases||[])]) {
          const alias = sampleStatisticsSubstanceKey(value);
          const key = aliasMap.get(alias) || canonical || alias;
          if (key && !indexByKey.has(key)) indexByKey.set(key,item);
        }
      }
      for (const record of dataset.records) for (const s of record.statisticsEvidence.detected) if(!detectedLabels.has(s.key)) detectedLabels.set(s.key,s.label);
      syncSearchInput(); updateBackLink(); populateLocations(); syncControls(); render();
      resize=new ResizeObserver(()=>chart?.resize()); resize.observe($('[data-stats-chart]'));
      themeObserver=new MutationObserver(render); themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-accent']});
    } catch (error) { if(!disposed) $('[data-stats-status]').textContent=`Statistics could not load (${error.message}). Reopen this page to retry.`; }
  });
};
