import { Capacitor } from '@capacitor/core';
import { isShareCancelled } from '../journal/experience-file-share';

export type ShareLinkResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * A link to a page of fracton.me. In the Android and desktop apps the page's own
 * origin isn't a web address, so links there point at the public site.
 */
export const publicSiteUrl = (path: string): string => {
	const inApp = Capacitor.isNativePlatform() || '__TAURI_INTERNALS__' in window || location.protocol === 'tauri:';
	return new URL(path, inApp ? 'https://fracton.me' : location.origin).href;
};

/** Hand a link to the system share sheet; where there isn't one, copy it. */
export async function shareLink(link: { url: string; title: string; text?: string }): Promise<ShareLinkResult> {
	try {
		if (Capacitor.isNativePlatform()) {
			const { Share } = await import('@capacitor/share');
			await Share.share({ title: link.title, text: link.text, url: link.url, dialogTitle: link.title });
			return 'shared';
		}
		// Phones and tablets have a share sheet; on a computer copying is what people expect.
		const touch = window.matchMedia('(pointer: coarse)').matches;
		if (touch && typeof navigator.share === 'function') {
			await navigator.share({ title: link.title, text: link.text, url: link.url });
			return 'shared';
		}
	} catch (error) {
		if (isShareCancelled(error)) return 'cancelled';
	}
	try {
		await navigator.clipboard.writeText(link.url);
		return 'copied';
	} catch {
		return 'failed';
	}
}
