import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronRight, Heart, Keyboard, X, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun } from 'lucide-react';
import { readStorageJson, writeStorageJson } from '../../lib/client/storage';
import { accentPreferences } from '../../lib/preferences/accent';
import { themePreferences } from '../../lib/preferences/theme';
import { sidebarProjectsPreference } from '../../lib/preferences/sidebar-projects';
import { DESKTOP_PRIMARY_WORKSPACES } from '../../lib/desktop-v2/navigation';
import { readDesktopPage } from '../../lib/desktop-v2/page';
import { searchShortcutLabel } from '../../lib/desktop-v2/search';
import Directory from './Directory';
import CommandSearch from './CommandSearch';
import FeatureWorkspace from './FeatureWorkspace';
import JournalWorkspace from './JournalWorkspace';
import JournalStatsWorkspace from './JournalStatsWorkspace';
import SettingsPopup from './SettingsPopup';
import ShortcutsPopover from './ShortcutsPopover';
import WorkspaceIcon from './WorkspaceIcon';
import { ActiveNowSidebar } from './ActiveNow';
import { TooltipProvider } from './ui/tooltip';

// Other harm-reduction projects, shown in the sidebar's free space (not when collapsed).
// Their site icons are bundled in public/icons/projects (see its README), so no request goes to their servers.
const RELATED_PROJECTS = [
 { name: 'PsychonautWiki', mark: 'PW', tag: 'Drug encyclopedia', source: 'psychonautwiki', icon: '/icons/projects/psychonautwiki.png', href: 'https://psychonautwiki.org/' },
 { name: 'TripSit', mark: 'TS', tag: 'Factsheets & chat', source: 'tripsit', icon: '/icons/projects/tripsit.png', href: 'https://tripsit.me/' },
 { name: 'SubstanceWiki', mark: 'SW', tag: 'Open drug wiki', source: 'substancewiki', icon: '/icons/projects/substancewiki.png', href: 'https://substance.wiki/' },
 { name: 'dose.wiki', mark: 'dw', tag: 'Wiki & reports', source: 'dosewiki', icon: '/icons/projects/dosewiki.png', href: 'https://dose.wiki/' },
] as const;
const PROJECT_LISTING_MAIL = 'mailto:dev@dosing.info?subject=Listing%20a%20project%20in%20Fracton';

const SIDEBAR_COLLAPSED_KEY = 'fracton.desktopSidebarCollapsed.v1';

