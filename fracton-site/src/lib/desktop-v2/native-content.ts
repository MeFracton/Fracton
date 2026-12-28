/* Astro owns the feature markup and its handlers. The desktop workspace borrows the real nodes
   (never clones them) and puts them back when it leaves. */
/* Desktop Combinations: the mobile picker sheet becomes an always-open search panel beside the results. */
function composeCombinationBuilder(content: HTMLElement) {
 const viewport = content.querySelector<HTMLElement>('[data-combinations-viewport]');
 const picker = content.querySelector<HTMLElement>('[data-combo-picker]') ?? document.querySelector<HTMLElement>('[data-combo-picker]');
 if (!viewport || !picker) return () => {};
 const marker = document.createComment('Fracton combination picker');
 picker.before(marker);
 const builder = document.createElement('section');
 builder.className = 'dv2-combo-builder';
 builder.setAttribute('aria-label', 'Add substances');
 const heading = document.createElement('h2');
 heading.className = 'dv2-eyebrow';
 heading.textContent = 'Add substances';
 builder.append(heading, picker);
 viewport.prepend(builder);
 picker.removeAttribute('role');
 picker.removeAttribute('aria-modal');
 const search = picker.querySelector<HTMLInputElement>('[data-picker-search]');
 // Re-run the picker search when the selection changes, so chosen substances drop out of the results.
 const refresh = (clear = false) => {
  if (!search) return;
  if (clear) search.value = '';
  search.dispatchEvent(new Event('input', { bubbles: true }));
 };
 const selected = content.querySelector<HTMLElement>('[data-combo-selected]');
 const observer = new MutationObserver(() => refresh(true));
 if (selected) observer.observe(selected, { childList: true });
 refresh();
 return () => {
  observer.disconnect();
  picker.setAttribute('role', 'dialog');
  picker.setAttribute('aria-modal', 'true');
  marker.replaceWith(picker);
  builder.remove();
 };
}

export function borrowNativeContent(target: HTMLElement, kind: string) {
 const content = kind === 'more'
  ? document.querySelector<HTMLElement>('[data-desktop-more-source] [data-more-shell]')
    ?? document.querySelector<HTMLElement>('.fracton-page .fracton-markdown-content')
  : document.querySelector<HTMLElement>('.fracton-page .fracton-markdown-content');
 if (!content) return () => {};
 const marker = document.createComment('Fracton shared feature content');
 content.before(marker);
 target.append(content);
 const sourceClass = content.className;
 content.classList.add('dv2-shared-content');
 const regionSelector = kind === 'reference' ? '[data-dosing-panel]' : kind === 'journal' ? '[data-journal-panel]' : kind === 'experience' ? '[data-exp-panel]' : kind === 'combinations' ? '[data-combinations-panel]' : kind === 'pair' ? '[data-combo-panel]' : '';
 const regions = regionSelector ? Array.from(content.querySelectorAll<HTMLElement>(regionSelector)) : [];
 const previous = regions.map(node => ({ node, role: node.getAttribute('role'), hidden: node.getAttribute('aria-hidden'), inert: node.hasAttribute('inert'), label: node.getAttribute('aria-label'), labelledby: node.getAttribute('aria-labelledby') }));
 const titles: Record<string, string> = { overview: 'Overview', dosing: 'Dose reference', timing: 'Duration & timing', safety: 'Safety & interactions', effects: 'Subjective effects', testing: 'Reagent testing', legality: 'Legality', reports: 'Trip reports', personal: 'Your personal reference', calendar: 'Calendar', journal: 'Experiences', stats: 'Your activity', settings: 'Preferences & security', data: 'Data & sources', updates: 'App updates', contact: 'About Fracton', search: 'Combination checker', favourites: 'Saved combinations', notes: 'Notes & check-ins', combinations: 'Interactions', guidance: 'Guidance' };
 const enforceRegions = () => regions.forEach(node => {
  const id = node.dataset.dosingPanel || node.dataset.journalPanel || node.dataset.expPanel || node.dataset.morePanel || node.dataset.combinationsPanel || node.dataset.comboPanel || '';
  if (node.getAttribute('aria-hidden') !== 'false') node.setAttribute('aria-hidden', 'false');
  if (node.hasAttribute('inert')) node.removeAttribute('inert');
  if (node.getAttribute('role') !== 'region') node.setAttribute('role', 'region');
  node.removeAttribute('aria-labelledby');
  node.setAttribute('aria-label', titles[id] || id);
  node.dataset.dv2Region = id;
 });
 enforceRegions();
 const observer = new MutationObserver(enforceRegions);
 regions.forEach(node => observer.observe(node, { attributes: true, attributeFilter: ['aria-hidden', 'inert', 'role'] }));
 // Desktop shows the calendar and other regions at once; their own handlers still render them.
 const openedUrl = window.location.href;
 const openedState = window.history.state;
 if (kind === 'journal') content.querySelector<HTMLElement>('[data-journal-tab="calendar"]')?.click();
 if (kind === 'experience') {
  content.querySelector<HTMLElement>('[data-exp-tab="combinations"]')?.click();
  content.querySelector<HTMLElement>('[data-exp-tab="notes"]')?.click();
  content.querySelector<HTMLElement>('[data-exp-tab="overview"]')?.click();
 }
 if (kind === 'more') content.querySelector<HTMLElement>('[data-more-tab="settings"]')?.click();
 // tab-history.js records the selection in a later microtask, so restore after it.
 const restoreOpenedUrl = window.setTimeout(() => window.history.replaceState(openedState, '', openedUrl), 0);
 const releaseCombinationBuilder = kind === 'combinations' ? composeCombinationBuilder(content) : () => {};
 enforceRegions();
 window.dispatchEvent(new Event('resize'));
 let released = false;
 const release = () => {
  if (released) return;
  released = true;
  window.clearTimeout(restoreOpenedUrl);
  releaseCombinationBuilder();
  observer.disconnect();
  content.className = sourceClass;
  previous.forEach(({ node, role, hidden, inert, label, labelledby }) => {
   for (const [name, value] of [['role', role], ['aria-hidden', hidden], ['aria-label', label], ['aria-labelledby', labelledby]]) {
    if (value == null) node.removeAttribute(name!); else node.setAttribute(name!, value);
   }
   node.toggleAttribute('inert', inert);
   delete node.dataset.dv2Region;
  });
  marker.replaceWith(content);
  window.removeEventListener('fracton:desktop-release', release);
 };
 window.addEventListener('fracton:desktop-release', release);
 return release;
}
