import { vault } from '../lib/crypto/vault';
import { canonicalDoseUnit } from '../lib/dose-units.mjs';

const GLOBAL_PROTECT_KEY = 'dosing.substancePersonalProtection.v2';
const LEGACY_PROTECT_KEY = 'dosing.substancePersonalProtection.v1';
const NOTES_KEY = 'dosing.substanceNotes.v1';
const VIEW_KEY = 'dosing.substanceNotesView.v1';
const OVERRIDES_KEY = 'dosing.substanceOverrides.v1';
const VAULT_KEY = 'substancePersonal';
const PW_EVENT = 'dosing:psychonautwiki-data-changed';
const PERSONAL_EVENT = 'dosing:substance-personal-changed';
const PROTECTION_EVENT = 'dosing:substance-personal-protection-changed';
const DOSE_TIERS = ['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous'];
const TIMING_PHASES = ['onset', 'comeup', 'peak', 'offset'];

const norm = (value) => String(value || '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/\+/g, ' plus ')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

const clone = (value) => JSON.parse(JSON.stringify(value));
const readJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};
const writeJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};
const isGloballyProtected = () => {
  try {
    return localStorage.getItem(GLOBAL_PROTECT_KEY) === 'true';
  } catch {
    return false;
  }
};
const setGloballyProtected = (enabled) => {
  try {
    localStorage.setItem(GLOBAL_PROTECT_KEY, String(Boolean(enabled)));
  } catch {}
};
const aliases = (slug, entry) => [...new Set([
  slug,
  entry?.siteSlug,
  entry?.pwSlug,
  entry?.title,
  entry?.name,
  ...(entry?.commonNames || []),
].map(norm).filter(Boolean))];

const migrateLegacyProtectionFlag = () => {
  const legacy = readJson(LEGACY_PROTECT_KEY, {});
  if (legacy && typeof legacy === 'object' && Object.values(legacy).some(Boolean)) {
    setGloballyProtected(true);
  }
  try {
    localStorage.removeItem(LEGACY_PROTECT_KEY);
  } catch {}
};

const plainNotes = () => {
  const value = readJson(NOTES_KEY, {});
  return value && typeof value === 'object' ? value : {};
};
const plainOverrides = () => {
  const value = readJson(OVERRIDES_KEY, { version: 1, substances: {} });
  value.version = 1;
  value.substances ||= {};
  return value;
};
const writePlainNote = (slug, value) => {
  const notes = plainNotes();
  const key = norm(slug);
  if (String(value).trim()) notes[key] = String(value);
  else delete notes[key];
  writeJson(NOTES_KEY, notes);
};
const plainRoutes = (slug, entry) => {
  const stored = plainOverrides();
  const routes = {};
  for (const key of aliases(slug, entry)) {
    Object.assign(routes, clone(stored.substances?.[key]?.routes || {}));
  }
  return routes;
};

const readVaultBundle = () => {
  try {
    const journal = vault.readJournal();
    const section = journal[VAULT_KEY] && typeof journal[VAULT_KEY] === 'object'
      ? journal[VAULT_KEY]
      : { version: 1, substances: {} };
    section.version = 1;
    section.substances ||= {};
    return { journal, section };
  } catch {
    return null;
  }
};
const commitVaultSection = (bundle) => {
  bundle.journal[VAULT_KEY] = bundle.section;
  vault.writeJournal(bundle.journal);
  window.dispatchEvent(new CustomEvent('dosing:journal-changed'));
};
const encryptedData = (slug) => {
  const bundle = readVaultBundle();
  if (!bundle) return null;
  return clone(bundle.section.substances[norm(slug)] || { notesMarkdown: '', routes: {} });
};
const writeEncrypted = (slug, updater) => {
  const bundle = readVaultBundle();
  if (!bundle) throw new Error('locked');
  const key = norm(slug);
  const current = clone(bundle.section.substances[key] || { notesMarkdown: '', routes: {} });
  const next = updater(current) || { notesMarkdown: '', routes: {} };
  const notesMarkdown = String(next.notesMarkdown || '');
  const routes = clone(next.routes || {});
  if (notesMarkdown.trim() || Object.keys(routes).length) {
    bundle.section.substances[key] = {
      notesMarkdown,
      routes,
      updatedAt: new Date().toISOString(),
    };
  } else {
    delete bundle.section.substances[key];
  }
  commitVaultSection(bundle);
};
const migrateAllPlainToVault = () => {
  if (!vault.isEnabled()) throw new Error('no-vault');
  if (!vault.isUnlocked()) throw new Error('locked');
  const bundle = readVaultBundle();
  if (!bundle) throw new Error('locked');
  const notes = plainNotes();
  const overrides = plainOverrides();
  const keys = new Set([...Object.keys(notes), ...Object.keys(overrides.substances || {})]);
  for (const key of keys) {
    const current = clone(bundle.section.substances[key] || { notesMarkdown: '', routes: {} });
    const nextNotes = String(notes[key] || current.notesMarkdown || '');
    const nextRoutes = {
      ...(current.routes || {}),
      ...(overrides.substances?.[key]?.routes || {}),
    };
    if (nextNotes.trim() || Object.keys(nextRoutes).length) {
      bundle.section.substances[key] = {
        notesMarkdown: nextNotes,
        routes: clone(nextRoutes),
        updatedAt: new Date().toISOString(),
      };
    }
  }
  commitVaultSection(bundle);
  writeJson(NOTES_KEY, {});
  writeJson(OVERRIDES_KEY, { version: 1, substances: {} });
};
const migrateAllVaultToPlain = () => {
  const bundle = readVaultBundle();
  if (!bundle) throw new Error('locked');
  const notes = plainNotes();
  const overrides = plainOverrides();
  for (const [key, value] of Object.entries(bundle.section.substances || {})) {
    if (String(value?.notesMarkdown || '').trim()) notes[key] = String(value.notesMarkdown);
    if (Object.keys(value?.routes || {}).length) {
      overrides.substances[key] = { routes: clone(value.routes) };
    }
  }
  writeJson(NOTES_KEY, notes);
  writeJson(OVERRIDES_KEY, overrides);
  bundle.section.substances = {};
  commitVaultSection(bundle);
};
const enableGlobalProtection = () => {
  migrateAllPlainToVault();
  setGloballyProtected(true);
  window.dispatchEvent(new CustomEvent(PROTECTION_EVENT, { detail: { enabled: true } }));
  dispatchChange();
};
const disableGlobalProtection = () => {
  if (vault.isEnabled() && !vault.isUnlocked()) throw new Error('locked');
  migrateAllVaultToPlain();
  setGloballyProtected(false);
  window.dispatchEvent(new CustomEvent(PROTECTION_EVENT, { detail: { enabled: false } }));
  dispatchChange();
};
const personalData = (slug, entry) => isGloballyProtected()
  ? encryptedData(slug)
  : {
      notesMarkdown: String(plainNotes()[norm(slug)] || ''),
      routes: plainRoutes(slug, entry),
    };
