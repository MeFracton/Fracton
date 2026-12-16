import { useEffect, useState } from 'react';
import { ArrowUpRight, ChevronRight, Keyboard, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun } from 'lucide-react';
import { readStorageJson, writeStorageJson } from '../../lib/client/storage';
import { accentPreferences } from '../../lib/preferences/accent';
import { themePreferences } from '../../lib/preferences/theme';
import { DESKTOP_PRIMARY_WORKSPACES } from '../../lib/desktop-v2/navigation';
import { readDesktopPage } from '../../lib/desktop-v2/page';
import { searchShortcutLabel } from '../../lib/desktop-v2/search';
import Directory from './Directory';
import CommandSearch from './CommandSearch';
import FeatureWorkspace from './FeatureWorkspace';
import JournalWorkspace from './JournalWorkspace';
import JournalStatsWorkspace from './JournalStatsWorkspace';
import SettingsPopup from './SettingsPopup';
import WorkspaceIcon from './WorkspaceIcon';
import { ActiveNowSidebar } from './ActiveNow';
import { TooltipProvider } from './ui/tooltip';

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
 const current = DESKTOP_PRIMARY_WORKSPACES.find(item => page.path.startsWith(item.href.replace(/\/$/, '')));
 const openMore = () => { setSearchOpen(false); setSettings('/more/'); };
 const breadcrumbLabel = current?.label || 'Fracton';
 return <TooltipProvider><div className={`dv2-shell${collapsed ? ' is-sidebar-collapsed' : ''}`}>
  <a className="dv2-skip" href="#dv2-workspace">Skip to workspace</a>
  <aside className="dv2-sidebar" aria-label="Fracton navigation">
   <a className="dv2-brand" href="/substances/" aria-label="Fracton"><span className="dv2-brand-word" aria-hidden="true">fract<span className="dv2-brand-phi">ϕ</span>n</span><span className="dv2-brand-mark" aria-hidden="true">ϕ</span></a>
   <button className="dv2-sidebar-search" onClick={() => setSearchOpen(true)} aria-label="Search anything" data-tip={`Search · ${shortcutLabel}`}><Search size={17} /><span className="dv2-nav-label">Search anything</span><kbd>{shortcutLabel}</kbd></button>
   <nav className="dv2-primary-nav">{DESKTOP_PRIMARY_WORKSPACES.map(({ href, label, key }) => <a href={href} key={href} aria-current={current?.href === href ? 'page' : undefined} data-tip={label}><WorkspaceIcon keyName={key} /><span className="dv2-nav-label">{label}</span>{current?.href === href && <span className="dv2-nav-indicator" />}</a>)}</nav>
   <ActiveNowSidebar />
   <div className="dv2-sidebar-bottom"><button className="dv2-collapse-toggle" type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} data-tip="Expand sidebar">{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span className="dv2-nav-label">Collapse sidebar</span></button><button className="dv2-settings-link" type="button" onClick={openMore} aria-expanded={settings !== null} aria-label="More" data-tip="More"><WorkspaceIcon keyName="more" size={18} /><span className="dv2-nav-label">More</span><ChevronRight size={15} /></button><div className="dv2-sidebar-foot"><a href="/" data-astro-reload>About Fracton<ArrowUpRight size={12} /></a></div></div>
  </aside>
  <div className="dv2-main-frame"><header className="dv2-topbar"><div className="dv2-breadcrumb"><span>Workspace</span><ChevronRight size={14} />{current ? <a className="dv2-breadcrumb-link" href={current.href}>{breadcrumbLabel}</a> : <strong>{breadcrumbLabel}</strong>}{current && page.title !== current.label && <><ChevronRight size={14} /><span>{page.title}</span></>}</div><div className="dv2-topbar-actions"><div className="dv2-shortcuts-anchor"><button className="dv2-icon-button" aria-label="Keyboard shortcuts" aria-expanded={shortcuts} onClick={() => setShortcuts(!shortcuts)}><Keyboard size={18} /></button>{shortcuts && <div className="dv2-shortcuts"><strong>Keyboard shortcuts</strong><span>Search Fracton <kbd>{shortcutLabel}</kbd></span><span>Quick search <kbd>/</kbd></span><span>Close search <kbd>Esc</kbd></span></div>}</div><button className="dv2-icon-button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} onClick={() => { const next = theme === 'dark' ? 'light' : 'dark'; themePreferences.setMode(next); setTheme(next); }}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button></div></header>
   <main id="dv2-workspace" className="dv2-workspace" tabIndex={-1}><div key={page.key} className="dv2-page">{page.path === '/substances' ? <Directory /> : page.path === '/favourites' ? <Directory saved /> : page.path === '/journal' ? <JournalWorkspace /> : page.path === '/journal/stats' ? <JournalStatsWorkspace /> : <FeatureWorkspace page={page} />}</div><footer className="dv2-workspace-footer"><span>Fracton · Built around better information.</span><button type="button" className="dv2-footer-more" onClick={openMore}>Sources, privacy & project information<ArrowUpRight size={13} /></button></footer></main>
  </div>
  <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} onOpenMore={openMore} />
  <SettingsPopup open={settings !== null} path={settings || '/more/'} onOpenChange={open => { if (!open) setSettings(null); }} />
 </div></TooltipProvider>;
}
