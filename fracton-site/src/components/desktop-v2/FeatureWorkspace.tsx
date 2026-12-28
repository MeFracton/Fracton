import { ArrowLeft, ArrowUpRight, Pencil, Plus, Share2, Trash2 } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { favourites } from '../../lib/favourites';
import { publicSiteUrl, shareLink } from '../../lib/client/share-link';
import type { DesktopPage } from '../../lib/desktop-v2/page';
import { clickNative } from '../../lib/desktop-v2/page';
import { sampleStatView } from '../../lib/sample-stat-views.mjs';
import NativeWorkspace from './NativeWorkspace';
import ReferenceWorkspace from './ReferenceWorkspace';
import { PageHeading, PerRowToggle, usePerRow } from './primitives';

const REFERENCE_SECTIONS = [
 ['overview', 'Overview'],
 ['dose', 'Dose'],
 ['timing', 'Timing'],
 ['safety', 'Safety'],
 ['testing', 'Testing'],
 ['effects', 'Effects'],
 ['legality', 'Legality'],
 ['reports', 'Reports'],
 ['personal', 'Personal'],
] as const;
const RAIL_SECTION_IDS = new Set<string>(['dose', 'timing']);

const SAMPLE_COLUMN_OPTIONS = [3, 4, 5, 6] as const;