const writeNote = (slug, value) => isGloballyProtected()
  ? writeEncrypted(slug, (current) => ({
      ...current,
      notesMarkdown: String(value),
      routes: current.routes || {},
    }))
  : writePlainNote(slug, value);

const parseRange = (value) => {
  const raw = String(value ?? '').trim().replace(/\s+/g, '');
  const match = raw.match(/^(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?(\+)?$/);
  if (!match) return null;
  return {
    min: Number(match[1]),
    max: Number(match[2] ?? match[1]),
    ...(match[3] ? { plus: true } : {}),
  };
};
const customEntry = (slug, entry, routes) => {
  const roas = Object.entries(routes || {}).map(([name, patch]) => {
    const dose = {};
    for (const key of DOSE_TIERS.filter((tier) => tier !== 'threshold')) {
      const parsed = parseRange(patch?.[key]);
      if (parsed) dose[key] = parsed;
    }
    const thresholdText = String(patch?.threshold ?? '').trim().replace(/\+$/, '');
    const threshold = thresholdText ? Number(thresholdText) : NaN;
    if (Number.isFinite(threshold)) dose.threshold = threshold;
    const timing = {};
    for (const key of TIMING_PHASES) {
      const value = Number(patch?.timing?.[key]?.value);
      if (Number.isFinite(value)) {
        timing[key] = {
          min: value,
          max: value,
          units: patch.timing[key].units || 'minutes',
        };
      }
    }
    if (!Object.keys(dose).length && !Object.keys(timing).length) return null;
    return {
      name,
      dose: Object.keys(dose).length ? { units: patch.unit || null, ...dose } : null,
      duration: Object.keys(timing).length ? timing : null,
    };
  }).filter(Boolean);
  return roas.length ? {
    title: entry?.title || entry?.name || slug,
    name: entry?.name || entry?.title || slug,
    siteSlug: entry?.siteSlug || norm(slug),
    pwSlug: entry?.pwSlug || norm(slug),
    roas,
    origin: 'custom',
  } : null;
};
const dispatchChange = (slug = '') => {
  const detail = { slug: norm(slug) };
  window.dispatchEvent(new CustomEvent(PW_EVENT, { detail }));
  window.dispatchEvent(new CustomEvent(PERSONAL_EVENT, { detail }));
};
const wrapPwData = () => {
  const pw = window.dosingPwData;
  if (!pw || pw.__personalWrapped) return Boolean(pw);
  const original = {
    write: pw.writeRouteOverride?.bind(pw),
    clearAll: pw.clearSubstanceOverrides?.bind(pw),
    clearRoute: pw.clearRouteOverride?.bind(pw),
    custom: pw.customEntryFromOverrides?.bind(pw),
  };
  pw.writeRouteOverride = (slug, route, patch) => {
    if (!isGloballyProtected()) return original.write?.(slug, route, patch);
    writeEncrypted(slug, (current) => ({
      ...current,
      notesMarkdown: current.notesMarkdown || '',
      routes: {
        ...(current.routes || {}),
        [route]: {
          ...(current.routes?.[route] || {}),
          ...clone(patch || {}),
        },
      },
    }));
    dispatchChange(slug);
  };
  pw.clearSubstanceOverrides = (slug, entry) => {
    if (!isGloballyProtected()) return original.clearAll?.(slug, entry);
    writeEncrypted(slug, (current) => ({ ...current, routes: {} }));
    dispatchChange(slug);
  };
  pw.clearRouteOverride = (slug, route, entry) => {
    if (!isGloballyProtected()) return original.clearRoute?.(slug, route, entry);
    writeEncrypted(slug, (current) => {
      const routes = { ...(current.routes || {}) };
      for (const key of Object.keys(routes)) {
        if (norm(key) === norm(route)) delete routes[key];
      }
      return { ...current, routes };
    });
    dispatchChange(slug);
  };
  pw.customEntryFromOverrides = (slug, entry) => isGloballyProtected()
    ? customEntry(slug, entry, encryptedData(slug)?.routes || {})
    : original.custom?.(slug, entry) || null;
  pw.__personalWrapped = true;
  return true;
};

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[char]);
// Underscores inside a word (snake_case, many URLs) are not emphasis.
const applyEmphasis = (value) => value
  .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^\w])__([^_\n]+)__(?=$|[^\w])/g, '$1<strong>$2</strong>')
  .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
  .replace(/(^|[^\w])_([^_\n]+)_(?=$|[^\w])/g, '$1<em>$2</em>');
