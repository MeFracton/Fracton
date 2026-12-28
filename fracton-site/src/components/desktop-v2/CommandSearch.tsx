import { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { ArrowRight, Search } from 'lucide-react';
import WorkspaceIcon from './WorkspaceIcon';
import { DESKTOP_WORKSPACES } from '../../lib/desktop-v2/navigation';
import { loadCatalog, type Substance } from '../../lib/desktop-v2/page';
import { rankSubstances } from '../../lib/desktop-v2/search';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';

export default function CommandSearch({ open, onOpenChange, onOpenMore }: { open: boolean; onOpenChange: (open: boolean) => void; onOpenMore: () => void }) {
 const [items, setItems] = useState<Substance[]>([]);
 const [error, setError] = useState('');
 const [query, setQuery] = useState('');
 useEffect(() => { if (open) { setQuery(''); loadCatalog().then(setItems).catch(e => setError(e.message)); } }, [open]);
 const go = (href: string, key: string) => {
  onOpenChange(false);
  if (key === 'more') {
   onOpenMore();
   return;
  }
  window.location.assign(href);
 };
 const workspaces = DESKTOP_WORKSPACES.filter(({ label }) => !query.trim() || label.toLowerCase().includes(query.trim().toLowerCase()));
 return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="dv2-command-dialog" showCloseButton={false}><DialogTitle className="dv2-sr-only">Search Fracton</DialogTitle><DialogDescription className="dv2-sr-only">Find a substance or jump to a workspace. Use the arrow keys to choose a result.</DialogDescription><Command shouldFilter={false} className="dv2-command"><div className="dv2-command-input"><Search size={21} /><Command.Input value={query} onValueChange={setQuery} placeholder="Search anything in Fracton…" aria-label="Search Fracton" /><kbd>esc</kbd></div><Command.List><Command.Empty>{error || 'No matches. Try a substance name or alias.'}</Command.Empty>{workspaces.length > 0 && <Command.Group heading="WORKSPACES">{workspaces.map(({ href, label, key }) => <Command.Item key={href} value={href} onSelect={() => go(href, key)}><WorkspaceIcon keyName={key} size={18} />{label}<ArrowRight size={15} /></Command.Item>)}</Command.Group>}<Command.Group heading="SUBSTANCES">{rankSubstances(items, query, query ? 30 : 6).map(item => <Command.Item key={item.href} value={item.href} onSelect={() => { onOpenChange(false); window.location.assign(item.href); }}><WorkspaceIcon keyName="substances" size={17} /><span>{item.title}<small>{item.class}</small></span><ArrowRight size={15} /></Command.Item>)}</Command.Group></Command.List><div className="dv2-command-footer"><span><kbd>↑</kbd><kbd>↓</kbd> to navigate</span><span><kbd>↵</kbd> to open</span><span>Search stays on your device</span></div></Command></DialogContent></Dialog>;
}
