import { openAppSheet, type AppSheet } from './app-sheet';
import { escapeHtml } from './html';
import { getHomeCountry, getLastCountry, setLastCountry, HOME_COUNTRY_EVENT, HOME_COUNTRY_KEY } from '../preferences/home-country';

/**
 * The zoomable Legality map. Drag to move, pinch / wheel / buttons to zoom, tap a coloured country.
 * Phone: opens on your country (else the last one you checked, else the whole world); a tap opens a
 * bottom sheet. Wide layouts (desktop): opens on the whole world; details show in the side panel.
 * Shapes come from /maps/world.json (scripts/build-legality-map.mjs), loaded when the map comes into view.
 */
type LegalCountry = { n: string; k: string; label: string; tone: string; color: string; status: string; notes: string; law: string };
type MapCountry = { n: string; c: string; d: string; b: [number, number, number, number] };
type MapData = { w: number; h: number; countries: MapCountry[] };
type View = { z: number; cx: number; cy: number };

// dose.wiki names that Natural Earth spells differently.
const ALIASES: Record<string, string> = { 'Slovak Republic': 'Slovakia', 'Russian Federation': 'Russia', Czechia: 'Czech Republic' };
const MAX_ZOOM = 40;
let mapDataPromise: Promise<MapData> | null = null;
const loadMapData = () => {
	mapDataPromise ||= fetch('/maps/world.json').then((response) => {
		if (!response.ok) throw new Error(`map ${response.status}`);
		return response.json() as Promise<MapData>;
	}).catch((error) => { mapDataPromise = null; throw error; });
	return mapDataPromise;
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const reduceMotion = () => document.documentElement.hasAttribute('data-reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sameWords = (a: string, b: string) => a.toLowerCase().replace(/[^a-z]/g, '') === b.toLowerCase().replace(/[^a-z]/g, '');

export function detailHtml(country: LegalCountry, sourceUrl: string): string {
	const status = country.status && !sameWords(country.status, country.label) ? `<span class="legality-detail__status-text">${escapeHtml(country.status)}</span>` : '';
	return `<div class="legality-detail">
		<div class="legality-detail__status"><span class="dosely-disclosure-row__badge dosely-disclosure-row__badge--${escapeHtml(country.tone)}">${escapeHtml(country.label)}</span>${status}</div>
		${country.notes ? `<p class="legality-detail__notes">${escapeHtml(country.notes)}</p>` : ''}
		${country.law ? `<div class="legality-detail__law"><span class="dosely-section-label">Law</span><p>${escapeHtml(country.law)}</p></div>` : ''}
		<a class="dosing-legality-more" href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">Laws and sources on dose.wiki <span aria-hidden="true">↗</span></a>
	</div>`;
}

export function bindLegalityMap(root: HTMLElement, signal: AbortSignal): void {
	if (root.dataset.bound === 'true') return;
	root.dataset.bound = 'true';
	const frame = root.querySelector<HTMLElement>('[data-legality-frame]');
	const svg = root.querySelector<SVGSVGElement>('[data-legality-svg]');
	const side = root.querySelector<HTMLElement>('[data-legality-side]');
	const search = root.closest('.dosing-legality')?.querySelector<HTMLInputElement>('[data-dosing-legality-search]') || null;
	if (!frame || !svg) return;
	const sourceUrl = root.dataset.legalitySource || 'https://dose.wiki';
	const legal: LegalCountry[] = JSON.parse(root.querySelector('[data-legality-data]')?.textContent || '[]');
	const legalByName = new Map(legal.map((country) => [ALIASES[country.n] || country.n, country]));

	let map: MapData | null = null;
	let byCode = new Map<string, MapCountry>();
	let view: View = { z: 1, cx: 500, cy: 250 };
	let selected = '';
	let sheet: AppSheet | null = null;
	let dots: SVGCircleElement[] = [];
	let raf = 0;
	let animation = 0;

	const isWide = () => Boolean(side && side.offsetParent !== null);
	const size = () => ({ w: frame.clientWidth || 1, h: frame.clientHeight || 1 });
	const viewSize = (z: number) => {
		const { w, h } = size();
		const vw = map!.w / z;
		return { vw, vh: (vw * h) / w };
	};
	const draw = () => {
		raf = 0;
		if (!map) return;
		const { vw, vh } = viewSize(view.z);
		svg.setAttribute('viewBox', `${(view.cx - vw / 2).toFixed(2)} ${(view.cy - vh / 2).toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`);
		const r = ((6 * vw) / size().w).toFixed(2);
		for (const dot of dots) dot.setAttribute('r', r);
	};
	const schedule = () => { if (!raf) raf = requestAnimationFrame(draw); };
	const setView = (next: View) => {
		if (!map) return;
		const z = clamp(next.z, 1, MAX_ZOOM);
		view = { z, cx: clamp(next.cx, 0, map.w), cy: clamp(next.cy, 0, map.h) };
		schedule();
	};
	const flyTo = (target: View) => {
		cancelAnimationFrame(animation);
		if (reduceMotion()) { setView(target); return; }
		const from = { ...view };
		const start = performance.now();
		const step = (now: number) => {
			const t = Math.min(1, (now - start) / 420);
			const e = 1 - Math.pow(1 - t, 3);
			// Zoom moves on a log scale so it feels even.
			const z = Math.exp(Math.log(from.z) + (Math.log(target.z) - Math.log(from.z)) * e);
			setView({ z, cx: from.cx + (target.cx - from.cx) * e, cy: from.cy + (target.cy - from.cy) * e });
			if (t < 1) animation = requestAnimationFrame(step);
		};
		animation = requestAnimationFrame(step);
	};
	const worldView = (): View => ({ z: 1, cx: map!.w / 2, cy: map!.h / 2 });
	/** Close enough to see the country, far enough to keep its neighbours; `visible` is the part of the frame not under a sheet. */
	// `keepZoom`: a tap keeps your zoom when the country fits, and zooms out only as far as it takes to show it all.
	const frameView = (code: string, visible?: { top: number; bottom: number }, keepZoom = false): View | null => {
		const country = byCode.get(code);
		if (!country || !map) return null;
		const { w, h } = size();
		const top = visible?.top ?? 0;
		const bottom = visible?.bottom ?? h;
		const visH = Math.max(80, bottom - top);
		const [x0, y0, x1, y1] = country.b;
		const bw = Math.max(x1 - x0, ((y1 - y0) * w) / visH);
		let vw = clamp(bw * 4, 110, map.w * 0.6);
		if (keepZoom) {
			const current = map.w / view.z;
			if (current < vw) vw = Math.min(vw, Math.max(current, bw * 1.25));
		}
		const scale = vw / w;
		const z = map.w / vw;
		// Put the country in the middle of the visible part.
		const offset = ((top + bottom) / 2 - h / 2) * scale;
		return { z, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 - offset };
	};

	const paint = () => {
		const home = getHomeCountry();
		const homeCode = home.source !== 'none' ? home.country?.c || '' : '';
		svg.querySelectorAll<SVGElement>('[data-code]').forEach((shape) => {
			shape.classList.toggle('is-selected', shape.dataset.code === selected);
			shape.classList.toggle('is-home', shape.dataset.code === homeCode && shape.dataset.code !== selected);
		});
		// Keep the picked country on top so its outline is not hidden by neighbours.
		const picked = svg.querySelector(`[data-code="${selected}"]:not(circle)`);
		if (picked) picked.parentNode?.appendChild(picked);
		dots.forEach((dot) => dot.parentNode?.appendChild(dot));
	};

	const showSide = (country: LegalCountry | null, code: string) => {
		if (!side) return;
		side.innerHTML = country
			? `<div class="legality-side__head">${code ? `<span class="legality-code">${escapeHtml(code)}</span>` : ''}<h3 class="legality-side__title">${escapeHtml(country.n)}</h3></div>${detailHtml(country, sourceUrl)}`
			: '<p class="legality-side__empty">Click a coloured country, or search for one.</p>';
	};

	// The map stays visible above the sheet, so a tap there on another coloured country switches to it.
	const countryUnder = (x: number, y: number, overlay: HTMLElement) => {
		overlay.style.pointerEvents = 'none';
		const hit = document.elementFromPoint(x, y)?.closest<SVGElement>('[data-code].has-data');
		overlay.style.pointerEvents = '';
		return hit && svg.contains(hit) ? hit.dataset.code || '' : '';
	};

	const openSheet = (country: LegalCountry, code: string) => {
		const codeTag = code ? `<span class="legality-code">${escapeHtml(code)}</span>` : '';
		let current = sheet;
		if (current) {
			// Already open: show the new country in the same sheet.
			current.title.textContent = country.n;
			current.overlay.querySelector('.legality-code')?.remove();
			if (codeTag) current.title.insertAdjacentHTML('beforebegin', codeTag);
			current.body.innerHTML = detailHtml(country, sourceUrl);
			current.body.scrollTop = 0;
		} else {
			const opened = openAppSheet({
				title: country.n,
				titlePrefixHtml: codeTag,
				className: 'legality-country-sheet',
				onClose: () => { if (sheet === opened) sheet = null; },
				onBackdropTap: (event) => {
					const next = countryUnder(event.clientX, event.clientY, opened.overlay);
					if (!next) return false;
					pick(next, 'tap');
					return true;
				},
			});
			opened.body.innerHTML = detailHtml(country, sourceUrl);
			sheet = current = opened;
		}
		// Move the map so the country sits in the part above the sheet.
		const rect = frame.getBoundingClientRect();
		const sheetTop = window.innerHeight - current.panel.getBoundingClientRect().height;
		const top = clamp(0 - rect.top, 0, rect.height);
		const bottom = clamp(sheetTop - rect.top, top + 80, rect.height);
		const target = frameView(code, { top, bottom }, true);
		if (target) flyTo(target);
	};

	const pick = (code: string, how: 'tap' | 'search' | 'search-open') => {
		const shape = byCode.get(code);
		const country = shape ? legalByName.get(shape.n) : null;
		if (!country) return;
		selected = code;
		setLastCountry(code);
		paint();
		if (isWide()) {
			showSide(country, code);
			if (how !== 'tap') { const target = frameView(code); if (target) flyTo(target); }
			return;
		}
		if (how === 'search') { const target = frameView(code); if (target) flyTo(target); return; }
		openSheet(country, code);
	};

	const startView = (): View => {
		if (isWide()) return worldView();
		const home = getHomeCountry();
		const code = (home.source !== 'none' && home.country?.c) || getLastCountry() || '';
		return (code && frameView(code)) || worldView();
	};

	const render = (data: MapData) => {
		map = data;
		byCode = new Map(data.countries.filter((country) => country.c).map((country) => [country.c, country]));
		const shapes: string[] = [];
		const smalls: string[] = [];
		for (const country of data.countries) {
			const legalCountry = legalByName.get(country.n);
			const code = escapeHtml(country.c);
			if (legalCountry) {
				shapes.push(`<path d="${country.d}" data-code="${code}" class="has-data" style="--c:${escapeHtml(legalCountry.color)}"><title>${escapeHtml(country.n)}: ${escapeHtml(legalCountry.label)}</title></path>`);
				const [x0, y0, x1, y1] = country.b;
				// Too small to tap: add a dot that keeps the same size on screen.
				if (x1 - x0 < 3 && y1 - y0 < 3) smalls.push(`<circle cx="${(x0 + x1) / 2}" cy="${(y0 + y1) / 2}" r="3" data-code="${code}" class="has-data" style="--c:${escapeHtml(legalCountry.color)}"><title>${escapeHtml(country.n)}</title></circle>`);
			} else {
				shapes.push(`<path d="${country.d}"${country.c ? ` data-code="${code}"` : ''}><title>${escapeHtml(country.n)}</title></path>`);
			}
		}
		svg.innerHTML = shapes.join('') + smalls.join('');
		dots = Array.from(svg.querySelectorAll('circle'));
		frame.classList.add('is-ready');
		const wide = isWide();
		if (wide) {
			const home = getHomeCountry();
			const code = [home.source !== 'none' ? home.country?.c : '', getLastCountry()].find((candidate) => {
				const shape = candidate ? byCode.get(candidate) : null;
				return shape && legalByName.has(shape.n);
			});
			if (code) selected = code;
			showSide(code ? legalByName.get(byCode.get(code)!.n)! : null, code || '');
		}
		paint();
		view = startView();
		setView(view);
	};

	// Gestures: one pointer pans, two pinch, a short tap picks.
	const pointers = new Map<number, { x: number; y: number }>();
	let gesture: { x: number; y: number; view: View; moved: boolean; pinch: null | { d: number; mx: number; my: number; view: View } } | null = null;
	const toMap = (clientX: number, clientY: number, from: View) => {
		const rect = frame.getBoundingClientRect();
		const { vw, vh } = viewSize(from.z);
		return { x: from.cx - vw / 2 + ((clientX - rect.left) / rect.width) * vw, y: from.cy - vh / 2 + ((clientY - rect.top) / rect.height) * vh };
	};
	const pinchState = () => {
		const [a, b] = Array.from(pointers.values());
		return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
	};
	svg.addEventListener('pointerdown', (event) => {
		if (!map || (event.pointerType === 'mouse' && event.button !== 0)) return;
		cancelAnimationFrame(animation);
		pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		try { svg.setPointerCapture(event.pointerId); } catch {}
		if (pointers.size === 1) gesture = { x: event.clientX, y: event.clientY, view: { ...view }, moved: false, pinch: null };
		else if (pointers.size === 2 && gesture) { gesture.moved = true; gesture.pinch = { ...pinchState(), view: { ...view } }; }
	}, { signal });
	svg.addEventListener('pointermove', (event) => {
		if (!gesture || !pointers.has(event.pointerId) || !map) return;
		pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		const rect = frame.getBoundingClientRect();
		if (gesture.pinch && pointers.size >= 2) {
			const now = pinchState();
			const start = gesture.pinch;
			const z = clamp(start.view.z * (now.d / start.d), 1, MAX_ZOOM);
			const anchor = toMap(start.mx, start.my, start.view);
			const { vw, vh } = viewSize(z);
			setView({ z, cx: anchor.x - ((now.mx - rect.left) / rect.width - 0.5) * vw, cy: anchor.y - ((now.my - rect.top) / rect.height - 0.5) * vh });
			return;
		}
		const dx = event.clientX - gesture.x;
		const dy = event.clientY - gesture.y;
		// A finger wobbles a little during a tap; only a real move starts a drag.
		if (!gesture.moved && Math.hypot(dx, dy) < (event.pointerType === 'mouse' ? 5 : 10)) return;
		gesture.moved = true;
		frame.classList.add('is-dragging');
		const scale = viewSize(gesture.view.z).vw / rect.width;
		setView({ z: gesture.view.z, cx: gesture.view.cx - dx * scale, cy: gesture.view.cy - dy * scale });
	}, { signal });
	const endPointer = (event: PointerEvent, tap: boolean) => {
		if (!pointers.has(event.pointerId)) return;
		pointers.delete(event.pointerId);
		if (gesture && tap && !gesture.moved && pointers.size === 0) {
			const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<SVGElement>('[data-code].has-data');
			if (hit?.dataset.code) pick(hit.dataset.code, 'tap');
		}
		if (pointers.size === 1 && gesture) {
			// Back to one finger after a pinch: keep panning from here.
			const [rest] = Array.from(pointers.values());
			gesture = { x: rest.x, y: rest.y, view: { ...view }, moved: true, pinch: null };
		}
		if (pointers.size === 0) { gesture = null; frame.classList.remove('is-dragging'); }
	};
	svg.addEventListener('pointerup', (event) => endPointer(event, true), { signal });
	svg.addEventListener('pointercancel', (event) => endPointer(event, false), { signal });
	// Scrolling keeps scrolling the page; Ctrl/⌘ + scroll and trackpad pinches (sent as Ctrl + wheel) zoom.
	let hintTimer = 0;
	svg.addEventListener('wheel', (event) => {
		if (!map) return;
		if (!event.ctrlKey && !event.metaKey) {
			frame.classList.add('show-zoom-hint');
			window.clearTimeout(hintTimer);
			hintTimer = window.setTimeout(() => frame.classList.remove('show-zoom-hint'), 1400);
			return;
		}
		frame.classList.remove('show-zoom-hint');
		event.preventDefault();
		cancelAnimationFrame(animation);
		const anchor = toMap(event.clientX, event.clientY, view);
		const z = clamp(view.z * Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0018)), 1, MAX_ZOOM);
		const ratio = view.z / z;
		setView({ z, cx: anchor.x + (view.cx - anchor.x) * ratio, cy: anchor.y + (view.cy - anchor.y) * ratio });
	}, { signal, passive: false });

	// Buttons.
	root.addEventListener('click', (event) => {
		const button = (event.target as Element).closest<HTMLElement>('[data-legality-action]');
		if (!button || !map) return;
		const action = button.dataset.legalityAction;
		if (action === 'zoom-in') flyTo({ ...view, z: clamp(view.z * 1.8, 1, MAX_ZOOM) });
		else if (action === 'zoom-out') flyTo({ ...view, z: clamp(view.z / 1.8, 1, MAX_ZOOM) });
		else if (action === 'world') flyTo(worldView());
		else if (action === 'home') {
			const home = getHomeCountry();
			const code = (home.source !== 'none' && home.country?.c) || getLastCountry() || '';
			const target = code ? frameView(code) : null;
			flyTo(target || worldView());
		}
	}, { signal });

	// Search: the map follows the best match as you type; Enter opens it (the sheet on a phone).
	const bestMatch = (query: string) => {
		const q = query.trim().toLowerCase();
		if (q.length < 2) return '';
		const names = legal.map((country) => ALIASES[country.n] || country.n);
		const name = names.find((n) => n.toLowerCase().startsWith(q)) || names.find((n) => n.toLowerCase().includes(q));
		if (!name) return '';
		for (const [code, shape] of byCode) if (shape.n === name) return code;
		return '';
	};
	search?.addEventListener('input', () => { const code = bestMatch(search.value); if (code) pick(code, isWide() ? 'search-open' : 'search'); }, { signal });
	search?.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter') return;
		const code = bestMatch(search.value);
		if (!code) return;
		event.preventDefault();
		search.blur();
		pick(code, 'search-open');
	}, { signal });

	window.addEventListener(HOME_COUNTRY_EVENT, paint, { signal });
	// Changed in the desktop settings pop-up, which is another page.
	window.addEventListener('storage', (event) => { if (event.key === HOME_COUNTRY_KEY) paint(); }, { signal });
	const resize = new ResizeObserver(() => schedule());
	resize.observe(frame);
	signal.addEventListener('abort', () => { resize.disconnect(); sheet?.close(); cancelAnimationFrame(animation); cancelAnimationFrame(raf); });

	// Load the shapes once the map is about to be seen.
	const load = () => loadMapData().then((data) => { if (!signal.aborted) render(data); }).catch(() => {
		frame.classList.add('has-error');
	});
	const seen = new IntersectionObserver((entries) => {
		if (!entries.some((entry) => entry.isIntersecting)) return;
		seen.disconnect();
		void load();
	}, { rootMargin: '600px' });
	seen.observe(frame);
	signal.addEventListener('abort', () => seen.disconnect());
}
