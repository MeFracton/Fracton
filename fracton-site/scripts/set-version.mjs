// Sets the app version everywhere it lives: npm run set-version 0.2.0
// Then commit and tag v0.2.0; the release workflow refuses a tag that doesn't match.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const version = String(process.argv[2] || '').replace(/^v/i, '');
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
if (!match) {
	console.error('Usage: npm run set-version <major.minor.patch>, e.g. 0.2.0');
	process.exit(1);
}
const [major, minor, patch] = match.slice(1).map(Number);
if (minor > 99 || patch > 99) throw new Error('Minor and patch go up to 99.');
// Android needs a whole number that grows with every release: 1.2.3 -> 10203.
const versionCode = (major * 10000) + (minor * 100) + patch;
if (versionCode <= 2) throw new Error('The Android version code must be above 2, the code of the first APKs.');

const update = async (file, change) => {
	const target = path.join(root, file);
	const before = await readFile(target, 'utf8');
	const after = change(before);
	if (after === before) {
		console.log(`[set-version] ${file} (already ${version})`);
		return;
	}
	await writeFile(target, after);
	console.log(`[set-version] ${file}`);
};
const replaceOnce = (text, pattern, replacement) => {
	if (!pattern.test(text)) throw new Error(`Pattern ${pattern} not found.`);
	return text.replace(pattern, replacement);
};

await update('package.json', (text) => replaceOnce(text, /("version":\s*")[^"]+(")/, `$1${version}$2`));
// package-lock.json: the project's own version, at the top and under packages[""].
await update('package-lock.json', (text) => {
	const lock = JSON.parse(text);
	lock.version = version;
	if (lock.packages?.['']) lock.packages[''].version = version;
	return `${JSON.stringify(lock, null, 2)}\n`;
});
await update('android/app/build.gradle', (text) => replaceOnce(
	replaceOnce(text, /versionCode \d+/, `versionCode ${versionCode}`),
	/versionName "[^"]*"/,
	`versionName "${version}"`,
));
await update('src-tauri/tauri.conf.json', (text) => {
	const config = JSON.parse(text);
	config.version = version;
	// A one-off Windows installer build number (0.1.0.2): drop it once the version moves on.
	const wix = config.bundle?.windows?.wix;
	if (wix?.version && !String(wix.version).startsWith(`${version}.`)) delete wix.version;
	return `${JSON.stringify(config, null, 2)}\n`;
});
await update('src-tauri/Cargo.toml', (text) => replaceOnce(text, /^version = "[^"]*"/m, `version = "${version}"`));

console.log(`[set-version] ${version} (Android version code ${versionCode})`);
console.log(`[set-version] Add the release notes to fastlane/metadata/android/en-US/changelogs/${versionCode}.txt`);