export default function DesktopV2App() {
 // Settings open in a pop-up over the workspace; a /more address opens it over Substances.
 const isSettingsPath = (path: string) => path === '/more' || path.startsWith('/more/');
 const settingsHref = () => `${location.pathname}${location.search}${location.hash}`;
 const [page, setPage] = useState(() => {
  const first = readDesktopPage();
  return isSettingsPath(first.path) ? { ...first, path: '/substances', title: 'Substances' } : first;
 });
 const [settings, setSettings] = useState<string | null>(() => isSettingsPath(readDesktopPage().path) ? settingsHref() : null);
 const [searchOpen, setSearchOpen] = useState(false);
 const [theme, setTheme] = useState(() => themePreferences.resolve());
 const [shortcuts, setShortcuts] = useState(false);
 const [shortcutLabel] = useState(searchShortcutLabel);
 // The sidebar folds down to an icon rail; the choice is kept on this device.
 const [collapsed, setCollapsed] = useState(() => readStorageJson<boolean>(SIDEBAR_COLLAPSED_KEY, false) === true);
 const [projectsShown, setProjectsShown] = useState(sidebarProjectsPreference.isShown);
 // The project list only shows when the sidebar has room for it: how tall the rest is depends on
 // the window and on whether Active now is showing, so measure instead of using a fixed height.
 const sidebarRef = useRef<HTMLElement>(null);
 const relatedHeight = useRef(320);
 const [projectsFit, setProjectsFit] = useState(true);
 useEffect(() => {
  const sidebar = sidebarRef.current;
  if (!sidebar || !projectsShown || collapsed) return;
  const measure = () => {
   const style = getComputedStyle(sidebar);
   let used = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
   for (const child of Array.from(sidebar.children) as HTMLElement[]) {
    if (getComputedStyle(child).display === 'none') continue;
    const childStyle = getComputedStyle(child);
    const marginBottom = parseFloat(childStyle.marginBottom) || 0;
    if (child.classList.contains('dv2-related')) { relatedHeight.current = child.offsetHeight + marginBottom; continue; }
    // The bottom block is pushed down with an automatic top margin; that one doesn't count.
    const marginTop = child.classList.contains('dv2-sidebar-bottom') ? 0 : parseFloat(childStyle.marginTop) || 0;
    used += child.offsetHeight + marginTop + marginBottom;
   }
   const shown = Boolean(sidebar.querySelector(':scope > .dv2-related'));
   // While the list shows, an overflowing sidebar settles it; otherwise use the list's last height.
   const fits = shown && sidebar.scrollHeight > sidebar.clientHeight ? false : used + relatedHeight.current <= sidebar.clientHeight;
   setProjectsFit(current => current === fits ? current : fits);
  };
  measure();
  window.addEventListener('resize', measure);
  const resize = new ResizeObserver(measure);
  resize.observe(sidebar);
  Array.from(sidebar.children).forEach(child => resize.observe(child));
  // Active now appears and disappears as a new child.
  const children = new MutationObserver(() => { Array.from(sidebar.children).forEach(child => resize.observe(child)); measure(); });
  children.observe(sidebar, { childList: true });
  return () => { window.removeEventListener('resize', measure); resize.disconnect(); children.disconnect(); };
 }, [projectsShown, collapsed]);
 useEffect(() => {
  const sync = () => setProjectsShown(sidebarProjectsPreference.isShown());
  // More (in its iframe) changes the setting there; that reaches this window as a storage event.
  const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === sidebarProjectsPreference.key) sync(); };
  window.addEventListener(sidebarProjectsPreference.event, sync);
  window.addEventListener('storage', onStorage);
  return () => { window.removeEventListener(sidebarProjectsPreference.event, sync); window.removeEventListener('storage', onStorage); };
 }, []);
 const toggleCollapsed = () => setCollapsed(value => { writeStorageJson(SIDEBAR_COLLAPSED_KEY, !value); return !value; });
 useEffect(() => {
  accentPreferences.apply();
  if (isSettingsPath(readDesktopPage().path)) window.history.replaceState(window.history.state, '', '/substances/');
  const update = () => {
   accentPreferences.apply();
   const next = readDesktopPage();
   setSearchOpen(false);
   if (isSettingsPath(next.path)) {
    setSettings(settingsHref());
    setPage({ ...next, path: '/substances', title: 'Substances' });
    window.history.replaceState(window.history.state, '', '/substances/');
    return;
   }
   setPage(next);
  };
  // Links to settings open the pop-up instead of leaving the workspace.
  const openSettingsLink = (event: MouseEvent) => {
   if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
   const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
   if (!link || link.target === '_blank' || link.origin !== location.origin || !isSettingsPath(link.pathname.replace(/\/+$/, '') || '/')) return;
   event.preventDefault();
   setSearchOpen(false);
   setSettings(`${link.pathname}${link.search}${link.hash}`);
  };
  document.addEventListener('click', openSettingsLink, true);
  // The pop-up shares preferences through storage; apply theme and accent changes made there.
  const applyShared = () => { themePreferences.apply(); accentPreferences.apply(); setTheme(themePreferences.resolve()); };
  window.addEventListener('dosing:theme-mode-changed', applyShared);
  window.addEventListener('dosing:accent-changed', applyShared);
  const updateTheme = () => setTheme(themePreferences.resolve());
  const keydown = (event: KeyboardEvent) => {
   const editing = event.target instanceof HTMLElement && (event.target.matches('input, textarea, select') || event.target.isContentEditable);
   if ((event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !editing && !event.altKey && !event.ctrlKey && !event.metaKey)) {
    event.preventDefault(); event.stopImmediatePropagation(); setSearchOpen(value => !value);
   }
  };
  window.addEventListener('fracton:desktop-page', update);
  window.addEventListener('dosing:theme-mode-changed', updateTheme);
  document.addEventListener('keydown', keydown, true);
  return () => {
   window.removeEventListener('fracton:desktop-page', update);
   window.removeEventListener('dosing:theme-mode-changed', updateTheme);
   document.removeEventListener('keydown', keydown, true);
   document.removeEventListener('click', openSettingsLink, true);
   window.removeEventListener('dosing:theme-mode-changed', applyShared);
   window.removeEventListener('dosing:accent-changed', applyShared);
  };
 }, []);
 // Category pages belong to the substance library.
 const sectionPath = page.path.startsWith('/tags') ? '/substances' : page.path;
 const current = DESKTOP_PRIMARY_WORKSPACES.find(item => sectionPath.startsWith(item.href.replace(/\/$/, '')));
 const openMore = () => { setSearchOpen(false); setSettings('/more/'); };
 const openDonate = () => { setSearchOpen(false); setSettings('/more/#donate'); };
 const breadcrumbLabel = current?.label || 'Fracton';
 return <TooltipProvider><div className={`dv2-shell${collapsed ? ' is-sidebar-collapsed' : ''}`}>
  <a className="dv2-skip" href="#dv2-workspace">Skip to workspace</a>
  <aside ref={sidebarRef} className="dv2-sidebar" aria-label="Fracton navigation">
   <a className="dv2-brand" href="/substances/" aria-label="Fracton"><span className="dv2-brand-word" aria-hidden="true">fract<span className="dv2-brand-phi">ϕ</span>n</span><span className="dv2-brand-mark" aria-hidden="true">ϕ</span></a>
   <button className="dv2-sidebar-search" onClick={() => setSearchOpen(true)} aria-label="Search anything" data-tip={`Search · ${shortcutLabel}`}><Search size={17} /><span className="dv2-nav-label">Search anything</span><kbd>{shortcutLabel}</kbd></button>
   <nav className="dv2-primary-nav">{DESKTOP_PRIMARY_WORKSPACES.map(({ href, label, key }) => <a href={href} key={href} aria-current={current?.href === href ? 'page' : undefined} data-tip={label}><WorkspaceIcon keyName={key} /><span className="dv2-nav-label">{label}</span>{current?.href === href && <span className="dv2-nav-indicator" />}</a>)}</nav>
   <ActiveNowSidebar />
   {projectsShown ? projectsFit && <nav className="dv2-related" aria-label="Other harm-reduction projects"><div className="dv2-related__head"><span className="dv2-related__title">Worth a visit <span>(not affiliated)</span></span><button type="button" className="dv2-related__hide" onClick={() => sidebarProjectsPreference.setShown(false)} aria-label="Hide these recommendations" title="Hide (turn back on in More › Customisability)"><X size={13} /></button></div>{RELATED_PROJECTS.map(({ name, mark, tag, source, icon, href }) => <a key={href} className={`dv2-related__card dv2-related__card--${source}`} href={href} target="_blank" rel="noopener noreferrer"><span className="dv2-related__mark" aria-hidden="true">{icon ? <img src={icon} alt="" width={34} height={34} loading="lazy" decoding="async" onError={(event) => { event.currentTarget.remove(); }} /> : null}{mark}</span><span className="dv2-related__text"><strong>{name}</strong><small>{tag}</small></span><ArrowUpRight size={13} /></a>)}<a className="dv2-related__suggest" href={PROJECT_LISTING_MAIL}>Want your project here? Mail us</a></nav> : <button type="button" className="dv2-related-show" onClick={() => sidebarProjectsPreference.setShown(true)}>Show recommended projects</button>}
   <div className="dv2-sidebar-bottom"><button className="dv2-collapse-toggle" type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} data-tip="Expand sidebar">{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span className="dv2-nav-label">Collapse sidebar</span></button><button className="dv2-settings-link" type="button" onClick={openMore} aria-expanded={settings !== null} aria-label="More" data-tip="More"><WorkspaceIcon keyName="more" size={18} /><span className="dv2-nav-label">More</span><ChevronRight size={15} /></button><div className="dv2-sidebar-foot"><a href="/" data-astro-reload>About Fracton<ArrowUpRight size={12} /></a></div></div>
  </aside>
  <div className="dv2-main-frame"><header className="dv2-topbar"><div className="dv2-breadcrumb"><span>Workspace</span><ChevronRight size={14} />{current ? <a className="dv2-breadcrumb-link" href={current.href}>{breadcrumbLabel}</a> : <strong>{breadcrumbLabel}</strong>}{current && page.title !== current.label && <><ChevronRight size={14} /><span>{page.title}</span></>}</div><div className="dv2-topbar-actions"><button type="button" className="dv2-donate-button" onClick={openDonate} aria-haspopup="dialog"><Heart size={15} /><span>Support</span></button><div className="dv2-shortcuts-anchor"><button className="dv2-icon-button" aria-label="Keyboard shortcuts" aria-expanded={shortcuts} onClick={() => setShortcuts(!shortcuts)}><Keyboard size={18} /></button>{shortcuts && <ShortcutsPopover />}</div><button className="dv2-icon-button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} onClick={() => { const next = theme === 'dark' ? 'light' : 'dark'; themePreferences.setMode(next); setTheme(next); }}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button></div></header>
   <main id="dv2-workspace" className="dv2-workspace" tabIndex={-1}><div key={page.key} className="dv2-page">{page.path === '/substances' ? <Directory /> : page.path === '/favourites' ? <Directory saved /> : page.path === '/journal' ? <JournalWorkspace /> : page.path === '/journal/stats' ? <JournalStatsWorkspace /> : <FeatureWorkspace page={page} />}</div><footer className="dv2-workspace-footer"><span>Fracton · Built around better information.</span><button type="button" className="dv2-footer-more" onClick={openMore}>Sources, privacy & project information<ArrowUpRight size={13} /></button></footer></main>
  </div>
  <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} onOpenMore={openMore} />
  <SettingsPopup open={settings !== null} path={settings || '/more/'} onOpenChange={open => { if (!open) setSettings(null); }} />
 </div></TooltipProvider>;
}
