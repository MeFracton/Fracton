export type DesktopPage = { title: string; path: string; search: string; key: number };

function normalizeDesktopPath(path: string) {
 const clean = path.split(/[?#]/, 1)[0]?.replace(/\/+$/, '') || '/';
 return clean.startsWith('/') ? clean : `/${clean}`;
}

export function readDesktopPage(): DesktopPage {
 const marker = document.querySelector<HTMLElement>('[data-desktop-v2-page]');
 const path = normalizeDesktopPath(marker?.dataset.pathname || location.pathname);
 return { title: marker?.dataset.title || 'Fracton', path, search: location.search, key: performance.now() };
}

export type Substance = { title: string; href: string; description: string; aliases: string[]; class: string; tags: string[]; pwSlug?: string; tripSitSlug?: string };
let catalog: Promise<Substance[]> | undefined;
export function loadCatalog() {
 return catalog ??= fetch('/substance-search.json').then(response => {
  if (!response.ok) throw new Error('The substance library could not be loaded.');
  return response.json() as Promise<Substance[]>;
 }).catch(error => { catalog = undefined; throw error; });
}

export const classesOf = (substance: Substance) => Array.from(new Set(
 substance.class.split(' / ').map(value => value.trim()).filter(Boolean),
));
export const categoryOf = (substance: Substance) => classesOf(substance)[0] || 'Other';
export const colorOf = (category: string) => ({ Psychedelic: 'purple', Stimulant: 'amber', Depressant: 'blue', Dissociative: 'teal', Cannabinoid: 'green', Entactogen: 'pink', Opioid: 'rose' }[category] || 'gray');

export function clickNative(selector: string) {
 document.querySelector<HTMLElement>(selector)?.click();
}
