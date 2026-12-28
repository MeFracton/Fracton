import { escapeHtml as esc } from './html';
import { warningCardHtml } from '../warning-card.mjs';
import { readDurableJson } from '../storage/durable-store.js';
import { PW_SNAPSHOT_KEY } from '../pw-local';
import { reagentIndex, readPatch, referenceError, readReaction, compareReading, sharedReferences } from '../reagent-photo.mjs';

const icon = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const closeIcon = icon('<path d="M6 6l12 12M6 18 18 6"/>');
const camera = icon('<path d="M4 6h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>');
const gallery = icon('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 3 3 4-5 6 7"/>');
const lock = icon('<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>');
const zoomIn = icon('<circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6M10 7v6"/>')+'3×';
const zoomOut = icon('<circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6"/>')+'1×';

async function loadReferences(signal) {
	const stored = await readDurableJson(PW_SNAPSHOT_KEY).catch(() => null);
	if (stored?.entries) {
		const index = reagentIndex(Object.values(stored.entries));
		if (index.length) return index;
	}
	const response = await fetch('/reagent-reference.json', {signal});
	if (!response.ok) throw Error();
	const index = await response.json();
	if (!Array.isArray(index) || !index.length) throw Error();
	return index;
}

const layout = `
	<div class="dosing-sheet-backdrop"></div>
	<div class="dosing-sheet-panel">
		<div class="dosing-sheet-header">
			<h2 class="dosing-sheet-title" id="rp-title">Compare a reagent photo</h2>
			<button class="dosing-sheet-close" type="button" aria-label="Close comparison">${closeIcon}</button>
		</div>
		<div class="dosing-sheet-body rp-body">
			<details class="rp-privacy">
				<summary>${lock} Your photo stays on this device.</summary>
				<p>Fracton reads two small areas in memory and uses the white spot to adjust for lighting. A local colour model trained on public test photos can flag uncertain readings. Fracton compares colour names with PsychonautWiki descriptions. Your photo and readings are never uploaded, saved or used for training. Closing this window clears them.</p>
			</details>
			${warningCardHtml({label:'Colour comparison only',body:'A photo cannot confirm identity, purity or safety. Mixtures can hide reactions. Check the full colour sequence and timing against your kit instructions.'})}
			<p class="rp-brief">Colour alone cannot confirm contents or safety. Mixtures can hide reactions. Check the sequence and timing with your kit.</p>
			<div class="rp-history" hidden></div>
			<label class="rp-field">Reagent used<select aria-label="Reagent used"><option value="">Select reagent</option></select></label>
			<p class="rp-intro">Include the reaction and a clean white area beside it. Use even light, without flash, shadows or filters.</p>
			<section class="rp-view" hidden>
				<div class="rp-steps">
					<button type="button" aria-pressed="true" data-spot="white"><span>1</span> White area</button>
					<button type="button" aria-pressed="false" data-spot="drop" disabled><span>2</span> Reaction</button>
					<button type="button" class="rp-zoom" aria-label="Zoom photo to 3×">${zoomIn}</button>
				</div>
				<div class="rp-tools">
					<p class="rp-hint" id="rp-hint" aria-live="polite"></p>
					<label><input type="checkbox" class="rp-small"> Small spot</label>
				</div>
				<div class="rp-stage">
					<div class="rp-frame">
						<div class="rp-viewport">
							<canvas class="rp-image" tabindex="0" role="application" aria-label="Photo colour sampler. Tap, or move with arrow keys and press Enter." aria-describedby="rp-hint"></canvas>
							<i class="rp-marker rp-white" hidden></i><i class="rp-marker rp-drop" hidden></i>
						</div>
						<canvas class="rp-loupe" width="128" height="128" aria-hidden="true" hidden></canvas>
					</div>
				</div>
			</section>
			<p class="rp-status" role="status"></p>
			<div class="rp-output" aria-live="polite"></div>
			<details class="rp-others" hidden>
				<summary></summary>
				<p>These PsychonautWiki descriptions name the sampled colours at any stage for every selected reagent. Listed alphabetically. Missing or negative results are excluded. This list cannot identify or rule out substances.</p>
				<div></div>
			</details>
			<button type="button" class="rp-add" hidden>+ Add another reagent</button>
			<div class="rp-pickers">
				<button type="button" class="rp-take">${camera} Take photo</button>
				<button type="button" class="rp-choose">${gallery} Choose photo</button>
				<input type="file" accept="image/*" capture="environment" hidden>
				<input type="file" accept="image/*" hidden>
			</div>
			<p class="rp-source"></p>
		</div>
	</div>`;

