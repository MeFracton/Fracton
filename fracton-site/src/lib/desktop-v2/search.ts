import type { Substance } from './page';
import { rankSubstanceSearchItems } from '../search/dosing-search';

/** True on macOS. Everyone else (mostly Windows) gets Ctrl. */
export const isMacPlatform = () => {
 if (typeof navigator === 'undefined') return false;
 const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
 const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent;
 return /mac/i.test(platform) && !/iphone|ipad|ipod/i.test(nav.userAgent);
};

export const searchShortcutLabel = () => (isMacPlatform() ? '⌘ K' : 'Ctrl K');

/**
 * Ctrl K uses the same ranking as the library search, so "2mmc" finds 2-MMC and
 * "alpha pvp" finds α-PVP. Equal scores put the shorter name first.
 */
export const rankSubstances = (items: Substance[], rawQuery: string, limit: number) => {
 if (!rawQuery.trim()) return items.slice(0, limit);
 return rankSubstanceSearchItems(items, rawQuery)
  .sort((a, b) => b.score - a.score || a.item.title.length - b.item.title.length || a.item.title.localeCompare(b.item.title))
  .slice(0, limit)
  .map(entry => entry.item);
};
