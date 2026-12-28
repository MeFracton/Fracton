import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FileUp, FolderSync, Link2Off, RefreshCw } from 'lucide-react';
import { journalSync, type PickedFile, type SyncStatus } from '../../lib/sync/journal-sync';
import { Button } from './ui/button';
import { Input } from './ui/input';

const formatTime = (iso: string | null) => iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'never';
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

/** "Sync between devices" settings: link an encrypted sync file in a folder the user syncs. */
export default function SyncSettings() {
 const [status, setStatus] = useState<SyncStatus>(() => journalSync.status());
 const [picked, setPicked] = useState<PickedFile | null>(null);
 const [manual, setManual] = useState<null | { file: File | null }>(null);
 const [passphrase, setPassphrase] = useState('');
 const [confirm, setConfirm] = useState('');
 const [busy, setBusy] = useState(false);
 const [message, setMessage] = useState('');
 const fileRef = useRef<HTMLInputElement>(null);
 const linked = journalSync.linkedSupported();

 useEffect(() => {
  const update = (event: Event) => setStatus((event as CustomEvent<SyncStatus>).detail);
  window.addEventListener('dosing:sync-status', update);
  setStatus(journalSync.status());
  return () => window.removeEventListener('dosing:sync-status', update);
 }, []);

 const run = async (task: () => Promise<void>) => {
  setBusy(true);
  setMessage('');
  try { await task(); } catch (error) { setMessage(errorText(error)); } finally { setBusy(false); }
 };
 const resetForm = () => { setPicked(null); setManual(null); setPassphrase(''); setConfirm(''); };

 const creating = (picked?.kind === 'new') || (manual && !manual.file);
 const needsPassphraseForm = Boolean(picked || manual || status.phase === 'needs-passphrase');
 const submit = (event: FormEvent) => {
  event.preventDefault();
  if (creating && passphrase !== confirm) { setMessage('The passphrases do not match.'); return; }
  void run(async () => {
   if (picked) await journalSync.finishLinking(passphrase);
   else if (manual) {
    const { blob, fileName } = await journalSync.syncManually(manual.file, passphrase);
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
   } else await journalSync.unlockLinked(passphrase);
   resetForm();
  });
 };

 const on = status.phase !== 'off';
 return <div className="dv2-sync">
  {!on && !needsPassphraseForm && <div className="dv2-more-row"><div className="dv2-more-row-copy"><span className="dv2-more-row-icon"><FolderSync size={18} /></span><div><strong>Sync with a file</strong><p>{linked ? 'Keep one encrypted file in a folder you already sync (OneDrive, Dropbox, iCloud Drive, Syncthing). Fracton keeps it up to date automatically.' : 'This browser can’t keep a file linked. Open your sync file to merge it, then save the updated copy back to your synced folder.'}</p></div></div><div className="dv2-more-row-action dv2-sync-actions">
   {linked ? <><Button disabled={busy} onClick={() => void run(async () => { const result = await journalSync.pickFile('new'); if (result) setPicked(result); })}>Create sync file</Button><Button variant="outline" disabled={busy} onClick={() => void run(async () => { const result = await journalSync.pickFile('existing'); if (result) setPicked(result); })}>Use existing file</Button></>
    : <><Button disabled={busy} onClick={() => setManual({ file: null })}>Create sync file</Button><Button variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>Open sync file</Button></>}
  </div></div>}

  {on && !needsPassphraseForm && <div className="dv2-more-row"><div className="dv2-more-row-copy"><span className="dv2-more-row-icon"><FolderSync size={18} /></span><div><strong>{status.fileName || 'Sync file'}</strong><p>{status.mode === 'linked' ? `Syncs automatically · last synced ${formatTime(status.lastSyncAt)}` : `Manual sync · last synced ${formatTime(status.lastSyncAt)}`}</p>{status.message && <p className={status.phase === 'error' ? 'is-warning' : undefined}>{status.message}</p>}</div></div><div className="dv2-more-row-action dv2-sync-actions">
   {status.mode === 'linked'
    ? <Button variant="outline" disabled={busy || status.phase === 'syncing'} onClick={() => void run(() => journalSync.syncNow({ interactive: true }))}><RefreshCw size={14} />{status.phase === 'needs-permission' ? 'Allow & sync' : 'Sync now'}</Button>
    : <Button variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}><FileUp size={14} />Open sync file</Button>}
   <Button variant="ghost" disabled={busy} onClick={() => { if (window.confirm('Stop syncing on this device? Your journal and the sync file stay as they are.')) void run(journalSync.disconnect); }}><Link2Off size={14} />Stop</Button>
  </div></div>}

  {needsPassphraseForm && <form className="dv2-sync-form" onSubmit={submit}>
   <strong>{creating ? 'Choose a sync passphrase' : 'Enter your sync passphrase'}</strong>
   <p>{creating ? 'Every device needs this passphrase to open the sync file. Use at least 8 characters. It can’t be recovered, so store it somewhere safe. It can differ from your journal passphrase.' : `This opens ${picked?.fileName || manual?.file?.name || status.fileName || 'the sync file'}.`}</p>
   <Input type="password" autoComplete={creating ? 'new-password' : 'current-password'} placeholder="Sync passphrase" value={passphrase} onChange={event => setPassphrase(event.target.value)} autoFocus />
   {creating && <Input type="password" autoComplete="new-password" placeholder="Repeat passphrase" value={confirm} onChange={event => setConfirm(event.target.value)} />}
   <div className="dv2-sync-actions"><Button type="submit" disabled={busy || !passphrase}>{busy ? 'Working…' : creating ? 'Create & sync' : 'Unlock & sync'}</Button>{(picked || manual) && <Button type="button" variant="ghost" disabled={busy} onClick={resetForm}>Cancel</Button>}</div>
  </form>}

  <input ref={fileRef} hidden type="file" accept=".fracton,application/octet-stream,application/json" onChange={event => { const file = event.target.files?.[0]; if (file) setManual({ file }); event.currentTarget.value = ''; }} />
  {message && <p className="dv2-more-status">{message}</p>}
 </div>;
}
