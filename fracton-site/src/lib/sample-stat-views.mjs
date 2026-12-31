/** The four sample statistics, most useful first. `sections` are the ids from sample-insights.mjs that belong to each. */
export const SAMPLE_STAT_VIEWS = [
	{ id: 'sold-as', label: "What's in it", description: 'How often samples contained what they were sold as, and what else was in them.', sections: /^(?:as-sold|also-found|instead|turned-up)$/ },
	{ id: 'content', label: 'Strength', description: 'How strong samples were: purity, or the amount per tablet.', sections: /^(?:strength.*|measured-.*)$/ },
	{ id: 'warnings', label: 'Warnings', description: 'Alerts published by drug-checking services.', sections: /^warned$/ },
	{ id: 'activity', label: 'Tested samples', description: 'What people handed in for testing, and where.', sections: /^(?:handed-in|places)$/ },
];
export const sampleStatView = (id) => SAMPLE_STAT_VIEWS.find((view) => view.id === id) || SAMPLE_STAT_VIEWS.find((view) => view.id === 'activity');
