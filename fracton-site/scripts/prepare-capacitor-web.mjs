import { cp, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const sourceRoot = path.join(projectRoot, 'dist');
const destinationRoot = path.join(projectRoot, 'dist-capacitor');
const excludedRoots = ['live-samples', 'downloads', 'videos'].map((dir) => path.join(sourceRoot, dir));

const isInside = (parent, candidate) => {
	const relative = path.relative(parent, candidate);
	return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
};

if (!isInside(projectRoot, destinationRoot) || sourceRoot === destinationRoot) {
	throw new Error('Refusing to prepare Capacitor assets outside the project staging directory.');
}

const sourceIndex = path.join(sourceRoot, 'index.html');
try {
	if (!(await stat(sourceIndex)).isFile()) throw new Error();
} catch {
	throw new Error('dist/index.html is missing. Run the web build before preparing Capacitor assets.');
}

await rm(destinationRoot, { recursive: true, force: true });
await mkdir(destinationRoot, { recursive: true });
await cp(sourceRoot, destinationRoot, {
	recursive: true,
	force: true,
	filter(source) {
		return !excludedRoots.some((excluded) => source === excluded || isInside(excluded, source));
	},
});

console.log('Prepared dist-capacitor without server-owned live-sample media.');
