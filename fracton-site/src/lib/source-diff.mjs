const SOURCE_LABELS = {
  psychonautwiki: 'PsychonautWiki',
  tripsit: 'TripSit',
  substancewiki: 'SubstanceWiki',
};

const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);

const stableValue = (value) => {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, stableValue(value[key])]),
  );
};

const stableJson = (value) => JSON.stringify(stableValue(value));

const entriesFor = (snapshot) => {
  if (isObject(snapshot?.entries)) return snapshot.entries;
  if (Array.isArray(snapshot?.substances)) {
    return Object.fromEntries(snapshot.substances
      .filter((entry) => entry?.slug)
      .map((entry) => [entry.slug, entry]));
  }
  return {};
};

const entryName = (entry, key) => String(
	entry?.name || entry?.title || entry?.tripSitName || entry?.pwSlug || entry?.slug || key,
).trim() || key;

const routeMap = (entry, field) => {
  const routes = Array.isArray(entry?.roas) ? entry.roas : [];
  return Object.fromEntries(routes
    .filter((route) => route?.name)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    .map((route) => [String(route.name), route[field] ?? null]));
};

const comparableEntry = (entry) => {
	if (!isObject(entry)) return entry;
	// Ignore routing and display metadata so the diff only shows real data changes.
	const {
		roas: _roas,
		title: _title,
		name: _name,
		slug: _slug,
		pwSlug: _pwSlug,
		siteSlug: _siteSlug,
		origin: _origin,
		...rest
	} = entry;
	return rest;
};

const detailFor = (key, entry, fields, status = 'changed') => ({
  key,
  name: entryName(entry, key),
  fields,
  status,
});

/* Compare two normalised snapshots. The result is small enough to show in Settings. */
export const compareSourceSnapshots = (before, after, sourceKey = '') => {
  const beforeEntries = entriesFor(before);
  const afterEntries = entriesFor(after);
  const keys = new Set([...Object.keys(beforeEntries), ...Object.keys(afterEntries)]);
  const details = [];
  let added = 0;
  let removed = 0;
  let changed = 0;
  let doseChanges = 0;
  let timingChanges = 0;
  let otherChanges = 0;

  for (const key of [...keys].sort()) {
    const previous = beforeEntries[key];
    const next = afterEntries[key];
    if (!previous && next) {
      added += 1;
      if (details.length < 12) details.push(detailFor(key, next, ['added'], 'added'));
      continue;
    }
    if (previous && !next) {
      removed += 1;
      if (details.length < 12) details.push(detailFor(key, previous, ['removed'], 'removed'));
      continue;
    }

    const fields = [];
    if (stableJson(routeMap(previous, 'dose')) !== stableJson(routeMap(next, 'dose'))) {
      doseChanges += 1;
      fields.push('dose');
    }
    // SubstanceWiki keeps its timings in timingCurve rather than duration.
    if (stableJson(routeMap(previous, 'duration')) !== stableJson(routeMap(next, 'duration'))
      || stableJson(routeMap(previous, 'timingCurve')) !== stableJson(routeMap(next, 'timingCurve'))) {
      timingChanges += 1;
      fields.push('timing');
    }
	if (stableJson(comparableEntry(previous)) !== stableJson(comparableEntry(next))) {
      otherChanges += 1;
      fields.push('other reference fields');
    }
    if (fields.length) {
      changed += 1;
      if (details.length < 12) details.push(detailFor(key, next, fields));
    }
  }

  const matrixChanged = sourceKey === 'tripsit'
    && stableJson(before?.combos || {}) !== stableJson(after?.combos || {});
  const definitionsChanged = sourceKey === 'tripsit'
    && stableJson(before?.comboDefinitions || []) !== stableJson(after?.comboDefinitions || []);
  const hasChanges = added > 0 || removed > 0 || changed > 0 || matrixChanged || definitionsChanged;
  const label = SOURCE_LABELS[sourceKey] || sourceKey || 'Source';

  return {
    source: sourceKey,
    label,
    hasChanges,
    beforeCount: Object.keys(beforeEntries).length,
    afterCount: Object.keys(afterEntries).length,
    added,
    removed,
    changed,
    doseChanges,
    timingChanges,
    otherChanges,
    matrixChanged,
    definitionsChanged,
    details,
  };
};
