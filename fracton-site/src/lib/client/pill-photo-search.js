import { describe, searchLibrary, SIZE } from '../pill-vision.mjs';
import { loadLibrary } from './pill-index.js';
import { keepPhotoSearch } from './kept-photo-search.js';
import { loadPillList, searchPills } from './pill-designs.js';
import { groupMatches, matchedPillCard, plural, resultCard } from './pill-tiles.js';
import { logoOf } from '../pill-names.mjs';
import { warningCardHtml } from '../warning-card.mjs';

const icon = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const camera = icon('<path d="M4 6.5h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>');
const gallery = icon('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 3 3 4-5 6 7"/>');
const cross = icon('<path stroke-width="2.2" d="M18 6 6 18M6 6l12 12"/>');
/** Many results share a logo, so this counts tiles and not results. */
const TILES = 24;
/** When one logo clearly fits best, what scores this much worse than it is left out. */
const CLOSE = 8;
const clamp = (n,low,high) => Math.min(high,Math.max(low,n));

function cropEditor(canvas, zoom, hint, changed) {
	const preview = canvas.getContext('2d');
	const small = document.createElement('canvas');
	const ctx = small.getContext('2d',{willReadFrequently:true});
	let photo, drag, x, y, frame;
	let query;

	function draw() {
		if (!photo) return;
		const size = Math.max(photo.width,photo.height) / Number(zoom.value);
		const w = Math.min(photo.width,size), h = Math.min(photo.height,size);
		x = clamp(x,w/2,photo.width-w/2);
		y = clamp(y,h/2,photo.height-h/2);
		const source = [x-w/2,y-h/2,w,h];
		const scale = canvas.width / size;
		const px = (canvas.width-w*scale)/2, py = (canvas.height-h*scale)/2;
		preview.clearRect(0,0,canvas.width,canvas.height);
		preview.drawImage(photo,...source,px,py,w*scale,h*scale);

		small.width = Math.round(SIZE*w/size);
		small.height = Math.round(SIZE*h/size);
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(photo,...source,0,0,small.width,small.height);
		const pixels = ctx.getImageData(0,0,small.width,small.height);
		const region = describe(pixels.data,small.width,small.height);
		query = region?.vector;
		changed(query);
		if (!region) {
			hint.textContent = 'No clear outline. Zoom in or use a plain, contrasting background.';
			return;
		}
		hint.textContent = 'Check the outline. Drag to centre the pill and zoom to adjust.';
		const { profile } = region;
		preview.beginPath();
		profile.forEach((r,i) => {
			const angle = i*2*Math.PI/profile.length;
			preview.lineTo(px+(region.x+r*Math.cos(angle))*w*scale/small.width,
				py+(region.y+r*Math.sin(angle))*h*scale/small.height);
		});
		preview.closePath();
		preview.lineWidth = 5;
		preview.strokeStyle = '#0009';
		preview.stroke();
		preview.lineWidth = 2.5;
		preview.strokeStyle = '#fff';
		preview.setLineDash([9,7]);
		preview.stroke();
		preview.setLineDash([]);
	}
	function move(dx,dy) {
		if (!photo) return;
		const ratio = Math.max(photo.width,photo.height) / Number(zoom.value) / canvas.clientWidth;
		x -= dx*ratio;
		y -= dy*ratio;
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(draw);
	}
	canvas.onpointerdown = event => {
		canvas.setPointerCapture(event.pointerId);
		drag = event;
	};
	canvas.onpointermove = event => {
		if (!drag || drag.pointerId !== event.pointerId) return;
		move(event.clientX-drag.clientX,event.clientY-drag.clientY);
		drag = event;
	};
	canvas.onlostpointercapture = () => { drag = null; };
	canvas.onkeydown = event => {
		const delta = {ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[event.key];
		if (delta) { event.preventDefault(); move(...delta); }
	};
	zoom.oninput = draw;
	function clear() {
		cancelAnimationFrame(frame);
		photo = query = drag = null;
		canvas.width = canvas.width;
		small.width = 0;
	}
	return {
		clear,
		get vector() { return query; },
		async set(file, signal) {
			if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.size > 32*1024*1024) throw Error();
			const url = URL.createObjectURL(file);
			try {
				const image = new Image();
				image.src = url;
				await image.decode();
				if (signal.aborted) return;
				const {naturalWidth:w,naturalHeight:h} = image;
				if (Math.min(w,h)<48 || Math.max(w,h)/Math.min(w,h)>5) throw Error();
				const scale = Math.min(1,2048/Math.max(w,h));
				photo = document.createElement('canvas');
				photo.width = Math.round(w*scale);
				photo.height = Math.round(h*scale);
				const c = photo.getContext('2d');
				c.fillStyle = 'white';
				c.fillRect(0,0,photo.width,photo.height);
				c.drawImage(image,0,0,photo.width,photo.height);
				x = photo.width/2;
				y = photo.height/2;
				zoom.value = '1';
				draw();
			} finally { URL.revokeObjectURL(url); }
		},
	};
}

