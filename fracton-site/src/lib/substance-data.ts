import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import {
	buildLegacyReferences,
	buildSourceUrlReferences,
	buildStructuredReferences,
	type RawStructuredSource,
	type SubstanceReference,
} from './substance-references.ts';

type RawSubstanceData = {
	id?: string;
	name?: string;
	aliases?: string[];
	class?: string;
	confidence?: string;
	timeline?: {
		onset?: string;
		duration?: string;
	};
	routes?: Record<
		string,
		{
			threshold?: string;
			light?: string;
			common?: string;
			strong?: string;
			heavy?: string;
			unit?: string;
		}
	>;
	sidebar_media?: {
		src?: string;
		alt?: string;
		credit?: string;
		credit_url?: string;
	};
	sources?: RawStructuredSource[];
	references?: Record<string, { title?: string; url?: string }>;
	source_urls?: string[];
	sidebar_display_title?: string;
};

export type SubstanceInfobox = {
	displayTitle?: string;
	media?: {
		src: string;
		alt: string;
		credit?: string;
		creditUrl?: string;
	};
	items: Array<{
		label: string;
		value: string;
		tone?: 'default' | 'accent' | 'safe' | 'warn' | 'danger';
		routeValues?: Record<string, string>;
	}>;
	dose?: {
		routes: Array<{
			name: string;
			unit?: string;
			rows: Array<{
				label: string;
				value: string;
				tone: 'threshold' | 'light' | 'common' | 'strong' | 'heavy';
			}>;
		}>;
	};
};

export type SubstanceStructuredData = {
	slug: string;
	title: string;
	aliases: string[];
	classLabel: string;
	confidence: string;
	infobox: SubstanceInfobox;
	references: SubstanceReference[];
};

const dataDir = path.resolve(process.cwd(), 'src/content/docs/substances/data');
const cache = new Map<string, SubstanceStructuredData>();

function text(value: unknown) {
	if (value === null || value === undefined) return '';
	return String(value).trim();
}

function slugify(value: string) {
	return text(value)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

function extractHalfLife(substance: RawSubstanceData) {
	const duration = text(substance.timeline?.duration);
	const match = duration.match(/half-life\s+([^)]+)/i);
	if (match?.[1]) return text(match[1]);
	return 'TBD';
}

function routeAliases(routeName = '') {
	const normalized = slugify(routeName);
	const aliases: Record<string, string[]> = {
		oral: ['oral', 'po', 'by mouth'],
		insufflated: ['insufflated', 'intranasal', 'nasal', 'snorted', 'snorted/insufflated'],
		smoked: ['smoked', 'inhaled', 'vaporized', 'vaped'],
		iv: ['iv', 'intravenous'],
		intravenous: ['iv', 'intravenous'],
		im: ['im', 'intramuscular'],
		intramuscular: ['im', 'intramuscular'],
		sublingual: ['sublingual', 'buccal'],
		rectal: ['rectal', 'boofed'],
	};
	return aliases[normalized] || [routeName.toLowerCase()];
}

function splitRouteTimedValues(value = '') {
	const content = text(value);
	if (!content.includes('(') || !content.includes(')')) return [];
	return content
		.split(/\s*,\s*/)
		.map((part) => {
			const match = part.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
			if (!match) return null;
			return {
				value: text(match[1]),
				routes: match[2]
					.split(/\s*\/\s*|\s*,\s*/)
					.map((item) => text(item).toLowerCase())
					.filter(Boolean),
			};
		})
		.filter(Boolean) as Array<{ value: string; routes: string[] }>;
}

function routeSpecificFactValues(value = '', routes: RawSubstanceData['routes'] = {}) {
	const content = text(value);
	const routeEntries = Object.keys(routes || {});
	if (!content || !routeEntries.length) return undefined;
	const timedParts = splitRouteTimedValues(content);
	if (!timedParts.length) {
		return Object.fromEntries(routeEntries.map((route) => [text(route), content]));
	}

	return Object.fromEntries(
		routeEntries.map((route) => {
			const routeName = text(route);
			const aliases = routeAliases(routeName);
			const match = timedParts.find((part) =>
				part.routes.some((routeLabel) => aliases.some((alias) => routeLabel.includes(alias)))
			);
			return [routeName, match?.value || content];
		})
	);
}

