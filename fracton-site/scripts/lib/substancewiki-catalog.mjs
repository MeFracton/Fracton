import { substanceWikiKey } from '../../src/lib/substancewiki-profile.mjs';
import { buildSubstanceTags, readableClassFromTagIds } from './substance-tags.mjs';

// Formulations and mixtures need their own routes; their ingredients are not aliases for the whole record.
const ROUTE_OVERRIDES = {
	'cannabis-tetrahydrocannabinol-plus-cannabidiol-thc-plus-cbd': { target: 'cannabis-thc' },
	'adderall-mixed-amphetamine-salts-mas': { newSlug: 'adderall' },
	'lean-promethazine-plus-codeine-purple-drank': { newSlug: 'lean' },
	's-ketamine-esketamine': { newSlug: 'esketamine' },
	'crack-cocaine': { newSlug: 'crack' },
	'adb-pinaca-isomer-1': { newSlug: 'adb-pinaca-isomer-1' },
};
const DUPLICATE_PROFILE_ROUTES = new Set(['4-fpp', 'dxm', 'mdpv', 'psilocybin-mushrooms']);

// SubstanceWiki's psychoactive class is sometimes a descriptive sentence
// ("Antimalarial; not intended as psychoactive, but…"). Class labels feed the
// directory filters and result badges, so keep only a short leading label.
const CLASS_LABEL_MAX_LENGTH = 32;
export const conciseClassLabel = (value) => {
	const label = String(value || '').split(/[;(]/)[0].replace(/[.,:\s]+$/, '').trim();
	return label && label.length <= CLASS_LABEL_MAX_LENGTH ? label : 'Other';
};

const routeSlug = (entry) => String(entry.href || '').match(/\/substances\/([^/]+)/)?.[1] || '';
const keys = (values) => [...new Set(values.map(substanceWikiKey).filter(Boolean))];
const nameKeys = (name) => keys([
	name, String(name).replace(/\s*\([^)]*\)/g, ''),
	...[...String(name).matchAll(/\(([^)]+)\)/g)].flatMap((match) => [match[1], ...match[1].split(/[,;]/)]),
]);
const addKeys = (lookup, values, entry) => {
	for (const key of keys(values)) {
		const entries = lookup.get(key) || new Set();
		entries.add(entry); lookup.set(key, entries);
	}
};
const candidates = (lookup, wanted) => new Set(wanted.flatMap((key) => [...(lookup.get(key) || [])]));

export const mergeSubstanceWikiCatalog = (baseEntries, source) => {
	const entries = structuredClone(baseEntries);
	const primary = new Map(); const aliases = new Map(); const byRoute = new Map();
	for (const entry of entries) {
		byRoute.set(routeSlug(entry), entry);
		addKeys(primary, [entry.title, routeSlug(entry), entry.pwSlug, entry.tripSitSlug], entry);
		addKeys(aliases, entry.aliases || [], entry);
	}
	const claimed = new Set(); const mapping = []; const sourceEntries = {};
	for (const substance of source?.substances || []) {
		const override = ROUTE_OVERRIDES[substance.slug];
		let matched = override?.target ? byRoute.get(override.target) : null;
		let method = matched ? 'reviewed' : '';
		if (override?.target && !matched) throw new Error(`SubstanceWiki target route is missing: ${override.target}`);
		if (!matched && !override?.newSlug) {
			const names = nameKeys(substance.name);
			let found = candidates(primary, names);
			method = 'canonical-name';
			if (!found.size) { found = candidates(primary, keys(substance.commonNames || []).filter((key) => key.length >= 3)); method = 'canonical-alias'; }
			if (!found.size) { found = candidates(aliases, names); method = 'source-name'; }
			if (found.size > 1) throw new Error(`Review SubstanceWiki identity '${substance.name}': ${[...found].map(routeSlug).join(', ')}`);
			matched = [...found][0] || null;
		}
		if (matched && claimed.has(routeSlug(matched)) && !DUPLICATE_PROFILE_ROUTES.has(routeSlug(matched))) throw new Error(`Two SubstanceWiki profiles map to ${routeSlug(matched)}; review '${substance.name}' before merging.`);
		if (!matched) {
			const slug = override?.newSlug || substance.slug;
			if (byRoute.has(slug)) throw new Error(`SubstanceWiki route collision: ${slug}`);
			const tags = buildSubstanceTags({ categories: substance.categories, pwClass: substance.class });
			matched = { title: substance.name, href: `/substances/${slug}/`, description: `${substance.name} reference information from SubstanceWiki.`, aliases: [], tags, class: readableClassFromTagIds(tags) || [...new Set(substance.class.psychoactive.map(conciseClassLabel))].join(' / ') };
			entries.push(matched); byRoute.set(slug, matched); method = 'new';
		}
		claimed.add(routeSlug(matched));
		matched.substanceWikiSlug ||= substance.slug;
		matched.substanceWikiSlugs = [...(matched.substanceWikiSlugs || []), substance.slug];
		matched.aliases = [...new Set([...(matched.aliases || []), substance.name, ...(substance.commonNames || [])].map((name) => String(name).trim().toLowerCase()).filter(Boolean))];
		// The canonical snapshot retains the complete original; public projections need only normalized fields.
		const { rawProfile, ...normalized } = substance;
		const record = { ...normalized, title: substance.name, siteSlug: routeSlug(matched), matchMethod: method };
		sourceEntries[substance.slug] = record;
		mapping.push({ slug: substance.slug, name: substance.name, siteSlug: record.siteSlug, method });
	}
	return { entries, projection: { ...source, substances: undefined, entries: sourceEntries }, mapping };
};
