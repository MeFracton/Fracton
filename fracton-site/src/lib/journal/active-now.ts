/**
 * "Active now": what from the journal is still working right now.
 *
 * An entry is active from its dose time until its effects are expected to be
 * over (keypoint t4), using the timing saved with the entry and any live-log
 * markers. Active entries are grouped by experience, then by substance, so a
 * redose shows as one row. Used by the Journal card, the optional live bar on
 * every page, and the desktop app.
 */
import { escapeHtml } from '../client/html';
import { readSubstanceColors } from '../preferences/substance-colors';
import { routeLabel, substanceKeyFor } from './presentation';
import type { JournalDataLike, JournalExperienceLike } from './store';
import { getEntryKeypoints, type EntryTimingSource } from './timing';
import { combinedPhaseInfoAt, generateCurveData, relativeDose, substancePhaseTimeline, type CombinedPhase } from './experience-graph';
import type { TimingStyle } from '../preferences/journal-appearance';
import type { ActiveDisplay, ActiveField } from '../preferences/active-display';

export type ActivePhase = 'Onset' | 'Come-up' | 'Peak' | 'Offset';
export type SubstancePhase = ActivePhase | 'Upcoming' | 'Ended';

export interface ActiveSegment {
	phase: ActivePhase;
	widthPct: number;
	state: 'past' | 'now' | 'next';
}

export interface ActiveSubstance {
	key: string;
	name: string;
	doseText: string;
	color: string;
	phase: SubstancePhase;
	/** First active dose of this substance in the experience. */
	startedAt: number;
	/** When the last active dose is expected to wear off. */
	endsAt: number;
	doses: number;
	/** Phases of all doses together, as the experience graph works them out. */
	segments: ActiveSegment[];
	/** Position of "now" on that bar, 0–100. */
	markerPct: number;
	/** Phase boundaries of the latest dose: dose, onset, come-up, peak end, offset end. */
	bounds: [number, number, number, number, number];
	/** The combined effect curve, scaled to 0–1, for the small graph. */
	curve: [number, number][];
	/** The phase that comes next and when it starts (Baseline after Offset). */
	nextPhase: string | null;
	nextAt: number | null;
	/** The timing only says where its chart ends, not when effects are over (SubstanceWiki). */
	endIsEstimate: boolean;
}

export interface ActiveExperience {
	id: string;
	name: string;
	href: string;
	substances: ActiveSubstance[];
	endsAt: number;
}

type KeypointOptions = Parameters<typeof getEntryKeypoints>[1];
type FullKeypoints = { t0: number; t1: number; t2: number; t3: number; t4: number };
type Dose = { entry: EntryRecord; kp: FullKeypoints };

type EntryRecord = EntryTimingSource & Record<string, unknown>;
type RouteFor = (entry: EntryRecord) => { dose?: unknown; duration?: unknown } | null;

// Dose ranges and route timing, once loaded (active-now-chart.ts), so doses are
// weighed and timed like on the experience graph. Until then every dose counts the same.
let routeFor: RouteFor | null = null;
export const setActiveNowRoutes = (next: RouteFor | null): void => { routeFor = next; };
export const ACTIVE_NOW_ROUTES_EVENT = 'dosing:active-now-routes-ready';

const activePhase = (phase: CombinedPhase | null): ActivePhase => phase === 'Come up' ? 'Come-up' : phase || 'Onset';
// A substance without a colour of its own (none picked or assigned yet) uses the accent.
const FALLBACK_COLOR = 'var(--fracton-accent)';

const doseTextFor = (entry: EntryRecord): string => {
	const dose = entry.dose;
	const amount = typeof dose === 'number' || typeof dose === 'string' ? String(dose).trim() : '';
	const unit = String(entry.unit || '').trim();
	const route = entry.roa ? routeLabel(entry.roa).toLowerCase() : '';
	return [amount && `${amount}${unit ? ` ${unit}` : ''}`, route].filter(Boolean).join(' ');
};

const fullKeypoints = (entry: EntryRecord, options?: KeypointOptions): FullKeypoints | null => {
	const kp = getEntryKeypoints(entry, { ...(options || {}), fillMissingPhases: true });
	if (!kp || kp.t4 == null || kp.t2 == null || kp.t3 == null) return null;
	return { ...kp, t2: kp.t2, t3: kp.t3, t4: kp.t4 };
};

const keyFor = (entry: EntryRecord) => substanceKeyFor(entry as { substanceSlug?: unknown; substance?: unknown }) || String(entry.substance || '').toLowerCase();