// Links and code spans are parked first, so emphasis can never rewrite a URL or code.
const inlineMarkdown = (value) => {
  const parked = [];
  const park = (html) => `\u0000${parked.push(html) - 1}\u0000`;
  let out = escapeHtml(value).replace(/\u0000/g, '');
  out = out.replace(/`([^`\n]+)`/g, (_match, code) => park(`<code>${code}</code>`));
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_match, text, href) => park(`<a href="${href}" target="_blank" rel="noopener noreferrer">${applyEmphasis(text)}</a>`),
  );
  return applyEmphasis(out).replace(/\u0000(\d+)\u0000/g, (_match, index) => parked[Number(index)] ?? '');
};
const markdown = (source) => {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
  const output = [];
  const paragraph = [];
  const flush = () => {
    if (paragraph.length) output.push(`<p>${inlineMarkdown(paragraph.splice(0).join(' ').trim())}</p>`);
  };
  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    if (!line.trim()) {
      flush();
      index += 1;
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flush();
      output.push(`<h${heading[1].length}>${inlineMarkdown(heading[2])}</h${heading[1].length}>`);
      index += 1;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      flush();
      const items = [];
      while (index < lines.length && /^\s*[-*]\s+/.test(lines[index])) {
        items.push(lines[index++].replace(/^\s*[-*]\s+/, ''));
      }
      output.push(`<ul>${items.map((item) => `<li>${inlineMarkdown(item)}</li>`).join('')}</ul>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      flush();
      const items = [];
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) {
        items.push(lines[index++].replace(/^\s*\d+\.\s+/, ''));
      }
      output.push(`<ol>${items.map((item) => `<li>${inlineMarkdown(item)}</li>`).join('')}</ol>`);
      continue;
    }
    paragraph.push(line.trim());
    index += 1;
  }
  flush();
  return output.join('');
};

const viewMode = (slug) => readJson(VIEW_KEY, {})[norm(slug)] === 'markdown' ? 'markdown' : 'edit';
const setViewMode = (slug, mode) => {
  const map = readJson(VIEW_KEY, {});
  map[norm(slug)] = mode;
  writeJson(VIEW_KEY, map);
};
const hasDose = (patch) => DOSE_TIERS.some((key) => String(patch?.[key] ?? '').trim());
const hasTiming = (patch) => TIMING_PHASES.some((key) => Number.isFinite(Number(patch?.timing?.[key]?.value)));
const formatTiming = (phase) => Number.isFinite(Number(phase?.value))
  ? `${Number(phase.value)} ${phase.units || 'minutes'}`
  : '';
const syncHeight = (shell) => {
  const viewport = shell.querySelector('[data-dosing-viewport]');
  const panel = shell.querySelector(`[data-dosing-panel="${shell.dataset.activeTab || 'overview'}"]`);
  if (viewport instanceof HTMLElement && panel instanceof HTMLElement) {
    requestAnimationFrame(() => {
      viewport.style.height = `${panel.scrollHeight}px`;
    });
  }
};
const waitForEntry = async (shell) => {
  for (let index = 0; index < 90 && !window.dosingPwData?.loadIndex; index += 1) {
    await new Promise(requestAnimationFrame);
  }
  if (!wrapPwData()) return null;
  try {
    const slug = norm(shell.dataset.dosingSlug);
    const pwSlug = norm(shell.dataset.dosingPwSlug) || slug;
    const loadBaseIndex = window.dosingPwData.loadBaseIndex || window.dosingPwData.loadIndex;
    const index = await loadBaseIndex('/psychonautwiki-profiles.json');
    return index?.entries?.[pwSlug]
      || index?.entries?.[slug]
      || Object.values(index?.entries || {}).find((entry) =>
        norm(entry?.siteSlug) === slug
        || norm(entry?.pwSlug) === pwSlug
        || norm(entry?.title) === slug)
      || null;
  } catch {
    return null;
  }
};
const cleanRoutes = (routes) => Object.fromEntries(
  Object.entries(routes || {}).filter(([, patch]) => hasDose(patch) || hasTiming(patch)),
);
const routeKey = (routes, name) => Object.keys(routes || {}).find((key) => norm(key) === norm(name)) || '';
const entriesForMode = (routes, mode) => Object.entries(routes || {})
  .filter(([, patch]) => mode === 'timing' ? hasTiming(patch) : hasDose(patch));
