import { useEffect, useRef, useState } from 'react';
import { readJournal } from '../../lib/journal/store';
import { getActiveExperiences, renderActiveNowCard, summarizeActive, type ActiveExperience } from '../../lib/journal/active-now';
import { activeBarPreference } from '../../lib/preferences/active-bar';
import { barDisplay } from '../../lib/preferences/active-display';
import { journalAppearance } from '../../lib/preferences/journal-appearance';
import { mountActiveNowCharts } from '../../lib/journal/active-now-chart';

const REFRESH_MS = 30_000;
const EVENTS = ['dosing:journal-changed', 'dosing:vault-unlocked', 'dosing:vault-locked', 'dosing:vault-ready', journalAppearance.event, barDisplay.event];

/** What is active now, kept current: every 30 s and whenever the journal changes. */
export function useActiveNow() {
 const read = () => {
  const now = Date.now();
  try { return { now, experiences: getActiveExperiences(readJournal(), now) }; } catch { return { now, experiences: [] as ActiveExperience[] }; }
 };
 const [state, setState] = useState(read);
 useEffect(() => {
  const update = () => setState(read());
  EVENTS.forEach(name => window.addEventListener(name, update));
  const visible = () => { if (!document.hidden) update(); };
  document.addEventListener('visibilitychange', visible);
  const timer = window.setInterval(visible, REFRESH_MS);
  return () => {
   EVENTS.forEach(name => window.removeEventListener(name, update));
   document.removeEventListener('visibilitychange', visible);
   window.clearInterval(timer);
  };
 }, []);
 return state;
}

/** The experiences the Journal card is showing, so the list below doesn't repeat them (as on phones). */
export function useActiveNowCardIds(): Set<string> {
 const { experiences } = useActiveNow();
 const [shown, setShown] = useState(journalAppearance.isCardShown);
 useEffect(() => {
  const update = () => setShown(journalAppearance.isCardShown());
  window.addEventListener(journalAppearance.event, update);
  return () => window.removeEventListener(journalAppearance.event, update);
 }, []);
 return new Set(shown ? experiences.map(experience => experience.id) : []);
}

/** The Journal card; renders nothing when nothing is active. */
export function ActiveNowCard() {
 const { now, experiences } = useActiveNow();
 const html = journalAppearance.isCardShown() ? renderActiveNowCard(experiences, now, journalAppearance.get('activeNow')) : '';
 const ref = useRef<HTMLDivElement>(null);
 // Graph style: draw the experience graph into the card after each render.
 useEffect(() => {
  if (ref.current) void mountActiveNowCharts(ref.current, readJournal().experiences || []);
 }, [html, now]);
 if (!html) return null;
 return <div ref={ref} className="dv2-active-now" dangerouslySetInnerHTML={{ __html: html }} />;
}

/** The sidebar block, the desktop form of the live bar. Only when turned on. */
export function ActiveNowSidebar() {
 const { now, experiences } = useActiveNow();
 const [enabled, setEnabled] = useState(activeBarPreference.isEnabled);
 useEffect(() => {
  const update = () => setEnabled(activeBarPreference.isEnabled());
  window.addEventListener(activeBarPreference.event, update);
  return () => window.removeEventListener(activeBarPreference.event, update);
 }, []);
 const summary = enabled ? summarizeActive(experiences, now, barDisplay.get()) : null;
 if (!summary) return null;
 return <a className="dv2-active-side" href={summary.href} aria-label={summary.label} style={{ ['--active-color' as string]: summary.color }}>
  <span className="dv2-active-side__label"><span className="active-bar__visual" dangerouslySetInnerHTML={{ __html: summary.visual }} />Active now</span>
  <span className="dv2-active-side__text">{summary.text}</span>
  {summary.extra > 0 && <span className="dv2-active-side__extra">+{summary.extra} more</span>}
 </a>;
}
