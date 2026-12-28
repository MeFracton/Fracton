// Trip report cards and their filter. No data here, so pages can bind it cheaply.
export const TRIP_REPORTS_SHOWN = 6;

import { SOURCE_INFO_DIALOG_ID } from './source-badges';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

/* Chips on a card before the rest moves to the "Also" line. */
const CHIPS_SHOWN = 4;

const tidyDose = (dose) => String(dose ?? '').replace(/(\d)(mg|ug|µg|g|ml)\b/g, '$1 $2').replace(/\bug\b/g, 'µg');

/* One report card; its title link covers the whole card. `tones` maps a substance slug to its
   chip colour: 'primary' or 'secondary'. Those come first, then the other substances with a
   dose; what has no dose or no room is only named in the "Also" line. */
export function renderTripReportCard(report, { tones = {}, badge = '', scopes = [] } = {}) {
  const toneOf = (substance) => (substance.slug && tones[substance.slug]) || 'plain';
  const inTone = (tone) => report.substances.filter((substance) => toneOf(substance) === tone);
  const plain = inTone('plain');
  const own = [...inTone('primary'), ...inTone('secondary')];
  const dosed = plain.filter((substance) => substance.dose);
  const chipped = [...own, ...dosed.slice(0, Math.max(0, CHIPS_SHOWN - own.length))];
  const chippedNames = new Set(chipped.map((substance) => substance.name));
  const also = [...new Set([...dosed, ...plain].map((substance) => substance.name))].filter((name) => !chippedNames.has(name));
  const chips = chipped.map((substance) => {
    const amount = [tidyDose(substance.dose), substance.roa?.toLowerCase()].filter(Boolean).join(' ');
    return `<span class="trip-report-card__chip trip-report-card__chip--${toneOf(substance)}"><b>${escapeHtml(substance.name)}</b>${amount ? ` ${escapeHtml(amount)}` : ''}</span>`;
  }).join('');
  const badgeHtml = badge ? `<span class="trip-report-card__badge">${escapeHtml(badge)}</span>` : '';
  return `<article class="trip-report-card dosely-surface-card" data-trip-report-scopes="${escapeHtml(scopes.join(' '))}">
  <div class="trip-report-card__head"><h3 class="trip-report-card__title"><a class="trip-report-card__link" href="https://dose.wiki/reports/${encodeURIComponent(report.slug)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(report.title)}, read on dose.wiki">${escapeHtml(report.title)}</a></h3>${badgeHtml}<svg class="trip-report-card__arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8" /></svg></div>
  <div class="trip-report-card__chips">${chips}</div>
  ${also.length ? `<p class="trip-report-card__also">Also ${escapeHtml(also.join(', '))}</p>` : ''}
  <div class="trip-report-card__foot"><span>${escapeHtml(report.author)}</span><span>${escapeHtml(report.date)}</span></div>
</article>`;
}

/* The whole reports block: heading, filter and cards. `filters` are { value, label, count };
   one with count 0 is disabled. `cards` are { report, scopes, tones, badge }. */
export function renderTripReportsBlock({ label = 'Trip reports', filters, cards, selected }) {
  const buttons = filters.map((filter) => {
    const active = filter.value === selected;
    return `<button type="button" role="tab" class="dosely-segmented-control__button dosing-source-pill${active ? ' is-active' : ''}" data-trip-report-filter="${escapeHtml(filter.value)}" aria-selected="${active}"${active ? '' : ' tabindex="-1"'}${filter.count ? '' : ' disabled'}>${escapeHtml(filter.label)} <span class="trip-reports__count">${filter.count}</span></button>`;
  }).join('');
  return `<div class="trip-reports" data-trip-reports data-trip-report-filter="${escapeHtml(selected)}">
  <div class="trip-reports__head"><span class="dosely-section-label">${escapeHtml(label)}</span><span class="trip-reports__source"><button type="button" class="source-badge source-badge--button source-badge--dosewiki source-badge--compact" data-source-badge="dosewiki" data-source-info="dosewiki" data-info-dialog-open="${SOURCE_INFO_DIALOG_ID}" aria-haspopup="dialog" aria-expanded="false" aria-label="dose.wiki: about this source">dose.wiki</button></span></div>
  <nav class="dosely-segmented-control__nav dosing-source-controls trip-reports__filters" aria-label="Show reports"><div class="dosely-segmented-control dosing-source-pills" role="tablist" aria-label="Show reports">${buttons}</div></nav>
  <div class="trip-reports__list" data-trip-report-list>${cards.map((card) => renderTripReportCard(card.report, card)).join('')}</div>
  <div class="trip-reports__more" data-trip-report-more hidden><button type="button" class="trip-reports__more-button"><span data-trip-report-more-label>Show all reports</span><svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6" /></svg><small data-trip-report-more-count></small></button></div>
</div>`;
}

