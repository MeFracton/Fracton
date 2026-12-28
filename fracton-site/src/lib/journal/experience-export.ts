import { routeLabel } from './presentation.ts';
import { formatClockTiming, formatDuration, type DurationLike } from './timing.ts';
import type { JournalExperienceLike } from './store';

export type ExportFormat = 'markdown' | 'image' | 'pdf';
export interface ExperienceReport {
	title: string;
	filename: string;
	markdown: string;
}

const text = (value: unknown) => value == null ? '' : String(value).trim();
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value)
	? value as Record<string, unknown> : {};
const escapeMarkdown = (value: string) => value.replace(/([\\`*_{}\[\]<>()#+.!|~-])/g, '\\$1').replace(/\r?\n/g, ' ');
const timestamp = (value: unknown) => value == null || value === '' ? NaN : new Date(value as string).getTime();
const chronologically = <T,>(items: T[], getTime: (item: T) => unknown): T[] => [...items].sort((a, b) => {
	const first = timestamp(getTime(a));
	const second = timestamp(getTime(b));
	return (Number.isFinite(first) ? first : Infinity) - (Number.isFinite(second) ? second : Infinity);
});

export function exportFilename(name: string): string {
	const safe = name.normalize('NFKC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
		.replace(/\s+/g, '-').replace(/^[.\s-]+|[.\s-]+$/g, '').slice(0, 80).replace(/[.\s-]+$/g, '');
	return `fracton-${safe || 'experience'}`;
}

export function buildExperienceReport(experience: JournalExperienceLike, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): ExperienceReport {
	const title = text(experience.name) || 'Untitled experience';
	const entries = chronologically(Array.isArray(experience.entries) ? experience.entries : [], (entry) => entry.time);
	const checkIns = chronologically(Array.isArray(experience.checkIns) ? experience.checkIns : [], (note) => note.timestamp);
	const subtitle = `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} · ${checkIns.length} ${checkIns.length === 1 ? 'check-in' : 'check-ins'} · Times in ${timeZone}`;
	const markdown = [`# ${escapeMarkdown(title)}`, '', escapeMarkdown(subtitle), ''];
	const date = (value: unknown) => Number.isFinite(timestamp(value))
		? new Date(value as string).toLocaleString(undefined, { timeZone, year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })
		: text(value) || 'Time not recorded';
	const add = (kind: 'section' | 'heading' | 'text' | 'note', value: string) => {
		if (!value.trim()) return;
		markdown.push(kind === 'section' ? `## ${escapeMarkdown(value)}`
			: kind === 'heading' ? `### ${escapeMarkdown(value)}`
				: kind === 'note' ? value : value.split('\n').map((line) => escapeMarkdown(line)).join('  \n'), '');
	};
	const addNote = (note: Record<string, unknown>) => {
		if (text(note.intensity)) add('text', `Intensity: ${text(note.intensity)}`);
		if (note.enjoyment != null && note.enjoyment !== '') add('text', `Enjoyment: ${Number(note.enjoyment) > 0 ? '+' : ''}${text(note.enjoyment)}`);
		const effects = Array.isArray(note.effects) && note.effects.length ? note.effects : Array.isArray(note.effectIds) ? note.effectIds : [];
		if (effects.length) add('text', `Effects: ${effects.map(text).filter(Boolean).join(', ')}`);
		add('note', text(note.notesMarkdown));
	};
	if (experience.summary) {
		add('section', 'Overview');
		addNote(record(experience.summary));
	}
	if (text(experience.notesMarkdown)) {
		add('section', 'Experience notes');
		add('note', text(experience.notesMarkdown));
	}
	add('section', 'Entries');
	if (!entries.length) add('text', 'No entries recorded.');
	entries.forEach((entry, index) => {
		add('heading', `${index + 1}. ${text(entry.substance) || 'Unknown substance'}`);
		const dose = entry.dose == null || entry.dose === '' ? 'Dose not recorded' : `${text(entry.dose)} ${text(entry.unit)}`.trim();
		add('text', `${date(entry.time)}\n${dose} · ${routeLabel(entry.roa) || 'Route not recorded'}`);
		const money = record(entry.moneySpent);
		if (money.amount != null) add('text', `Cost: ${text(money.amount)} ${text(money.currency)}`.trim());
		const timings = record(entry.timing);
		const phases = [['onset', 'Onset'], ['comeup', 'Come up'], ['peak', 'Peak'], ['offset', 'Offset'], ['total', 'Total']] as const;
		const durations = phases.map(([key, label]) => {
			const duration = formatDuration(timings[key] as DurationLike);
			return duration ? `${label}: ${duration}` : '';
		}).filter(Boolean);
		const clock = entry.timingSource === 'substancewiki' && formatClockTiming(timings);
		if (clock) add('text', clock);
		else if (durations.length) add('text', `Saved timing${text(entry.timingSource) ? ` (${text(entry.timingSource)})` : ''}\n${durations.join(' · ')}`);
		const log = record(entry.liveLog);
		const logged = [['firstEffects', 'First effects'], ['fullEffects', 'Full effects'], ['windingDown', 'Offset'], ['baseline', 'Baseline']]
			.filter(([key]) => text(log[key])).map(([key, label]) => `${label}: ${date(log[key])}`);
		if (logged.length) add('text', `Logged phases\n${logged.join('\n')}`);
		// Entry notes are plain text, while overview/check-in notes support Markdown.
		add('text', text(entry.notes));
	});
	if (checkIns.length) {
		add('section', 'Check-ins');
		checkIns.forEach((note, index) => {
			add('heading', `${index + 1}. ${date(note.timestamp)}`);
			addNote(record(note));
		});
	}
	markdown.push('---', 'Exported from Fracton.', '');
	return { title, filename: exportFilename(title), markdown: markdown.join('\n') };
}

// The image paints the page as the app shows it; the PDF is a print layout built
// from the journal data. Neither rasterises the page through an SVG, which came
// out black in Android's WebView.
export async function createExperienceFiles(report: ExperienceReport, format: ExportFormat, experience: JournalExperienceLike, page?: HTMLElement, signal = new AbortController().signal): Promise<File[]> {
	signal.throwIfAborted();
	if (format === 'markdown') return [new File([report.markdown], `${report.filename}.md`, { type: 'text/markdown;charset=utf-8' })];
	if (format === 'pdf') {
		const { buildExperienceDocument, captureExperienceGraph } = await import('./experience-document');
		const doc = buildExperienceDocument(experience);
		const graph = page ? captureExperienceGraph(page) : null;
		const { renderExperiencePdf } = await import('./experience-pdf');
		const background = getComputedStyle(document.documentElement).getPropertyValue('--fracton-bg').trim() || '#11161c';
		const pdf = await renderExperiencePdf(doc, graph, background);
		return [new File([pdf], `${report.filename}.pdf`, { type: 'application/pdf' })];
	}
	if (!page) throw new Error('The experience page is not available.');
	const { renderExperienceImages } = await import('./experience-image');
	const images = await renderExperienceImages(page, signal);
	signal.throwIfAborted();
	return images.map((image, index) => new File([image], `${report.filename}${images.length > 1 ? `-${index + 1}` : ''}.png`, { type: 'image/png' }));
}
