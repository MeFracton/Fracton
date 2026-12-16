import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ArrowDownAZ, ArrowRight, BookOpen, ChevronDown, X } from 'lucide-react';
import { favourites, recentSubstances, type FavouriteItem } from '../../lib/favourites';
import { rankSubstanceSearchItems, renderSubstanceResultCard } from '../../lib/search/dosing-search';
import { categoryGroups } from '../../lib/substance-browse.mjs';
import { loadCatalog, type Substance } from '../../lib/desktop-v2/page';
import { EmptyState, PageHeading, PerRowToggle, SearchInput, usePerRow } from './primitives';

const DIRECTORY_COLUMNS = [1, 2, 3, 4] as const;

type DirectoryCategory = { id: string; label: string; tags: Set<string>; accent: string; count: number };

export default function Directory({ saved = false }: { saved?: boolean }) {
 const [columns, chooseColumns] = usePerRow('fracton:desktop-directory-columns', DIRECTORY_COLUMNS, 2);
 const [items, setItems] = useState<Substance[]>([]);
 const [error, setError] = useState('');
 const [query, setQuery] = useState('');
 const [category, setCategory] = useState('all');
 const [letter, setLetter] = useState('All');
 const [limit, setLimit] = useState(40);
 const [descending, setDescending] = useState(false);
 const [stored, setStored] = useState<FavouriteItem[]>(() => favourites.read());

 useEffect(() => {
  let active = true;
  loadCatalog().then(data => { if (active) setItems(data); }).catch(e => { if (active) setError(e.message); });
  const update = () => setStored(favourites.read());
  window.addEventListener('dosing:favourites-changed', update);
  window.addEventListener('storage', update);
  return () => { active = false; window.removeEventListener('dosing:favourites-changed', update); window.removeEventListener('storage', update); };
 }, []);

 const savedPaths = useMemo(() => new Set(stored.map(item => item.url)), [stored]);
 const categories = useMemo<DirectoryCategory[]>(() => {
  const classTagIds = new Set(items.flatMap(item => (Array.isArray(item.tags) ? item.tags : []).filter(tag => tag.startsWith('class-'))));
  const groupedTagIds = new Set(categoryGroups.flatMap(group => group.tags));
  const fallbackGroups = [...classTagIds]
   .filter(tag => !groupedTagIds.has(tag))
   .sort((a, b) => a.localeCompare(b))
   .map(tag => {
    const rawLabel = tag.slice('class-'.length).replace(/-/g, ' ');
    return {
     id: tag,
     label: rawLabel ? rawLabel[0].toUpperCase() + rawLabel.slice(1) : tag,
     tags: [tag],
     accent: '#7aa2ff',
    };
   });
  return [...categoryGroups, ...fallbackGroups]
   .map(group => {
    const tagSet = new Set(group.tags);
    const count = items.filter(item => Array.isArray(item.tags) && item.tags.some(tag => tagSet.has(tag))).length;
    return { id: group.id, label: group.label, tags: tagSet, accent: group.accent, count };
   })
   .filter(group => group.count > 0);
 }, [items]);
 const activeCategory = useMemo(() => categories.find(group => group.id === category) || null, [categories, category]);
 const results = useMemo(() => {
  const filtered = items.filter(item => {
   if (saved && !savedPaths.has(item.href)) return false;
   if (activeCategory && !(Array.isArray(item.tags) && item.tags.some(tag => activeCategory.tags.has(tag)))) return false;
   if (letter !== 'All' && (letter === '#' ? !/^\d/.test(item.title) : !item.title.toUpperCase().startsWith(letter))) return false;
   return true;
  });
  const trimmedQuery = query.trim();
  if (trimmedQuery) return rankSubstanceSearchItems(filtered, trimmedQuery).map(({ item }) => item);
  return filtered.sort((a, b) => {
   const favouriteOrder = Number(savedPaths.has(b.href)) - Number(savedPaths.has(a.href));
   if (favouriteOrder) return favouriteOrder;
   return (descending ? -1 : 1) * a.title.localeCompare(b.title, undefined, { numeric: true });
  });
 }, [items, query, activeCategory, letter, saved, savedPaths, descending]);

 const recent = recentSubstances.read().slice(0, 5);
 const quick = recent.length ? recent : ['MDMA', 'Ketamine', 'LSD', 'Psilocybin mushrooms', 'Cannabis'].map(title => items.find(item => item.title.toLowerCase() === title.toLowerCase())).filter((item): item is Substance => Boolean(item));
 const updateQuery = (value: string) => { setQuery(value); setLimit(40); };

 return <div className="dv2-directory">
  <PageHeading title={saved ? 'Saved for later' : 'Substances'} description={saved ? 'Your bookmarked substances and combinations, together in one place.' : 'Explore the reference. Compare sources. Understand the details.'} actions={<div className="dv2-library-total"><strong>{items.length || '—'}</strong><span>substances<br />in the library</span></div>} />
  {!saved && quick.length > 0 && <div className="dv2-quick-access"><span className="dv2-eyebrow">{recent.length ? 'PICK UP WHERE YOU LEFT OFF' : 'QUICK ACCESS'}</span><div>{quick.map(item => <a href={item.href} key={item.href}>{item.title}<ArrowRight size={14} /></a>)}</div></div>}
  {saved && stored.some(item => item.url.startsWith('/combinations/')) && <div className="dv2-saved-combinations"><h2>Saved combinations</h2>{stored.filter(item => item.url.startsWith('/combinations/')).map(item => <a href={item.url} key={item.url}>{item.title}<ArrowRight size={16} /></a>)}</div>}
  <div className="dv2-directory-layout">
   <aside className="dv2-category-nav" aria-label="Filter substance categories">
    <div className="dv2-eyebrow">CATEGORIES</div>
    <button key="all" aria-pressed={category === 'all'} onClick={() => { setCategory('all'); setLetter('All'); setLimit(40); }}><span className="dv2-dot dv2-tone-gray" /><span>All substances</span><small>{items.length}</small></button>
    {categories.map(group => <button key={group.id} aria-pressed={category === group.id} onClick={() => { setCategory(group.id); setLetter('All'); setLimit(40); }}><span className="dv2-dot" style={{ background: group.accent }} /><span>{group.label}</span><small>{group.count}</small></button>)}
   </aside>
   <section className="dv2-directory-main" aria-label="Substance directory">
    <div className="dv2-directory-toolbar"><SearchInput value={query} onChange={updateQuery} label="Search substance directory" placeholder="Search substances, aliases, or classes…" /><button className="dv2-button dv2-button-quiet" onClick={() => setDescending(!descending)} aria-label={descending ? 'Sort A to Z' : 'Sort Z to A'}><ArrowDownAZ size={17} />{descending ? 'Z–A' : 'A–Z'}</button><PerRowToggle options={DIRECTORY_COLUMNS} value={columns} onChange={chooseColumns} label="Substances per row" /></div>
    <div className="dv2-alphabet" aria-label="Filter by first letter">{['All', '#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(value => <button key={value} aria-pressed={letter === value} onClick={() => { setLetter(value); setLimit(40); }}>{value}</button>)}</div>
    <div className="dv2-result-count" aria-live="polite"><span><strong>{results.length}</strong> {saved ? 'saved substances' : 'substances'}{activeCategory ? ` · ${activeCategory.label}` : ''}</span>{(query || letter !== 'All' || activeCategory) && <button onClick={() => { setQuery(''); setLetter('All'); setCategory('all'); }}>Clear filters<X size={13} /></button>}</div>
    {error ? <p role="alert">{error} <button className="dv2-button" onClick={() => location.reload()}>Retry</button></p> : !items.length ? <div className="dv2-loading" role="status">Loading substance library…</div> : results.length ? <><div className="dv2-directory-results" aria-label="Substance results" style={{ '--dv2-columns': columns } as CSSProperties}>{results.slice(0, limit).map(item => <div className="dv2-directory-results__item" key={item.href} dangerouslySetInnerHTML={{ __html: renderSubstanceResultCard({ title: item.title, href: item.href, tags: item.tags, meta: item.class, favourite: savedPaths.has(item.href) }) }} />)}</div>{results.length > limit && <button className="dv2-show-more" onClick={() => setLimit(limit + 60)}>Show more substances<ChevronDown size={16} /><small>{Math.min(limit, results.length)} of {results.length}</small></button>}</> : <EmptyState icon={<BookOpen size={28} />} title={saved ? 'Build your own reference shelf' : 'No matching substances'}>{saved ? 'Select the star beside a substance to keep it here.' : 'Try another name, alias, or class, or clear the filters.'}</EmptyState>}
   </section>
  </div>
 </div>;
}
