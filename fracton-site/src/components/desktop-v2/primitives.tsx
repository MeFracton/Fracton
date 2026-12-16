import { useState, type ReactNode } from 'react';
import { ArrowUpRight, List, Search } from 'lucide-react';

/** One list icon for a single column, otherwise lucide-style column icons for any count. */
export function ColumnsIcon({ count, size = 16 }: { count: number; size?: number }) {
 if (count <= 1) return <List size={size} aria-hidden="true" />;
 const lines = Array.from({ length: count - 1 }, (_, index) => 3 + (18 / count) * (index + 1));
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" />{lines.map(x => <path key={x} d={`M${x.toFixed(2)} 3v18`} />)}</svg>;
}

/** A per-row choice remembered in localStorage under `storageKey`. */
export function usePerRow(storageKey: string, options: readonly number[], fallback: number) {
 const [value, setValue] = useState(() => {
  try {
   const stored = Number(localStorage.getItem(storageKey));
   return options.includes(stored) ? stored : fallback;
  } catch { return fallback; }
 });
 const choose = (next: number) => {
  setValue(next);
  try { localStorage.setItem(storageKey, String(next)); } catch {}
 };
 return [value, choose] as const;
}

/** The "items per row" toggle shared by Substances, Samples and Journal. */
export function PerRowToggle({ options, value, onChange, label, className = '' }: { options: readonly number[]; value: number; onChange: (value: number) => void; label: string; className?: string }) {
 return <div className={`dv2-density ${className}`.trim()} role="group" aria-label={label}>{options.map(option => <button key={option} type="button" aria-pressed={value === option} aria-label={`${option} per row`} title={`${option} per row`} onClick={() => onChange(option)}><ColumnsIcon count={option} /></button>)}</div>;
}

export function PageHeading({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
 return <header className="dv2-page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="dv2-page-actions">{actions}</div>}</header>;
}

export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
 return <div className="dv2-empty"><div className="dv2-empty-icon">{icon}</div><h2>{title}</h2><p>{children}</p>{action}</div>;
}

export function SearchInput({ value, onChange, placeholder, label }: { value: string; onChange: (value: string) => void; placeholder: string; label: string }) {
 return <label className="dv2-search-input"><Search size={18} /><input value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={label} type="search" /></label>;
}

export function SourcePill({ name }: { name: string }) { return <span className="dv2-source"><span />{name}</span>; }
export function TextLink({ href, children }: { href: string; children: ReactNode }) { return <a className="dv2-text-link" href={href}>{children}<ArrowUpRight size={15} /></a>; }
