// Trip report cards and their filter. No data here, so pages can bind it cheaply.
export const TRIP_REPORTS_SHOWN = 6;

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const chipText = (substance) => {
  const amount = [substance.dose, substance.roa?.toLowerCase()].filter(Boolean).join(' ');
  return amount ? `${substance.name} · ${amount}` : substance.name;
};

/* One report card. `tones` maps a substance slug to its chip colour: 'primary' or 'secondary'. */
export function renderTripReportCard(report, { tones = {}, badge = '', scopes = [] } = {}) {
  const chips = report.substances.map((substance) => {
    const tone = (substance.slug && tones[substance.slug]) || 'plain';
    return `<span class="trip-report-card__chip trip-report-card__chip--${tone}">${escapeHtml(chipText(substance))}</span>`;
  }).join('');
  const byline = [report.author, report.date].filter(Boolean).map(escapeHtml).join(' · ');
  const badgeHtml = badge ? `<span class="trip-report-card__badge trip-report-card__badge--${badge === 'Solo' ? 'solo' : 'combo'}">${escapeHtml(badge)}</span>` : '';
  return `<article class="trip-report-card dosely-surface-card" data-trip-report-scopes="${escapeHtml(scopes.join(' '))}">
  <div class="trip-report-card__head"><h3 class="trip-report-card__title">${escapeHtml(report.title)}</h3>${badgeHtml}</div>
  <div class="trip-report-card__chips">${chips}</div>
  <div class="trip-report-card__foot"><span>${byline}</span><a class="trip-report-card__link" href="https://dose.wiki/reports/${encodeURIComponent(report.slug)}" target="_blank" rel="noopener noreferrer">Read on dose.wiki<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8" /></svg></a></div>
</article>`;
}

/* The whole reports block: heading, filter and cards. `filters` are { value, label, count };
   one with count 0 is disabled. `cards` are { report, scopes, tones, badge }. */
export function renderTripReportsBlock({ label = 'Trip reports', filters, cards, selected, showTotal = true }) {
  const total = cards.length;
  const buttons = filters.map((filter) => {
    const active = filter.value === selected;
    return `<button type="button" role="tab" class="dosely-segmented-control__button dosing-source-pill${active ? ' is-active' : ''}" data-trip-report-filter="${escapeHtml(filter.value)}" aria-selected="${active}"${active ? '' : ' tabindex="-1"'}${filter.count ? '' : ' disabled'}>${escapeHtml(filter.label)} <span class="trip-reports__count">${filter.count}</span></button>`;
  }).join('');
  return `<div class="trip-reports" data-trip-reports data-trip-report-filter="${escapeHtml(selected)}">
  <div class="trip-reports__head"><span class="dosely-section-label">${escapeHtml(label)}</span><span class="trip-reports__source">${showTotal ? `${total} reports` : ''}<a class="source-badge source-badge--dosewiki source-badge--compact" data-source-badge="dosewiki" href="https://dose.wiki" target="_blank" rel="noopener noreferrer">dose.wiki</a></span></div>
  <nav class="dosely-segmented-control__nav dosing-source-controls trip-reports__filters" aria-label="Show reports"><div class="dosely-segmented-control dosing-source-pills" role="tablist" aria-label="Show reports">${buttons}</div></nav>
  <div class="trip-reports__list" data-trip-report-list>${cards.map((card) => renderTripReportCard(card.report, card)).join('')}</div>
  <p class="trip-reports__more" data-trip-report-more hidden><button type="button" class="trip-reports__more-button">Show all reports</button></p>
</div>`;
}

/* Shows the cards of the chosen filter, the first TRIP_REPORTS_SHOWN unless the list is expanded. */
export function applyTripReportFilter(root, filter) {
  const list = root.querySelector('[data-trip-report-list]');
  const more = root.querySelector('[data-trip-report-more]');
  if (!list) return;
  const expanded = root.dataset.tripReportsExpanded === 'true';
  let shown = 0;
  let matching = 0;
  for (const card of list.children) {
    const scopes = String(card.dataset.tripReportScopes || '').split(' ');
    const matches = scopes.includes(filter);
    if (matches) matching += 1;
    const visible = matches && (expanded || shown < TRIP_REPORTS_SHOWN);
    if (visible) shown += 1;
    card.hidden = !visible;
  }
  if (more) {
    more.hidden = matching <= shown;
    const button = more.querySelector('button');
    if (button) button.textContent = `Show all ${matching} reports`;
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
  applyTripReportFilter(root, root.dataset.tripReportFilter || 'all');
}
