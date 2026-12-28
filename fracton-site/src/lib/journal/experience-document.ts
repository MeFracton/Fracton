import { getOrAssignSubstanceColor } from '../preferences/substance-colors';
import { routeLabel, substanceKeyFor } from './presentation.ts';
import { isDoseUnknown } from './experience-graph.ts';
import { formatClockTiming, formatDuration, type DurationLike } from './timing.ts';
import type { JournalExperienceLike } from './store';

/**
 * What an experience export shows, laid out once and drawn by both the share
 * image (canvas) and the PDF (jsPDF). Built from the journal data itself, not a
 * screenshot of the page: Android's WebView can't rasterise the page reliably.
 */
export interface DocBlock { kind: 'heading' | 'bullet' | 'para'; text: string }
export interface DocItem {
	when: string;
	whenSub: string;
	title: string;
	color?: string;
	meta: string;
	details: string[];
	notes: DocBlock[];
}
export interface ExperienceDocument {
	title: string;
	subtitle: string;
	timeNote: string;
	substances: { name: string; color: string; amount: string }[];
	overview: { facts: string[]; notes: DocBlock[] } | null;
	notes: DocBlock[];
	entries: DocItem[];
	checkIns: DocItem[];
}

type Rec = Record<string, unknown>;
const text = (value: unknown) => value == null ? '' : String(value).trim();
const rec = (value: unknown): Rec => value && typeof value === 'object' && !Array.isArray(value) ? value as Rec : {};
const ms = (value: unknown) => value == null || value === '' ? NaN : new Date(value as string).getTime();
const byTime = <T,>(items: T[], get: (item: T) => unknown) => [...items].sort((a, b) => {
	const first = ms(get(a));
	const second = ms(get(b));
	return (Number.isFinite(first) ? first : Infinity) - (Number.isFinite(second) ? second : Infinity);
});

