/**
 * The share image: the experience page as the app shows it (Overview, then
 * Notes), painted onto a canvas by hand. Each box and line of text is drawn at
 * the place the browser laid it out, with its own colours and fonts.
 *
 * This replaces rasterising the page through an SVG <foreignObject>, which
 * came out black in Android's WebView.
 */
type Box = { x: number; y: number; w: number; h: number };
type Paint = (ctx: CanvasRenderingContext2D) => void;

const MAX_TILE_PIXELS = 12_000_000;
const MAX_TILE_SIDE = 8000;

const transparent = (color: string) => !color || color === 'transparent' || /^rgba\(.*,\s*0\)$/.test(color) || /\/\s*0\)$/.test(color);
const px = (value: string) => parseFloat(value) || 0;

function pageBackground(element: HTMLElement): string {
	for (let current: HTMLElement | null = element; current; current = current.parentElement) {
		const background = getComputedStyle(current).backgroundColor;
		if (!transparent(background)) return background;
	}
	return getComputedStyle(document.documentElement).getPropertyValue('--fracton-bg').trim() || '#11161c';
}

function roundedPath(ctx: CanvasRenderingContext2D, box: Box, radii: number[]) {
	ctx.beginPath();
	if (radii.some((radius) => radius > 0) && typeof ctx.roundRect === 'function') ctx.roundRect(box.x, box.y, box.w, box.h, radii);
	else ctx.rect(box.x, box.y, box.w, box.h);
}

function radiiOf(style: CSSStyleDeclaration, box: Box): number[] {
	const limit = Math.max(0, Math.min(box.w, box.h) / 2);
	return [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius]
		.map((value) => Math.min(limit, value.endsWith('%') ? px(value) / 100 * Math.min(box.w, box.h) : px(value)));
}

