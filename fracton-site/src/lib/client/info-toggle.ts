/**
 * Small "i" buttons next to a setting's label: `[data-info-toggle]` with
 * `aria-controls` pointing at a hidden note. One delegated listener for the
 * whole app, so it keeps working across page swaps.
 */
export function bindInfoToggles() {
	const runtime = window as typeof window & { __dosingInfoTogglesBound?: boolean };
	if (runtime.__dosingInfoTogglesBound) return;
	runtime.__dosingInfoTogglesBound = true;
	document.addEventListener('click', (event) => {
		const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-info-toggle]') : null;
		if (!button) return;
		event.preventDefault();
		event.stopPropagation();
		const note = document.getElementById(button.getAttribute('aria-controls') || '');
		if (!note) return;
		const show = note.hidden;
		note.hidden = !show;
		button.setAttribute('aria-expanded', String(show));
	});
}