const withoutMode = (patch, mode) => {
  const next = clone(patch || {});
  if (mode === 'timing') {
    delete next.timing;
  } else {
    delete next.unit;
    for (const key of DOSE_TIERS) delete next[key];
  }
  return next;
};
const withMode = (patch, mode, values) => {
  const next = withoutMode(patch, mode);
  if (mode === 'timing') {
    const timing = Object.fromEntries(
      Object.entries(values?.timing || {}).filter(([, phase]) => Number.isFinite(Number(phase?.value))),
    );
    if (Object.keys(timing).length) next.timing = timing;
  } else {
    const unit = String(values?.unit || '').trim();
    if (unit) next.unit = unit;
    for (const key of DOSE_TIERS) {
      const value = String(values?.[key] || '').trim();
      if (value) next[key] = value;
    }
  }
  return next;
};
const writeAllRoutes = (slug, entry, routes) => {
  const cleaned = cleanRoutes(routes);
  if (isGloballyProtected()) {
    writeEncrypted(slug, (current) => ({ ...current, routes: clone(cleaned) }));
  } else {
    const stored = plainOverrides();
    for (const key of aliases(slug, entry)) delete stored.substances[key];
    if (Object.keys(cleaned).length) {
      stored.substances[norm(slug)] = {
        routes: clone(cleaned),
        updatedAt: new Date().toISOString(),
      };
    }
    writeJson(OVERRIDES_KEY, stored);
  }
  dispatchChange(slug);
};
const saveModeEntry = (slug, entry, mode, originalRoute, routeName, values) => {
  const routes = clone(personalData(slug, entry)?.routes || {});
  const originalKey = routeKey(routes, originalRoute);
  const targetKey = routeKey(routes, routeName) || routeName;

  if (originalKey && norm(originalKey) !== norm(targetKey)) {
    const remainder = withoutMode(routes[originalKey], mode);
    if (hasDose(remainder) || hasTiming(remainder)) routes[originalKey] = remainder;
    else delete routes[originalKey];
  }

  const currentTarget = routes[targetKey] || (originalKey && norm(originalKey) === norm(targetKey) ? routes[originalKey] : {});
  const nextTarget = withMode(currentTarget, mode, values);
  if (hasDose(nextTarget) || hasTiming(nextTarget)) routes[targetKey] = nextTarget;
  else delete routes[targetKey];
  writeAllRoutes(slug, entry, routes);
};
const deleteModeEntry = (slug, entry, mode, routeName) => {
  const routes = clone(personalData(slug, entry)?.routes || {});
  const key = routeKey(routes, routeName);
  if (!key) return;
  const remainder = withoutMode(routes[key], mode);
  if (hasDose(remainder) || hasTiming(remainder)) routes[key] = remainder;
  else delete routes[key];
  writeAllRoutes(slug, entry, routes);
};
const syncActionCounts = (shell, routes) => {
  const doseCount = entriesForMode(routes, 'dose').length;
  const timingCount = entriesForMode(routes, 'timing').length;
  const doseLabel = shell.querySelector('[data-personal-dose-action-label]');
  const timingLabel = shell.querySelector('[data-personal-timing-action-label]');
  if (doseLabel instanceof HTMLElement) doseLabel.textContent = `${doseCount} ${doseCount === 1 ? 'entry' : 'entries'}`;
  if (timingLabel instanceof HTMLElement) timingLabel.textContent = `${timingCount} ${timingCount === 1 ? 'entry' : 'entries'}`;
};
const syncNotes = (shell, slug, notesMarkdown) => {
  const input = shell.querySelector('[data-note-input]');
  const preview = shell.querySelector('[data-note-preview]');
  const edit = shell.querySelector('[data-note-edit]');
  const mode = viewMode(slug);
  if (input instanceof HTMLTextAreaElement && input !== document.activeElement) input.value = notesMarkdown;
  shell.querySelectorAll('[data-note-mode]').forEach((button) => {
    if (!(button instanceof HTMLButtonElement)) return;
    const active = button.dataset.noteMode === mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
  if (edit instanceof HTMLElement) edit.hidden = mode !== 'edit';
  if (preview instanceof HTMLElement) {
    preview.hidden = mode !== 'markdown';
    preview.innerHTML = notesMarkdown.trim()
      ? markdown(notesMarkdown)
      : '<p class="exp-notes-empty">No personal notes yet. Switch to Edit to add something you want to remember about this substance.</p>';
  }
};

const editorModeLabel = (mode) => mode === 'timing' ? 'timing' : 'dose';
const EDITOR_VIEW_CLASSES = ['personal-editor-view-transition', 'personal-editor-view-leaving'];
const settleEditorView = (view) => {
  if (!(view instanceof HTMLElement)) return;
  view.classList.remove(...EDITOR_VIEW_CLASSES);
  delete view.dataset.editorMotion;
  view.style.top = '';
};
// Page-style push/pop between the route list and the form.
const swapEditorViews = (editor, incoming, outgoing, direction = '') => {
  if (!(incoming instanceof HTMLElement)) return;
  window.clearTimeout(Number(editor.dataset.editorSwapTimer || 0));
  [incoming, outgoing].forEach(settleEditorView);
  const animate = Boolean(direction)
    && outgoing instanceof HTMLElement
    && !outgoing.hidden
    && editor.classList.contains('is-open');
  if (!animate) {
    if (outgoing instanceof HTMLElement) outgoing.hidden = true;
    incoming.hidden = false;
    return;
  }
  outgoing.style.top = `${outgoing.offsetTop}px`;
  outgoing.classList.add('personal-editor-view-leaving');
  incoming.hidden = false;
  const forward = direction === 'forward';
  incoming.dataset.editorMotion = forward ? 'push-in' : 'pop-in';
  outgoing.dataset.editorMotion = forward ? 'push-out' : 'pop-out';
  void incoming.offsetWidth;
  incoming.classList.add('personal-editor-view-transition');
  outgoing.classList.add('personal-editor-view-transition');
  editor.dataset.editorSwapTimer = String(window.setTimeout(() => {
    outgoing.hidden = true;
    settleEditorView(outgoing);
    settleEditorView(incoming);
  }, 340));
};
const closeEditor = (editor) => {
  if (!(editor instanceof HTMLElement)) return;
  if (document.activeElement instanceof HTMLElement && editor.contains(document.activeElement)) document.activeElement.blur();
  editor.classList.remove('is-open');
  editor.dataset.editorView = 'list';
  document.documentElement.removeAttribute('data-personal-editor-open');
  document.body.style.overflow = '';
  try { window.__dosingSyncAndroidBackHandler?.(); } catch {}
  window.setTimeout(() => {
    if (!editor.classList.contains('is-open')) editor.hidden = true;
	}, 300);
};
const fillDoseEditor = (editor, routeName, patch) => {
  const form = editor.querySelector('[data-editor-form]');
  if (form instanceof HTMLFormElement) form.reset();
  const routeInput = editor.querySelector('[name="routeName"]');
  const unitInput = editor.querySelector('[name="unit"]');
  if (routeInput instanceof HTMLInputElement) routeInput.value = routeName;
  if (unitInput instanceof HTMLSelectElement) {
    const unit = canonicalDoseUnit(patch?.unit || '');
    unitInput.querySelectorAll('option[data-legacy-dose-unit]').forEach((option) => option.remove());
    if (unit && !Array.from(unitInput.options).some((option) => option.value === unit)) {
      const legacyOption = new Option(`Current: ${unit}`, unit);
      legacyOption.dataset.legacyDoseUnit = 'true';
      unitInput.add(legacyOption);
    }
    unitInput.value = unit;
  }
  for (const key of DOSE_TIERS) {
    const input = editor.querySelector(`[name="${key}"]`);
    if (input instanceof HTMLInputElement) input.value = String(patch?.[key] || '');
  }
};
const fillTimingEditor = (editor, routeName, patch) => {
  const form = editor.querySelector('[data-editor-form]');
  if (form instanceof HTMLFormElement) form.reset();
  const routeInput = editor.querySelector('[name="routeName"]');
  if (routeInput instanceof HTMLInputElement) routeInput.value = routeName;
  editor.querySelectorAll('[data-phase]').forEach((row) => {
    if (!(row instanceof HTMLElement)) return;
    const key = row.dataset.phase || '';
    const phase = patch?.timing?.[key] || null;
    const valueInput = row.querySelector('[data-timing-value]');
    const unitInput = row.querySelector('[data-timing-units]');
    if (valueInput instanceof HTMLInputElement) valueInput.value = Number.isFinite(Number(phase?.value)) ? String(phase.value) : '';
    if (unitInput instanceof HTMLSelectElement) unitInput.value = phase?.units || 'minutes';
  });
};
const showEditorList = (editor, shell, entry, direction = '') => {
  if (!(editor instanceof HTMLElement)) return;
  const mode = editorModeLabel(editor.dataset.personalEditor);
  const data = personalData(norm(shell.dataset.dosingSlug), entry) || { routes: {} };
  const entries = entriesForMode(data.routes || {}, mode);
  const listView = editor.querySelector('[data-editor-list-view]');
  const form = editor.querySelector('[data-editor-form]');
  const list = editor.querySelector('[data-editor-entry-list]');
  const title = editor.querySelector('[data-editor-title]');
  const back = editor.querySelector('[data-editor-back]');
  if (title instanceof HTMLElement) title.textContent = `Custom ${mode} values`;
  if (back instanceof HTMLButtonElement) back.hidden = true;
  if (document.activeElement instanceof HTMLElement && form instanceof HTMLElement && form.contains(document.activeElement)) {
    document.activeElement.blur();
  }
  swapEditorViews(editor, listView, form, direction);
  editor.dataset.editorView = 'list';
  editor.dataset.originalRoute = '';
  if (list instanceof HTMLElement) {
    list.innerHTML = entries.length
      ? entries.map(([route]) => `
        <button type="button" class="dosing-result-card dosing-result-card--route personal-route-card" data-editor-route="${escapeHtml(route)}">
<span class="dosing-result-card__body personal-route-card__copy"><span class="dosely-section-label">Route</span><strong class="dosing-result-card__title">${escapeHtml(route)}</strong></span>
<span class="dosing-result-card__chevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6" /></svg></span>
        </button>
      `).join('')
      : `<p class="personal-entry-empty">No custom ${mode} entries yet.</p>`;
  }
};
const showEditorForm = (editor, shell, entry, routeName = '') => {
  if (!(editor instanceof HTMLElement)) return;
  const enteringFromList = editor.dataset.editorView !== 'edit';
  const mode = editorModeLabel(editor.dataset.personalEditor);
  const data = personalData(norm(shell.dataset.dosingSlug), entry) || { routes: {} };
  const key = routeKey(data.routes || {}, routeName);
  const patch = clone(key ? data.routes[key] : {});
  const listView = editor.querySelector('[data-editor-list-view]');
  const form = editor.querySelector('[data-editor-form]');
  const title = editor.querySelector('[data-editor-title]');
  const back = editor.querySelector('[data-editor-back]');
  const deleteButton = editor.querySelector('[data-editor-delete]');
  if (title instanceof HTMLElement) title.textContent = `${key ? 'Edit' : 'Add'} ${mode} entry`;
  if (back instanceof HTMLButtonElement) back.hidden = false;
  if (deleteButton instanceof HTMLButtonElement) deleteButton.hidden = !key;
  swapEditorViews(editor, form, listView, enteringFromList ? 'forward' : '');
  editor.dataset.editorView = 'edit';
  editor.dataset.originalRoute = key || '';
  if (enteringFromList && editor.classList.contains('is-open')) {
    window.__dosingPushOverlayHistoryStep?.();
  }
  if (mode === 'timing') fillTimingEditor(editor, key || '', patch);
  else fillDoseEditor(editor, key || '', patch);
  // Same as the Add Entry wizard: focus the first field on the next frame.
  if (enteringFromList) {
    const routeInput = editor.querySelector('[name="routeName"]');
    window.requestAnimationFrame(() => {
      if (routeInput instanceof HTMLInputElement && routeInput.isConnected && editor.dataset.editorView === 'edit') routeInput.focus({ preventScroll: true });
    });
  }
};
const openEditor = (shell, entry, mode) => {
  const editor = shell.querySelector(`[data-personal-editor="${mode}"]`)
    || document.querySelector(`[data-personal-editor="${mode}"]`);
  if (!(editor instanceof HTMLElement)) throw new Error(`Missing ${mode} Personal editor`);
  showEditorList(editor, shell, entry);
  editor.hidden = false;
  document.documentElement.setAttribute('data-personal-editor-open', '');
  window.__dosingSyncOverlayHistory?.();
  document.body.style.overflow = 'hidden';
  try { window.__dosingSyncAndroidBackHandler?.(); } catch {}
  void editor.offsetWidth;
  editor.classList.add('is-open');
};
const handleEditorBack = (editor, shell, entry) => {
  if (!(editor instanceof HTMLElement) || !editor.classList.contains('is-open')) return false;
  if (editor.dataset.editorView === 'edit') {
    showEditorList(editor, shell, entry, 'back');
  } else {
    closeEditor(editor);
  }
  return true;
};
const requestEditorBack = (editor, shell, entry) => {
  if (window.__dosingRequestOverlayBack?.()) return true;
  return handleEditorBack(editor, shell, entry);
};
const bindEditor = (shell, editor, signal, getEntry) => {
  if (!(editor instanceof HTMLElement)) return;
  const resolveEntry = async () => {
    let entry = typeof getEntry === 'function' ? getEntry() : null;
    if (!entry) entry = await waitForEntry(shell);
    return entry;
  };
  editor.querySelectorAll('[data-editor-close]').forEach((button) => {
    button.addEventListener('click', () => closeEditor(editor), { signal });
  });
  const add = editor.querySelector('[data-editor-add]');
  if (add instanceof HTMLButtonElement) add.addEventListener('click', () => showEditorForm(editor, shell, getEntry()), { signal });
  editor.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const back = target?.closest('[data-editor-back]');
    if (back instanceof HTMLButtonElement && editor.contains(back)) {
      event.preventDefault();
      event.stopPropagation();
      requestEditorBack(editor, shell, getEntry());
      return;
    }
    const routeCard = target?.closest('[data-editor-route]');
    if (!(routeCard instanceof HTMLButtonElement) || !editor.contains(routeCard)) return;
    event.preventDefault();
    showEditorForm(editor, shell, getEntry(), routeCard.dataset.editorRoute || '');
  }, { signal, capture: true });

  const form = editor.querySelector('[data-editor-form]');
  const deleteButton = editor.querySelector('[data-editor-delete]');
  if (deleteButton instanceof HTMLButtonElement) {
    deleteButton.addEventListener('click', async () => {
      const routeName = editor.dataset.originalRoute || '';
      if (!routeName) return;
      const entry = await resolveEntry();
      deleteModeEntry(norm(shell.dataset.dosingSlug), entry, editorModeLabel(editor.dataset.personalEditor), routeName);
      renderSubstancePanel(shell, entry);
      requestEditorBack(editor, shell, entry);
    }, { signal });
  }
  if (!(form instanceof HTMLFormElement)) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const entry = await resolveEntry();
    const slug = norm(shell.dataset.dosingSlug);
    const formData = new FormData(form);
    const routeName = String(formData.get('routeName') || '').trim();
    if (!routeName) return;
    const mode = editorModeLabel(editor.dataset.personalEditor);
    let values;
    if (mode === 'dose') {
      values = { unit: String(formData.get('unit') || '').trim() };
      for (const key of DOSE_TIERS) values[key] = String(formData.get(key) || '').trim();
    } else {
      const timing = {};
      form.querySelectorAll('[data-phase]').forEach((row) => {
        if (!(row instanceof HTMLElement)) return;
        const key = row.dataset.phase || '';
        const valueInput = row.querySelector('[data-timing-value]');
        const unitInput = row.querySelector('[data-timing-units]');
        const raw = valueInput instanceof HTMLInputElement ? valueInput.value.trim() : '';
        const value = raw ? Number(raw) : NaN;
        if (Number.isFinite(value)) timing[key] = {
value,
units: unitInput instanceof HTMLSelectElement ? unitInput.value : 'minutes',
        };
      });
      values = { timing };
    }
    saveModeEntry(slug, entry, mode, editor.dataset.originalRoute || '', routeName, values);
    renderSubstancePanel(shell, entry);
    requestEditorBack(editor, shell, entry);
  }, { signal });
};