/** `host` is the page it is opened on: { apiBase, signal, readSample, showRecord, opener }. */
export function openPhotoSearch(host) {
	if (document.querySelector('.pill-search')) return;
	const session = new AbortController();
	const dialog = document.createElement('dialog');
	dialog.className = 'pill-search dosing-sheet-overlay dosing-sheet-overlay--partial';
	dialog.setAttribute('aria-labelledby','pill-search-title');
	dialog.innerHTML = `
		<div class="dosing-sheet-backdrop"></div>
		<div class="dosing-sheet-panel">
		<div class="dosing-sheet-header">
			<h2 class="dosing-sheet-title" id="pill-search-title">Search by pill photo</h2>
			<button class="dosing-sheet-close ps-close" type="button" aria-label="Close photo search">${cross}</button>
		</div>
		<div class="dosing-sheet-body ps-body">
			<details class="ps-privacy">
				<summary>
					${icon('<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>')}
					<span>Your photo stays on this device.</span>
					<span class="ps-help" aria-hidden="true">?</span>
				</summary>
				<p>Fracton downloads a small index of shapes, colours and markings from public pill photos. Your device checks your photo against the whole index. Fracton never uploads your photo or saves a copy.</p>
			</details>
			<section class="ps-input">
				<div class="ps-intro">
					<p>Photograph one whole pill from above. Use even light and a plain background that contrasts with the pill.</p>
				</div>
				<div class="ps-edit" hidden>
					<canvas width="640" height="640" tabindex="0" aria-label="Photo crop. Drag or use arrow keys to position."></canvas>
					<label class="ps-zoom">Zoom <input type="range" min="1" max="9" value="1" step=".05"></label>
					<p class="ps-hint"></p>
				</div>
				<div class="ps-pickers">
					<button type="button" class="ps-take">${camera} Take photo</button>
					<button type="button" class="ps-choose">${gallery} Choose photo</button>
					<input type="file" accept="image/*" capture="environment" hidden>
					<input type="file" accept="image/*" hidden>
				</div>
				<button type="button" class="ps-find" disabled hidden>Find similar pills</button>
			</section>
			<section class="ps-output" hidden>
				<label class="ps-search">${icon('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>')}<input class="ps-name" type="search" autocomplete="off" spellcheck="false" autocorrect="off" placeholder="Filter by name or logo" aria-label="Filter by name or logo"></label>
				<div class="ps-summary samples-bar">
					<canvas width="144" height="144" role="img" aria-label="Your photo"></canvas>
					<p class="samples-bar__title ps-status" role="status"><strong></strong><span></span></p>
					<button class="ps-change" type="button">Edit photo</button>
				</div>
			</section>
			${warningCardHtml({ label: 'Appearance only', className: 'ps-warning', body: 'Pills that look identical can contain different substances or doses. A similar photo cannot identify your pill.' })}
			<p class="ps-note" role="status"></p>
			<button type="button" class="ps-retry" hidden>Try again</button>
			<div class="ps-results"></div>
			<p class="ps-index" aria-live="polite">Checking the public search index…</p>
		</div>
		</div>`;
	const $ = s => dialog.querySelector(s);
	const page = $('.ps-body');
	const status = $('.ps-note');
	const found = (title, text) => { $('.ps-status strong').textContent = title; $('.ps-status span').textContent = text; };
	const output = $('.ps-results');
	const name = $('.ps-name');
	const find = $('.ps-find');
	let library, showingDetail = false, busy = false, leaving = false, scroll = 0, run = 0, timer;
	// The averages and warnings on the tiles; without them every result is shown by itself.
	let pillList;
	const pillsReady = () => (pillList ||= loadPillList().catch(() => { pillList = null; return []; }));
	const editor = cropEditor($('.ps-edit canvas'),$('.ps-zoom input'),$('.ps-hint'),vector=>{
		find.disabled = !vector || !library;
	});

	async function fetchIndex() {
		$('.ps-retry').hidden = true;
		$('.ps-index').textContent = 'Checking the public search index…';
		void pillsReady();
		try {
			library = await loadLibrary(host.apiBase, session.signal, (n,total) => {
				$('.ps-index').textContent = 'Preparing search · '+Math.round(n*100/total)+'%';
			});
			$('.ps-index').textContent = [library.records.length.toLocaleString('en')+' reports',
				library.asOf?.slice(0,10),library.offline ? 'Saved index' : 'On-device search'].filter(Boolean).join(' · ');
			find.disabled = !editor.vector;
		} catch {
			if (session.signal.aborted) return;
			$('.ps-index').textContent = 'Search index unavailable. Connect to Fracton to download the index before your first search.';
			$('.ps-retry').hidden = false;
		}
	}
	$('.ps-retry').onclick = fetchIndex;

	const inputs = dialog.querySelectorAll('input[type=file]');
	$('.ps-take').onclick = () => inputs[0].click();
	$('.ps-choose').onclick = () => inputs[1].click();
	for (const input of inputs) input.onchange = async () => {
		const file = input.files[0];
		input.value = '';
		if (!file || busy) return;
		busy = true;
		status.textContent = '';
		$('.ps-edit').hidden = find.hidden = false;
		$('.ps-intro').hidden = true;
		$('.ps-input').classList.add('has-photo');
		find.disabled = true;
		editor.clear();
		try {
			await editor.set(file,session.signal);
			name.value = '';
		} catch {
			$('.ps-edit').hidden = find.hidden = true;
			$('.ps-input').classList.remove('has-photo');
			$('.ps-intro').hidden = false;
			status.textContent = 'Could not open this photo. Try a JPG or PNG up to 32 MB.';
		} finally { busy = false; }
	};


	async function readReport(record, button) {
		if (busy || session.signal.aborted) return;
		busy = true;
		button.setAttribute('aria-busy','true');
		try {
			const report = await host.readSample(record.id,session.signal);
			if (session.signal.aborted) return;
			showingDetail = true;
			dialog.close();
			host.showRecord(report, () => {
				if (session.signal.aborted) return;
				showingDetail = false;
				dialog.showModal();
				button.focus({preventScroll:true});
			});
		} catch {
			if (!session.signal.aborted) {
				status.textContent = 'Could not load this report. Check your connection or try another result.';
				status.scrollIntoView({block:'nearest'});
			}
		} finally {
			busy = false;
			button.removeAttribute('aria-busy');
		}
	}

	async function results() {
		const now = ++run;
		if (!output.children.length) found('Comparing…','');
		const pills = await pillsReady();
		if (now !== run || !library || session.signal.aborted) return;
		// By the name the lab wrote, or the logo's own name.
		const term = name.value.trim().toLowerCase();
		const slugs = term && new Set(searchPills(pills,term).map(({slug,of}) => of || slug));
		const records = term ? library.records.filter(({id,title,pillLogo}) => title.toLowerCase().includes(term) || slugs.has(logoOf(id,title,pillLogo)?.slug)) : library.records;
		const matches = searchLibrary(records,editor.vector,'',null,Infinity);
		const groups = groupMatches(matches.filter(({score}) => term || score <= matches[0].score+CLOSE),pills).slice(0,TILES);
		const offline = !navigator.onLine;
		output.classList.toggle('ps-text',offline);
		if (groups.length) found(plural(groups.length,'similar pill','similar pills'), offline ? 'Offline: photos load later' : groups.length === 1 ? 'The only close match' : 'Closest first');
		else if (term) found('No similar pills','None with that name');
		else found('No similar pills','Try another crop or the other side');
		output.replaceChildren(...groups.map(group => {
			if (group.pill) return matchedPillCard(group);
			const card = document.createElement('button');
			card.type = 'button';
			card.onclick = () => readReport(group.match.record,card);
			return resultCard(card,group.match);
		}));
	}

	window.addEventListener('online', () => {
		if (!$('.ps-output').hidden && output.classList.contains('ps-text')) void results();
	}, {signal:session.signal});

	find.onclick = () => {
		if (!editor.vector || busy || !library) return;
		$('.ps-input').hidden = true;
		$('.ps-output').hidden = false;
		$('.ps-summary canvas').getContext('2d').drawImage($('.ps-edit canvas'),0,0,SIZE,SIZE);
		page.scrollTop = 0;
		void results();
		$('.ps-change').focus({preventScroll:true});
	};
	name.oninput = () => {
		clearTimeout(timer);
		timer = setTimeout(results,180);
	};
	$('.ps-change').onclick = () => {
		clearTimeout(timer);
		run += 1;
		output.replaceChildren();
		status.textContent = '';
		$('.ps-input').hidden = false;
		$('.ps-output').hidden = true;
		page.scrollTop = 0;
		$('.ps-edit canvas').focus({preventScroll:true});
	};

	function panelSettled() {
		const slide = $('.dosing-sheet-panel').getAnimations().find(a => a.transitionProperty === 'transform');
		return slide ? slide.finished.catch(() => {}) : Promise.resolve();
	}

	function close() {
		if (session.signal.aborted) return;
		session.abort();
		host.signal.removeEventListener('abort',left);
		clearTimeout(timer);
		editor.clear();
		$('.ps-summary canvas').width = 0;
		library = null;
		document.documentElement.removeAttribute('data-pill-search-open');
		dialog.classList.remove('is-open');
		const finish = () => {
			dialog.close();
			dialog.remove();
			host.opener?.focus({preventScroll:true});
		};
		panelSettled().then(finish);
	}
	// Opening a pill's page: the search waits, without the page it was opened on, until someone comes back.
	function left() {
		if (!leaving) return close();
		leaving = false;
		clearTimeout(timer);
		// Closed first: a dialog that is still open can't be shown again.
		dialog.close();
		dialog.remove();
		document.documentElement.removeAttribute('data-pill-search-open');
		keepPhotoSearch(next => {
			host = next;
			show();
			page.scrollTop = scroll;
		});
	}
	function show() {
		host.signal.addEventListener('abort', left, {once:true});
		document.body.append(dialog);
		document.documentElement.setAttribute('data-pill-search-open','');
		window.__dosingSyncOverlayHistory?.();
		dialog.showModal();
	}
	output.addEventListener('click', event => {
		if (!event.target.closest('a') || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		leaving = true;
		scroll = page.scrollTop;
		history.replaceState({...history.state, photoSearch:true},'');
	});
	dialog.oncancel = event => { event.preventDefault(); close(); };
	$('.dosing-sheet-backdrop').onclick = close;
	$('.ps-close').onclick = close;
	window.addEventListener('dosing:back-request', event => {
		if (showingDetail || !dialog.isConnected || event.defaultPrevented) return;
		event.preventDefault();
		close();
	}, {capture:true,signal:session.signal});
	show();
	requestAnimationFrame(() => requestAnimationFrame(async () => {
		if (session.signal.aborted) return;
		dialog.classList.add('is-open');
		// Unpacking the cached index can otherwise stall the opening slide.
		await panelSettled();
		if (!session.signal.aborted) void fetchIndex();
	}));
}
