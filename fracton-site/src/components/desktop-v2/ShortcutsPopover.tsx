import { useState, type ReactNode } from 'react';
import { isMacPlatform } from '../../lib/desktop-v2/search';

type Platform = 'pc' | 'mac';

const WindowsLogo = () => <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="currentColor"><path d="M0 2.2 6.5 1.3v6.2H0zM7.3 1.2 16 0v7.5H7.3zM0 8.4h6.5v6.3L0 13.8zM7.3 8.4H16V16l-8.7-1.2z" /></svg>;
const AppleLogo = () => <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="currentColor"><path d="M12.15 6.9c-.95 0-2.42-1.08-3.96-1.04-2.04.03-3.91 1.18-4.96 3.01-2.12 3.68-.55 9.1 1.52 12.09 1.01 1.45 2.2 3.09 3.79 3.04 1.52-.07 2.09-.99 3.94-.99 1.83 0 2.35.99 3.96.95 1.64-.03 2.68-1.48 3.68-2.95 1.16-1.69 1.64-3.33 1.66-3.42-.04-.01-3.18-1.22-3.22-4.86-.03-3.04 2.48-4.49 2.6-4.56-1.43-2.09-3.62-2.32-4.39-2.38-2-.16-3.68 1.09-4.61 1.09zm3.38-3.07c.84-1.01 1.4-2.43 1.25-3.83-1.21.05-2.66.8-3.53 1.82-.78.9-1.46 2.34-1.27 3.71 1.34.1 2.71-.69 3.56-1.7z" /></svg>;

/** Every shortcut the desktop layout has, with the keys for Windows and Linux or for Mac. */
const SHORTCUTS: Array<{ label: string; keys: Record<Platform, string[][]> }> = [
 { label: 'Open or close search', keys: { pc: [['Ctrl', 'K'], ['/']], mac: [['⌘', 'K'], ['/']] } },
 { label: 'Move through results', keys: { pc: [['↑', '↓']], mac: [['↑', '↓']] } },
 { label: 'Open a result', keys: { pc: [['Enter']], mac: [['Return']] } },
 { label: 'Close search', keys: { pc: [['Esc']], mac: [['Esc']] } },
];

export default function ShortcutsPopover() {
 const [platform, setPlatform] = useState<Platform>(() => (isMacPlatform() ? 'mac' : 'pc'));
 const options: Array<{ value: Platform; label: string; logo: ReactNode }> = [
  { value: 'pc', label: 'Windows / Linux', logo: <WindowsLogo /> },
  { value: 'mac', label: 'Mac', logo: <AppleLogo /> },
 ];
 return <div className="dv2-shortcuts" role="dialog" aria-label="Keyboard shortcuts">
  <strong>Keyboard shortcuts</strong>
  <div className="dosely-segmented-control dv2-shortcuts__platform" role="tablist" aria-label="Show keys for">
   {options.map(option => <button key={option.value} type="button" role="tab" aria-selected={platform === option.value} className={`dosely-segmented-control__button${platform === option.value ? ' is-active' : ''}`} onClick={() => setPlatform(option.value)}>{option.logo}{option.label}</button>)}
  </div>
  <dl>
   {SHORTCUTS.map(shortcut => <div key={shortcut.label}><dt>{shortcut.label}</dt><dd>{shortcut.keys[platform].map((combo, index) => <span key={combo.join('+')} className="dv2-shortcuts__combo">{index > 0 && <em>or</em>}{combo.map(key => <kbd key={key}>{key}</kbd>)}</span>)}</dd></div>)}
  </dl>
 </div>;
}
