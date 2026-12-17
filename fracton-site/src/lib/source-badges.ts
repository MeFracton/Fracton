export const SOURCE_BADGES = {
	dosely: { label: 'Fracton' },
	psychonautwiki: { label: 'PsychonautWiki' },
	tripsit: { label: 'TripSit' },
	effectindex: { label: 'EffectIndex' },
	substancewiki: { label: 'SubstanceWiki' },
	dosewiki: { label: 'dose.wiki' },
} as const;

export type SourceBadgeKey = keyof typeof SOURCE_BADGES;
