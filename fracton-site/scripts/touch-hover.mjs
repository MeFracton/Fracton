// A touch screen keeps :hover on what was tapped last, so a button stays highlighted after going back.
// This limits every hover style to a mouse. Astro runs it on all CSS, so styles can just use :hover.
const MOUSE = '(hover: hover) and (pointer: fine)';
const SKIPPED = /:not\([^()]*:hover[^()]*\)/gu;
const isHover = (selector) => selector.replace(SKIPPED, '').includes(':hover');
/** `a:is(:hover, :active)` still has to work as `a:is(:active)`. */
const withoutHover = (selector) => {
	const rest = selector.replace(/:(is|where)\(([^()]*)\)/gu, (whole, name, list) => {
		const others = list.split(',').map((part) => part.trim()).filter((part) => !isHover(part));
		return others.length && isHover(list) ? `:${name}(${others.join(', ')})` : whole;
	});
	return isHover(rest) ? null : rest;
};
const isGuarded = (rule) => {
	for (let parent = rule.parent; parent; parent = parent.parent) {
		if (parent.type === 'atrule' && parent.name === 'media' && /\b(?:any-)?(?:hover|pointer)\s*:/u.test(parent.params)) return true;
	}
	return false;
};

export const touchHover = () => ({
	postcssPlugin: 'fracton-touch-hover',
	Once(root, { AtRule }) {
		// Some phones say that they can hover, so hover alone isn't enough.
		root.walkAtRules('media', (media) => {
			if (/^\(\s*hover\s*:\s*hover\s*\)$/u.test(media.params.trim())) media.params = MOUSE;
		});
		const rules = [];
		root.walkRules((rule) => { if (isHover(rule.selector) && !isGuarded(rule)) rules.push(rule); });
		for (const rule of rules) {
			const always = rule.selectors.map((selector) => (isHover(selector) ? withoutHover(selector) : selector)).filter(Boolean);
			const media = new AtRule({ name: 'media', params: MOUSE, source: rule.source });
			media.append(rule.clone({ selectors: rule.selectors.filter(isHover) }));
			rule.after(media);
			if (always.length) rule.selectors = always;
			else rule.remove();
		}
	},
});
touchHover.postcss = true;