function confidenceTone(value: string): 'default' | 'safe' | 'warn' | 'danger' {
	const normalized = slugify(value);
	if (normalized === 'high') return 'safe';
	if (normalized === 'med' || normalized === 'medium') return 'warn';
	if (normalized === 'low') return 'danger';
	return 'default';
}

function buildInfoboxDose(routes: RawSubstanceData['routes'] = {}) {
	const entries = Object.entries(routes || {});
	if (!entries.length) return undefined;

	return {
		routes: entries.map(([routeName, route]) => ({
			name: text(routeName),
			unit: text(route?.unit || ''),
			rows: [
				{ label: 'Threshold', value: text(route?.threshold || '—') || '—', tone: 'threshold' as const },
				{ label: 'Light', value: text(route?.light || '—') || '—', tone: 'light' as const },
				{ label: 'Common', value: text(route?.common || '—') || '—', tone: 'common' as const },
				{ label: 'Strong', value: text(route?.strong || '—') || '—', tone: 'strong' as const },
				{ label: 'Heavy', value: text(route?.heavy || '—') || '—', tone: 'heavy' as const },
			],
		})),
	};
}

function normalizeSubstance(slug: string, substance: RawSubstanceData): SubstanceStructuredData {
	const title = text(substance.name || slug.toUpperCase()) || slug.toUpperCase();
	const aliases = Array.isArray(substance.aliases) ? substance.aliases.map((alias) => text(alias)).filter(Boolean) : [];
	const classLabel = text(substance.class || 'Unknown') || 'Unknown';
	const confidence = text(substance.confidence || 'TBD') || 'TBD';
	const halfLife = extractHalfLife(substance);
	const onset = text(substance.timeline?.onset || 'TBD') || 'TBD';
	const duration = text(substance.timeline?.duration || 'TBD') || 'TBD';
	const structuredReferences = buildStructuredReferences(substance.sources);
	const references = structuredReferences.length
		? structuredReferences
		: buildLegacyReferences(substance.references);

	return {
		slug,
		title,
		aliases,
		classLabel,
		confidence,
		infobox: {
			displayTitle: text(substance.sidebar_display_title || substance.name || ''),
			media: substance.sidebar_media?.src
				? {
						src: text(substance.sidebar_media.src),
						alt: text(substance.sidebar_media.alt || substance.name || 'Substance image'),
						credit: text(substance.sidebar_media.credit || ''),
						creditUrl: text(substance.sidebar_media.credit_url || ''),
					}
				: undefined,
			items: [
				{
					label: 'Half-life',
					value: halfLife,
					routeValues: routeSpecificFactValues(halfLife, substance.routes),
				},
				{
					label: 'Onset',
					value: onset,
					routeValues: routeSpecificFactValues(onset, substance.routes),
				},
				{
					label: 'Duration',
					value: duration,
					routeValues: routeSpecificFactValues(duration, substance.routes),
				},
				{
					label: 'Confidence',
					value: confidence,
					tone: confidenceTone(confidence),
				},
			],
			dose: buildInfoboxDose(substance.routes),
		},
		references: references.length ? references : buildSourceUrlReferences(substance.source_urls),
	};
}

function readSubstanceFile(slug: string) {
	const filePath = path.join(dataDir, `${slug}.yml`);
	if (!fs.existsSync(filePath)) return null;
	const raw = yaml.load(fs.readFileSync(filePath, 'utf8')) as RawSubstanceData | undefined;
	if (!raw || typeof raw !== 'object') return null;
	return normalizeSubstance(slug, raw);
}

export function getSubstanceSlugFromPathname(pathname: string) {
	const parts = pathname.split('/').filter(Boolean);
	if (parts[0] !== 'substances' || !parts[1]) return null;
	return parts[1];
}

export function getSubstanceDataBySlug(slug: string | null | undefined) {
	if (!slug) return null;
	if (cache.has(slug)) return cache.get(slug) || null;
	const substance = readSubstanceFile(slug);
	if (!substance) return null;
	cache.set(slug, substance);
	return substance;
}

export function getSubstanceDataForPathname(pathname: string) {
	return getSubstanceDataBySlug(getSubstanceSlugFromPathname(pathname));
}
