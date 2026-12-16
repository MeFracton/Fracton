import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import postcss from 'postcss';

const projectRoot = path.resolve(import.meta.dirname, '..');
const sourceRoot = path.join(projectRoot, 'src');
const hoverFiles = process.argv.slice(2);

if (!hoverFiles.length) {
	throw new Error('Pass the CSS or Astro files containing hover rules.');
}

const isInputGuarded = (rule) => {
	for (let parent = rule.parent; parent; parent = parent.parent) {
		if (parent.type !== 'atrule' || parent.name !== 'media') continue;
		if (/\b(?:hover|pointer)\s*:/.test(parent.params)) return true;
	}
	return false;
};

const guardCss = (css, from) => {
	const root = postcss.parse(css, { from });
	const rules = [];
	root.walkRules((rule) => rules.push(rule));

	for (const rule of rules) {
		if (!rule.selector?.includes(':hover') || isInputGuarded(rule)) continue;
		const hoverSelectors = rule.selectors.filter((selector) => selector.includes(':hover'));
		const persistentSelectors = rule.selectors.filter((selector) => !selector.includes(':hover'));
		if (!hoverSelectors.length) continue;

		const hoverRule = rule.clone({ selector: hoverSelectors.join(',\n') });
		const media = postcss.atRule({
			name: 'media',
			params: '(hover: hover) and (pointer: fine)',
		});
		media.append(hoverRule);

		if (persistentSelectors.length) {
			rule.selector = persistentSelectors.join(',\n');
			rule.after(media);
		} else {
			rule.replaceWith(media);
		}
	}

	return root.toString();
};

const transformAstro = (source, file) => source.replace(
	/(<style(?:\s[^>]*)?>)([\s\S]*?)(<\/style>)/g,
	(_match, opening, css, closing) => `${opening}${guardCss(css, file)}${closing}`,
);

for (const relativeFile of hoverFiles) {
	const file = path.resolve(sourceRoot, relativeFile);
	if (file !== sourceRoot && !file.startsWith(`${sourceRoot}${path.sep}`)) {
		throw new Error(`Refusing to edit outside src: ${relativeFile}`);
	}
	const source = await readFile(file, 'utf8');
	const output = file.endsWith('.astro')
		? transformAstro(source, file)
		: guardCss(source, file);
	if (output !== source) await writeFile(file, output);
}
