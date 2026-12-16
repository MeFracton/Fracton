let installation: Promise<void> | undefined;

export function prepareDesktopOffline() {
 if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
 // Packaged desktop builds already ship the complete reference and UI locally.
 if ('__TAURI_INTERNALS__' in window || location.protocol === 'tauri:'
  || /(?:^|\.)tauri\.localhost$/i.test(location.hostname)) return;
 // A browser tab loads what it opens; only the installed app keeps an offline copy.
 if (!window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) return;
 void (installation ??= (async () => {
  const registration = await navigator.serviceWorker.ready;
  const worker = navigator.serviceWorker.controller || registration.active;
  if (!worker) throw new Error('Offline worker unavailable');
  await new Promise<void>((resolve, reject) => {
   const channel = new MessageChannel();
   const timeout = window.setTimeout(() => {
    channel.port1.close();
    reject(new Error('Desktop offline download timed out'));
   }, 120_000);
   channel.port1.onmessage = event => {
    window.clearTimeout(timeout);
    channel.port1.close();
    if (event.data?.ready) resolve();
    else reject(new Error('Desktop offline download incomplete'));
   };
   worker.postMessage({ type: 'FRACTON_INSTALL_DESKTOP' }, [channel.port2]);
  });
 })().catch(error => {
  installation = undefined;
  console.warn('[Fracton] Desktop offline files could not be saved; retrying when connected.', error);
 }));
}