export default function FeatureWorkspace({ page }: { page: DesktopPage }) {
 const [sampleColumns, chooseSampleColumns] = usePerRow('fracton:desktop-sample-columns', SAMPLE_COLUMN_OPTIONS, 6);
 const [sampleToolbar, setSampleToolbar] = useState<HTMLElement | null>(null);
 // The page-not-found screen keeps the missing address (/substances/typo/) and carries its own title.
 const notFound = typeof document !== 'undefined' && Boolean(document.querySelector('[data-not-found]'));
 const reference = !notFound && page.path.startsWith('/substances/');
 const samples = page.path === '/samples';
 const statDetail = page.path === '/samples/statistics';
 const statView = statDetail ? sampleStatView(new URLSearchParams(page.search).get('view')) : null;
 const combinations = page.path === '/combinations';
 const settings = page.path === '/more';
 const experience = page.path === '/journal/experience';
 const category = page.path.startsWith('/tags/');
 const pair = page.path === '/combinations/pair';
 const journalStat = /^\/journal\/(consumption|spending|tolerance)$/.test(page.path);
 const kind = reference ? 'reference' : samples ? 'samples' : combinations ? 'combinations' : settings ? 'settings' : experience ? 'experience' : pair ? 'pair' : 'detail';
 // The pair page renders its header later; copy its title, subtitle and favourite state into the desktop heading.
 const [pairInfo, setPairInfo] = useState({ title: '', subtitle: '', classBased: false, favourite: false, reports: false });
 useEffect(() => {
  if (!pair) return;
  const content = document.querySelector<HTMLElement>('[data-combo-pair-content]');
  if (!content) return;
  const sync = () => {
   const title = content.querySelector('.combo-generated-header .exp-title')?.textContent?.trim() || '';
   const subtitle = content.querySelector('.combo-generated-header .dosing-page-header__subtitle')?.textContent?.trim() || '';
   const classBased = Boolean(content.querySelector('[data-combo-panel="overview"] .dosely-warning-card'));
   const favourite = content.querySelector('[data-combo-favourite]')?.getAttribute('aria-pressed') === 'true';
   const reports = Boolean(content.querySelector('[data-combo-panel="reports"]'));
   setPairInfo(current => current.title === title && current.subtitle === subtitle && current.classBased === classBased && current.favourite === favourite && current.reports === reports ? current : { title, subtitle, classBased, favourite, reports });
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(content, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  return () => observer.disconnect();
 }, [pair, page.path, page.search]);
 // Journal stat pages: the live total from the native header becomes the description.
 const [statTotal, setStatTotal] = useState('');
 useEffect(() => {
  setStatTotal('');
  if (!journalStat) return;
  const header = document.querySelector<HTMLElement>('.stats-detail-page .app-page-header');
  if (!header) return;
  const sync = () => setStatTotal(header.querySelector('.dosing-page-header__subtitle')?.textContent?.trim() || '');
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(header, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
 }, [journalStat, page.path]);
 const pairParams = new URLSearchParams(page.search);
 const pairNames = pairInfo.title.split(' + ');
 const pairLinks = pair && pairInfo.title ? [pairParams.get('a'), pairParams.get('b')].map((slug, index) => slug ? { href: `/substances/${encodeURIComponent(slug)}/`, label: pairNames.length === 2 ? pairNames[index] : `Substance ${index + 1}` } : null).filter((link): link is { href: string; label: string } => Boolean(link)) : [];
 const samplesTab = samples ? new URLSearchParams(page.search).get('tab') : null;
 const stats = samplesTab === 'stats';
 const alerts = samplesTab === 'alerts';
 const [experienceTitle, setExperienceTitle] = useState('Experience');
 const [experienceMissing, setExperienceMissing] = useState(false);
 useEffect(() => {
  const message = experience ? document.querySelector<HTMLElement>('[data-exp-not-found]') : null;
  const sync = () => setExperienceMissing(Boolean(message && !message.hidden));
  sync();
  if (!message) return;
  const observer = new MutationObserver(sync);
  observer.observe(message, { attributes: true, attributeFilter: ['hidden'] });
  return () => observer.disconnect();
 }, [experience, page.path, page.search]);
 useEffect(() => {
  if (!experience) {
   setExperienceTitle('Experience');
   return;
  }
  const header = document.querySelector<HTMLElement>('[data-exp-header]');
  if (!header) return;
  const syncExperienceTitle = () => {
   const title = header.querySelector<HTMLElement>('.exp-title')?.textContent?.trim();
   if (title) setExperienceTitle(title);
  };
  syncExperienceTitle();
  const observer = new MutationObserver(syncExperienceTitle);
  observer.observe(header, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
 }, [experience, page.path]);
 const categoryCount = category ? document.querySelector<HTMLElement>('.tag-detail-shell .dosing-page-header__subtitle')?.textContent?.trim() : undefined;
 const [shareNote, setShareNote] = useState('');
 const shareSubstance = async () => {
  const result = await shareLink({ url: publicSiteUrl(`${page.path}/`), title: `${page.title} · Fracton` });
  if (result !== 'copied' && result !== 'failed') return;
  setShareNote(result === 'copied' ? 'Link copied' : 'Couldn’t copy');
  window.setTimeout(() => setShareNote(''), 2200);
 };
 const referenceAliases = reference
  ? document.querySelector<HTMLElement>('[data-dosing-reference-header] .dosing-substance-reference-header__aliases')?.textContent?.replace(/\s+/g, ' ').trim()
  : undefined;
 const description = pair ? (pairInfo.classBased ? undefined : pairInfo.subtitle || undefined) : reference ? referenceAliases : samples ? stats ? 'Explore trends across published drug-checking results.' : alerts ? 'Dangerous and very strong finds from the last 3 months.' : 'Browse published lab results. Filter by substance, form, location, and source.' : combinations ? 'Compare interaction ratings and read the evidence behind each pair.' : settings ? 'Your preferences, your data, your Fracton.' : category ? categoryCount : journalStat ? statTotal || undefined : statView ? statView.description : undefined;
 const nativeFavourite = reference ? document.querySelector<HTMLButtonElement>('[data-dosing-reference-header] [data-favourite-toggle]') : null;
 const favouriteUrl = nativeFavourite?.dataset.favouriteUrl || `${page.path}/`;
 const [favouriteActive, setFavouriteActive] = useState(() => reference && favourites.isFavourite(favouriteUrl));
 useEffect(() => {
  if (!reference) return;
  const syncFavourite = () => setFavouriteActive(favourites.isFavourite(favouriteUrl));
  syncFavourite();
  window.addEventListener('dosing:favourites-changed', syncFavourite);
  window.addEventListener('storage', syncFavourite);
  return () => {
   window.removeEventListener('dosing:favourites-changed', syncFavourite);
   window.removeEventListener('storage', syncFavourite);
  };
 }, [reference, favouriteUrl]);
 const toggleFavourite = () => {
  const button = document.querySelector<HTMLButtonElement>('[data-dosing-reference-header] [data-favourite-toggle]');
  if (button) button.click();
  else favourites.toggle({ url: favouriteUrl, title: page.title });
  setFavouriteActive(favourites.isFavourite(favouriteUrl));
 };
 const favouriteButton = reference ? <button type="button" className={`dosing-favourite-button dosing-favourite-btn${favouriteActive ? ' is-active' : ''}`} onClick={toggleFavourite} aria-pressed={favouriteActive} aria-label={favouriteActive ? `Remove ${page.title} from favourites` : `Add ${page.title} to favourites`} title={favouriteActive ? 'Remove from favourites' : 'Add to favourites'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 17.27-5.18 3.05 1.4-5.89L3.5 10.1l6.1-.5L12 4l2.4 5.6 6.1.5-4.72 4.33 1.4 5.89z" fill={favouriteActive ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg></button> : null;
 // Combinations has its substance search open beside the results, so it needs no header action.
 const pairFavouriteButton = pair && pairInfo.title ? <button type="button" className={`dosing-favourite-button dosing-favourite-btn${pairInfo.favourite ? ' is-active' : ''}`} onClick={() => clickNative('[data-combo-pair-content] [data-combo-favourite]')} aria-pressed={pairInfo.favourite} aria-label={pairInfo.favourite ? `Remove ${pairInfo.title} from favourites` : `Add ${pairInfo.title} to favourites`} title={pairInfo.favourite ? 'Remove from favourites' : 'Add to favourites'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 17.27-5.18 3.05 1.4-5.89L3.5 10.1l6.1-.5L12 4l2.4 5.6 6.1.5-4.72 4.33 1.4 5.89z" fill={pairInfo.favourite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg></button> : null;
 // The phone page's + menu (hidden on desktop) knows how to add an entry to this experience.
 const addExperienceEntry = () => document.querySelector('[data-exp-fab-menu]')?.dispatchEvent(new CustomEvent('dosing:fab-menu-select', { detail: { value: 'entry' } }));
 const actions = pair ? <>{pairLinks.map(link => <a key={link.href} className="dv2-button" href={link.href}>{link.label}<ArrowUpRight size={15} /></a>)}{pairFavouriteButton}</> : combinations ? undefined : reference ? <><a className="dv2-button" href={`/samples/?substance=${encodeURIComponent(page.title)}`}>Find samples<ArrowUpRight size={15} /></a><a className="dv2-button dv2-button-primary" href={`/combinations/?substance=${encodeURIComponent(page.path.split('/').at(-1) || '')}`}>Check combinations<ArrowUpRight size={15} /></a><button type="button" className="dv2-button" onClick={() => void shareSubstance()} aria-label={`Share ${page.title}`}><Share2 size={16} /><span aria-live="polite">{shareNote || 'Share'}</span></button>{favouriteButton}</> : samples ? <>{(stats || alerts) && <a className="dv2-button" href="/samples/">Browse samples<ArrowUpRight size={15} /></a>}{!alerts && <a className="dv2-button" href="/samples/?tab=alerts">See alerts<ArrowUpRight size={15} /></a>}{!stats && <a className="dv2-button" href="/samples/?tab=stats">Explore statistics<ArrowUpRight size={15} /></a>}</> : statDetail ? <a className="dv2-button" href="/samples/">Browse samples<ArrowUpRight size={15} /></a>: experience && !experienceMissing ? <><button type="button" className="dv2-button" onClick={() => clickNative('[data-share-exp]')} title="Share experience"><Share2 size={16} />Share</button><button type="button" className="dv2-button" onClick={() => clickNative('[data-rename-exp]')} title="Edit experience"><Pencil size={16} />Edit</button><button type="button" className="dv2-button" onClick={() => clickNative('[data-delete-exp]')} title="Delete experience"><Trash2 size={16} />Delete</button><button type="button" className="dv2-button dv2-button-primary" onClick={addExperienceEntry}><Plus size={17} />Add entry</button></> : undefined;
 const [toolbarAttached, setToolbarAttached] = useState(false);
 useEffect(() => {
  if (!reference) {
   setToolbarAttached(false);
   return;
  }
  const workspace = document.querySelector<HTMLElement>('.dv2-workspace');
  const heading = document.querySelector<HTMLElement>('.dv2-feature-reference .dv2-page-heading');
  if (!workspace || !heading) return;
  const syncToolbarAttachment = () => {
   const workspaceTop = workspace.getBoundingClientRect().top;
   const headingBottom = heading.getBoundingClientRect().bottom;
   const next = headingBottom <= workspaceTop + 0.5;
   setToolbarAttached(current => current === next ? current : next);
  };
  syncToolbarAttachment();
  workspace.addEventListener('scroll', syncToolbarAttachment, { passive: true });
  window.addEventListener('resize', syncToolbarAttachment);
  return () => {
   workspace.removeEventListener('scroll', syncToolbarAttachment);
   window.removeEventListener('resize', syncToolbarAttachment);
  };
 }, [reference, page.path]);
 // The per-row toggle sits beside the borrowed search field, which NativeWorkspace has already moved in.
 useEffect(() => {
  setSampleToolbar(samples && !stats && !alerts ? document.querySelector<HTMLElement>('.dv2-native-samples .samples-page__target-form') : null);
 }, [samples, stats, alerts, page.path]);
 const sampleDensity = <PerRowToggle options={SAMPLE_COLUMN_OPTIONS} value={sampleColumns} onChange={chooseSampleColumns} label="Samples per row" className="dv2-sample-density" />;
 const toolbar = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.dv2-topbar');
 // Legality and Reports only exist on substances that dose.wiki has data for.
 // Dose and Timing live in the rail card beside the page, so they get no link here.
 const referenceSections = REFERENCE_SECTIONS.filter(([id]) => !RAIL_SECTION_IDS.has(id) && ((id !== 'reports' && id !== 'legality') || (typeof document !== 'undefined' && document.querySelector(`[data-dosing-panel="${id}"]`))));
 const renderReferenceIndex = (className: string, hidden = false) => <nav className={className} aria-label="Jump to reference section" aria-hidden={hidden ? true : undefined}>{referenceSections.map(([id, label], index) => <a key={id} href={`#${id}`} tabIndex={hidden ? -1 : undefined} onClick={event => { const element = document.querySelector(`[data-dv2-card="${id}"]`) ?? document.querySelector(`[data-dv2-region="${id === 'dose' ? 'dosing' : id}"]`); if (element) { event.preventDefault(); element.scrollIntoView({ behavior: 'smooth', block: 'start' }); history.replaceState(history.state, '', `#${id}`); } }}><span>{String(index + 1).padStart(2, '0')}</span>{label}</a>)}</nav>;
 return <div className={`dv2-feature dv2-feature-${kind}`} style={samples ? { '--dv2-sample-columns': sampleColumns } as CSSProperties : undefined}>
  {pair && <button type="button" className="dv2-back-link" onClick={() => clickNative('[data-combo-pair-back]')}><ArrowLeft size={14} />Combinations</button>}
  {journalStat && <a className="dv2-back-link" href="/journal/stats/"><ArrowLeft size={14} />Statistics</a>}
  {statDetail && <a className="dv2-back-link" href="/samples/?tab=stats" onClick={event => { const back = document.querySelector<HTMLAnchorElement>('[data-stats-back]'); if (back) event.currentTarget.href = back.href; }}><ArrowLeft size={14} />Sample statistics</a>}
  {category && <a className="dv2-back-link" href="/substances/"><ArrowLeft size={14} />Substance library</a>}
  {(reference || experience) && <a className="dv2-back-link" href={reference ? '/substances/' : '/journal/'}><ArrowLeft size={14} />{reference ? 'Substance library' : 'All experiences'}</a>}
  {!notFound && <PageHeading title={pair ? pairInfo.title || 'Combination' : samples ? stats ? 'Sample statistics' : alerts ? 'Sample alerts' : 'Samples' : settings ? 'More' : experience ? experienceTitle : statView ? statView.label : page.title} description={description} actions={actions} />}
  {pair && pairInfo.reports && <nav className="dv2-reference-index" aria-label="Jump to combination section">{([['overview', 'Interaction'], ['reports', 'Reports']] as const).map(([id, label], index) => <a key={id} href={`#${id}`} onClick={event => { event.preventDefault(); document.querySelector(`[data-combo-panel="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><span>0{index + 1}</span>{label}</a>)}</nav>}
  {reference && renderReferenceIndex(`dv2-reference-index${toolbarAttached ? ' dv2-reference-index--placeholder' : ''}`, toolbarAttached)}
  {reference && toolbarAttached && toolbar && createPortal(renderReferenceIndex('dv2-reference-index dv2-reference-index--toolbar'), toolbar)}
  {reference ? <ReferenceWorkspace /> : <NativeWorkspace kind={kind} />}
  {sampleToolbar && createPortal(sampleDensity, sampleToolbar)}
 </div>;
}
