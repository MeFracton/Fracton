export const SOURCE_BADGES = {
	dosely: { label: 'Fracton' },
	psychonautwiki: { label: 'PsychonautWiki' },
	tripsit: { label: 'TripSit' },
	effectindex: { label: 'EffectIndex' },
	substancewiki: { label: 'SubstanceWiki' },
	dosewiki: { label: 'dose.wiki' },
} as const;

export type SourceBadgeKey = keyof typeof SOURCE_BADGES;

/** The one dialog every source badge and source "?" opens (SourceInfoDialog.astro). */
export const SOURCE_INFO_DIALOG_ID = 'source-info-dialog';

export type SourceInfo = {
	label: string;
	/** Who writes it. */
	about: string;
	/** What Fracton takes from it. */
	usedFor?: string;
	/** What a reader should know before relying on it. */
	limits?: string;
	home?: string;
	licence?: { label: string; href?: string };
};

/** What the source info dialog says. `custom` is the values a person entered themselves. */
export const SOURCE_INFO: Record<SourceBadgeKey | 'custom', SourceInfo> = {
	psychonautwiki: {
		label: SOURCE_BADGES.psychonautwiki.label,
		about: 'A community-written encyclopedia of psychoactive substances.',
		usedFor: 'Doses, timings, tolerance, effects, reagent reactions, interactions and descriptions.',
		limits: 'Detail and sourcing vary from page to page. Fracton shows a warning when PsychonautWiki hasn’t approved an entry yet.',
		home: 'https://psychonautwiki.org/',
		licence: { label: 'CC BY-SA 4.0', href: 'https://creativecommons.org/licenses/by-sa/4.0/' },
	},
	tripsit: {
		label: SOURCE_BADGES.tripsit.label,
		about: 'A volunteer harm-reduction community that has been running since 2011. It publishes substance factsheets and a drug combination chart.',
		usedFor: 'Doses, timings, descriptions, warnings and combination ratings.',
		limits: 'TripSit describes its team as volunteers, not certified professionals. Some doses are for a different form of the drug, such as cannabis flower instead of pure THC.',
		home: 'https://tripsit.me/',
		licence: { label: 'Non-commercial, with attribution', href: 'https://wiki.tripsit.me/wiki/Drug_combinations#Use_%26_Attribution' },
	},
	substancewiki: {
		label: SOURCE_BADGES.substancewiki.label,
		about: 'A harm-reduction encyclopedia built from research papers, experience reports and dose logs.',
		usedFor: 'Doses, timings and safety information, including for substances the other sources don’t cover.',
		limits: 'Some timings come from firsthand reports or estimates instead of studies. “About timing” on the Timing card says which.',
		home: 'https://substance.wiki/',
	},
	effectindex: {
		label: SOURCE_BADGES.effectindex.label,
		about: 'A catalogue of subjective effects, founded by Josie Kins in 2017.',
		usedFor: 'The explanations of individual effects.',
		limits: 'It explains what an effect is like in general. Which effects belong to a substance comes from PsychonautWiki.',
		home: 'https://www.effectindex.com/',
		licence: { label: 'CC BY-NC-SA 4.0', href: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' },
	},
	dosewiki: {
		label: SOURCE_BADGES.dosewiki.label,
		about: 'An open encyclopedia of psychoactive substances and their effects, founded by Josie Kins and Lyrea. It’s still in beta.',
		usedFor: 'Legal status, structure drawings, trip report details and icons.',
		limits: 'dose.wiki says its substance articles were drafted with AI and then edited by people. Laws also change, so check legal status with an official source.',
		home: 'https://dose.wiki/',
		licence: { label: 'dose.wiki licences', href: 'https://dose.wiki/docs/license' },
	},
	dosely: {
		label: SOURCE_BADGES.dosely.label,
		about: 'A note written for Fracton, not taken from another source.',
	},
	custom: {
		label: 'Custom',
		about: 'Values you entered yourself.',
	},
};