/** Markdown notes as plain blocks: headings, bullets and paragraphs, no syntax left. */
export function markdownBlocks(markdown: string): DocBlock[] {
	const inline = (value: string) => value
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
		.replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
		.replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?=[^\w*]|$)/g, '$1$2')
		.replace(/`([^`]+)`/g, '$1')
		.trim();
	const blocks: DocBlock[] = [];
	let paragraph: string[] = [];
	const flush = () => {
		if (paragraph.length) blocks.push({ kind: 'para', text: inline(paragraph.join(' ')) });
		paragraph = [];
	};
	for (const raw of String(markdown || '').split(/\r?\n/)) {
		const line = raw.replace(/^\s*>\s?/, '').trimEnd();
		if (!line.trim() || /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flush(); continue; }
		const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
		const bullet = line.match(/^\s*(?:[-*+•]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/);
		if (heading) { flush(); blocks.push({ kind: 'heading', text: inline(heading[1]) }); }
		else if (bullet) { flush(); blocks.push({ kind: 'bullet', text: inline(bullet[1]) }); }
		else paragraph.push(line.trim());
	}
	flush();
	return blocks.filter((block) => block.text);
}

export function buildExperienceDocument(experience: JournalExperienceLike, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): ExperienceDocument {
	const title = text(experience.name) || 'Untitled experience';
	const entries = byTime(Array.isArray(experience.entries) ? experience.entries : [], (entry) => entry.time);
	const checkIns = byTime(Array.isArray(experience.checkIns) ? experience.checkIns : [], (note) => (note as Rec).timestamp);
	const timeOf = (value: unknown) => Number.isFinite(ms(value))
		? new Date(value as string).toLocaleTimeString(undefined, { timeZone, hour: '2-digit', minute: '2-digit' }) : '';
	const dayOf = (value: unknown, year = false) => Number.isFinite(ms(value))
		? new Date(value as string).toLocaleDateString(undefined, { timeZone, weekday: 'short', day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) }) : '';

	const times = entries.map((entry) => entry.time).filter((value) => Number.isFinite(ms(value)));
	const first = times[0];
	const last = times[times.length - 1];
	let when = '';
	if (first) {
		when = dayOf(first, true);
		if (last && last !== first) {
			when = dayOf(first) === dayOf(last)
				? `${dayOf(first, true)}, ${timeOf(first)} – ${timeOf(last)}`
				: `${dayOf(first)} ${timeOf(first)} – ${dayOf(last, true)} ${timeOf(last)}`;
		} else when = `${dayOf(first, true)}, ${timeOf(first)}`;
	}
	const counts = [
		`${entries.length} ${entries.length === 1 ? 'dose' : 'doses'}`,
		checkIns.length ? `${checkIns.length} ${checkIns.length === 1 ? 'check-in' : 'check-ins'}` : '',
	].filter(Boolean).join(' · ');

	// One chip per substance, with the total when every dose shares a unit.
	const groups = new Map<string, { name: string; doses: Rec[] }>();
	entries.forEach((entry) => {
		const key = substanceKeyFor(entry as { substance?: unknown; substanceSlug?: unknown }) || text(entry.substance).toLowerCase() || 'unknown';
		const group = groups.get(key) || { name: text(entry.substance) || 'Unknown substance', doses: [] };
		group.doses.push(entry);
		groups.set(key, group);
	});
	const substances = [...groups].map(([key, group]) => {
		const units = new Set(group.doses.map((dose) => text(dose.unit)));
		const amounts = group.doses.map((dose) => Number(dose.dose));
		// No total when an amount is missing: it would read as the full amount.
		const total = units.size === 1 && !group.doses.some(isDoseUnknown) && amounts.every(Number.isFinite)
			? `${Number(amounts.reduce((sum, value) => sum + value, 0).toFixed(2))} ${[...units][0]}`.trim() : '';
		const doseCount = group.doses.length > 1 ? `${group.doses.length} doses` : '';
		return { name: group.name, color: getOrAssignSubstanceColor(key), amount: [total, doseCount].filter(Boolean).join(' · ') };
	});

	const factsOf = (note: Rec) => {
		const facts: string[] = [];
		if (text(note.intensity)) facts.push(`Intensity: ${text(note.intensity)}`);
		if (note.enjoyment != null && note.enjoyment !== '') facts.push(`Enjoyment: ${Number(note.enjoyment) > 0 ? '+' : ''}${text(note.enjoyment)}`);
		const effects = Array.isArray(note.effects) && note.effects.length ? note.effects : Array.isArray(note.effectIds) ? note.effectIds : [];
		const names = effects.map((effect) => text(typeof effect === 'object' ? rec(effect).name || rec(effect).label : effect)).filter(Boolean);
		if (names.length) facts.push(`Effects: ${names.join(', ')}`);
		return facts;
	};

	const summary = experience.summary ? rec(experience.summary) : null;
	const overview = summary ? { facts: factsOf(summary), notes: markdownBlocks(text(summary.notesMarkdown)) } : null;

	return {
		title,
		subtitle: [when, counts].filter(Boolean).join(' · '),
		timeNote: `Times in ${timeZone}`,
		substances,
		overview: overview && (overview.facts.length || overview.notes.length) ? overview : null,
		notes: markdownBlocks(text(experience.notesMarkdown)),
		entries: entries.map((entry) => {
			const key = substanceKeyFor(entry as { substance?: unknown; substanceSlug?: unknown }) || text(entry.substance).toLowerCase() || 'unknown';
			const dose = entry.dose == null || entry.dose === '' ? 'Dose not recorded' : `${text(entry.dose)} ${text(entry.unit)}`.trim();
			const details: string[] = [];
			const timing = rec(entry.timing);
			const phases = ([['onset', 'Onset'], ['comeup', 'Come up'], ['peak', 'Peak'], ['offset', 'Offset'], ['total', 'Total']] as const)
				.map(([phase, label]) => {
					const duration = formatDuration(timing[phase] as DurationLike);
					return duration ? `${label} ${duration}` : '';
				}).filter(Boolean);
			const clock = entry.timingSource === 'substancewiki' && formatClockTiming(timing);
			if (clock) details.push(clock);
			else if (phases.length) details.push(`Timing${text(entry.timingSource) ? ` (${text(entry.timingSource)})` : ''}: ${phases.join(' · ')}`);
			const log = rec(entry.liveLog);
			const logged = ([['firstEffects', 'First effects'], ['fullEffects', 'Full effects'], ['windingDown', 'Winding down'], ['baseline', 'Baseline']] as const)
				.filter(([phase]) => text(log[phase])).map(([phase, label]) => `${label} ${timeOf(log[phase])}`);
			if (logged.length) details.push(`Logged: ${logged.join(' · ')}`);
			const money = rec(entry.moneySpent);
			if (money.amount != null && money.amount !== '') details.push(`Cost: ${text(money.amount)} ${text(money.currency)}`.trim());
			return {
				when: timeOf(entry.time) || '—',
				whenSub: dayOf(entry.time),
				title: text(entry.substance) || 'Unknown substance',
				color: getOrAssignSubstanceColor(key),
				meta: [dose, routeLabel(entry.roa) || ''].filter(Boolean).join(' · '),
				details,
				// Entry notes are plain text; keep their line breaks as paragraphs.
				notes: text(entry.notes).split(/\n{1,}/).map((line) => line.trim()).filter(Boolean).map((line) => ({ kind: 'para' as const, text: line })),
			};
		}),
		checkIns: checkIns.map((raw) => {
			const note = rec(raw);
			return {
				when: timeOf(note.timestamp) || '—',
				whenSub: dayOf(note.timestamp),
				title: 'Check-in',
				meta: '',
				details: factsOf(note),
				notes: markdownBlocks(text(note.notesMarkdown)),
			};
		}),
	};
}

/** The experience graph's pixels (ECharts draws to canvas layers), or null. */
export function captureExperienceGraph(page: HTMLElement): HTMLCanvasElement | null {
	const chart = page.querySelector<HTMLElement>('[data-exp-graph-chart]');
	const layers = chart ? [...chart.querySelectorAll('canvas')] : [];
	const base = layers[0];
	if (!base || !base.width || !base.height) return null;
	const out = document.createElement('canvas');
	out.width = base.width;
	out.height = base.height;
	const context = out.getContext('2d');
	if (!context) return null;
	layers.forEach((layer) => { if (layer.width && layer.height) context.drawImage(layer, 0, 0, out.width, out.height); });
	return out;
}
