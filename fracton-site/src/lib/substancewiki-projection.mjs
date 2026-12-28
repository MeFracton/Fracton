import { getSubstanceWikiDoseRoutes } from './substancewiki-profile.mjs';

/** The browser copy of one normalized SubstanceWiki profile: only what the app reads. */
export const projectSubstanceWikiProfile = (entry) => ({
	...Object.fromEntries(['title', 'name', 'slug', 'siteSlug', 'url', 'commonNames', 'class', 'categories', 'origin']
		.filter((key) => entry?.[key] !== undefined)
		.map((key) => [key, structuredClone(entry[key])])),
	roas: (entry?.roas || []).map((roa) => ({
		name: roa.name,
		...(roa.sourceRoute && roa.sourceRoute !== roa.name ? { sourceRoute: roa.sourceRoute } : {}),
		dose: getSubstanceWikiDoseRoutes({ ...entry, roas: [roa] })[0]?.dose || null,
		...(roa.timingCurve ? { timingCurve: structuredClone(roa.timingCurve) } : {}),
		...(Array.isArray(roa.timingVariants) && roa.timingVariants.length ? { timingVariants: structuredClone(roa.timingVariants) } : {}),
	})).filter((roa) => roa.dose || roa.timingCurve),
});
