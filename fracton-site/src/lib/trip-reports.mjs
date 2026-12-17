// Trip report details from dose.wiki (see scripts/sync-trip-reports.mjs). Only the
// details are bundled; each card links to the full report on dose.wiki.
import data from '../generated/trip-reports.json';

export const TRIP_REPORT_SOURCE_URL = data.sourceUrl;
export const TRIP_REPORT_LICENSE_URL = data.licenseUrl;

const slugsOf = (report) => new Set(report.substances.map((substance) => substance.slug).filter(Boolean));

/* Reports that mention at least one (`either`) or all (`both`) of the given substance slugs. */
export function findTripReports(slugs, mode = 'both') {
  const wanted = slugs.filter(Boolean);
  if (!wanted.length) return [];
  return data.reports.filter((report) => {
    const mentioned = slugsOf(report);
    return mode === 'either' ? wanted.some((slug) => mentioned.has(slug)) : wanted.every((slug) => mentioned.has(slug));
  });
}

/* True when the report lists nothing but the given substances. */
export function isOnlyTripReport(report, slugs) {
  const wanted = new Set(slugs);
  return report.substances.every((substance) => substance.slug && wanted.has(substance.slug));
}

export * from './trip-reports-ui.mjs';
