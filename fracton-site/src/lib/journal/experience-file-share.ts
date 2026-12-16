import { Capacitor } from '@capacitor/core';

export interface PreparedFileShare {
	files: File[];
	isNative: boolean;
	share: (() => Promise<'shared' | 'cancelled'>) | null;
	dispose: () => void;
}

type WebShareNavigator = Pick<Navigator, 'share' | 'canShare'>;

export function webShareData(files: File[], title: string, markdown: string | undefined, nav: Partial<WebShareNavigator>): ShareData | null {
	if (typeof nav.share !== 'function') return null;
	try {
		if (typeof nav.canShare === 'function' && nav.canShare({ files })) return { files, title };
		// Some mobile browsers reject .md files; share the text instead.
		if (markdown && (!nav.canShare || nav.canShare({ text: markdown }))) return { title, text: markdown };
	} catch { /* Unsupported file types use the download links. */ }
	return null;
}

export const isShareCancelled = (error: unknown): boolean => {
	const value = error as { name?: string; message?: string } | null;
	return value?.name === 'AbortError' || /^share cancel(?:ed|led)$/i.test(value?.message || '');
};

const shareResult = async (operation: Promise<unknown>): Promise<'shared' | 'cancelled'> => {
	try { await operation; return 'shared'; }
	catch (error) { if (isShareCancelled(error)) return 'cancelled'; throw error; }
};

// Base64 in slices, so a large image or PDF never crosses the native bridge as one huge string.
const CHUNK_BYTES = 3 * 256 * 1024;
const base64Chunks = async function* (file: File) {
	const bytes = new Uint8Array(await file.arrayBuffer());
	let start = 0;
	do {
		const slice = bytes.subarray(start, start + CHUNK_BYTES);
		let binary = '';
		for (let offset = 0; offset < slice.length; offset += 8192) binary += String.fromCharCode(...slice.subarray(offset, offset + 8192));
		yield btoa(binary);
		start += CHUNK_BYTES;
	} while (start < bytes.length);
};

// Android reads the type from the extension and breaks on characters like # in file URIs.
const nativeName = (name: string) => {
	const dot = name.lastIndexOf('.');
	const base = (dot > 0 ? name.slice(0, dot) : name).normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
	return `${base || 'fracton-experience'}${dot > 0 ? name.slice(dot).toLowerCase() : ''}`;
};

export async function prepareFileShare(files: File[], title: string, markdown?: string, signal?: AbortSignal): Promise<PreparedFileShare> {
	signal?.throwIfAborted();
	if (!Capacitor.isNativePlatform()) {
		const data = webShareData(files, title, markdown, navigator);
		return {
			files, isNative: false, dispose: () => {},
			// Nothing async before navigator.share, or the click activation expires.
			share: data ? () => shareResult(navigator.share(data)) : null,
		};
	}
	const [{ Share }, { Filesystem, Directory }] = await Promise.all([import('@capacitor/share'), import('@capacitor/filesystem')]);
	signal?.throwIfAborted();
	// Android has no type for .md, so only a few apps would accept the file. Share Markdown as text.
	if (markdown) {
		return {
			files, isNative: true, dispose: () => {},
			share: () => shareResult(Share.share({ title, text: markdown, dialogTitle: 'Share experience' })),
		};
	}
	const root = 'experience-exports';
	const path = `${root}/${Date.now()}-${crypto.randomUUID()}`;
	const remove = () => Filesystem.rmdir({ path, directory: Directory.Cache, recursive: true }).catch(() => {});
	// Keep shared cache files long enough for the receiving app; old export folders are removed next time.
	try {
		const cached = await Filesystem.readdir({ path: root, directory: Directory.Cache });
		for (const item of cached.files) {
			if (item.type === 'directory' && /^\d+-[a-f0-9-]+$/.test(item.name) && Number(item.name.split('-')[0]) < Date.now() - 86400000) {
				await Filesystem.rmdir({ path: `${root}/${item.name}`, directory: Directory.Cache, recursive: true }).catch(() => {});
			}
		}
	} catch { /* The cache directory does not exist on the first export. */ }
	try {
		const uris: string[] = [];
		for (const file of files) {
			const filePath = `${path}/${nativeName(file.name)}`;
			let uri = '';
			for await (const data of base64Chunks(file)) {
				signal?.throwIfAborted();
				if (!uri) uri = (await Filesystem.writeFile({ path: filePath, directory: Directory.Cache, data, recursive: true })).uri;
				else await Filesystem.appendFile({ path: filePath, directory: Directory.Cache, data });
			}
			uris.push(uri);
		}
		signal?.throwIfAborted();
		let shared = false;
		return {
			files, isNative: true,
			share: () => {
				shared = true;
				return shareResult(Share.share({ title, files: uris, dialogTitle: 'Share experience' }));
			},
			dispose: () => { if (!shared) void remove(); },
		};
	} catch (error) { await remove(); throw error; }
}
