import sampleStatisticsData from '../generated/sample-statistics.json';

/** Keys of the substances the Stats tab has numbers for. */
export const availableStatsSubstances = Object.entries(sampleStatisticsData.substances || {})
	.filter(([, entry]: [string, any]) => Object.values(entry?.periods || {}).some((period: any) => Number(period?.sampleCount) > 0))
	.map(([key]) => key);
