/**
 * Smooth, eased mouse-wheel scrolling (Lenis) for the public marketing pages:
 * the homepage and the privacy policy. Touch scrolling stays native, it is
 * off for reduced motion, and it is torn down before Astro swaps to another
 * page, so the app's own scroll areas are never affected. It also pauses
 * while a landing page dialog is open so the page behind it doesn't move.
 */
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

const SMOOTH_PAGE_SELECTOR = '.landing-page, .privacy-root';

let lenis: Lenis | null = null;

const teardown = () => {
  lenis?.destroy();
  lenis = null;
};

document.addEventListener('astro:page-load', () => {
  teardown();
  if (!document.querySelector(SMOOTH_PAGE_SELECTOR)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  lenis = new Lenis({ autoRaf: true, anchors: true, allowNestedScroll: true, lerp: 0.1 });
});

document.addEventListener('astro:before-swap', teardown);

new MutationObserver(() => {
  if (!lenis) return;
  if (document.documentElement.matches('[data-donation-dialog-open], [data-showcase-open]')) lenis.stop();
  else lenis.start();
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-donation-dialog-open', 'data-showcase-open'] });
