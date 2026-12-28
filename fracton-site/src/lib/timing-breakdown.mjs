export const timingGuide = `
	<h3 class="dosely-section-label">How to read the times</h3>
	<p><strong>PsychonautWiki and TripSit</strong> show how long each stage lasts. “Peak 2–3 h” means the peak lasts 2 to 3 hours. The stages follow one another.</p>
	<p><strong>SubstanceWiki</strong> shows when each stage happens, counted from the dose. “Peak 2–3 h” means the strongest effects come 2 to 3 hours after taking it. Stages can overlap, so don’t add them up.</p>
	<p><strong>Effect duration</strong> runs from when effects start until they’re mostly gone. <strong>Main effects fade by</strong> counts from the dose. Weaker effects can last longer.</p>
	<p>Everyone reacts differently. These times can’t tell you when you’ll feel back to normal.</p>
`;

const percent = (value, max) => `${Number((Math.min(1, Math.max(0, value / max)) * 100).toFixed(2))}%`;

const barHtml = (row, index, max) => `<span class="clock-timing__bar${row.open ? ' clock-timing__bar--open' : ''}${row.to - row.from < 1e-4 ? ' clock-timing__bar--moment' : ''}" data-stage="${index}" style="left:${percent(row.from, max)};width:${percent(row.to - row.from, max)}"></span>${row.mean == null ? '' : `<span class="clock-timing__mean" style="left:${percent(row.mean, max)}"></span>`}`;

/**
 * SubstanceWiki stages on one time line that starts at the dose: a single bar when they follow
 * each other, a lane per stage when they overlap or show a spread between people.
 */
export const renderTimingBreakdown = (data, escapeHtml) => {
	const drawn = data.rows.map((row, index) => ({ row, index })).filter(({ row }) => row.from != null);
	const { max, labels } = data.axis;
	const lanes = data.sequence
		? `<div class="clock-timing__lane"><span class="clock-timing__wait" style="width:${percent(drawn[0].row.from, max)}"></span>${drawn.map(({ row, index }) => barHtml(row, index, max)).join('')}</div>`
		: drawn.map(({ row, index }) => `<div class="clock-timing__lane">${barHtml(row, index, max)}</div>`).join('');
	return `
	<div class="clock-timing">
		<div class="clock-timing__hint">${escapeHtml(data.intro)}</div>
		${drawn.length ? `<div class="clock-timing__plot${data.sequence ? '' : ' clock-timing__plot--lanes'}" aria-hidden="true">
			<div class="clock-timing__axis">${labels.map((label) => `<span>${escapeHtml(label)}</span>`).join('')}</div>
			<div class="clock-timing__lanes">${lanes}</div>
		</div>` : ''}
		<dl class="clock-timing__stages">
			${data.rows.map((row, index) => `
				<div class="clock-timing__stage" data-stage="${index}">
					<dt>${escapeHtml(row.label)}</dt>
					<dd>${escapeHtml(row.value)}${row.hint ? `<small>${escapeHtml(row.hint)}</small>` : ''}</dd>
				</div>
			`).join('')}
		</dl>
		${[data.example, data.guide].filter(Boolean).map((line) => `<div class="clock-timing__hint">${escapeHtml(line)}</div>`).join('')}
	</div>
`;
};
