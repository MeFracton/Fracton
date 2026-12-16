import { Star } from 'lucide-react';

/** The sidebar's workspace icons, shared with the search dialog. */
export default function WorkspaceIcon({ keyName, size = 19 }: { keyName: string; size?: number }) {
 if (keyName === 'substances') {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9.75 3.1v5.7a2.25 2.25 0 0 1-.66 1.6L5 14.5m4.75-11.4c-.25.02-.5.05-.75.08m.75-.08a24.3 24.3 0 0 1 4.5 0m0 0v5.7c0 .6.24 1.17.66 1.6L19.8 15.3M14.25 3.1c.25.02.5.05.75.08M19.8 15.3l-1.57.4A9.07 9.07 0 0 1 12 15a9.07 9.07 0 0 0-6.23-.69L5 14.5m14.8.8 1.4 1.4c1.23 1.23.65 3.32-1.07 3.61A48.3 48.3 0 0 1 12 21c-2.77 0-5.49-.24-8.13-.69-1.72-.29-2.3-2.38-1.07-3.61L5 14.5" /></svg>;
 }
 if (keyName === 'samples') {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3.5h8M9 3.5v4.1L5.8 13a4.4 4.4 0 0 0 3.8 6.6h4.8a4.4 4.4 0 0 0 3.8-6.6L15 7.6V3.5" /><path d="M7.4 14.1h9.2M8.6 17h6.8" /></svg>;
 }
 if (keyName === 'combinations') {
  return <svg width={size} height={size} viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="m320-60-80-60v-160h-40q-33 0-56.5-23.5T120-360v-300q-17 0-28.5-11.5T80-700q0-17 11.5-28.5T120-740h120v-60h-20q-17 0-28.5-11.5T180-840q0-17 11.5-28.5T220-880h120q17 0 28.5 11.5T380-840q0 17-11.5 28.5T340-800h-20v60h120q17 0 28.5 11.5T480-700q0 17-11.5 28.5T440-660v300q0 33-23.5 56.5T360-280h-40v220Zm247-67q-47-47-47-113v-320q0-66 47-113t113-47q66 0 113 47t47 113v320q0 66-47 113T680-80q-66 0-113-47ZM200-360h160v-60h-70q-12 0-21-9t-9-21q0-12 9-21t21-9h70v-60h-70q-12 0-21-9t-9-21q0-12 9-21t21-9h70v-60H200v300Zm480-280q-33 0-56.5 23.5T600-560h160q0-33-23.5-56.5T680-640Zm-80 320h160v-160H600v160Zm80 160q33 0 56.5-23.5T760-240H600q0 33 23.5 56.5T680-160Zm0-400Zm0 320Z" /></svg>;
 }
 if (keyName === 'journal') {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></svg>;
 }
 if (keyName === 'more') {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
 }
 return <Star size={size} />;
}
