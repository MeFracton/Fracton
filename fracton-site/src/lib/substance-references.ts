import fs from 'node:fs';
import path from 'node:path';
import Cite from 'citation-js';
import { escapeHtml } from './client/html';

export type RawSourceDate = {
	year?: number | string;
	month?: number | string;
	day?: number | string;
	'date-parts'?: Array<Array<number | string>>;
};

export type RawSourceName = {
	given?: string;
	family?: string;
	literal?: string;
};

export type RawStructuredSource = {
	id?: string | number;
	type?: string;
	title?: string;
	author?: RawSourceName[];
	issued?: RawSourceDate;
	accessed?: RawSourceDate;
	archiveDate?: RawSourceDate;
	citationOverride?: string;
	apaOverride?: string;
	URL?: string;
	url?: string;
	DOI?: string;
	doi?: string;
	archiveURL?: string;
	archiveUrl?: string;
	[key: string]: unknown;
};

export type SubstanceReference = {
	id: string;
	title: string;
	url: string;
	linkHref: string;
	linkText: string;
	archiveHref: string;
	citationHtml: string;
	citationText: string;
	displayHtml: string;
	displayText: string;
};

const CITATION_TEMPLATE = 'ama';

function ensureCitationTemplate() {
	const config = Cite.plugins.config.get('@csl');
	if (config.templates.has(CITATION_TEMPLATE)) return;

	const stylePath = path.resolve(process.cwd(), 'src/lib/csl/american-medical-association.csl');
	const style = fs.readFileSync(stylePath, 'utf8');
	config.templates.add(CITATION_TEMPLATE, style);
}

function text(value: unknown) {
	if (value === null || value === undefined) return '';
	return String(value).trim();
}

