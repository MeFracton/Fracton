import { Capacitor } from '@capacitor/core';
import { isShareCancelled } from '../journal/experience-file-share';

/**
 * Saves a generated file. Browsers download it; the Android/iOS app has no
 * download manager in its WebView, so the file is written to the app cache
 * and handed to the system share sheet (Files, Drive, a synced folder...).
 */
export type SaveFileResult = 'downloaded' | 'shared' | 'cancelled';

const toBase64 = async (blob: Blob): Promise<string> => {
	const bytes = new Uint8Array(await blob.arrayBuffer());
	let binary = '';
	for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
	return btoa(binary);
};

export async function saveFile(blob: Blob, fileName: string, dialogTitle = 'Save file'): Promise<SaveFileResult> {
	if (!Capacitor.isNativePlatform()) {
		const url = URL.createObjectURL(blob);
		const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
		link.style.display = 'none';
		document.body.appendChild(link);
		link.click();
		link.remove();
		window.setTimeout(() => URL.revokeObjectURL(url), 2000);
		return 'downloaded';
	}
	const [{ Share }, { Filesystem, Directory }] = await Promise.all([import('@capacitor/share'), import('@capacitor/filesystem')]);
	const path = `file-exports/${fileName}`;
	const saved = await Filesystem.writeFile({ path, directory: Directory.Cache, data: await toBase64(blob), recursive: true });
	try {
		await Share.share({ title: fileName, files: [saved.uri], dialogTitle });
		return 'shared';
	} catch (error) {
		if (isShareCancelled(error)) return 'cancelled';
		throw error;
	}
}
