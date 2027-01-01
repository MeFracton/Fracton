/** The photo tiles of pills, shared by the Pills tab, the pill pages and the photo search. Styles: .live-sample-card and sample-pills.css. */
import { logoOf } from '../pill-names.mjs';
import { liveSamplesServer } from './live-samples-server.ts';
import { pillPath } from './pill-designs.js';

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
export const count = (value) => value.toLocaleString('en-GB');
export const plural = (value, one, many) => `${count(value)} ${value === 1 ? one : many}`;
/** "93%", and never 0% or 100% when that isn't exactly so. */
export const shareText = (part, all) => { const value = part / all * 100; return `${value > 0 && value < 1 ? '<1' : value < 100 && value > 99 ? '>99' : Math.round(value)}%`; };
export const dateText = (date, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(`${date}T00:00:00Z`));
export const day = (date) => (date ? dateText(date, { day: 'numeric', month: 'short', year: 'numeric' }) : 'No date');

/** Each photo small first, then the full one. When none loads the box stays empty, or `onMissing` decides. */
export const photo = (paths, className, alt = '', onMissing = null) => {
	const holder = document.createElement('span');
	holder.className = className;
	const sources = [paths].flat().filter(Boolean).flatMap((path) => {
		if (!path.startsWith('/live-samples/')) return [path];
		const full = `${liveSamplesServer()}${path}`;
		return [full.replace(/\.\w+$/u, '.card.webp'), full];
	});
	if (!sources.length) return holder;
	const image = document.createElement('img');
	Object.assign(image, { alt, loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' });
	const show = () => {
		// Trimbos puts both sides next to each other.
		image.style.objectPosition = sources[0].includes('/trimbos/') ? 'left' : '';
		image.src = sources[0];
	};
	image.addEventListener('error', () => { sources.shift(); if (sources[0]) return show(); image.remove(); onMissing?.(); });
	show();
	holder.append(image);
	return holder;
};

const WARNING = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 19.5h18.4L12 4Zm0 6v4m0 3v.01"/></svg>';
/** The same tile as a sample's card: a photo with the words on it. */
export const tile = (link, picture, { chip = '', name, amount = '', tier = '', lines }) => {
	link.classList.add('live-sample-card', 'sample-pills__card');
	if (tier) link.classList.add(`live-sample-card--dose-${tier}`);
	link.innerHTML = `<span class="live-sample-card__visual"><span class="live-sample-card__overlay"><span class="live-sample-card__top">${chip ? `<span class="live-sample-card__chip live-sample-card__chip--danger">${WARNING}<span>${escapeHtml(chip)}</span></span>` : ''}</span>
		<span class="live-sample-card__text"><strong class="live-sample-card__title-name">${escapeHtml(name)}</strong>${amount}${lines.map((line) => `<span class="live-sample-card__where">${escapeHtml(line)}</span>`).join('')}</span></span></span>`;
	link.firstElementChild.prepend(picture);
	return link;
};
const purityOf = ({ main, only, identified }) => {
	if (!identified) return 'Not identified';
	// A share of one pill says nothing.
	if (identified === 1) return only ? escapeHtml(main) : `${escapeHtml(main)} and more`;
	return `<b class="live-sample-card__dose-value">${shareText(only, identified)}</b> only ${escapeHtml(main)}`;
};
/** `withStrength` is for the list in that order. */
export const pillCard = (pill, picture, withStrength = false) => {
	const link = document.createElement('a');
	link.href = pillPath(pill.slug);
	return tile(link, picture, {
		chip: pill.danger ? `${pill.danger} found` : '',
		name: pill.name,
		amount: `<span class="sample-pills__purity">${purityOf(pill)}</span>`,
		// One result has no average.
		lines: [pill.identified > 1 && (pill.lastYear ? `of ${count(pill.identified)} in the last year` : 'of all time'), [plural(pill.results, 'result', 'results'), withStrength ? pill.usual && `${pill.measured === 1 ? '' : 'avg '}${count(pill.usual)} mg` : pill.look].filter(Boolean).join(' · ')].filter(Boolean),
	});
};

/** Which half of a photo with both sides next to each other, and its file. */
export const viewPhoto = ({ views }, side, className) => {
	const picture = photo(`/live-samples/images/${views[side].file}`, className);
	if (views.length === 2 && views[0].file === views[1].file) picture.classList.add(side ? 'is-right' : 'is-left');
	return picture;
};

/** A lab result without a page for its logo. */
export const resultCard = (element, { record, side }) => tile(element, viewPhoto(record, side, 'sample-pills__card-photo'), {
	name: record.title || 'Pill without a name',
	lines: [[record.place, record.date && day(record.date)].filter(Boolean).join(' · '), record.source].filter(Boolean),
});
export const matchedPillCard = ({ pill, match }) => pillCard(pill, viewPhoto(match.record, match.side, 'sample-pills__card-photo'));

/** Photo matches as { pill, match }: one for each logo with a page, and every other result by itself. */
export const groupMatches = (matches, pills) => {
	const seen = new Set();
	const groups = [];
	for (const match of matches) {
		const logo = logoOf(match.record.id, match.record.title, match.record.pillLogo);
		const slug = logo && (match.record.pillNumber ? `${logo.slug}-${match.record.pillNumber}` : logo.slug);
		if (seen.has(slug)) continue;
		const pill = slug && pills.find((each) => each.slug === slug);
		if (pill) seen.add(slug);
		groups.push({ pill, match });
	}
	return groups;
};
