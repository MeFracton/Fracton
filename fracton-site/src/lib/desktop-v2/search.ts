import type { Substance } from './page';

/** True on macOS. Everyone else (mostly Windows) gets Ctrl. */
export const isMacPlatform = () => {
 if (typeof navigator === 'undefined') return false;
 const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
 const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent;
 return /mac/i.test(platform) && !/iphone|ipad|ipod/i.test(nav.userAgent);
};

export const searchShortcutLabel = () => (isMacPlatform() ? '⌘ K' : 'Ctrl K');

const normalise = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();

/**
 * Lower is better. The exact name comes first, then names that start with the
 * query, then names where a later word starts with it (1B-LSD for "lsd"),
 * then anything that merely contains it. Aliases rank just below the title.
 */
const scoreText = (text: string, query: string, offset: number) => {
 const value = normalise(text);
 if (value === query) return offset;
 if (value.startsWith(query)) return offset + 2;
 if (value.split(/[\s\-/(),]+/).some(word => word.startsWith(query))) return offset + 4;
 if (value.includes(query)) return offset + 6;
 return Infinity;
};

export const rankSubstances = (items: Substance[], rawQuery: string, limit: number) => {
 const query = normalise(rawQuery);
 if (!query) return items.slice(0, limit);
 return items
  .map(item => ({
   item,
   score: Math.min(scoreText(item.title, query, 0), ...item.aliases.map(alias => scoreText(alias, query, 1))),
  }))
  .filter(entry => entry.score !== Infinity)
  .sort((a, b) => a.score - b.score || a.item.title.length - b.item.title.length || a.item.title.localeCompare(b.item.title))
  .slice(0, limit)
  .map(entry => entry.item);
};
