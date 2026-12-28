import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ChartColumn, CalendarDays, LockKeyhole, NotebookPen, Plus } from 'lucide-react';
import { renderJournalExperienceCard } from '../../lib/client/result-card';
import { journalStore, type JournalExperienceLike } from '../../lib/journal/store';
import { clickNative } from '../../lib/desktop-v2/page';
import NativeWorkspace from './NativeWorkspace';
import { ActiveNowCard, useActiveNowCardIds } from './ActiveNow';
import { EmptyState, PageHeading, PerRowToggle, SearchInput, usePerRow } from './primitives';

type DosingRuntime = {
 dosingApp?: {
  journalPresentation?: { substanceKeyFor?: (entry: unknown) => string };
  substanceColors?: { read?: () => Record<string, string> };
 };
};

const experienceTime = (experience: JournalExperienceLike) => {
 const times = (experience.entries || []).map(entry => new Date(String(entry.time)).getTime()).filter(Number.isFinite);
 return times.length ? Math.max(...times) : new Date(String(experience.createdAt || '')).getTime() || 0;
};

const escapeHtml = (value: unknown) => String(value ?? '')
 .replace(/&/g, '&amp;')
 .replace(/</g, '&lt;')
 .replace(/>/g, '&gt;')
 .replace(/"/g, '&quot;')
 .replace(/'/g, '&#39;');

const runtime = () => typeof window === 'undefined' ? undefined : (window as Window & DosingRuntime).dosingApp;

const substanceKeyFor = (entry: Record<string, unknown>) => {
 const fromPresentation = runtime()?.journalPresentation?.substanceKeyFor?.(entry);
 if (fromPresentation) return fromPresentation;
 return String(entry.substanceSlug || entry.pwSlug || entry.substance || '').trim().toLowerCase().replace(/\s+/g, '-');
};

const buildStripeStyle = (entries: Array<Record<string, unknown>>) => {
 const colors = runtime()?.substanceColors?.read?.() || {};
 const keys = Array.from(new Set(entries.map(substanceKeyFor).filter(Boolean)));
 if (!keys.length) return 'background: var(--fracton-border);';
 const stops = keys.map(key => colors[key] || '#90a4ae');
 if (stops.length === 1) return `background: ${stops[0]};`;
 const pct = 100 / stops.length;
 const gradientStops = stops.flatMap((color, index) => [`${color} ${Math.round(index * pct)}%`, `${color} ${Math.round((index + 1) * pct)}%`]);
 return `background: linear-gradient(to bottom, ${gradientStops.join(', ')});`;
};

const formatExperienceDateRange = (entries: Array<Record<string, unknown>>) => {
 const times = entries.map(entry => new Date(String(entry.time)).getTime()).filter(Number.isFinite).sort((a, b) => a - b);
 if (!times.length) return '';
 const formatDate = (timestamp: number) => new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
 const first = formatDate(times[0]);
 const last = formatDate(times[times.length - 1]);
 return first === last ? first : `${first} - ${last}`;
};

const formatExperienceSubstances = (entries: Array<Record<string, unknown>>) => {
 const labels: string[] = [];
 const seen = new Set<string>();
 for (const entry of entries) {
  const label = String(entry.substance || '').trim();
  const key = label.toLocaleLowerCase();
  if (!label || seen.has(key)) continue;
  seen.add(key);
  labels.push(label);
 }
 return labels.join(' · ');
};

const renderExperienceSummary = (entries: Array<Record<string, unknown>>) => {
 const dateRange = formatExperienceDateRange(entries);
 const substances = formatExperienceSubstances(entries);
 const parts = [
  dateRange ? `<span class="journal-experience__date-range">${escapeHtml(dateRange)}</span>` : '',
  substances ? `<span class="journal-experience__substances">${escapeHtml(substances)}</span>` : '',
 ].filter(Boolean);
 return parts.length
  ? `<div class="journal-experience__summary">${parts.join('<span class="journal-experience__summary-separator" aria-hidden="true">·</span>')}</div>`
  : '<div class="journal-exp__no-entries">No substances logged yet.</div>';
};

const renderExperienceCard = (experience: JournalExperienceLike) => {
 const entries = (experience.entries || []) as Array<Record<string, unknown>>;
 const href = `/journal/experience/?id=${encodeURIComponent(experience.id)}`;
 return renderJournalExperienceCard({
  title: experience.name,
  stripeStyle: buildStripeStyle(entries),
  summaryHtml: renderExperienceSummary(entries),
  attributes: { 'data-experience-id': experience.id, 'data-experience-href': href },
 });
};

const JOURNAL_COLUMNS = [1, 2, 3, 4] as const;

export default function JournalWorkspace() {
 const [columns, chooseColumns] = usePerRow('fracton:desktop-journal-columns', JOURNAL_COLUMNS, 3);
 const [experiences, setExperiences] = useState(() => journalStore.read().experiences);
 const [query, setQuery] = useState('');
 const [order, setOrder] = useState('newest');
 const [locked, setLocked] = useState(false);
 const [encrypted, setEncrypted] = useState(false);
 useEffect(() => {
  const update = () => {
   setExperiences([...journalStore.read().experiences]);
   const vault = (window as Window & { dosingVault?: { isEnabled(): boolean; isUnlocked(): boolean } }).dosingVault;
   setLocked(Boolean(vault?.isEnabled() && !vault?.isUnlocked()));
   setEncrypted(Boolean(vault?.isEnabled()));
  };
  update();
  const events = ['dosing:journal-changed', 'dosing:vault-ready', 'dosing:vault-unlocked', 'dosing:vault-locked', 'storage'];
  events.forEach(event => window.addEventListener(event, update));
  return () => events.forEach(event => window.removeEventListener(event, update));
 }, []);
 const activeIds = useActiveNowCardIds();
 const activeKey = [...activeIds].sort().join('|');
 const filtered = useMemo(() => {
  return experiences
   .filter(experience => !activeIds.has(experience.id))
   .filter(experience => `${experience.name} ${(experience.entries || []).map(entry => `${entry.substance} ${entry.notes}`).join(' ')}`.toLowerCase().includes(query.toLowerCase()))
   .sort((a, b) => (order === 'newest' ? -1 : 1) * (experienceTime(a) - experienceTime(b)));
 }, [experiences, query, order, activeKey]);
 const add = <button className="dv2-button dv2-button-primary" onClick={() => clickNative('[data-journal-fab]')} disabled={locked}><Plus size={17} />New entry</button>;
 const actions = <>
  {add}
  <a className="dv2-button" href="/journal/stats/"><ChartColumn size={16} />Stats</a>
  {encrypted && !locked && <button type="button" className="dv2-button" onClick={() => clickNative('[data-journal-lock]')}><LockKeyhole size={16} />Lock</button>}
 </>;
 // An at-a-glance summary of the journal, computed on this device only.
 const summary = useMemo(() => {
  const entries = experiences.flatMap(experience => (experience.entries || []) as Array<Record<string, unknown>>);
  const substances = new Set(entries.map(entry => String(entry.substance || '').trim().toLocaleLowerCase()).filter(Boolean));
  const times = entries.map(entry => new Date(String(entry.time)).getTime()).filter(Number.isFinite);
  const last = times.length ? new Date(Math.max(...times)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  return [
   { label: experiences.length === 1 ? 'Experience' : 'Experiences', value: String(experiences.length) },
   { label: entries.length === 1 ? 'Entry' : 'Entries', value: String(entries.length) },
   { label: substances.size === 1 ? 'Substance' : 'Substances', value: String(substances.size) },
   { label: 'Last entry', value: last },
  ];
 }, [experiences]);
 return <>
  <PageHeading title="Journal" description="A clearer picture of your experiences, over time." actions={actions} />
  {!locked && experiences.length > 0 && <dl className="dv2-journal-summary" aria-label="Journal summary">{summary.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>}
  <div className="dv2-journal-grid"><section className="dv2-journal-list"><div className="dv2-section-heading"><h2>Experiences <span>{filtered.length}</span></h2><div className="dv2-journal-list-controls"><select value={order} onChange={event => setOrder(event.target.value)} aria-label="Sort experiences"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></div></div><div className="dv2-directory-toolbar"><SearchInput value={query} onChange={setQuery} placeholder="Search experiences or substances…" label="Search journal" /><PerRowToggle options={JOURNAL_COLUMNS} value={columns} onChange={chooseColumns} label="Experiences per row" /></div>{!locked && <ActiveNowCard />}{locked ? <EmptyState icon={<LockKeyhole size={28} />} title="Your journal is locked">Unlock your journal to see your experiences.</EmptyState> : !experiences.length ? <EmptyState icon={<NotebookPen size={30} />} title="Make space for reflection" action={add}>Log an entry to start an experience. Your timeline, notes, and patterns will come together here.</EmptyState> : !filtered.length ? (activeIds.size && !query ? null : <EmptyState icon={<NotebookPen size={28} />} title="No matching experiences">Try a different name or substance.</EmptyState>) : <div className="dv2-experience-list" style={{ '--dv2-columns': columns } as CSSProperties}>{filtered.map(experience => <a href={`/journal/experience/?id=${encodeURIComponent(experience.id)}`} key={experience.id} className="dv2-experience-list__link" dangerouslySetInnerHTML={{ __html: renderExperienceCard(experience) }} />)}</div>}</section><aside className="dv2-journal-context" aria-label="Journal calendar and activity"><div className="dv2-section-heading"><h2><CalendarDays size={18} />Your calendar</h2></div><NativeWorkspace kind="journal" /></aside></div>
 </>;
}
