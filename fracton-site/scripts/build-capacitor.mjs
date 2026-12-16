import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const publicRoot = path.join(projectRoot, 'public');
const nativePublicRoot = path.join(projectRoot, 'public-capacitor');
const excludedRoots = [
	path.join(publicRoot, 'live-samples'),
	path.join(publicRoot, 'downloads'),
	path.join(publicRoot, 'videos'),
];
const node = process.execPath;

const isInside = (parent, candidate) => {
	const relative = path.relative(parent, candidate);
	return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
};

const runNode = (args, extraEnvironment = {}) => new Promise((resolve, reject) => {
	const child = spawn(node, args, {
		cwd: projectRoot,
		stdio: 'inherit',
		env: { ...process.env, ...extraEnvironment },
	});
	child.once('error', reject);
	child.once('exit', (code, signal) => {
		if (code === 0) resolve();
		else reject(new Error(`Native web build command failed (${signal || code || 'unknown'}).`));
	});
});

if (!isInside(projectRoot, nativePublicRoot)) {
	throw new Error('Refusing to prepare native public assets outside the project.');
}

await runNode([path.join(projectRoot, 'scripts/generate-client-reference-data.mjs')]);
await rm(nativePublicRoot, { recursive: true, force: true });
await mkdir(nativePublicRoot, { recursive: true });
await cp(publicRoot, nativePublicRoot, {
	recursive: true,
	force: true,
	filter(source) {
		return !excludedRoots.some((excluded) => source === excluded || isInside(excluded, source));
	},
});

await runNode(
	[path.join(projectRoot, 'node_modules/astro/bin/astro.mjs'), 'build'],
	{ FRACTON_CAPACITOR_BUILD: '1' },
);