function escapeRegExp(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatDoiUrl(value: unknown) {
	const doi = text(value)
		.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
		.replace(/^doi:\s*/i, '');

	return doi ? `https://doi.org/${doi}` : '';
}

function formatDoiLabel(value: unknown) {
	const doi = text(value)
		.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
		.replace(/^doi:\s*/i, '');

	return doi ? `doi:${doi}` : '';
}

function normalizeDate(value: unknown) {
	if (!value || typeof value !== 'object') return undefined;

	const raw = value as RawSourceDate;
	if (Array.isArray(raw['date-parts']) && raw['date-parts'].length) {
		const normalizedDateParts = raw['date-parts']
			.map((parts) =>
				parts
					.map((part) => Number(part))
					.filter((part) => Number.isFinite(part))
			)
			.filter((parts) => parts.length);

		if (normalizedDateParts.length) {
			return { 'date-parts': normalizedDateParts };
		}
	}

	const dateParts = [raw.year, raw.month, raw.day]
		.map((part) => Number(part))
		.filter((part) => Number.isFinite(part));

	return dateParts.length ? { 'date-parts': [dateParts] } : undefined;
}

function extractEntryHtml(bibliographyHtml: string) {
	const bodyMatch = bibliographyHtml.match(
		/<div class="csl-bib-body">\s*<div[^>]*class="csl-entry"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i
	);
	if (bodyMatch?.[1]?.trim()) return bodyMatch[1].trim();

	const entryMatch = bibliographyHtml.match(
		/<div[^>]*class="csl-entry"[^>]*>([\s\S]*?)<\/div>\s*$/i
	);
	return entryMatch?.[1]?.trim() || bibliographyHtml.trim();
}

function buildCitationSource(source: RawStructuredSource) {
	const normalized: Record<string, unknown> = {};

	for (const [key, value] of Object.entries(source)) {
		if (
			value === undefined ||
			value === null ||
			key === 'apaOverride' ||
			key === 'citationOverride'
		) {
			continue;
		}

		if (key === 'issued' || key === 'accessed' || key === 'archiveDate') {
			const dateValue = normalizeDate(value);
			if (dateValue) normalized[key] = dateValue;
			continue;
		}

		if (key === 'url') {
			normalized.URL = text(value);
			continue;
		}

		if (key === 'doi') {
			normalized.DOI = text(value);
			continue;
		}

		if (key === 'archiveUrl') {
			normalized.archiveURL = text(value);
			continue;
		}

		normalized[key] = value;
	}

	const id = text(source.id);
	if (id) normalized.id = id;

	const url = text(source.URL || source.url);
	if (url) normalized.URL = url;

	const doi = text(source.DOI || source.doi);
	if (doi) normalized.DOI = doi;

	const archiveUrl = text(source.archiveURL || source.archiveUrl);
	if (archiveUrl) normalized.archiveURL = archiveUrl;

	return normalized;
}

function splitFormattedEntry(
	citationHtml: string,
	citationText: string,
	linkText: string
): Pick<SubstanceReference, 'displayHtml' | 'displayText'> {
	const normalizedLinkText = text(linkText);
	if (!normalizedLinkText) {
		return {
			displayHtml: citationHtml,
			displayText: citationText,
		};
	}

	const trimEndText = (value: string) => {
		const trimmed = value.trimEnd();
		if (trimmed.endsWith(normalizedLinkText)) {
			return trimmed.slice(0, trimmed.length - normalizedLinkText.length).trimEnd();
		}
		return value;
	};

	const trimEndHtml = (value: string) => {
		const escapedLinkText = escapeHtml(normalizedLinkText);
		const removeSuffix = (content: string) =>
			content
				.replace(new RegExp(`\\s*${escapeRegExp(escapedLinkText)}\\s*$`), '')
				.replace(new RegExp(`\\s*${escapeRegExp(normalizedLinkText)}\\s*$`), '')
				.trimEnd();

		const inlineMatch = value.match(
			/(<div class="csl-right-inline">)([\s\S]*?)(<\/div>\s*)$/i
		);
		if (inlineMatch) {
			const [, open, content, close] = inlineMatch;
			return value.replace(
				/(<div class="csl-right-inline">)([\s\S]*?)(<\/div>\s*)$/i,
				`${open}${removeSuffix(content)}${close}`
			);
		}

		return removeSuffix(value);
	};

	return {
		displayHtml: trimEndHtml(citationHtml),
		displayText: trimEndText(citationText),
	};
}

function buildFormattedEntries(sources: RawStructuredSource[]) {
	ensureCitationTemplate();

	const formattedEntries = new Map<
		string,
		Pick<SubstanceReference, 'citationHtml' | 'citationText'>
	>();

	const automaticSources = sources.filter(
		(source) => !text(source.citationOverride || source.apaOverride)
	);

	if (automaticSources.length) {
		try {
			const cite = new Cite(automaticSources.map((source) => buildCitationSource(source)));
			const htmlEntries = cite.format('bibliography', {
				format: 'html',
				template: CITATION_TEMPLATE,
				lang: 'en-US',
				asEntryArray: true,
			}) as Array<[string, string]>;
			const textEntries = cite.format('bibliography', {
				format: 'text',
				template: CITATION_TEMPLATE,
				lang: 'en-US',
				asEntryArray: true,
			}) as Array<[string, string]>;
			const textMap = new Map(textEntries.map(([id, value]) => [String(id), text(value)]));

			for (const [id, html] of htmlEntries) {
				const referenceId = String(id);
				formattedEntries.set(referenceId, {
					citationHtml: extractEntryHtml(html) || escapeHtml(textMap.get(referenceId) || ''),
					citationText: textMap.get(referenceId) || '',
				});
			}
		} catch {
			// Fall through to per-entry fallback below.
		}
	}

	sources.forEach((source, index) => {
		const id = text(source.id);
		if (!id || formattedEntries.has(id)) return;

		const override = text(source.citationOverride || source.apaOverride);
		if (override) {
			formattedEntries.set(id, {
				citationHtml: `<div class="csl-left-margin">${index + 1}.</div><div class="csl-right-inline">${escapeHtml(override)}</div>`,
				citationText: `${index + 1}. ${override}`,
			});
			return;
		}

		const fallback = text(source.title || source.URL || source.url || source.id || 'Untitled source');
		formattedEntries.set(id, {
			citationHtml: `<div class="csl-left-margin">${index + 1}.</div><div class="csl-right-inline">${escapeHtml(fallback)}</div>`,
			citationText: `${index + 1}. ${fallback}`,
		});
	});

	return formattedEntries;
}

// New sources should use CSL-like YAML fields here. `citationOverride` is only for edge cases.
export function buildStructuredReferences(sources: RawStructuredSource[] = []) {
	const formattedEntries = buildFormattedEntries(sources);

	return (sources || [])
		.map((source) => {
			const id = text(source.id);
			if (!id) return null;

			const sourceUrl = text(source.URL || source.url || '');
			const doiUrl = formatDoiUrl(source.DOI || source.doi);
			const doiLabel = formatDoiLabel(source.DOI || source.doi);
			const archiveHref = text(source.archiveURL || source.archiveUrl || '');
			const linkHref = doiUrl || sourceUrl;
			const linkText = doiLabel || sourceUrl;
			const title = text(source.title || source.citationOverride || source.apaOverride || `Source ${id}`);
			const formatted = formattedEntries.get(id) || {
				citationHtml: `<div class="csl-left-margin">${id}.</div><div class="csl-right-inline">${escapeHtml(title)}</div>`,
				citationText: `${id}. ${title}`,
			};
			const display = splitFormattedEntry(formatted.citationHtml, formatted.citationText, linkText);

			return {
				id,
				title,
				url: linkHref,
				linkHref,
				linkText,
				archiveHref,
				citationHtml: formatted.citationHtml,
				citationText: formatted.citationText,
				displayHtml: display.displayHtml,
				displayText: display.displayText,
			} satisfies SubstanceReference;
		})
		.filter(Boolean) as SubstanceReference[];
}

export function buildLegacyReferences(references: Record<string, { title?: string; url?: string }> = {}) {
	return Object.entries(references || {})
		.sort(([leftId], [rightId]) => {
			const leftNumber = Number(leftId);
			const rightNumber = Number(rightId);
			if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
				return leftNumber - rightNumber;
			}
			return leftId.localeCompare(rightId);
		})
		.map(([id, value]) => {
			const referenceId = text(id);
			const title = text(value?.title) || `Reference ${referenceId}`;
			const url = text(value?.url);
			if (!referenceId || !url) return null;

			return {
				id: referenceId,
				title,
				url,
				linkHref: url,
				linkText: url,
				archiveHref: '',
				citationHtml: `<div class="csl-left-margin">${escapeHtml(referenceId)}.</div><div class="csl-right-inline">${escapeHtml(title)}</div>`,
				citationText: title,
				displayHtml: `<div class="csl-left-margin">${escapeHtml(referenceId)}.</div><div class="csl-right-inline">${escapeHtml(title)}</div>`,
				displayText: title,
			} satisfies SubstanceReference;
		})
		.filter(Boolean) as SubstanceReference[];
}

export function buildSourceUrlReferences(sourceUrls: string[] = []) {
	return (sourceUrls || [])
		.map((url) => text(url))
		.filter(Boolean)
		.map((url, index) => ({
			id: String(index + 1),
			title: url,
			url,
			linkHref: url,
			linkText: url,
			archiveHref: '',
			citationHtml: `<div class="csl-left-margin">${index + 1}.</div><div class="csl-right-inline">${escapeHtml(url)}</div>`,
			citationText: url,
			displayHtml: `<div class="csl-left-margin">${index + 1}.</div><div class="csl-right-inline"></div>`,
			displayText: '',
		}));
}