/** Doses grouped by substance, in the order they were taken. */
const groupDoses = (experience: JournalExperienceLike, include: (kp: FullKeypoints) => boolean, optionsFor?: (entry: EntryRecord) => KeypointOptions): Map<string, Dose[]> => {
	const groups = new Map<string, Dose[]>();
	for (const raw of experience.entries || []) {
		const entry = raw as EntryRecord;
		const kp = fullKeypoints(entry, optionsFor?.(entry));
		if (!kp || !include(kp)) continue;
		const key = keyFor(entry);
		if (!key) continue;
		const list = groups.get(key) || [];
		list.push({ entry, kp });
		groups.set(key, list);
	}
	for (const list of groups.values()) list.sort((a, b) => a.kp.t0 - b.kp.t0);
	return groups;
};

const summarizeSubstance = (key: string, list: Dose[], color: string, now: number): ActiveSubstance => {
	const latest = list[list.length - 1];
	const start = list[0].kp.t0;
	const end = Math.max(...list.map((item) => item.kp.t4));
	const total = Math.max(1, end - start);
	// The same combined curve the experience graph draws, so a redose doesn't restart every phase.
	const { data, timeline } = substancePhaseTimeline(list.map(({ entry, kp }) => {
		const q = routeFor ? relativeDose(entry as { dose?: unknown; unit?: unknown }, routeFor(entry)?.dose as never) : null;
		return { t0: kp.t0, kp, q, curve: q != null ? generateCurveData(kp, q) : [] };
	}));
	const info = combinedPhaseInfoAt(timeline, now);
	const phase: SubstancePhase = info ? activePhase(info.phase) : now < start ? 'Upcoming' : 'Ended';
	const nextPhase = info?.nextLabel ? (info.nextLabel === 'Baseline' || info.nextLabel === 'Estimate ends' ? info.nextLabel : activePhase(info.nextLabel)) : now < start ? 'Onset' : null;
	const nextAt = info?.eta != null ? now + info.eta : now < start ? start : null;
	const segments: ActiveSegment[] = [];
	timeline.forEach((change, index) => {
		const segmentEnd = timeline[index + 1]?.time ?? end;
		if (index === timeline.length - 1 && !change.phase) return;
		if (segmentEnd <= change.time) return;
		segments.push({
			phase: activePhase(change.phase),
			widthPct: ((segmentEnd - change.time) / total) * 100,
			state: now >= segmentEnd ? 'past' : now >= change.time ? 'now' : 'next',
		});
	});
	const height = data.reduce((max, [, value]) => Math.max(max, value), 0) || 1;
	const step = Math.max(1, Math.ceil(data.length / 60));
	const curve = data.filter((_, index) => index % step === 0 || index === data.length - 1)
		.map(([time, value]) => [time, value / height] as [number, number]);
	return {
		key,
		name: String(latest.entry.substance || key),
		doseText: list.length > 1 ? `${list.length} doses` : doseTextFor(latest.entry),
		color,
		phase,
		startedAt: start,
		endsAt: end,
		doses: list.length,
		segments,
		markerPct: Math.max(0, Math.min(100, ((now - start) / total) * 100)),
		bounds: [latest.kp.t0, latest.kp.t1, latest.kp.t2, latest.kp.t3, latest.kp.t4],
		curve,
		nextPhase,
		nextAt,
		endIsEstimate: Boolean(timeline[timeline.length - 1]?.modelEnd),
	};
};

export function getActiveExperiences(journal: JournalDataLike, now = Date.now(), colors: Record<string, string> = readSubstanceColors()): ActiveExperience[] {
	const colorFor = (key: string) => colors[key] || FALLBACK_COLOR;
	const result: ActiveExperience[] = [];
	for (const experience of journal.experiences || []) {
		const optionsFor = routeFor ? (entry: EntryRecord) => ({ fallbackTiming: (routeFor?.(entry)?.duration || {}) as never }) : undefined;
		const groups = groupDoses(experience, (kp) => now >= kp.t0 && now < kp.t4, optionsFor);
		if (!groups.size) continue;
		const substances = [...groups].map(([key, list]) => summarizeSubstance(key, list, colorFor(key), now));
		substances.sort((a, b) => a.startedAt - b.startedAt);
		result.push({
			id: experience.id,
			name: experience.name,
			href: `/journal/experience/?id=${encodeURIComponent(experience.id)}`,
			substances,
			endsAt: Math.max(...substances.map((substance) => substance.endsAt)),
		});
	}
	// The experience that started most recently first.
	return result.sort((a, b) => Math.max(...b.substances.map((s) => s.startedAt)) - Math.max(...a.substances.map((s) => s.startedAt)));
}

