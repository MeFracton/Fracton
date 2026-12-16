import { accentPreferences } from '../preferences/accent';
import { DESKTOP_V2_MEDIA_QUERY, DESKTOP_V2_ROOT_SELECTOR } from './constants';
import { prepareDesktopOffline } from './offline';

let mounted: { element: HTMLElement; unmount: () => void } | undefined;
let generation = 0;
let entry: Promise<typeof import('./entry')> | undefined;
let installed = false;
const desktopStyles = new Map<string, HTMLElement>();

// Vite injects these styles in development and production loads them with the lazy entry; neither reaches Astro's next document, so keep them across swaps.
function retainDesktopStyles(next: Document) {
 for (const style of document.head.querySelectorAll<HTMLElement>('style[data-vite-dev-id], link[rel="stylesheet"]')) {
  const source = style.getAttribute('data-vite-dev-id') || style.getAttribute('href') || '';
  if (!/\/styles\/desktop-v2\/|(?:^|\/)desktop-v2[.-].*\.css(?:\?|$)/.test(source)) continue;
  desktopStyles.set(source, style.cloneNode(true) as HTMLElement);
 }
 for (const [source, style] of desktopStyles) {
  const existing = Array.from(next.head.querySelectorAll('style[data-vite-dev-id], link[rel="stylesheet"]'))
   .some(node => (node.getAttribute('data-vite-dev-id') || node.getAttribute('href')) === source);
  if (!existing) next.head.append(style.cloneNode(true));
 }
}

/** No React or CSS imports may move above this media-query boundary. */
export function bootstrapDesktopV2() {
 if (installed) return;
 installed = true;
 const media = window.matchMedia(DESKTOP_V2_MEDIA_QUERY);
	const sync = async () => {
		const version = ++generation;
		const root = document.documentElement;
		accentPreferences.apply(root);
		const element = document.querySelector<HTMLElement>(DESKTOP_V2_ROOT_SELECTOR);
		const eligible = media.matches
			&& element
			&& !root.hasAttribute('data-browser-app-inner')
			&& !root.hasAttribute('data-browser-mobile-frame');
  if (!eligible) {
   mounted?.unmount();
   if (mounted) mounted.element.hidden = true;
   mounted = undefined;
   root.removeAttribute('data-desktop-v2');
   root.removeAttribute('data-desktop-v2-pending');
   return;
  }

  // Hide the old shell while the desktop chunk loads; the pending styles in AppLayout prevent a flash.
  root.setAttribute('data-desktop-v2-pending', '');
  prepareDesktopOffline();

  if (mounted?.element === element) {
   element.hidden = false;
   element.removeAttribute('aria-hidden');
   root.setAttribute('data-desktop-v2', '');
   root.removeAttribute('data-desktop-v2-pending');
   window.dispatchEvent(new Event('fracton:desktop-page'));
   return;
  }
  try {
   const { mountDesktopV2 } = await (entry ??= import('./entry').catch(error => { entry = undefined; throw error; }));
   if (version !== generation || !media.matches || !element.isConnected) return;
   // Reattach cached styles after a resize back to desktop; a cached import doesn't load its CSS again.
   retainDesktopStyles(document);
   mounted?.unmount();
   element.hidden = false;
   element.removeAttribute('aria-hidden');
   root.setAttribute('data-desktop-v2', '');
   root.removeAttribute('data-desktop-v2-pending');
   mounted = { element, ...mountDesktopV2(element) };
  } catch (error) {
   if (version !== generation) return;
   element.hidden = true;
   root.removeAttribute('data-desktop-v2');
   root.removeAttribute('data-desktop-v2-pending');
   console.error('[Fracton] Desktop could not start; the existing app remains available.', error);
  }
 };
 media.addEventListener('change', sync);
 window.addEventListener('online', () => {
  if (media.matches && document.querySelector(DESKTOP_V2_ROOT_SELECTOR)) prepareDesktopOffline();
 });
 document.addEventListener('astro:page-load', sync);
 document.addEventListener('astro:before-swap', ((event: Event & { newDocument?: Document }) => {
  ++generation;
  window.dispatchEvent(new Event('fracton:desktop-release'));
  mounted?.unmount();
  mounted = undefined;
  // Keep the desktop styles even when the next page uses the mobile layout.
  retainDesktopStyles(document);
  if (event.newDocument) {
   accentPreferences.apply(event.newDocument.documentElement);
  }
  if (media.matches && event.newDocument?.querySelector(DESKTOP_V2_ROOT_SELECTOR)
   && !event.newDocument.documentElement.hasAttribute('data-browser-app-inner')) {
   retainDesktopStyles(event.newDocument);
   event.newDocument.documentElement.setAttribute('data-desktop-v2-pending', '');
  }
 }) as EventListener);
 void sync();
}
