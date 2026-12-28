import { loadLibrary } from './pill-index.js';
import { similarSamples } from '../pill-vision.mjs';
import '../../styles/pill-photo-search.css';

export async function findRelated(apiBase, id, signal) {
	const {records} = await loadLibrary(apiBase,signal,()=>{});
	if (signal.aborted) return;
	const source = records.find(record => record.id === id);
	return source ? similarSamples(records,source) : null;
}

export function renderMatches(output, page, matches, apiBase, readReport) {
	const offline = !navigator.onLine;
	output.classList.toggle('ps-text',offline);
	for (const {record,side} of matches) {
		const card = document.createElement('button');
		card.type = 'button';
		if (!offline) {
			const image = new Image();
			image.alt = '';
			image.referrerPolicy = 'no-referrer';
			image.dataset.file = record.views[side].file;
			// Two descriptors for the same file come from a side-by-side
			// photo. Show the matched half, as in the report gallery.
			if (record.views.length === 2 && record.views[0].file === record.views[1].file) {
				const frame = document.createElement('div');
				frame.className = 'ps-pair';
				if (side === 1) image.style.marginLeft = '-100%';
				frame.append(image);
				card.append(frame);
			} else card.append(image);
		}
		const title = document.createElement('strong');
		title.textContent = record.title;
		const source = document.createElement('span');
		source.textContent = [record.source, record.place, record.date].filter(Boolean).join(' · ');
		card.append(title,source);
		card.onclick = () => readReport(record,card);
		output.append(card);
	}

	// Fetch public image files only when their cards actually enter the dialog.
	// No URL ever includes user pixels, their descriptor, or the typed filter.
	const observer = new IntersectionObserver(entries => {
		for (const {target, isIntersecting} of entries) {
			if (!isIntersecting) continue;
			observer.unobserve(target);
			const file = target.dataset.file;
			const path = apiBase+'/live-samples/images/'+file;
			target.onerror = () => {
				target.onerror = () => { target.alt = 'Photo unavailable'; };
				target.src = path;
			};
			target.src = path.replace(/\.[^.]+$/,'.card.webp');
		}
	}, {root:page});
	output.querySelectorAll('img').forEach(img => observer.observe(img));
	return observer;
}