const renderSubstancePanel = (shell, entry) => {
  const content = shell.querySelector('[data-personal-content]');
  const lock = shell.querySelector('[data-personal-lock]');
  const slug = norm(shell.dataset.dosingSlug);
  const locked = isGloballyProtected() && vault.isEnabled() && !vault.isUnlocked();
  if (content instanceof HTMLElement) content.hidden = locked;
  if (lock instanceof HTMLElement) lock.hidden = !locked;
  if (locked) {
    syncHeight(shell);
    return;
  }
  const data = personalData(slug, entry) || { notesMarkdown: '', routes: {} };
  const routes = cleanRoutes(data.routes || {});
  syncActionCounts(shell, routes);
  syncNotes(shell, slug, String(data.notesMarkdown || ''));
  syncHeight(shell);
};

export const bindSubstancePersonal = (shell) => {
  if (!(shell instanceof HTMLElement)) return null;
  const panel = shell.querySelector('[data-dosing-panel="personal"]');
  if (!(panel instanceof HTMLElement)) return null;
  if (shell.dataset.personalControllerBound === 'true') return null;
  shell.dataset.personalControllerBound = 'true';
  shell.dataset.personalEnhanced = 'true';

  const controller = new AbortController();
  const { signal } = controller;
  let resize = null;
  let entry = null;
  let noteTimer = 0;
  let savedNote = personalData(shell.dataset.dosingSlug, entry)?.notesMarkdown || '';

  const render = () => renderSubstancePanel(shell, entry);
  shell.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-personal-open]') : null;
    if (!(target instanceof HTMLButtonElement) || !shell.contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      openEditor(shell, entry, target.dataset.personalOpen === 'timing' ? 'timing' : 'dose');
    } catch (error) {
      console.error('Could not open Personal editor', error);
      const status = shell.querySelector('[data-personal-status]');
      if (status instanceof HTMLElement) status.textContent = 'The editor could not be opened.';
    }
  }, { signal });
  const editors = shell.querySelectorAll('[data-personal-editor="dose"], [data-personal-editor="timing"]');
  const editorNodes = editors.length
    ? editors
    : document.querySelectorAll('[data-personal-editor="dose"], [data-personal-editor="timing"]');
  editorNodes.forEach((editor) => bindEditor(shell, editor, signal, () => entry));

  try {
    migrateLegacyProtectionFlag();
    wrapPwData();
  } catch (error) {
    console.error('Could not initialize protected Personal storage', error);
  }
  if (typeof ResizeObserver === 'function') {
    resize = new ResizeObserver(() => syncHeight(shell));
    resize.observe(panel);
  }

  const noteInput = shell.querySelector('[data-note-input]');
  const noteStatus = shell.querySelector('[data-note-status]');
  const saveNote = () => {
    window.clearTimeout(noteTimer);
    if (!(noteInput instanceof HTMLTextAreaElement)) return;
    const value = noteInput.value;
    if (value === savedNote) return;
    try {
      writeNote(shell.dataset.dosingSlug, value);
      savedNote = value;
      if (noteStatus instanceof HTMLElement) noteStatus.textContent = 'Saved';
      syncNotes(shell, shell.dataset.dosingSlug, value);
    } catch {
      if (noteStatus instanceof HTMLElement) noteStatus.textContent = 'Could not save notes';
    }
    syncHeight(shell);
  };
  if (noteInput instanceof HTMLTextAreaElement) {
    noteInput.addEventListener('input', () => {
      if (noteStatus instanceof HTMLElement) noteStatus.textContent = 'Saving…';
      window.clearTimeout(noteTimer);
		noteTimer = window.setTimeout(saveNote, 900);
      syncHeight(shell);
    }, { signal });
    noteInput.addEventListener('blur', saveNote, { signal });
  }
  shell.querySelectorAll('[data-note-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      const mode = button.dataset.noteMode === 'markdown' ? 'markdown' : 'edit';
      if (mode === 'markdown') saveNote();
      setViewMode(shell.dataset.dosingSlug, mode);
      syncNotes(shell, shell.dataset.dosingSlug, noteInput instanceof HTMLTextAreaElement ? noteInput.value : savedNote);
      syncHeight(shell);
    }, { signal });
  });

  const unlockForm = shell.querySelector('[data-personal-unlock]');
  if (unlockForm instanceof HTMLFormElement) {
    unlockForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = unlockForm.querySelector('input');
      const status = unlockForm.querySelector('[data-personal-unlock-status]');
      try {
        await vault.unlock(input instanceof HTMLInputElement ? input.value : '');
        migrateAllPlainToVault();
        window.dispatchEvent(new CustomEvent('dosing:vault-unlocked'));
        dispatchChange();
        render();
      } catch (error) {
        if (status instanceof HTMLElement) {
status.textContent = error?.message === 'wrong-passphrase'
  ? 'That passphrase is incorrect.'
  : 'The vault could not be unlocked.';
        }
      }
    }, { signal });
  }

  const rerender = (event) => {
    const changed = norm(event?.detail?.slug);
    if (!changed || changed === norm(shell.dataset.dosingSlug)) {
      const next = personalData(shell.dataset.dosingSlug, entry);
      savedNote = next?.notesMarkdown || '';
      render();
    }
  };
  window.addEventListener(PERSONAL_EVENT, rerender, { signal });
  window.addEventListener(PW_EVENT, rerender, { signal });
  window.addEventListener(PROTECTION_EVENT, rerender, { signal });
  window.addEventListener('dosing:vault-unlocked', () => {
    if (isGloballyProtected()) migrateAllPlainToVault();
    render();
  }, { signal });
  window.addEventListener('dosing:vault-locked', render, { signal });
  // Same back handling as JournalPage: one named handler per page instance.
  if (typeof window.__dosingPersonalEditorBackHandler === 'function') {
    window.removeEventListener('dosing:back-request', window.__dosingPersonalEditorBackHandler);
  }
  const personalEditorBackHandler = (event) => {
    if (event.defaultPrevented) return;
    const open = document.querySelector('[data-personal-editor].is-open');
    const isOpen = document.documentElement.hasAttribute('data-personal-editor-open')
      && open instanceof HTMLElement
      && !open.hidden;
    if (!isOpen) return;
    event.preventDefault();
    handleEditorBack(open, shell, entry);
  };
  window.__dosingPersonalEditorBackHandler = personalEditorBackHandler;
  window.addEventListener('dosing:back-request', personalEditorBackHandler);

  render();
  void (async () => {
    await restorePersonalVaultSession();
    if (signal.aborted) return;
    if (isGloballyProtected() && vault.isEnabled() && vault.isUnlocked()) migrateAllPlainToVault();
    if (isGloballyProtected() && !vault.isEnabled()) {
      try { migrateAllVaultToPlain(); } catch {}
      setGloballyProtected(false);
    }
    entry = await waitForEntry(shell);
    if (signal.aborted) return;
    savedNote = personalData(shell.dataset.dosingSlug, entry)?.notesMarkdown || '';
    render();
  })();

  return () => {
    controller.abort();
    resize?.disconnect();
    window.clearTimeout(noteTimer);
    if (window.__dosingPersonalEditorBackHandler === personalEditorBackHandler) {
      window.removeEventListener('dosing:back-request', personalEditorBackHandler);
      delete window.__dosingPersonalEditorBackHandler;
    }
    delete shell.dataset.personalControllerBound;
  };
};