const clock = (timestamp: number) => new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const formatSpan = (ms: number): string => {
	const minutes = Math.max(0, Math.round(ms / 60000));
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	if (!hours) return `${rest} min`;
	return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

/** Time until the next phase, as the experience page writes it: "45m", "1h 20m". */
export const formatEta = (ms: number): string => {
	const minutes = Math.max(0, Math.ceil(ms / 60000));
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest ? `${hours}h ${rest}m` : `${hours}h`;
};

/** "Offset in 1h 20m": how long is left of the current phase. */
export const nextPhaseText = (substance: ActiveSubstance, now: number): string =>
	substance.nextPhase && substance.nextAt != null ? `${substance.nextPhase} in ${formatEta(substance.nextAt - now)}` : '';

/** One line for a compact view, built from the chosen fields. */
export function describeSubstance(substance: ActiveSubstance, now: number, fields: ActiveField[]): string {
	const parts: Record<ActiveField, string> = {
		name: substance.name,
		dose: substance.doseText,
		phase: substance.phase,
		next: nextPhaseText(substance, now),
		left: `${formatSpan(substance.endsAt - now)} left`,
		ends: `ends ${clock(substance.endsAt)}`,
	};
	return fields.map((field) => parts[field]).filter(Boolean).join(' · ');
}

/** The small picture in front of a compact view: a dot, the phase bar, or the effect curve. */
export function renderMiniVisual(substance: ActiveSubstance, visual: ActiveDisplay['visual'], now: number): string {
	if (visual === 'graph') return `<svg class="active-mini-graph" viewBox="0 0 48 20" aria-hidden="true">${miniCurve(substance, now)}</svg>`;
	if (visual === 'bar') return `<span class="active-mini-bar" aria-hidden="true">${substance.segments.map((segment) => `<span class="active-mini-bar__segment active-mini-bar__segment--${segment.state}" style="flex-basis: ${segment.widthPct.toFixed(2)}%"></span>`).join('')}<span class="active-mini-bar__marker" style="left: ${substance.markerPct.toFixed(2)}%"></span></span>`;
	return '<span class="active-bar__dot" aria-hidden="true"></span>';
}

/** A simple effect curve from the phase boundaries: rises through come-up, holds the peak, falls off. */
function miniCurve(substance: ActiveSubstance, now: number): string {
	if (substance.curve.length > 1) {
		const first = substance.curve[0][0];
		const span = Math.max(1, substance.curve[substance.curve.length - 1][0] - first);
		const cx = (t: number) => (((t - first) / span) * 46 + 1).toFixed(2);
		const cy = (level: number) => (18 - level * 15).toFixed(2);
		const line = substance.curve.map(([time, level], index) => `${index ? 'L' : 'M'}${cx(time)},${cy(level)}`).join(' ');
		const now_ = cx(Math.max(first, Math.min(first + span, now)));
		return `<path class="active-mini-graph__fill" d="${line} L${cx(first + span)},18 L${cx(first)},18 Z"/><path class="active-mini-graph__line" d="${line}"/><line class="active-mini-graph__now" x1="${now_}" x2="${now_}" y1="1" y2="19"/>`;
	}
	const [t0, t1, t2, t3, t4] = substance.bounds;
	const span = Math.max(1, t4 - t0);
	const x = (t: number) => (((t - t0) / span) * 46 + 1).toFixed(2);
	const y = (level: number) => (18 - level * 15).toFixed(2);
	const points: Array<[string, string]> = [[x(t0), y(0)], [x(t1), y(0.12)], [x(t2), y(1)], [x(t3), y(0.92)], [x(t4), y(0)]];
	let path = `M${points[0][0]},${points[0][1]}`;
	for (let i = 1; i < points.length; i++) {
		const [px, py] = points[i - 1];
		const [cx, cy] = points[i];
		const mid = ((Number(px) + Number(cx)) / 2).toFixed(2);
		path += ` C${mid},${py} ${mid},${cy} ${cx},${cy}`;
	}
	const marker = x(Math.max(t0, Math.min(t4, now)));
	return `<path class="active-mini-graph__fill" d="${path} L${x(t4)},18 L${x(t0)},18 Z"/><path class="active-mini-graph__line" d="${path}"/><line class="active-mini-graph__now" x1="${marker}" x2="${marker}" y1="1" y2="19"/>`;
}

const CHEVRON = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5"/></svg>';

const renderBar = (substance: ActiveSubstance): string => {
	const segments = substance.segments.map((segment) => `<span class="active-now__segment active-now__segment--${segment.state}" style="flex-basis: ${segment.widthPct.toFixed(2)}%" title="${segment.phase}"></span>`).join('');
	return `<div class="active-now__bar" aria-hidden="true">${segments}<span class="active-now__marker" style="left: ${substance.markerPct.toFixed(2)}%"></span></div>`;
};

const renderSubstanceHead = (substance: ActiveSubstance): string => `<div class="active-now__substance-head">
			<span class="active-now__name">${escapeHtml(substance.name)}${substance.doseText ? ` <span class="active-now__dose">${escapeHtml(substance.doseText)}</span>` : ''}</span>
			<span class="active-now__phase">${substance.phase}</span>
		</div>`;

const renderSubstance = (substance: ActiveSubstance, now: number): string => `<div class="active-now__substance" style="--active-color: ${escapeHtml(substance.color)}">
		${renderSubstanceHead(substance)}
		${renderBar(substance)}
		<p class="active-now__meta">${formatSpan(now - substance.startedAt)} since ${clock(substance.startedAt)} · <strong>${substance.endIsEstimate ? 'Timing estimate ends' : 'Effects end'} around ${clock(substance.endsAt)}</strong></p>
	</div>`;

const renderLegendRow = (substance: ActiveSubstance, now: number): string => `<div class="active-now__legend-row" style="--active-color: ${escapeHtml(substance.color)}">
		<span class="active-now__legend-dot" aria-hidden="true"></span>
		<span class="active-now__name">${escapeHtml(substance.name)}${substance.doseText ? ` <span class="active-now__dose">${escapeHtml(substance.doseText)}</span>` : ''}</span>
		<span class="active-now__legend-time">${nextPhaseText(substance, now)}</span>
		<span class="active-now__phase">${substance.phase}</span>
	</div>`;

/* The Journal card: one box per active experience. Empty string when nothing is active.
   "bars" shows each substance's phases; "graph" shows the effect chart. */
export function renderActiveNowCard(experiences: ActiveExperience[], now = Date.now(), style: TimingStyle = 'bars', { preview = false, link = true }: { preview?: boolean; link?: boolean } = {}): string {
	if (!experiences.length) return '';
	const boxes = experiences.map((experience) => {
		// The graph is drawn into this holder afterwards (active-now-chart.ts).
		const body = style === 'graph'
			? `<div class="active-now__chart" data-active-now-chart="${escapeHtml(experience.id)}" aria-hidden="true"></div><div class="active-now__legend">${experience.substances.map((substance) => renderLegendRow(substance, now)).join('')}</div>`
			: experience.substances.map((substance) => renderSubstance(substance, now)).join('');
		// Previews use the same markup without the link. The phone Journal uses a plain element
		// (link: false) because Android's WebView takes over long presses on links.
		const label = escapeHtml(`Active now: ${experience.name}. Open the experience.`);
		const tag = preview || !link ? 'div' : 'a';
		const open = preview
			? '<div class="active-now">'
			: link
				? `<a class="active-now" href="${escapeHtml(experience.href)}" data-experience-id="${escapeHtml(experience.id)}" aria-label="${label}">`
				: `<div class="active-now" role="link" tabindex="0" data-experience-id="${escapeHtml(experience.id)}" data-experience-href="${escapeHtml(experience.href)}" aria-label="${label}">`;
		return `${open}
	<span class="active-now__head">
		<span class="active-now__heading"><span class="active-now__live"><span class="active-now__dot" aria-hidden="true"></span>Active now</span><span class="active-now__title">${escapeHtml(experience.name)}</span></span>
		<span class="active-now__chevron">${CHEVRON}</span>
	</span>
	${body}
</${tag}>`;
	}).join('');
	return `<div class="active-now-list">${boxes}</div>`;
}

const dateTime = (timestamp: number, now: number) => {
	const date = new Date(timestamp);
	const sameDay = date.toDateString() === new Date(now).toDateString();
	return sameDay ? clock(timestamp) : date.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

/* Experience page "bars" style: each substance's phases for its latest dose. */
export function renderExperienceBars(experience: JournalExperienceLike, now = Date.now(), optionsFor?: (entry: EntryRecord) => KeypointOptions, colors: Record<string, string> = readSubstanceColors()): string {
	const groups = groupDoses(experience, () => true, optionsFor);
	if (!groups.size) return '';
	const substances = [...groups].map(([key, list]) => summarizeSubstance(key, list, colors[key] || FALLBACK_COLOR, now)).sort((a, b) => a.startedAt - b.startedAt);
	return `<div class="active-now-bars">${substances.map((substance) => {
		const ended = substance.phase === 'Ended';
		const upcoming = substance.phase === 'Upcoming';
		const meta = ended
			? `First dose ${dateTime(substance.startedAt, now)} · ended around ${dateTime(substance.endsAt, now)}`
			: upcoming
				? `Starts ${dateTime(substance.startedAt, now)} · ends around ${dateTime(substance.endsAt, now)}`
				: `${formatSpan(now - substance.startedAt)} since ${clock(substance.startedAt)} · <strong>${substance.endIsEstimate ? 'Timing estimate ends' : 'Effects end'} around ${clock(substance.endsAt)}</strong>`;
		return `<div class="active-now__substance${ended ? ' active-now__substance--ended' : ''}" style="--active-color: ${escapeHtml(substance.color)}">
		${renderSubstanceHead(substance)}
		${renderBar(substance)}
		<p class="active-now__meta">${meta}</p>
	</div>`;
	}).join('')}</div>`;
}

/** Everything that is active, for the expanded live bar. */
export function renderActiveBarPanel(experiences: ActiveExperience[], now = Date.now(), style: 'graph' | 'bars' = 'bars'): string {
	return experiences.map((experience) => `<div class="active-bar__group">
	<a class="active-bar__group-head" href="${escapeHtml(experience.href)}"><span>${escapeHtml(experience.name)}</span>${CHEVRON}</a>
	${style === 'graph'
		? `<div class="active-now__chart active-bar__chart" data-active-now-chart="${escapeHtml(experience.id)}" aria-hidden="true"></div><div class="active-now__legend">${experience.substances.map((substance) => renderLegendRow(substance, now)).join('')}</div>`
		: experience.substances.map((substance) => `<div class="active-now__substance active-bar__substance" style="--active-color: ${escapeHtml(substance.color)}">
		${renderSubstanceHead(substance)}
		${renderBar(substance)}
		<p class="active-now__meta">${[nextPhaseText(substance, now), `ends around ${clock(substance.endsAt)}`].filter(Boolean).join(' · ')}</p>
	</div>`).join('')}
</div>`).join('');
}

const DEFAULT_DISPLAY: ActiveDisplay = { visual: 'dot', fields: ['name', 'phase', 'next'], lead: 'longest', extra: true, panel: 'graph' };

export interface ActiveSummary {
	text: string;
	/** How many more are active, shown as "+N" (0 when that's turned off). */
	extra: number;
	/** How many substances are active in all. */
	count: number;
	/** The expand button's text: "+N", or just "+" with one active or the count turned off. */
	more: string;
	href: string;
	color: string;
	label: string;
	main: ActiveSubstance;
	visual: string;
}

/** Short text, picture and link for the live bar, the desktop sidebar and previews. */
export function summarizeActive(experiences: ActiveExperience[], now = Date.now(), display: ActiveDisplay = DEFAULT_DISPLAY): ActiveSummary | null {
	if (!experiences.length) return null;
	const all = experiences.flatMap((experience) => experience.substances);
	// By default, lead with what lasts longest: that decides when the night is over.
	const main = display.lead === 'latest'
		? all.reduce((latest, substance) => (substance.startedAt > latest.startedAt ? substance : latest))
		: all.reduce((longest, substance) => (substance.endsAt > longest.endsAt ? substance : longest));
	const text = describeSubstance(main, now, display.fields);
	const extra = display.extra ? all.length - 1 : 0;
	const href = experiences.length === 1 ? experiences[0].href : '/journal/';
	const label = `Active now: ${all.map((substance) => `${substance.name}, ${substance.phase}${substance.nextPhase ? `, ${nextPhaseText(substance, now)}` : ''}`).join('; ')}. ${experiences.length === 1 ? `Open ${experiences[0].name}` : 'Open the Journal'}.`;
	const more = extra > 0 ? `+${extra}` : '+';
	return { text, extra, count: all.length, more, href, color: main.color, label, main, visual: renderMiniVisual(main, display.visual, now) };
}

export const activeNow = { getActiveExperiences, renderActiveNowCard, renderActiveBarPanel, renderExperienceBars, summarizeActive, formatSpan };
