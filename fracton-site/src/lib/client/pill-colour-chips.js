/** The colour filter of pills: "All colours", then each colour with a dot and how many results have it. */
import { PILL_COLOURS } from '../pill-colours.mjs';
import { count } from './pill-tiles.js';

/** `onChoose` gets the colour, or '' for all of them. Returns `draw(counts, chosen)`; `counts` is { colour: results }. */
export const bindColourChips = (row, onChoose, signal) => {
	let drawn = '';
	const press = (chosen) => { for (const chip of row.children) chip.setAttribute('aria-pressed', String(chip.value === chosen)); };
	row.addEventListener('click', (event) => {
		const chip = event.target.closest('button');
		if (!chip) return;
		// Pressing the chosen colour again lets go of it.
		const colour = chip.getAttribute('aria-pressed') === 'true' ? '' : chip.value;
		press(colour);
		onChoose(colour);
	}, { signal });
	return (counts, chosen) => {
		const colours = PILL_COLOURS.filter(({ value }) => counts?.[value]).sort((a, b) => counts[b.value] - counts[a.value]);
		const key = JSON.stringify(colours.map(({ value }) => [value, counts[value]]));
		if (key !== drawn) {
			drawn = key;
			row.innerHTML = [{ value: '', label: 'All colours' }, ...colours].map(({ value, label, hex }) => `<button type="button" class="sample-pills__colour" value="${value}">${hex ? `<i style="background:${hex}" aria-hidden="true"></i>` : ''}${label.replace('&', '&amp;')}${value ? `<span>${count(counts[value])}</span>` : ''}</button>`).join('');
		}
		press(chosen);
		row.hidden = colours.length < 2 && !chosen;
		// Sideways only: scrollIntoView would also move the page.
		const chip = chosen && row.querySelector('[aria-pressed="true"]');
		if (chip && row.scrollWidth > row.clientWidth) row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
	};
};
