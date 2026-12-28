import { featuredSlugs } from '../featured-substances.mjs';

type AnyRecord = Record<string, any>;

const RISK: Record<string, number> = { low: 1, moderate: 2, high: 3, extreme: 4 };

const directSources = (pair: AnyRecord) =>
	Number(pair.tripSitCombo?.matchType === 'exact') + Number(pair.pwInteraction?.matchType === 'exact');
const highestRisk = (pair: AnyRecord) =>
	Math.max(0, ...(pair.sourceSeverities || []).map((severity: string) => RISK[severity] || 0));
const commonRank = (atom: AnyRecord) => {
	const index = featuredSlugs.indexOf(atom?.id);
	return index < 0 ? featuredSlugs.length : index;
};
const pairCommonRank = (pair: AnyRecord) => commonRank(pair.a) + commonRank(pair.b);

/** Listed pairs before class ratings, then the riskiest, then the best-known substances. */
export const comparePairs = (x: AnyRecord, y: AnyRecord): number =>
	Number(directSources(y) > 0) - Number(directSources(x) > 0)
	|| highestRisk(y) - highestRisk(x)
	|| pairCommonRank(x) - pairCommonRank(y)
	|| directSources(y) - directSources(x)
	|| String(x.a?.title).localeCompare(String(y.a?.title))
	|| String(x.b?.title).localeCompare(String(y.b?.title));

const SOURCES = [['tripsit', 'tripSitCombo'], ['psychonautwiki', 'pwInteraction']] as const;

/** Which source opens first: the one that lists this exact pair, otherwise the strictest. */
export const sourceOrder = (pair: AnyRecord, severityOf: (source: string, match: AnyRecord) => string | null): string[] =>
	SOURCES
		.filter(([, field]) => pair[field])
		.map(([source, field]) => ({
			source,
			direct: Number(pair[field].matchType === 'exact'),
			risk: RISK[severityOf(source, pair[field]) || ''] || 0,
		}))
		.sort((x, y) => y.direct - x.direct || y.risk - x.risk)
		.map(({ source }) => source);
