export type TripSitTagSource = {
	url: string;
	description: string;
};

const TRIPSIT_WIKI = 'https://wiki.tripsit.me/wiki';

const source = (page: string, description: string): TripSitTagSource => ({
	url: `${TRIPSIT_WIKI}/${page}`,
	description,
});

/**
 * TripSit has category pages for these tags.  These descriptions are concise
 * summaries of those TripSit pages; tags without an entry here intentionally
 * have no description rather than falling back to local copy.
 */
const TRIPSIT_TAG_SOURCES: Record<string, TripSitTagSource> = {
	'class-antidepressants': source(
		'Antidepressants',
		'Antidepressants are drugs used to treat major depressive disorder and related conditions such as anxiety disorders and OCD.',
	),
	'class-benzodiazepine': source(
		'Benzodiazepines',
		'Benzodiazepines are GABA(A)-acting drugs whose effects can include sedation, hypnosis, anxiety reduction, anticonvulsion, and muscle relaxation.',
	),
	'class-deliriant': source(
		'Deliriants',
		'Deliriants are hallucinogens whose visuals can be difficult to distinguish from reality and that are associated with negative physical effects.',
	),
	'class-depressant': source(
		'Depressants',
		'Depressants are substances that reduce arousal or stimulation, slowing mental and physical functions.',
	),
	'class-dissociative': source(
		'Dissociatives',
		'Dissociatives are hallucinogens that reduce or block signals to the conscious mind, producing detachment from reality and dream-like states.',
	),
	'class-dissociatives': source(
		'Dissociatives',
		'Dissociatives are hallucinogens that reduce or block signals to the conscious mind, producing detachment from reality and dream-like states.',
	),
	'class-hallucinogens': source(
		'Hallucinogens',
		'Hallucinogens are a broad group associated with visual effects that can include psychedelics, dissociatives, and deliriants.',
	),
	'class-opioid': source(
		'Opioids',
		'Opioids are depressant analgesics derived from or chemically similar to substances from the opium poppy, including natural and synthetic compounds.',
	),
	'class-opioids': source(
		'Opioids',
		'Opioids are depressant analgesics derived from or chemically similar to substances from the opium poppy, including natural and synthetic compounds.',
	),
	'class-psychedelic': source(
		'Psychedelics',
		'Psychedelics are psychoactive compounds whose primary effects alter perception and can produce altered states of consciousness and visual or tactile effects.',
	),
	'class-research': source(
		'Research_Chemicals',
		"Research chemical is a term for chemicals that have not been well researched and do not have an established long-term safety profile.",
	),
	'class-stimulant': source(
		'Stimulants',
		'Stimulants are substances that temporarily improve mental or physical functions by increasing central nervous system activity.',
	),
	'class-stimulants': source(
		'Stimulants',
		'Stimulants are substances that temporarily improve mental or physical functions by increasing central nervous system activity.',
	),
};

export function getTripSitTagSource(tagId: string): TripSitTagSource | undefined {
	return TRIPSIT_TAG_SOURCES[tagId];
}
