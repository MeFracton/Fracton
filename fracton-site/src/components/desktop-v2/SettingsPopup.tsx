import { useEffect, useRef, useState } from 'react';
import { navigate } from 'astro:transitions/client';
import { Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { DESKTOP_JOURNAL_PAGES, DESKTOP_MORE_GROUPS, MORE_SECTION_PARENT, desktopJournalPage, type MorePageItem } from '../../lib/more-sections';
import { canCheckForUpdates } from '../../lib/client/settings-frame';
import { isAndroidApp, openActivePopout, supportsWebNotification } from '../../lib/journal/live-activity';
import '../../styles/settings-cards.css';

// The frame's own name: AppLayout switches a page into settings-frame mode when it sees it.
export const SETTINGS_FRAME_NAME = 'fracton-settings-frame';
const VAULT_KEYS = ['dosing.journal.vault.v1', 'dosing.journal.vault.present', 'dosing.vault.meta', 'dosing.vault.rev'];
const SECTIONS = new Set(DESKTOP_MORE_GROUPS.flat().map(item => item.value));

const vaultSnapshot = () => {
 try { return VAULT_KEYS.map(key => localStorage.getItem(key) ?? '').join('\n'); } catch { return ''; }
};

/** Where the pop-up is: a section of the list and, for Journal, the page inside it. */
type Place = { section: string; page: string };

// The place a More address opens (/more/#theme, /more/?tab=privacy, /more/journal-appearance/bar/, ...).
const placeOf = (path: string): Place => {
 const url = new URL(path, location.origin);
 const journal = desktopJournalPage(url.pathname);
 if (journal) return { section: 'journal', page: journal.value };
 const wanted = (url.hash.slice(1) || url.searchParams.get('tab') || '').toLowerCase();
 const section = MORE_SECTION_PARENT[wanted] || wanted;
 return { section: SECTIONS.has(section) ? section : 'appearance', page: '' };
};
// The phone's list of Journal pages, and pages desktop doesn't have, open on a page that is listed here.
const frameSrc = (path: string) => {
 const url = new URL(path, location.origin);
 const journal = desktopJournalPage(url.pathname);
 return journal && !url.pathname.startsWith(journal.href.replace(/\/$/, '')) ? journal.href : path;
};

// Sections with nothing to set here are left out, instead of opening on a note that says so.
const sectionShown = (section: string) => section === 'updates' ? canCheckForUpdates()
 : section === 'notifications' ? isAndroidApp() || supportsWebNotification() : true;

type FramePane = { open: (value: string) => void; search: (query: string) => void };
type FrameState = { section: string; summaries: Record<string, string> };

/**
 * Desktop More: like the Samples filters, the sections and search on the left, the open page on
 * the right. The pages are the phone's, in a frame without their headers and without the settings
 * that only exist on phones. The side list does all the navigating, so the frame never needs Back.
 */
export default function SettingsPopup({ open, path, onOpenChange }: { open: boolean; path: string; onOpenChange: (open: boolean) => void }) {
 const vaultAtOpen = useRef('');
 const frame = useRef<HTMLIFrameElement>(null);
 const pendingQuery = useRef('');
 const [place, setPlace] = useState<Place>(() => placeOf(path));
 const [summaries, setSummaries] = useState<Record<string, string>>({});
 const [query, setQuery] = useState('');
 const frameWindow = () => frame.current?.contentWindow as (Window & { __fractonMorePane?: FramePane }) | null;
 const pane = () => frameWindow()?.__fractonMorePane;
 const load = (href: string) => frameWindow()?.location.assign(href);

 useEffect(() => {
  if (!open) return;
  vaultAtOpen.current = vaultSnapshot();
  setPlace(placeOf(path));
  setQuery('');
  pendingQuery.current = '';
  const leave = (event: Event) => {
   const href = (event as CustomEvent<string>).detail;
   onOpenChange(false);
   if (href) void navigate(href);
  };
  const close = () => onOpenChange(false);
  // Set up Fracton fills the window, so it opens once the pop-up has made way for it.
  let setupTimer = 0;
  const setup = () => { onOpenChange(false); setupTimer = window.setTimeout(() => document.dispatchEvent(new CustomEvent('dosing:show-onboarding')), 250); };
  const popout = () => { void openActivePopout(); };
  // The More page says which panel is open; its summaries fill the side list.
  const follow = (event: Event) => {
   const detail = (event as CustomEvent<FrameState>).detail;
   if (!detail) return;
   setSummaries({ ...detail.summaries });
   if (pendingQuery.current) {
    const waiting = pendingQuery.current;
    pendingQuery.current = '';
    pane()?.search(waiting);
    return;
   }
   setPlace({ section: detail.section, page: '' });
   // A search result was opened: the page replaces the results, so the search is done.
   if (detail.section) setQuery('');
  };
  // Another page loaded in the frame (Journal and its pages).
  const page = (event: Event) => {
   const journal = desktopJournalPage(String((event as CustomEvent<string>).detail || ''));
   if (journal) { setPlace({ section: 'journal', page: journal.value }); setQuery(''); }
  };
  window.addEventListener('fracton:settings-frame-navigate', leave);
  window.addEventListener('fracton:settings-frame-close', close);
  window.addEventListener('fracton:settings-frame-state', follow);
  window.addEventListener('fracton:settings-frame-page', page);
  window.addEventListener('fracton:settings-frame-onboarding', setup);
  window.addEventListener('fracton:settings-frame-popout', popout);
  return () => {
   window.removeEventListener('fracton:settings-frame-navigate', leave);
   window.removeEventListener('fracton:settings-frame-close', close);
   window.removeEventListener('fracton:settings-frame-state', follow);
   window.removeEventListener('fracton:settings-frame-page', page);
   window.removeEventListener('fracton:settings-frame-onboarding', setup);
   window.removeEventListener('fracton:settings-frame-popout', popout);
   // The pop-up has its own copy of the vault in memory; reload so this window matches what changed there.
   if (vaultSnapshot() !== vaultAtOpen.current) window.location.reload();
  };
 }, [open, path, onOpenChange]);

 // A panel of the More page opens in place; once the frame is on another page, More loads again on it.
 const openPanel = (value: string) => {
  setQuery('');
  const target = pane();
  if (target) target.open(value);
  else load(`/more/#${value}`);
 };
 const openSection = (section: string) => {
  if (section === 'journal') { openPage(DESKTOP_JOURNAL_PAGES[0]); return; }
  setPlace({ section, page: '' });
  openPanel(section);
 };
 const openPage = (item: MorePageItem) => {
  setPlace({ section: 'journal', page: item.value });
  setQuery('');
  load(item.href);
 };
 const runSearch = (value: string) => {
  setQuery(value);
  if (value.trim()) setPlace({ section: '', page: '' });
  const target = pane();
  if (target) target.search(value);
  // On a Journal page the results load with More; later letters wait for it too.
  else if (pendingQuery.current) pendingQuery.current = value;
  else if (value.trim()) { pendingQuery.current = value; load('/more/'); }
 };

 return <Dialog open={open} onOpenChange={onOpenChange}>
  <DialogContent className="dv2-settings-popup" showCloseButton={false}>
   {/* The standard sheet header, as on the Samples filters. */}
   <div className="dosing-sheet-header modal-header">
    <DialogTitle className="dosing-sheet-title modal-title">More</DialogTitle>
    <DialogDescription className="dv2-sr-only">Settings and information</DialogDescription>
    <button type="button" className="dosing-sheet-close modal-close-btn" aria-label="Close" onClick={() => onOpenChange(false)}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" width="20" height="20"><path d="M18 6 6 18M6 6l12 12" /></svg></button>
   </div>
   <div className="dv2-settings-popup__body">
    <nav className="dv2-settings-popup__menu" aria-label="More sections">
     <label className="dv2-settings-popup__search">
      <Search size={17} aria-hidden="true" />
      <input type="search" value={query} placeholder="Search settings" aria-label="Search settings" autoComplete="off" onChange={event => runSearch(event.target.value)} />
     </label>
     {DESKTOP_MORE_GROUPS.map(group => <div className="more-list" role="list" key={group[0].value}>
      {group.filter(item => sectionShown(item.value)).map(item => {
       const isOpen = place.section === item.value;
       const current = isOpen && !place.page;
       const pages = isOpen && item.value === 'journal' ? DESKTOP_JOURNAL_PAGES : [];
       return <div role="listitem" key={item.value}>
        <button type="button" className={`more-row dv2-settings-popup__row${current ? ' is-active' : ''}${isOpen && !current ? ' is-open' : ''}`} aria-current={current ? 'page' : undefined} onClick={() => openSection(item.value)}>
         <span className="more-row__icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: item.icon }} />
         <span className="more-row__title">{item.title}</span>
         {summaries[item.value] && <span className="more-row__value">{summaries[item.value]}</span>}
        </button>
        {pages.length > 0 && <div className="dv2-settings-popup__pages">
         {pages.map(page => <button type="button" key={page.value} className={`dv2-settings-popup__page${place.page === page.value ? ' is-active' : ''}`} aria-current={place.page === page.value ? 'page' : undefined} onClick={() => openPage(page)}>{page.title}</button>)}
        </div>}
       </div>;
      })}
     </div>)}
    </nav>
    {open && <iframe ref={frame} className="dv2-settings-popup__frame" name={SETTINGS_FRAME_NAME} src={frameSrc(path)} title="More page" />}
   </div>
  </DialogContent>
 </Dialog>;
}
