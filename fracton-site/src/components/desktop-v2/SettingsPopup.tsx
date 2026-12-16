import { useEffect, useRef, useState } from 'react';
import { navigate } from 'astro:transitions/client';
import { Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { MORE_GROUPS, MORE_SECTION_PARENT, MORE_SUBPAGES, morePlaceForPath, type MorePageItem } from '../../lib/more-sections';
import '../../styles/settings-cards.css';

// The frame's own name: AppLayout switches a page into settings-frame mode when it sees it.
export const SETTINGS_FRAME_NAME = 'fracton-settings-frame';
const VAULT_KEYS = ['dosing.journal.vault.v1', 'dosing.vault.meta'];
const SECTIONS = new Set(MORE_GROUPS.flat().map(item => item.value));

const vaultSnapshot = () => {
 try { return VAULT_KEYS.map(key => localStorage.getItem(key) ?? '').join('\n'); } catch { return ''; }
};

/** Where the pop-up is: a section of the list, a page inside it, and a page inside that. */
type Place = { section: string; sub: string; leaf: string };

// The place a More address opens (/more/#theme, /more/journal-appearance/bar/, ...).
const placeOf = (path: string): Place => {
 const [pathname, hashPart = ''] = path.split('#');
 const outside = morePlaceForPath(pathname.split('?')[0]);
 if (outside) return outside;
 const hash = hashPart.toLowerCase();
 const parent = MORE_SECTION_PARENT[hash];
 if (parent) return { section: parent, sub: hash, leaf: '' };
 return { section: SECTIONS.has(hash) ? hash : 'appearance', sub: '', leaf: '' };
};

// The floating widget page is only listed where the browser can pop a window out.
const shown = (item: MorePageItem) => item.value !== 'widget' || (typeof window !== 'undefined' && 'documentPictureInPicture' in window);

type FramePane = { open: (value: string) => void; search: (query: string) => void };
type FrameState = { section: string; sub: string; summaries: Record<string, string> };

/**
 * Desktop More: like the Samples filters, the sections (and the pages inside the open one) and
 * search on the left, the open page on the right: the phone More pages, in a frame without
 * their headers. The side list does all the navigating, so the frame never needs Back.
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
   setPlace({ section: detail.section, sub: detail.sub || '', leaf: '' });
   // A search result was opened: the page replaces the results, so the search is done.
   if (detail.section) setQuery('');
  };
  // Another page loaded in the frame (Journal and its pages).
  const page = (event: Event) => {
   const outside = morePlaceForPath(String((event as CustomEvent<string>).detail || ''));
   if (outside) setPlace(outside);
  };
  window.addEventListener('fracton:settings-frame-navigate', leave);
  window.addEventListener('fracton:settings-frame-close', close);
  window.addEventListener('fracton:settings-frame-state', follow);
  window.addEventListener('fracton:settings-frame-page', page);
  return () => {
   window.removeEventListener('fracton:settings-frame-navigate', leave);
   window.removeEventListener('fracton:settings-frame-close', close);
   window.removeEventListener('fracton:settings-frame-state', follow);
   window.removeEventListener('fracton:settings-frame-page', page);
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
  setPlace({ section, sub: '', leaf: '' });
  openPanel(section);
 };
 const openPage = (section: string, item: MorePageItem, parent?: MorePageItem) => {
  setPlace(parent ? { section, sub: parent.value, leaf: item.value } : { section, sub: item.value, leaf: '' });
  if (item.href) { setQuery(''); load(item.href); }
  else openPanel(item.value);
 };
 const runSearch = (value: string) => {
  setQuery(value);
  if (value.trim()) setPlace({ section: '', sub: '', leaf: '' });
  const target = pane();
  if (target) target.search(value);
  else if (value.trim()) { pendingQuery.current = value; load('/more/'); }
 };

 const pageRow = (section: string, item: MorePageItem, parent?: MorePageItem) => {
  const current = parent ? place.leaf === item.value && place.sub === parent.value : place.sub === item.value && !place.leaf;
  return <button type="button" key={item.value} className={`dv2-settings-popup__page${parent ? ' dv2-settings-popup__page--inner' : ''}${current ? ' is-active' : ''}`} aria-current={current ? 'page' : undefined} onClick={() => openPage(section, item, parent)}>{item.title}</button>;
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
     {MORE_GROUPS.map(group => <div className="more-list" role="list" key={group[0].value}>
      {group.map(item => {
       const isOpen = place.section === item.value;
       const current = isOpen && !place.sub;
       const pages = isOpen ? (MORE_SUBPAGES[item.value] || []).filter(shown) : [];
       return <div role="listitem" key={item.value}>
        <button type="button" className={`more-row dv2-settings-popup__row${current ? ' is-active' : ''}${isOpen && !current ? ' is-open' : ''}`} aria-current={current ? 'page' : undefined} onClick={() => openSection(item.value)}>
         <span className="more-row__icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: item.icon }} />
         <span className="more-row__title">{item.title}</span>
         {summaries[item.value] && <span className="more-row__value">{summaries[item.value]}</span>}
        </button>
        {pages.length > 0 && <div className="dv2-settings-popup__pages">
         {pages.map(page => <div key={page.value}>
          {pageRow(item.value, page)}
          {place.sub === page.value && page.children && <div className="dv2-settings-popup__pages dv2-settings-popup__pages--inner">{page.children.filter(shown).map(child => pageRow(item.value, child, page))}</div>}
         </div>)}
        </div>}
       </div>;
      })}
     </div>)}
    </nav>
    {open && <iframe ref={frame} className="dv2-settings-popup__frame" name={SETTINGS_FRAME_NAME} src={path} title="More page" />}
   </div>
  </DialogContent>
 </Dialog>;
}
