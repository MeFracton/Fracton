import crypto from 'node:crypto';
import fs from 'node:fs';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const androidRoot = path.join(projectRoot, 'android');
const pkg = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
const version = pkg.version || '0.1.0';

const firstExisting = (candidates) => candidates.find((candidate) => candidate && fs.existsSync(candidate)) || '';
const javaBinName = process.platform === 'win32' ? 'java.exe' : 'java';
const hasJavaBin = (dir) => Boolean(dir && fs.existsSync(path.join(dir, 'bin', javaBinName)));

const javaHome = [
	process.env.JAVA_HOME,
	'C:\\Program Files\\Android\\Android Studio\\jbr',
	'C:\\Program Files\\Android\\Android Studio1\\jbr',
	path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Android Studio', 'jbr'),
].find(hasJavaBin) || '';

const androidHome = firstExisting([
	process.env.ANDROID_HOME,
	process.env.ANDROID_SDK_ROOT,
	path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk'),
	path.join(process.env.HOME || '', 'Android', 'Sdk'),
	path.join(process.env.HOME || '', 'Library', 'Android', 'sdk'),
]);

if (!javaHome) {
	throw new Error('Could not locate a JDK (set JAVA_HOME or install Android Studio).');
}
if (!androidHome) {
	throw new Error('Could not locate the Android SDK (set ANDROID_HOME or install Android Studio SDK).');
}

const buildEnv = {
	...process.env,
	JAVA_HOME: javaHome,
	ANDROID_HOME: androidHome,
	ANDROID_SDK_ROOT: androidHome,
	PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH || ''}`,
};

const run = (command, args, { cwd = projectRoot, shell = false } = {}) =>
	new Promise((resolve, reject) => {
		const child = spawn(command, args, { cwd, stdio: 'inherit', env: buildEnv, shell });
		child.once('error', reject);
		child.once('exit', (code, signal) => {
			if (code === 0) resolve();
			else reject(new Error(`${command} ${args.join(' ')} failed (${signal || code || 'unknown'})`));
		});
	});

console.log(`[android:apk] Using JAVA_HOME=${javaHome}`);
console.log(`[android:apk] Using ANDROID_HOME=${androidHome}`);

const skipWeb = process.argv.includes('--skip-web');
// --play: an app bundle (.aab) for Google Play, which installs the updates itself.
const forPlay = process.argv.includes('--play');
if (forPlay) buildEnv.PUBLIC_FRACTON_DISTRIBUTION = 'play';

if (!skipWeb) {
	// 1. Build the Capacitor web bundle (without server-only media).
	await run(process.execPath, [path.join(projectRoot, 'scripts', 'build-capacitor.mjs')]);

	// 2. Sync it and the plugins into the Android project.
	const capBin = path.join(projectRoot, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');
	await run(process.execPath, [capBin, 'sync', 'android']);
}

// 3. Build the signed release APK (or, with --play, the app bundle).
const gradlew = process.platform === 'win32'
	? path.join(androidRoot, 'gradlew.bat')
	: path.join(androidRoot, 'gradlew');
await run(
	gradlew,
	[forPlay ? 'bundleRelease' : 'assembleRelease', '-Porg.gradle.java.installations.fromEnv=JAVA_HOME'],
	{ cwd: androidRoot, shell: process.platform === 'win32' },
);

// 4. Copy the APK (or bundle) to public/downloads/ (git-ignored).
const builtApk = forPlay
	? path.join(androidRoot, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab')
	: path.join(androidRoot, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!fs.existsSync(builtApk)) {
	throw new Error(`Expected build output not found at ${builtApk}`);
}

const outDir = path.join(projectRoot, 'public', 'downloads');
const outFile = forPlay ? `Fracton_${version}_play.aab` : `Fracton_${version}_android.apk`;
const outPath = path.join(outDir, outFile);
await mkdir(outDir, { recursive: true });
await copyFile(builtApk, outPath);

const bytes = await readFile(outPath);
const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
console.log(`[android:apk] Wrote public/downloads/${outFile} (${(bytes.length / 1024 / 1024).toFixed(1)} MB)`);
console.log(`[android:apk] SHA-256: ${sha256}`);