/** Turn ::before/::after boxes (the timeline's line and dots) into real elements, which can be measured. */
function materialisePseudoElements(root: HTMLElement) {
	const made: [HTMLElement, HTMLElement, 'before' | 'after'][] = [];
	root.querySelectorAll<HTMLElement>('*').forEach((element) => {
		(['before', 'after'] as const).forEach((which) => {
			const style = getComputedStyle(element, `::${which}`);
			if (!style.content || style.content === 'none' || style.content === 'normal' || style.display === 'none') return;
			const span = document.createElement('span');
			for (let index = 0; index < style.length; index += 1) {
				const property = style[index];
				span.style.setProperty(property, style.getPropertyValue(property));
			}
			span.textContent = style.content.match(/^["'](.*)["']$/)?.[1] || '';
			made.push([element, span, which]);
		});
	});
	made.forEach(([element, span, which]) => {
		element.classList.add(`__share-no-${which}`);
		if (which === 'before') element.prepend(span);
		else element.append(span);
	});
}

function svgImage(svg: SVGSVGElement, box: Box, color: string): Promise<HTMLImageElement | null> {
	const copy = svg.cloneNode(true) as SVGSVGElement;
	copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
	copy.setAttribute('width', String(box.w));
	copy.setAttribute('height', String(box.h));
	copy.setAttribute('color', color);
	const markup = new XMLSerializer().serializeToString(copy).replace(/currentColor/g, color);
	return new Promise((resolve) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => resolve(null);
		image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
	});
}

/** Walk the laid-out copy once, recording paint steps in page order. */
async function recordPaint(root: HTMLElement, originals: Map<HTMLCanvasElement, HTMLCanvasElement>): Promise<Paint[]> {
	const origin = root.getBoundingClientRect();
	const steps: Paint[] = [];
	const boxOf = (rect: DOMRect): Box => ({ x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height });
	const measure = document.createElement('canvas').getContext('2d')!;

	const text = (node: Text, style: CSSStyleDeclaration, alpha: number) => {
		const raw = node.data;
		if (!raw.trim()) return;
		const transform = style.textTransform;
		const shown = transform === 'uppercase' ? raw.toUpperCase() : transform === 'lowercase' ? raw.toLowerCase()
			: transform === 'capitalize' ? raw.replace(/(^|\s)(\S)/g, (_, space: string, first: string) => space + first.toUpperCase()) : raw;
		const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
		const color = style.color;
		const spacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
		measure.font = font;
		const metrics = measure.measureText('Hg');
		const ascent = metrics.fontBoundingBoxAscent || px(style.fontSize) * 0.8;
		const descent = metrics.fontBoundingBoxDescent || px(style.fontSize) * 0.2;
		const range = document.createRange();
		// Group words by the line the browser put them on.
		const lines: { start: number; end: number; rect: DOMRect }[] = [];
		for (const match of raw.matchAll(/\S+/g)) {
			const start = match.index ?? 0;
			const end = start + match[0].length;
			range.setStart(node, start);
			range.setEnd(node, end);
			const rects = range.getClientRects();
			if (!rects.length) continue;
			const line = lines[lines.length - 1];
			if (line && rects.length === 1 && Math.abs(line.rect.top - rects[0].top) < 2) line.end = end;
			else lines.push({ start, end, rect: rects[0] });
		}
		range.detach();
		lines.forEach((line) => {
			const slice = shown.slice(line.start, line.end);
			const value = style.whiteSpace.startsWith('pre') ? slice : slice.replace(/\s+/g, ' ');
			const box = boxOf(line.rect);
			const baseline = box.y + (box.h - (ascent + descent)) / 2 + ascent;
			steps.push((ctx) => {
				ctx.globalAlpha = alpha;
				ctx.font = font;
				ctx.fillStyle = color;
				(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = spacing;
				ctx.textBaseline = 'alphabetic';
				ctx.fillText(value, box.x, baseline);
			});
		});
	};

	const visit = async (element: Element, alpha: number) => {
		const style = getComputedStyle(element);
		if (style.display === 'none') return;
		const opacity = alpha * (style.opacity === '' ? 1 : parseFloat(style.opacity));
		if (!(opacity > 0.01)) return;
		const visible = style.visibility !== 'hidden';
		const box = boxOf(element.getBoundingClientRect());
		const radii = radiiOf(style, box);

		if (visible && box.w > 0 && box.h > 0) {
			const background = style.backgroundColor;
			if (!transparent(background)) {
				steps.push((ctx) => { ctx.globalAlpha = opacity; ctx.fillStyle = background; roundedPath(ctx, box, radii); ctx.fill(); });
			}
			const sides = (['top', 'right', 'bottom', 'left'] as const).map((side) => {
				const width = px(style.getPropertyValue(`border-${side}-width`));
				const color = style.getPropertyValue(`border-${side}-color`);
				const line = style.getPropertyValue(`border-${side}-style`);
				return { side, width, color, shown: width > 0 && line !== 'none' && line !== 'hidden' && !transparent(color) };
			});
			const uniform = sides.every((side) => side.shown && side.width === sides[0].width && side.color === sides[0].color);
			if (uniform) {
				const { width, color } = sides[0];
				const inset = { x: box.x + width / 2, y: box.y + width / 2, w: box.w - width, h: box.h - width };
				const insetRadii = radii.map((radius) => Math.max(0, radius - width / 2));
				steps.push((ctx) => { ctx.globalAlpha = opacity; ctx.strokeStyle = color; ctx.lineWidth = width; roundedPath(ctx, inset, insetRadii); ctx.stroke(); });
			} else {
				sides.filter((side) => side.shown).forEach(({ side, width, color }) => {
					const area = side === 'top' ? { x: box.x, y: box.y, w: box.w, h: width }
						: side === 'bottom' ? { x: box.x, y: box.y + box.h - width, w: box.w, h: width }
							: side === 'left' ? { x: box.x, y: box.y, w: width, h: box.h }
								: { x: box.x + box.w - width, y: box.y, w: width, h: box.h };
					steps.push((ctx) => { ctx.globalAlpha = opacity; ctx.fillStyle = color; ctx.fillRect(area.x, area.y, area.w, area.h); });
				});
			}
		}

		if (element instanceof HTMLCanvasElement) {
			const source = originals.get(element);
			if (visible && source && source.width && source.height) steps.push((ctx) => { ctx.globalAlpha = opacity; ctx.drawImage(source, box.x, box.y, box.w, box.h); });
			return;
		}
		if (element instanceof SVGSVGElement) {
			const image = visible && box.w > 0 && box.h > 0 ? await svgImage(element, box, style.color) : null;
			if (image) steps.push((ctx) => { ctx.globalAlpha = opacity; ctx.drawImage(image, box.x, box.y, box.w, box.h); });
			return;
		}
		if (element instanceof HTMLImageElement) {
			if (visible && element.complete && element.naturalWidth) steps.push((ctx) => { ctx.globalAlpha = opacity; ctx.drawImage(element, box.x, box.y, box.w, box.h); });
			return;
		}

		const clips = style.overflowX !== 'visible' && style.overflowY !== 'visible' && box.w > 0 && box.h > 0;
		if (clips) steps.push((ctx) => { ctx.save(); roundedPath(ctx, box, radii); ctx.clip(); });
		for (const child of element.childNodes) {
			if (child.nodeType === Node.TEXT_NODE) { if (visible) text(child as Text, style, opacity); }
			else if (child instanceof Element) await visit(child, opacity);
		}
		if (clips) steps.push((ctx) => ctx.restore());
	};

	await visit(root, 1);
	return steps;
}

/** Paint the experience page (Overview, then Notes) as one or more PNG images. */
export async function renderExperienceImages(page: HTMLElement, signal: AbortSignal): Promise<Blob[]> {
	await document.fonts?.ready;
	signal.throwIfAborted();
	if (!page.isConnected || page.hidden) throw new Error('The experience page is no longer available.');
	// Phone width, also when sharing from a desktop window.
	const width = Math.min(480, Math.ceil(page.getBoundingClientRect().width) || 400);
	const background = pageBackground(page);

	const clone = page.cloneNode(true) as HTMLElement;
	const host = document.createElement('div');
	host.setAttribute('aria-hidden', 'true');
	host.inert = true;
	Object.assign(host.style, {
		position: 'fixed', left: '-100000px', top: '0', width: `${width}px`,
		margin: '0', padding: '0', overflow: 'visible', pointerEvents: 'none', backgroundColor: background,
	});
	clone.hidden = false;
	Object.assign(clone.style, { width: `${width}px`, maxWidth: 'none', height: 'auto', minHeight: '0', margin: '0', position: 'relative', transform: 'none' });

	// The graph's pixels live in the original canvases; cloned ones are blank.
	const originals = new Map<HTMLCanvasElement, HTMLCanvasElement>();
	const sourceCanvases = page.querySelectorAll('canvas');
	clone.querySelectorAll('canvas').forEach((canvas, index) => { if (sourceCanvases[index]) originals.set(canvas, sourceCanvases[index]); });

	// Left out of the image: the header's buttons, the tab bar, help and the Combinations tab.
	clone.querySelectorAll('.exp-back-btn, .exp-header__actions, .journal-tabs, .dosing-info-trigger, .dosing-info-dialog, [data-exp-panel="combinations"]')
		.forEach((element) => element.remove());
	// Icon buttons (show, edit, delete) keep their space, so rows wrap as in the app.
	clone.querySelectorAll<HTMLElement>('button').forEach((button) => {
		if (button.querySelector('svg') && !button.textContent?.trim()) button.style.visibility = 'hidden';
	});
	clone.querySelectorAll<HTMLElement>('[data-exp-panel]').forEach((panel) => {
		panel.removeAttribute('aria-hidden');
		panel.inert = false;
		Object.assign(panel.style, {
			position: 'relative', inset: 'auto', transform: 'none', translate: 'none', height: 'auto', minHeight: '0',
			paddingBottom: '0', display: 'block', visibility: 'visible', opacity: '1', width: '100%',
		});
	});
	const notes = clone.querySelector<HTMLElement>('[data-exp-panel="notes"]');
	if (notes?.textContent?.trim()) {
		const label = document.createElement('p');
		label.className = 'dosely-section-label';
		label.textContent = 'Notes';
		label.style.marginTop = '1.5rem';
		(notes.querySelector('[data-exp-notes]') ?? notes).prepend(label);
	} else notes?.remove();
	const viewport = clone.querySelector<HTMLElement>('[data-exp-viewport]');
	if (viewport) Object.assign(viewport.style, { display: 'block', height: 'auto', maxHeight: 'none', overflow: 'visible', transform: 'none' });
	clone.querySelectorAll<HTMLElement>('[data-exp-header], [data-exp-shell]').forEach((element) => {
		Object.assign(element.style, { position: 'relative', top: 'auto', transform: 'none' });
	});
	clone.querySelectorAll<HTMLElement>('*').forEach((element) => {
		element.style.setProperty('content-visibility', 'visible');
		element.style.setProperty('contain-intrinsic-size', 'none');
		element.style.setProperty('animation', 'none', 'important');
		element.style.setProperty('transition', 'none', 'important');
	});
	const footer = document.createElement('p');
	footer.textContent = 'Shared from Fracton · fracton.me';
	Object.assign(footer.style, { margin: '0', padding: '1.25rem 1rem 1.5rem', fontSize: '0.75rem', fontWeight: '600', color: 'var(--fracton-text-muted)' });
	clone.append(footer);

	const hidePseudo = document.createElement('style');
	hidePseudo.textContent = '.__share-no-before::before, .__share-no-after::after { content: none !important; display: none !important; }';
	host.append(hidePseudo, clone);
	page.parentElement!.append(host);
	try {
		materialisePseudoElements(clone);
		const steps = await recordPaint(clone, originals);
		signal.throwIfAborted();
		const height = Math.ceil(clone.getBoundingClientRect().height);
		const ratio = Math.min(3, 1200 / width);
		const maxTile = Math.floor(Math.min(MAX_TILE_SIDE / ratio, MAX_TILE_PIXELS / (width * ratio * ratio)));
		// Split long pages between rows, never through one.
		const top = clone.getBoundingClientRect().top;
		const breaks = [...clone.querySelectorAll('.exp-checkin, .exp-graph, [data-exp-entries] > *, [data-exp-notes] > *')]
			.map((element) => Math.ceil(element.getBoundingClientRect().bottom - top)).sort((a, b) => a - b);
		const images: Blob[] = [];
		for (let offset = 0; offset < height;) {
			signal.throwIfAborted();
			let end = Math.min(height, offset + maxTile);
			if (end < height) {
				const boundary = breaks.filter((point) => point > offset + maxTile * 0.5 && point <= end).pop();
				if (boundary) end = boundary;
			}
			const canvas = document.createElement('canvas');
			canvas.width = Math.round(width * ratio);
			canvas.height = Math.round((end - offset) * ratio);
			const ctx = canvas.getContext('2d');
			if (!ctx) throw new Error('Could not draw the image.');
			ctx.fillStyle = background;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.setTransform(ratio, 0, 0, ratio, 0, -offset * ratio);
			// Steps set their own colours; clip steps save and restore around their children.
			steps.forEach((step) => step(ctx));
			images.push(await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not draw the image.')), 'image/png')));
			canvas.width = canvas.height = 0;
			offset = end;
		}
		return images;
	} finally {
		host.remove();
	}
}
