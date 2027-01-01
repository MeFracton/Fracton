// Keeps fracton.me up to date. A cron job on the web host runs this every few minutes: when GitHub has a newer
// website (.github/workflows/website.yml), it is installed here. The version before it is kept, and comes back by
// itself when the new one doesn't work. See docs/website-updates.md.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(import.meta.url);
const app = path.resolve(path.dirname(script), '..');
const webRoot = process.env.FRACTON_WEB_ROOT || path.join(app, '..', 'fracton.me');
const backups = process.env.FRACTON_BACKUPS || path.join(app, '..', 'fracton-backups');
const release = process.env.FRACTON_RELEASE_URL || 'https://github.com/MeFracton/Fracton/releases/download/website';
const site = process.env.FRACTON_SITE_URL || 'https://fracton.me';
const staging = path.join(app, 'tmp', 'update');
const statePath = path.join(app, 'installed.json');

// All a version consists of. The samples, their photos and the host's own .htaccess are never touched.
const PARTS = ['scripts', 'src/lib', 'data/statistics', 'public/substance-search.json', 'dist'];
const KEPT_BACKUPS = 3;
// Only written after an update, so GitHub can see how it went.
const VERSION_FILE = 'site-version.json';
// What has to answer before an update counts as working.
const CHECKS = ['/samples/', '/api/live-samples?view=pills', '/api/live-samples/alerts', '/api/live-samples/statistics?file=overview'];

const log = (message) => console.log(`${new Date().toISOString()} ${message}`);
const readJson = (file) => readFile(file, 'utf8').then(JSON.parse).catch(() => ({}));
const saveState = async (state) => {
	await writeFile(`${statePath}.new`, JSON.stringify(state));
	await rename(`${statePath}.new`, statePath);
};
const download = async (name) => {
	const response = await fetch(`${release}/${name}`, { signal: AbortSignal.timeout(10 * 60_000) });
	// A missing file means that GitHub is just replacing it, or that there is no website yet.
	if (response.status === 404) return null;
	if (!response.ok) throw new Error(`Could not download ${name}: ${response.status}`);
	return Buffer.from(await response.arrayBuffer());
};
const run = (command, args, cwd = staging) => {
	const { status, error } = spawnSync(command, args, { cwd, stdio: 'inherit' });
	if (status !== 0) throw error || new Error(`${path.basename(command)} ${args[0]} stopped with code ${status}`);
};
const filesIn = async (folder) => (await readdir(folder, { recursive: true, withFileTypes: true }))
	.filter((entry) => entry.isFile())
	.map((entry) => path.relative(folder, path.join(entry.parentPath || entry.path, entry.name)).replaceAll('\\', '/'));

/** Puts a built site in the web root: pages after the files they use, the service worker last. */
const publish = async (from) => {
	const order = (file) => (file === 'sw.js' ? 2 : file.endsWith('.html') ? 1 : 0);
	const files = (await filesIn(from)).filter((file) => path.basename(file) !== '.htaccess' && file !== VERSION_FILE).sort((a, b) => order(a) - order(b));
	for (const file of files) {
		const source = path.join(from, file), target = path.join(webRoot, file);
		const same = await Promise.all([readFile(source), readFile(target)]).then(([a, b]) => a.equals(b)).catch(() => false);
		if (same) continue;
		await mkdir(path.dirname(target), { recursive: true });
		await copyFile(source, `${target}.new`);
		await rename(`${target}.new`, target);
	}
	return files;
};
const restart = async () => {
	await mkdir(path.join(app, 'tmp'), { recursive: true });
	await writeFile(path.join(app, 'tmp', 'restart.txt'), `restart ${Date.now()}\n`);
};

const unpack = async (latest) => {
	const archive = await download(latest.file);
	if (!archive || createHash('sha256').update(archive).digest('hex') !== latest.sha256) throw new Error('The download is incomplete.');
	await rm(staging, { recursive: true, force: true });
	await mkdir(staging, { recursive: true });
	await writeFile(path.join(staging, 'website.tar.gz'), archive);
	run('tar', ['-xzf', 'website.tar.gz']);
	for (const part of PARTS) if (!existsSync(path.join(staging, part))) throw new Error(`${part} is missing from the download.`);
};