const openSettingsUnlock = (afterUnlock, onCancel = () => {}) => {
  const dialog = document.querySelector('[data-personal-settings-unlock]');
  const form = dialog?.querySelector('[data-personal-settings-unlock-form]');
  const input = dialog?.querySelector('[data-personal-settings-unlock-input]');
  const error = dialog?.querySelector('[data-personal-settings-unlock-error]');
  if (!(dialog instanceof HTMLElement) || !(form instanceof HTMLFormElement) || !(input instanceof HTMLInputElement)) return;
  dialog.hidden = false;
  requestAnimationFrame(() => dialog.classList.add('is-open'));
  input.value = '';
  if (error instanceof HTMLElement) error.textContent = '';
  input.focus();
	let unlocked = false;
	const close = () => {
		dialog.classList.remove('is-open');
		window.setTimeout(() => {
			if (!dialog.classList.contains('is-open')) dialog.hidden = true;
		}, 200);
		form.removeEventListener('submit', submit);
		dialog.querySelectorAll('[data-personal-settings-unlock-dismiss]').forEach((node) => node.removeEventListener('click', close));
		if (!unlocked) onCancel();
  };
  const submit = async (event) => {
    event.preventDefault();
	try {
		await vault.unlock(input.value);
		window.dispatchEvent(new CustomEvent('dosing:vault-unlocked'));
		unlocked = true;
		close();
      await afterUnlock();
    } catch (reason) {
      if (error instanceof HTMLElement) {
        error.textContent = reason?.message === 'wrong-passphrase'
          ? 'That passphrase is incorrect.'
          : 'The vault could not be unlocked.';
      }
    }
  };
  form.addEventListener('submit', submit);
  dialog.querySelectorAll('[data-personal-settings-unlock-dismiss]').forEach((node) => node.addEventListener('click', close));
};
export { openSettingsUnlock };
const bindSettings = () => {
  const card = document.querySelector('[data-more-personal-protection-card]');
  const toggle = card?.querySelector('[data-more-personal-protection-toggle]');
  const note = card?.querySelector('[data-more-personal-protection-note]');
  if (!(card instanceof HTMLElement) || !(toggle instanceof HTMLButtonElement)) return null;
  if (card.dataset.personalProtectionBound === 'true') return null;
  card.dataset.personalProtectionBound = 'true';
  const sync = () => {
    const protectedValue = isGloballyProtected();
    const vaultEnabled = vault.isEnabled();
    toggle.setAttribute('aria-checked', String(protectedValue));
    toggle.disabled = !vaultEnabled;
    if (note instanceof HTMLElement) {
      note.textContent = !vaultEnabled
        ? 'Set up Journal encryption first.'
        : protectedValue
          ? 'Notes and custom values on every substance page are stored in the Journal vault.'
          : 'Encrypt notes and custom values on every substance page with the Journal vault.';
    }
  };
  toggle.addEventListener('click', async () => {
    if (!vault.isEnabled()) return;
    const run = async () => {
      toggle.disabled = true;
      try {
        if (isGloballyProtected()) disableGlobalProtection();
        else enableGlobalProtection();
      } finally {
        sync();
      }
    };
    if (!vault.isUnlocked()) openSettingsUnlock(run);
    else await run();
  });
  const vaultToggle = document.querySelector('[data-more-vault-toggle]');
  let observer = null;
  if (vaultToggle instanceof HTMLElement) {
    observer = new MutationObserver(sync);
    observer.observe(vaultToggle, { attributes: true, attributeFilter: ['aria-checked'] });
  }
  sync();
  return () => observer?.disconnect();
};

export const restorePersonalVaultSession = async () => {
  if (vault.isEnabled() && !vault.isUnlocked()) {
    try {
      await vault.tryRestoreFromCache();
    } catch {
      // Cold-start and background lock modes stay locked.
    }
  }
  window.dispatchEvent(new CustomEvent(vault.isUnlocked() ? 'dosing:vault-unlocked' : 'dosing:vault-locked'));
};

export const bindPersonalProtectionSettings = () => {
  migrateLegacyProtectionFlag();
  return bindSettings();
};