/* Columns the card grid has right now: 1 on phones, more on desktop. */
const gridColumns = (list) => {
  const template = getComputedStyle(list).gridTemplateColumns;
  return !template || template === 'none' ? 1 : Math.max(1, template.trim().split(/\s+/).length);
};

/* Shows the cards of the chosen filter: at least TRIP_REPORTS_SHOWN, rounded up to
   whole grid rows so the collapsed list never ends on a half-empty row. */
export function applyTripReportFilter(root, filter) {
  const list = root.querySelector('[data-trip-report-list]');
  const more = root.querySelector('[data-trip-report-more]');
  if (!list) return;
  const expanded = root.dataset.tripReportsExpanded === 'true';
  const columns = gridColumns(list);
  const limit = Math.ceil(TRIP_REPORTS_SHOWN / columns) * columns;
  root.dataset.tripReportsColumns = String(columns);
  let shown = 0;
  let matching = 0;
  for (const card of list.children) {
    const scopes = String(card.dataset.tripReportScopes || '').split(' ');
    const matches = scopes.includes(filter);
    if (matches) matching += 1;
    const visible = matches && (expanded || shown < limit);
    if (visible) shown += 1;
    card.hidden = !visible;
  }
  if (more) {
    more.hidden = matching <= shown;
    const label = more.querySelector('[data-trip-report-more-label]');
    const count = more.querySelector('[data-trip-report-more-count]');
    if (label) label.textContent = `Show all ${matching} reports`;
    if (count) count.textContent = `${shown} of ${matching}`;
  }
  root.dataset.tripReportFilter = filter;
  root.querySelectorAll('[data-trip-report-filter]').forEach((button) => {
    const active = button.dataset.tripReportFilter === filter;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
    button.tabIndex = active ? 0 : -1;
  });
}

/* Wires the filter buttons and "Show all" of a reports block once. */
export function bindTripReports(root) {
  if (!(root instanceof HTMLElement) || root.dataset.tripReportsBound === 'true') return;
  root.dataset.tripReportsBound = 'true';
  root.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const filterButton = target?.closest('[data-trip-report-filter]');
    if (filterButton instanceof HTMLButtonElement && !filterButton.disabled) {
      root.dataset.tripReportsExpanded = 'false';
      applyTripReportFilter(root, filterButton.dataset.tripReportFilter);
      return;
    }
    if (target?.closest('[data-trip-report-more] button')) {
      root.dataset.tripReportsExpanded = 'true';
      applyTripReportFilter(root, root.dataset.tripReportFilter || 'all');
    }
  });
  // The column count changes with the window (and is 1 while the tab is hidden), so refill rows when it does.
  const list = root.querySelector('[data-trip-report-list]');
  if (list && typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      if (root.dataset.tripReportsExpanded === 'true') return;
      if (String(gridColumns(list)) !== root.dataset.tripReportsColumns) applyTripReportFilter(root, root.dataset.tripReportFilter || 'all');
    }).observe(list);
  }
  root.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target instanceof Element ? event.target.closest('[data-trip-report-filter]') : null;
    if (!(target instanceof HTMLButtonElement)) return;
    const tabs = Array.from(root.querySelectorAll('[data-trip-report-filter]'))
      .filter((button) => button instanceof HTMLButtonElement && !button.disabled && !button.hidden);
    const index = tabs.indexOf(target);
    if (index < 0 || tabs.length < 2) return;
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    root.dataset.tripReportsExpanded = 'false';
    applyTripReportFilter(root, tabs[next].dataset.tripReportFilter);
    tabs[next].focus();
  });
  applyTripReportFilter(root, root.dataset.tripReportFilter || 'all');
}
