/** The four sample statistics, in the order they are shown. */
export const SAMPLE_STAT_VIEWS = [
	{ id: 'activity', label: 'Tested samples', description: 'How many samples people handed in for testing over time.' },
	{ id: 'content', label: 'Purity & tablet content', description: 'How strong samples were: purity, or the amount per tablet.' },
	{ id: 'sold-as', label: 'Contents of the drug', description: 'How often samples contained what they were sold as, and what else was found.' },
	{ id: 'warnings', label: 'Warnings', description: 'Alerts published by drug-checking services over time.' },
];
export const sampleStatView = (id) => SAMPLE_STAT_VIEWS.find((view) => view.id === id) || SAMPLE_STAT_VIEWS[0];