/** Makes what the new version reads from the samples while the old one still runs, so nothing is missing after the switch. */
const prepare = async () => {
	for (const folder of ['data/live-samples', 'public/live-samples']) {
		await symlink(path.join(app, folder), path.join(staging, folder), 'junction');
	}
	run(process.execPath, ['scripts/generate-sample-statistics.mjs', '--dataset']);
	run(process.execPath, ['scripts/pill-library.mjs']);
	run(process.execPath, ['--input-type=module', '--eval', `
		const { prepareGatewaySampleRecords, prepareSampleAlerts } = await import('./scripts/live-samples-gateway.mjs');
		await prepareGatewaySampleRecords();
		await prepareSampleAlerts();
		process.exit(0);
	`]);
};

/** Moves the parts in `from` into use and what they replace to `to`. */
const swap = async (from, to) => {
	for (const part of PARTS) {
		if (!existsSync(path.join(from, part))) continue;
		if (existsSync(path.join(app, part))) {
			await mkdir(path.dirname(path.join(to, part)), { recursive: true });
			await rename(path.join(app, part), path.join(to, part));
		}
		await mkdir(path.dirname(path.join(app, part)), { recursive: true });
		await rename(path.join(from, part), path.join(app, part));
	}
};

const checkSite = async () => {
	let problem = '';
	for (const end = Date.now() + 5 * 60_000; Date.now() < end; await wait(10_000)) {
		problem = '';
		for (const address of CHECKS) {
			const response = await fetch(site + address, { signal: AbortSignal.timeout(90_000) }).catch((error) => ({ ok: false, status: error.message }));
			if (!response.ok || !await response.text().catch(() => '')) problem ||= `${address} answered ${response.status}`;
		}
		if (!problem) return;
	}
	throw new Error(`The new version doesn't work: ${problem}`);
};

const install = async () => {
	const state = await readJson(statePath), latest = JSON.parse(String(await download('website.json') || '{}'));
	if (!latest.commit || latest.commit === state.commit || latest.build === state.failed) return;
	log(`Installing ${latest.version} (${latest.commit.slice(0, 7)}).`);
	const backup = path.join(backups, new Date().toISOString().replace(/\D/g, '').slice(0, 14));
	let switched = false;
	try {
		await unpack(latest);
		await prepare();
		await mkdir(backup, { recursive: true });
		const before = existsSync(path.join(app, 'dist')) ? await filesIn(path.join(app, 'dist')) : [];
		switched = true;
		await swap(staging, backup);
		const now = new Set(await publish(path.join(app, 'dist')));
		await restart();
		await checkSite();
		// Open tabs may still ask for files of the version before this one, so those go one update later.
		for (const file of state.retired || []) if (!now.has(file)) await rm(path.join(webRoot, file), { force: true });
		const retired = before.filter((file) => !now.has(file) && path.basename(file) !== '.htaccess');
		await saveState({ version: latest.version, commit: latest.commit, build: latest.build, installedAt: new Date().toISOString(), backup, retired });
		await writeFile(path.join(webRoot, VERSION_FILE), JSON.stringify({ version: latest.version, commit: latest.commit }));
		log(`fracton.me is on ${latest.version}. The version before it is in ${backup}.`);
	} catch (error) {
		log(`Not installed: ${error.message}`);
		if (switched) {
			await swap(backup, path.join(staging, 'failed'));
			await publish(path.join(app, 'dist'));
			await restart();
			await rm(backup, { recursive: true, force: true });
			log('The version before it is back.');
		}
		await saveState({ ...state, failed: latest.build });
		await writeFile(path.join(webRoot, VERSION_FILE), JSON.stringify({ version: state.version, commit: state.commit, failed: latest.build }));
		process.exitCode = 1;
	}
	await rm(staging, { recursive: true, force: true });
	const old = existsSync(backups) ? (await readdir(backups)).filter((name) => /^\d{14}$/.test(name)).sort().slice(0, -KEPT_BACKUPS) : [];
	for (const name of old) await rm(path.join(backups, name), { recursive: true, force: true });
};

if (process.argv.includes('--install')) await install();
else {
	const state = await readJson(statePath), latest = JSON.parse(String(await download('website.json').catch(() => null) || '{}'));
	if (latest.commit && latest.commit !== state.commit && latest.build !== state.failed) {
		// The daily sample update uses this lock too, so the two never run at the same time.
		await mkdir(path.join(app, 'tmp'), { recursive: true });
		process.exitCode = spawnSync('flock', ['-w', '7200', path.join(app, 'tmp', 'sync.lock'), process.execPath, script, '--install'], { cwd: app, stdio: 'inherit' }).status ?? 1;
	}
}
