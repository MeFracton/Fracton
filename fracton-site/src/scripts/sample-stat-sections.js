// Draws the rows from lib/sample-insights.mjs, for the Stats tab and the pages behind its cards.
import { SUBSTANCE_PALETTE, readSubstanceColors } from '../lib/preferences/substance-colors';

export const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const number = (value) => Number.isFinite(value) ? value.toLocaleString('en-GB', { maximumFractionDigits: value > 0 && value < 1 ? 2 : 1 }) : '—';
export const percent = (value) => `${Number.isFinite(value) ? Math.round(value) || (value > 0 ? '<1' : 0) : '—'}%`;
export const samples = (value) => `${number(value)} ${value === 1 ? 'sample' : 'samples'}`;
export const safeLink = (url, label) => { try { const link = new URL(url); return /^https?:$/.test(link.protocol) ? `<a href="${escape(link.href)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>` : escape(label); } catch { return escape(label); } };

/** "2026-12" becomes "Dec 2026"; half-years, quarters and years stay as they are. */
export const periodLabel = (value) => {
  const month = String(value).match(/^(\d{4})-(\d{2})$/);
  return month ? new Date(Number(month[1]), Number(month[2]) - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : String(value);
};
export const periodText = (value = '') => { const [first, last] = String(value).split('|').map((part) => part && periodLabel(part)); return last && last !== first ? `${first} – ${last}` : first || ''; };

// The substances that share a chart most often get colours that are easy to tell apart.
const COMMON_COLORS = { mdma: '#e91e63', cocaine: '#42a5f5', caffeine: '#8d6e63', '2mmc': '#f9a825', '4cmc': '#66bb6a', mephedrone: '#7c4dff', '3mmc': '#ff7043', ketamine: '#ab47bc', amphetamine: '#00897b', heroin: '#78909c', cannabis: '#81c784', nep: '#4dd0e1' };
const channels = (color) => /^#[\da-f]{6}$/i.test(color) ? [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) : null;
const looksAlike = (a, b) => { const [first, second] = [channels(a), channels(b)]; return Boolean(first && second) && Math.hypot(...first.map((value, index) => value - second[index])) < 60; };

/** The user's own colour for a substance. Reading statistics never hands out or saves a new one. */
export const createStatColors = (index = [], keyOf = (value) => value) => {
  const slugs = new Map();
  for (const item of index) { const key = keyOf(item.title); if (key && !slugs.has(key)) slugs.set(key, item.href?.match(/\/substances\/([^/]+)/)?.[1] || item.pwSlug || key); }
  return (key) => {
    const saved = readSubstanceColors(), slug = slugs.get(key) || key;
    if (saved[slug] || saved[key]) return saved[slug] || saved[key];
    let hash = 2166136261;
    for (const char of String(slug)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
    hash = (hash ^ (hash >>> 15)) >>> 0;
    const taken = Object.values(saved);
    const choices = [COMMON_COLORS[key], ...SUBSTANCE_PALETTE.map((_, step) => SUBSTANCE_PALETTE[(hash + step) % SUBSTANCE_PALETTE.length])].filter(Boolean);
    return choices.find((color) => !taken.some((other) => looksAlike(color, other))) || choices[0];
  };
};

const unitText = (unit) => unit === '%' ? '%' : unit?.startsWith('µg') ? ' µg' : unit === 'mg/ml' ? ' mg/ml' : ' mg';
const reported = (item) => Number.isFinite(item.original) ? escape(`${number(item.original)}${unitText(item.originalUnit)} ${item.originalBasis} in the report`) : '';
const row = (item, { value, bar = '', sub = '', isListed, colorOf }) => {
  const dot = item.key ? `<i class="sample-stat-row__dot" style="background:${escape(colorOf(item.key))}" aria-hidden="true"></i>` : '';
  const body = `<span class="sample-stat-row__head"><span class="sample-stat-row__label">${dot}<span>${escape(item.label)}</span></span><b>${value}</b></span>${bar}${sub ? `<small>${sub}</small>` : ''}`;
  if (item.location !== undefined) return `<li><button type="button" class="sample-stat-row" data-stats-go="${escape(item.location)}"${item.view ? ` data-stats-go-view="${escape(item.view)}"` : ''}>${body}</button></li>`;
  if (item.key && isListed(item.key)) return `<li><button type="button" class="sample-stat-row" data-stats-pick="${escape(item.key)}">${body}</button></li>`;
  return `<li><div class="sample-stat-row">${body}</div></li>`;
};
// Only a bar that runs from 0 to 100% gets the grey rest behind it; the others compare rows with each other.
const bar = (width, color, className = '') => `<span class="sample-stat-row__track${className}" aria-hidden="true"><i style="width:${Math.max(0.6, Math.min(100, width || 0))}%;${color ? `background:${escape(color)}` : ''}"></i></span>`;
const track = (width, color) => bar(width, color);
const compare = (width, color) => bar(width, color, ' sample-stat-row__track--open');
// A long list starts with its first rows. Outcomes only from nine, so the drugs that were most
// often something else aren't the ones left out.
const FIRST_ROWS = 5;
const list = (items, section, { collapse, expanded }) => {
  const long = collapse && items.length > (section.kind === 'outcome' ? 8 : FIRST_ROWS + 1), open = !long || expanded.has(section.id);
  return `<ul class="sample-stat-rows">${items.map((item, index) => open || index < FIRST_ROWS ? item : item.replace('<li>', '<li hidden>')).join('')}</ul>${long ? `<button type="button" class="sample-stat-section__more" data-stats-more="${escape(section.id)}" aria-expanded="${open}">${open ? 'Show fewer' : `Show all ${items.length}`}</button>` : ''}`;
};
export const toggleRows = (button, expanded) => {
  const rows = [...button.previousElementSibling.children], open = button.getAttribute('aria-expanded') !== 'true';
  rows.slice(FIRST_ROWS).forEach((row) => { row.hidden = !open; });
  open ? expanded.add(button.dataset.statsMore) : expanded.delete(button.dataset.statsMore);
  button.setAttribute('aria-expanded', String(open)); button.textContent = open ? 'Show fewer' : `Show all ${rows.length}`;
};

// Next to each other, blocks of different length leave holes. On a wide screen every block therefore goes in the
// shortest column so far. The columns stay as they are when a list is opened, so nothing jumps to another place.
const columnsIn = (box) => getComputedStyle(box).gridTemplateColumns.split(' ').filter((size) => Number.parseFloat(size) > 1).length;
const ALMOST_EVEN = 150;
export const spreadColumns = (box) => {
  if (columnsIn(box) < 2) return;
  // Measure everything first, then move: that takes the browser one layout instead of one per block.
  const gap = Number.parseFloat(getComputedStyle(box).rowGap) || 0, blocks = [...box.children].map((element) => ({ element, height: element.offsetHeight }));
  const columns = [0, 1].map(() => ({ element: Object.assign(document.createElement('div'), { className: 'sample-stat-column' }), height: 0, last: null }));
  for (const block of blocks) {
    const column = columns[0].height <= columns[1].height ? columns[0] : columns[1];
    column.element.append(block.element); column.height += (block.height || 1) + gap; column.last = block;
  }
  const [short, long] = [...columns].sort((a, b) => a.height - b.height), rest = long.height - short.height;
  if (short.last && short.last.height && rest <= ALMOST_EVEN) short.last.element.style.minHeight = `${short.last.height + rest}px`;
  box.append(...columns.map((column) => column.element));
};
/** Calls `redraw` when the width starts or stops leaving room for two columns. */
export const watchColumns = (element, redraw) => {
  let before = 0;
  const observer = new ResizeObserver(() => { const now = element.children.length > 1 ? columnsIn(element) : 0; if (now && before && now !== before) redraw(); if (now) before = now; });
  observer.observe(element);
  return observer;
};

const OUTCOMES = [['only', 'Only that'], ['more', 'Something else too'], ['absent', 'Not in it']];
const bodies = {
  share: (section, tools) => {
    const max = Math.max(...section.rows.map((item) => item.value || 0), 1);
    return list(section.rows.map((item) => row(item, { ...tools, value: `${item.approximate ? '≈' : ''}${number(item.value)}%`, bar: compare(item.value / max * 100, item.other ? 'var(--fracton-text-muted)' : item.key && tools.colorOf(item.key)), sub: [Number.isFinite(item.count) ? samples(item.count) : '', escape(item.detail || '')].filter(Boolean).join(' · ') })), section, tools);
  },
  count: (section, tools) => {
    const max = Math.max(...section.rows.map((item) => item.count), 1);
    return list(section.rows.map((item) => row(item, { ...tools, value: number(item.count), bar: compare(item.count / max * 100, item.key && tools.colorOf(item.key)), sub: escape([item.period && periodText(item.period), item.detail].filter(Boolean).join(' · ')) })), section, tools);
  },
  purity: (section, tools) => list(section.rows.map((item) => row(item, {
    ...tools, value: `${number(item.value)}%`, bar: track(item.value, item.key && tools.colorOf(item.key)),
    sub: reported(item) || [Number.isFinite(item.before) ? `${number(item.before)}% in ${escape(item.beforePeriod)}` : '', Number.isFinite(item.n) ? `${number(item.n)} measured` : ''].filter(Boolean).join(' · '),
  })), section, tools),
  amount: (section, tools) => {
    const max = Math.max(...section.rows.map((item) => item.value), 1);
    return list(section.rows.map((item) => row(item, { ...tools, value: `${number(item.value)}${unitText(item.unit)}`, bar: compare(item.value / max * 100, item.key && tools.colorOf(item.key)), sub: reported(item) || (Number.isFinite(item.n) ? `${number(item.n)} measured` : '') })), section, tools);
  },
  outcome: (section, tools) => `<div class="sample-stat-outcomes" aria-hidden="true">${OUTCOMES.map(([key, label]) => `<span><i data-outcome="${key}"></i>${label}</span>`).join('')}</div>${list(section.rows.map((item) => row(item, {
    ...tools, value: `${percent(100 - item.absent)} <span class="sample-stat-row__unit">contained it</span>`,
    bar: `<span class="sample-stat-row__track sample-stat-row__track--parts" aria-hidden="true">${OUTCOMES.filter(([key]) => item[key] > 0).map(([key]) => `<i data-outcome="${key}" style="flex:${item[key]} 1 0"></i>`).join('')}</span>`,
    sub: `${percent(item.only)} only that · ${percent(item.more)} something else too · ${percent(item.absent)} not in it · ${escape([samples(item.n), item.detail].filter(Boolean).join(' · '))}`,
  })), section, tools)}`,
  instead: (section, tools) => list(section.rows.map((item) => row({ ...item, label: `Sold as ${item.label}` }, {
    ...tools, value: `${percent(item.value)} <span class="sample-stat-row__unit">something else</span>`, bar: track(item.value, tools.colorOf(item.key)),
    sub: `${item.found.length ? `Often ${item.found.map((found) => `${escape(found.label)} (${percent(found.value)})`).join(', ')}<br>` : ''}${escape([samples(item.n), item.detail].filter(Boolean).join(' · '))}`,
  })), section, tools),
  mixed: (section, tools) => list(section.rows.map((item) => row({ ...item, label: `Sold as ${item.label}` }, {
    ...tools, value: `${percent(item.value)} <span class="sample-stat-row__unit">${escape(item.found[0].label)}</span>`, bar: track(item.value, tools.colorOf(item.key)),
    sub: `${item.found.length > 1 ? `Also ${item.found.slice(1).map((found) => `${escape(found.label)} (${percent(found.value)})`).join(', ')}<br>` : ''}${samples(item.n)}`,
  })), section, tools),
  histogram: (section, tools) => {
    const max = Math.max(...section.rows.map((band) => band.share || 0), 1);
    const unit = unitText(section.unit);
    const label = (band) => band.label || (band.to === null ? `${band.from}+` : `${band.from}–${band.to}`);
    const color = tools.colorOf(section.substance);
    const facts = section.summary ? `<dl class="sample-stat-facts">${[['Half are below', section.summary.median], ['Most are between', `${number(section.summary.low)}–${number(section.summary.high)}`], ['Strongest', section.summary.max]].map(([name, value]) => `<div><dt>${name}</dt><dd>${typeof value === 'number' ? number(value) : value}${unit}</dd></div>`).join('')}</dl>` : '';
    return `${facts}<ol class="sample-stat-columns" style="--column-color:${escape(color)}">${section.rows.map((band) => `<li><b>${percent(band.share)}</b><i style="height:${Math.max(1, (band.share || 0) / max * 100)}%"></i><span>${escape(label(band))}</span></li>`).join('')}</ol><p class="sample-stat-section__axis">${section.unit === '%' ? 'Purity in %' : section.axis || 'mg per tablet'}</p>`;
  },
};
const footnotes = {
  overlap: 'A sample can contain several substances, so these can add up to more than the total.',
  histogram: 'Results of single samples. “Most” leaves out the lowest and highest 10%.',
  converted: 'Converted from the base form in the report to the salt people usually buy.',
};

export const sectionMarkup = (section, tools) => {
  const about = [periodText(section.period), Number.isFinite(section.n) ? section.id.startsWith('warn') ? `${number(section.n)} ${section.n === 1 ? 'warning' : 'warnings'}` : samples(section.n) : ''].filter(Boolean).join(' · ');
  const notes = [section.overlap && footnotes.overlap, section.kind === 'histogram' && section.summary && footnotes.histogram, section.rows.some((item) => Number.isFinite(item.original)) && footnotes.converted, section.note].filter(Boolean);
  return `<section class="sample-stat-section" data-stats-section="${escape(section.id)}"><h2 class="dosely-section-label">${escape(section.title)}</h2>${about ? `<p class="sample-stat-section__about">${escape(about)}</p>` : ''}${bodies[section.kind](section, tools)}${notes.length ? `<p class="sample-stat-section__note">${escape(notes.join(' '))}</p>` : ''}</section>`;
};
