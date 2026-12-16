export interface PageImage {
	blob: Blob;
	width: number;
	height: number;
}

const pngBlob = (canvas: HTMLCanvasElement): Promise<Blob> => new Promise((resolve, reject) => {
	canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not capture the page.')), 'image/png');
});

function pageBackground(element: HTMLElement): string {
	for (let current: HTMLElement | null = element; current; current = current.parentElement) {
		const background = getComputedStyle(current).backgroundColor;
		if (background && background !== 'transparent' && background !== 'rgba(0, 0, 0, 0)') return background;
	}
	return getComputedStyle(document.documentElement).getPropertyValue('--fracton-bg').trim() || '#ffffff';
}

/** Capture the real page DOM, using the current theme and active tab. */
export async function captureExperiencePage(source: HTMLElement, format: 'image' | 'pdf', signal: AbortSignal): Promise<PageImage[]> {
	const { toCanvas, getFontEmbedCSS } = await import('html-to-image');
	await document.fonts.ready;
	signal.throwIfAborted();
	if (!source.isConnected || source.hidden) throw new Error('The experience page is no longer available.');
	const width = Math.ceil(source.getBoundingClientRect().width);
	if (!width) throw new Error('The experience page is not visible.');
	const background = pageBackground(source);
	const clone = source.cloneNode(true) as HTMLElement;
	const host = document.createElement('div');
	host.setAttribute('aria-hidden', 'true');
	host.inert = true;
	Object.assign(host.style, {
		position: 'fixed', left: '-100000px', top: '0', width: `${width}px`,
		maxWidth: 'none', margin: '0', padding: '0', overflow: 'hidden',
		pointerEvents: 'none', backgroundColor: background,
	});
	Object.assign(clone.style, { width: `${width}px`, maxWidth: 'none', height: 'auto', minHeight: '0', margin: '0', position: 'relative', transform: 'none' });
	// cloneNode doesn't copy canvas pixels; copy the chart pixels before rasterising.
	const originalCanvases = source.querySelectorAll('canvas');
	clone.querySelectorAll('canvas').forEach((canvas, index) => {
		const original = originalCanvases[index];
		if (!original) return;
		canvas.width = original.width;
		canvas.height = original.height;
		canvas.getContext('2d')?.drawImage(original, 0, 0);
	});
	const activeTab = source.querySelector<HTMLElement>('[data-exp-shell]')?.dataset.activeTab || 'overview';
	clone.querySelectorAll<HTMLElement>('[data-exp-panel]').forEach((panel) => {
		if (panel.dataset.expPanel !== activeTab) { panel.remove(); return; }
		Object.assign(panel.style, { position: 'relative', top: 'auto', left: 'auto', transform: 'none', height: 'auto', paddingBottom: '0' });
	});
	const viewport = clone.querySelector<HTMLElement>('[data-exp-viewport]');
	if (viewport) Object.assign(viewport.style, { height: 'auto', maxHeight: 'none', overflow: 'visible' });
	clone.querySelectorAll<HTMLElement>('[data-exp-header], .journal-tabs').forEach((element) => {
		Object.assign(element.style, { position: 'relative', top: 'auto' });
	});
	clone.querySelectorAll<HTMLElement>('*').forEach((element) => {
		// Lay out off-screen content fully (the live page uses placeholders).
		element.style.setProperty('content-visibility', 'visible');
		element.style.setProperty('contain-intrinsic-size', 'none');
		element.style.setProperty('animation', 'none', 'important');
		element.style.setProperty('transition', 'none', 'important');
	});
	host.append(clone);
	source.parentElement!.append(host);
	try {
		const height = Math.ceil(clone.getBoundingClientRect().height);
		const pixelRatio = Math.min(2, 4096 / width);
		// Limit each canvas on mobile. Images are one long screenshot; PDF pages are slices of it.
		const maxTileHeight = format === 'pdf' ? Math.floor(width * 297 / 210)
			: Math.floor(Math.min(8192 / pixelRatio, 12000000 / (width * pixelRatio * pixelRatio)));
		const top = clone.getBoundingClientRect().top;
		const breaks = [...clone.querySelectorAll('.exp-entry-card, .exp-checkin, .exp-summary-card, .exp-graph')]
			.map((element) => Math.ceil(element.getBoundingClientRect().bottom - top)).sort((a, b) => a - b);
		const fontEmbedCSS = await getFontEmbedCSS(clone);
		const images: PageImage[] = [];
		for (let offset = 0; offset < height;) {
			signal.throwIfAborted();
			let end = Math.min(height, offset + maxTileHeight);
			if (end < height) {
				const boundary = breaks.filter((point) => point > offset + maxTileHeight * .5 && point <= end).pop();
				if (boundary) end = boundary;
			}
			const tileHeight = end - offset;
			host.style.height = `${tileHeight}px`;
			clone.style.transform = `translateY(-${offset}px)`;
			const canvas = await toCanvas(host, {
				width, height: tileHeight, pixelRatio, backgroundColor: background, fontEmbedCSS,
				style: { position: 'relative', left: '0', top: '0', margin: '0' },
			});
			try {
				signal.throwIfAborted();
				images.push({ blob: await pngBlob(canvas), width: canvas.width, height: canvas.height });
			} finally { canvas.width = canvas.height = 0; }
			offset = end;
		}
		return images;
	} finally {
		clone.querySelectorAll('canvas').forEach((canvas) => { canvas.width = canvas.height = 0; });
		host.remove();
	}
}

export async function pageImagesToPdf(images: PageImage[], title: string, signal: AbortSignal): Promise<Blob> {
	const { jsPDF } = await import('jspdf');
	const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
	pdf.setProperties({ title, creator: 'Fracton' });
	for (let index = 0; index < images.length; index += 1) {
		signal.throwIfAborted();
		const image = images[index];
		const width = pdf.internal.pageSize.getWidth();
		const height = width * image.height / image.width;
		// Fit each slice to the page, without extra backgrounds or margins.
		if (index) pdf.addPage([width, height], height >= width ? 'portrait' : 'landscape');
		else {
			// jsPDF has these at runtime but leaves them out of its types.
			const pageSize = pdf.internal.pageSize as unknown as { setWidth(value: number): void; setHeight(value: number): void };
			pageSize.setWidth(width);
			pageSize.setHeight(height);
		}
		pdf.addImage(new Uint8Array(await image.blob.arrayBuffer()), 'PNG', 0, 0, width, height, undefined, 'FAST');
	}
	return pdf.output('blob');
}