const dot = reading => `<span class="rp-swatch" style="background:rgb(${reading.rgb.join(',')})" aria-hidden="true"></span>`;

export function openReagentPhoto(shell, trigger, pageSignal) {
	if (pageSignal.aborted || document.querySelector('.reagent-photo')) return;
	const session = new AbortController();
	const dialog = document.createElement('dialog');
	dialog.setAttribute('aria-labelledby','rp-title');
	dialog.className = 'reagent-photo dosing-sheet-overlay dosing-sheet-overlay--partial';
	dialog.innerHTML = layout;
	const $ = s => dialog.querySelector(s);
	const page = $('.rp-body');
	const select = $('select');
	const canvas = $('.rp-image');
	const ctx = canvas.getContext('2d',{willReadFrequently:true});
	const loupe = $('.rp-loupe');
	const hint = $('.rp-hint');
	const status = $('.rp-status');
	const whiteButton = $('[data-spot=white]');
	const dropButton = $('[data-spot=drop]');
	const smallSpot = $('.rp-small');
	const zoomButton = $('.rp-zoom');
	const viewport = $('.rp-viewport');
	let zoomed = false, focusX = .5, focusY = .5, pan, whitePoint, retryPoint;
	// Zoom the display only. All sampling coordinates stay in source pixels.
	function centreOn(x,y) {
		focusX = Math.max(1/6,Math.min(5/6,x));
		focusY = Math.max(1/6,Math.min(5/6,y));
		viewport.style.transform = zoomed
			? `translate(${50-300*focusX}%,${50-300*focusY}%) scale(3)` : '';
	}
	function setZoom(enabled) {
		zoomed = enabled;
		loupe.hidden = true;
		const point = cursor || whitePoint;
		centreOn(point ? point.x/canvas.width : .5,point ? point.y/canvas.height : .5);
		viewport.classList.toggle('is-zoomed',enabled);
		zoomButton.setAttribute('aria-label',enabled ? 'Fit whole photo' : 'Zoom photo to 3×');
		zoomButton.innerHTML = enabled ? zoomOut : zoomIn;
		updateHint();
	}
	zoomButton.onclick = () => setZoom(!zoomed);
	const slug = shell.dataset.dosingPwSlug;
	const fallback = {
		slug, title:shell.dataset.dosingSubstance,
		tests:Array.from(shell.querySelectorAll('[data-reagent-name]'), ({dataset:d}) =>
			[d.reagentName, d.reagentDescription || '', d.reagentPositive === 'true']),
	};
	let current = fallback, library = [], saved = [], reading, white, target, cursor, drag, radius, busy = false;
	let url;
	function options() {
		const first = [...new Set(current.tests.map(row => row[0]))];
		const all = [...new Set(library.flatMap(entry => entry.tests.map(row => row[0])))];
		const previous = select.value;
		select.replaceChildren(new Option('Select reagent',''));
		for (const name of [...first,...all.filter(n => !first.includes(n)).sort()]) {
			if (!saved.some(r => r.reagent === name)) select.add(new Option(name,name));
		}
		if (previous && [...select.options].some(o => o.value === previous)) select.value = previous;
	}
	function comparison(item) {
		const result = compareReading(current,item);
		return `<div class="rp-comparison">
			<strong>${dot(item)}${esc(item.name)} <small>· ${esc(item.reagent)}</small></strong>
			<p><b>${esc(current.title)}</b> · ${esc(result.text.replace(/\s*-*>\s*/g,' → '))}</p>
			${result.note ? '<p>'+esc(result.note)+'</p>' : ''}
			${item.family === 'black' ? '<p>Very dark areas can conceal other hues.</p>' : ''}
		</div>`;
	}
	function render() {
		const active = reading && select.value ? {...reading, reagent:select.value} : null;
		const items = active ? [...saved,active] : saved;
		$('.rp-history').hidden = !saved.length;
		$('.rp-history').innerHTML = saved.map((item,i) => `<button type="button" data-remove="${i}" aria-label="Remove ${esc(item.reagent)}">${dot(item)}${esc(item.reagent)} · ${esc(item.name)} ${closeIcon}</button>`).join('');
		$('.rp-output').innerHTML = active ? [active,...saved].map(comparison).join('') :
			reading ? `<p>${dot(reading)} ${esc(reading.name)} · Select the reagent to compare.</p>` : '';
		$('.rp-add').hidden = !active || select.options.length <= 2;
		const other = $('.rp-others');
		other.hidden = !active || !library.length;
		other.open = false;
		other.querySelector('div').replaceChildren();
		if (other.hidden) return;
		const list = sharedReferences(library,slug,items);
		other.querySelector('summary').textContent = 'Other references with ' + (items.length > 1 ? 'these colours' : 'this colour') + ' (' + list.length + ')';
		other.querySelector('div').innerHTML = list.map(entry => `<article><b>${esc(entry.title)}</b>
			${items.map(item => `<p>${esc(item.reagent)} · ${esc(compareReading(entry,item).text.replace(/\s*-*>\s*/g,' → '))}</p>`).join('')}</article>`).join('')
			|| '<p>No other comparable descriptions found.</p>';
	}
	select.onchange = () => {
		render();
		if (reading) revealReading();
	};
	function revealReading() {
		const result = status.textContent ? status : $('.rp-output').firstElementChild;
		if (!result) return;
		const gap = result.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom + 14;
		if (gap > 0) page.scrollTop += gap;
	}
	$('.rp-history').onclick = event => {
		const button = event.target.closest('[data-remove]');
		if (!button) return;
		saved.splice(Number(button.dataset.remove),1);
		options();
		render();
	};
	$('.rp-add').onclick = () => {
		if (!reading || !select.value) return;
		saved.push({...reading, reagent:select.value});
		options();
		chooseSpot('drop');
		hint.textContent = 'For the same sample, select another reagent. Tap a different reaction here or choose another photo.';
		select.focus({preventScroll:true});
		page.scrollTop = 0;
	};
	function chooseSpot(spot) {
		target = spot;
		cursor = null;
		loupe.hidden = true;
		status.textContent = '';
		reading = null;
		if (spot === 'white') {
			white = null;
			whitePoint = null;
			$('.rp-white').hidden = true;
		}
		$('.rp-drop').hidden = !retryPoint;
		dropButton.disabled = !white;
		whiteButton.setAttribute('aria-pressed',String(spot === 'white'));
		dropButton.setAttribute('aria-pressed',String(spot === 'drop'));
		updateHint();
		render();
	}
	function updateHint() {
		if (target === 'white') {
			hint.textContent = retryPoint ? 'Tap a new white area to recheck the same drop.'
				: zoomed ? 'Drag to move. Tap a clean white area.' : 'Tap a clean white area beside the reaction.';
		} else {
			hint.textContent = zoomed ? 'Drag to move. Tap the reaction.' : 'Tap an even patch of the reaction. Drag for a closer look.';
		}
	}
	whiteButton.onclick = () => {
		if (target === 'drop') retryPoint = cursor;
		chooseSpot('white');
	};
	dropButton.onclick = () => chooseSpot('drop');
	function setRadius() {
		const side = Math.min(canvas.width,canvas.height);
		radius = smallSpot.checked ? Math.max(2,Math.round(side*.009)) : Math.max(3,Math.round(side*.018));
	}
	smallSpot.onchange = () => {
		setRadius();
		if (!cursor || busy || drag != null) return;
		mark(cursor.x,cursor.y,false);
		sample();
	};

	function mark(x,y,zoom) {
		x = Math.max(0,Math.min(canvas.width-1,Math.round(x)));
		y = Math.max(0,Math.min(canvas.height-1,Math.round(y)));
		cursor = {x,y};
		const marker = $('.rp-'+target);
		marker.hidden = false;
		marker.style.left = 100*x/canvas.width+'%';
		marker.style.top = 100*y/canvas.height+'%';
		marker.style.width = 200*radius/canvas.width+'%';
		if (!zoom || zoomed) return;
		loupe.hidden = false;
		loupe.style.left = x < canvas.width/2 ? 'auto' : '5px';
		loupe.style.right = x < canvas.width/2 ? '5px' : 'auto';
		const c = loupe.getContext('2d');
		c.clearRect(0,0,128,128);
		c.drawImage(canvas,x-radius*3,y-radius*3,radius*6,radius*6,0,0,128,128);
		c.beginPath();
		c.arc(64,64,128/6,0,Math.PI*2);
		for (const [width,colour] of [[4,'#0009'],[2,'white']]) {
			c.strokeStyle = colour;
			c.lineWidth = width;
			c.stroke();
		}
	}
	function sample() {
		loupe.hidden = true;
		if (!cursor) return;
		const {x,y} = cursor;
		const region = ctx.getImageData(x-radius,y-radius,2*radius+1,2*radius+1);
		const patch = readPatch(region,radius,radius,radius);
		if (target === 'white') {
			const error = referenceError(patch);
			if (error) {status.textContent = error; revealReading(); return;}
			white = patch;
			whitePoint = cursor;
			const previous = retryPoint;
			retryPoint = null;
			chooseSpot('drop');
			if (previous) {
				mark(previous.x,previous.y,false);
				if (zoomed) centreOn(cursor.x/canvas.width,cursor.y/canvas.height);
				sample();
			}
			return;
		}
		const result = readReaction(white,patch);
		reading = result.error ? null : result;
		status.textContent = result.error || '';
		if (result.error && result.rgb) status.insertAdjacentHTML('afterbegin',dot(result));
		render();
		revealReading();
	}
	function move(event) {
		if (drag !== event.pointerId) return;
		if (pan) {
			const dx = event.clientX-pan.x, dy = event.clientY-pan.y;
			if (!pan.moved && Math.hypot(dx,dy) < 6) return;
			pan.moved = true;
			centreOn(pan.cx-dx/pan.width,pan.cy-dy/pan.height);
			return;
		}
		pointAt(event);
	}
	function pointAt(event) {
		const rect = canvas.getBoundingClientRect();
		mark((event.clientX-rect.left)*canvas.width/rect.width,(event.clientY-rect.top)*canvas.height/rect.height,true);
	}
	canvas.onpointerdown = event => {
		if (drag != null || event.button !== 0 || busy) return;
		drag = event.pointerId;
		canvas.setPointerCapture(drag);
		const {width,height} = canvas.getBoundingClientRect();
		pan = zoomed ? {x:event.clientX,y:event.clientY,cx:focusX,cy:focusY,width,height} : null;
		move(event);
	};
	canvas.onpointermove = move;
	canvas.onpointerup = event => {
		if (drag !== event.pointerId) return;
		move(event);
		const moved = pan?.moved;
		pan = null;
		if (!moved && zoomed) pointAt(event);
		drag = null;
		if (!moved) sample();
	};
	canvas.onpointercancel = event => {
		if (drag !== event.pointerId) return;
		drag = null;
		if (!pan) chooseSpot(target);
		pan = null;
	};
	canvas.onkeydown = event => {
		const step = event.shiftKey ? 1 : radius;
		const delta = {ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key];
		if (!delta && event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		const {x,y} = cursor || {x:canvas.width*(zoomed ? focusX : .5),y:canvas.height*(zoomed ? focusY : .5)};
		if (delta) {
			chooseSpot(target);
			mark(x+delta[0],y+delta[1],true);
			if (zoomed) centreOn(cursor.x/canvas.width,cursor.y/canvas.height);
		} else {
			mark(x,y,false);
			sample();
		}
	};

	const inputs = dialog.querySelectorAll('input[type=file]');
	$('.rp-take').onclick = () => inputs[0].click();
	$('.rp-choose').onclick = () => inputs[1].click();
	for (const input of inputs) input.onchange = async () => {
		const file = input.files[0];
		input.value = '';
		if (!file || busy) return;
		busy = true;
		retryPoint = null;
		pan = drag = null;
		chooseSpot('white');
		setZoom(false);
		$('.rp-view').hidden = true;
		$('.rp-intro').hidden = true;
		loupe.hidden = true;
		status.textContent = 'Opening photo…';
		canvas.width = 0;
		try {
			if (!/^image\/(jpeg|png|webp|heic|heif|avif|bmp)$/i.test(file.type) || file.size > 32*1024*1024) throw Error();
			url = URL.createObjectURL(file);
			const image = new Image();
			image.src = url;
			await image.decode();
			if (session.signal.aborted) return;
			const {naturalWidth:w,naturalHeight:h} = image;
			if (Math.min(w,h)<64 || Math.max(w,h)/Math.min(w,h)>5) throw Error();
			const scale = Math.min(1,1800/Math.max(w,h));
			canvas.width = Math.round(w*scale);
			canvas.height = Math.round(h*scale);
			ctx.drawImage(image,0,0,canvas.width,canvas.height);
			smallSpot.checked = false;
			setRadius();
			dialog.classList.add('has-photo');
			$('.rp-view').hidden = false;
			status.textContent = '';
			page.scrollTop = 0;
		} catch {
			dialog.classList.remove('has-photo');
			$('.rp-intro').hidden = false;
			status.textContent = 'Could not open this photo. Try a JPG or PNG up to 32 MB.';
		} finally {
			if (url) URL.revokeObjectURL(url);
			url = null;
			busy = false;
		}
	};

	function close() {
		if (session.signal.aborted) return;
		session.abort();
		if (url) URL.revokeObjectURL(url);
		pageSignal.removeEventListener('abort',close);
		dialog.classList.remove('is-open');
		document.documentElement.removeAttribute('data-reagent-photo-open');
		window.__dosingSyncOverlayHistory?.();
		const finish = () => {
			canvas.width = loupe.width = 0;
			dialog.close();
			dialog.remove();
			if (trigger.isConnected) trigger.focus({preventScroll:true});
		};
		const slide = $('.dosing-sheet-panel').getAnimations().find(a => a.transitionProperty === 'transform');
		if (slide && !pageSignal.aborted) slide.finished.then(finish,finish);
		else finish();
	}
	dialog.oncancel = event => {event.preventDefault(); close();};
	$('.dosing-sheet-backdrop').onclick = $('.dosing-sheet-close').onclick = close;
	pageSignal.addEventListener('abort',close,{once:true});
	window.addEventListener('dosing:back-request', event => {
		if (event.defaultPrevented) return;
		event.preventDefault();
		close();
	}, {capture:true,signal:session.signal});
	options();
	document.body.append(dialog);
	document.documentElement.setAttribute('data-reagent-photo-open','');
	window.__dosingSyncOverlayHistory?.();
	dialog.showModal();
	requestAnimationFrame(() => requestAnimationFrame(() => {
		if (!session.signal.aborted) dialog.classList.add('is-open');
	}));
	loadReferences(session.signal).then(index => {
		if (session.signal.aborted) return;
		library = index;
		current = index.find(entry => entry.slug === slug) || fallback;
		options();
		render();
		$('.rp-source').textContent = 'PsychonautWiki · ' + library.length + ' substance references · Experimental colour reader';
	}).catch(() => {
		if (session.signal.aborted) return;
		$('.rp-source').textContent = 'Full reference unavailable. Only this page’s reactions are available.';
		if (!current.tests.length) status.textContent = 'No local reactions available for comparison.';
	});
}
