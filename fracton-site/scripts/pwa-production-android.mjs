import { execFile, spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const productionServer = path.join(projectRoot, 'scripts', 'serve-production-pwa.mjs');
const defaultPort = 4321;

const argumentValue = (name) => {
	const exact = process.argv.find((argument) => argument === name);
	if (exact) return process.argv[process.argv.indexOf(exact) + 1];
	return process.argv.find((argument) => argument.startsWith(`${name}=`))?.slice(name.length + 1);
};

const port = Number(argumentValue('--port') || defaultPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid port: ${port}`);

const run = (command, args, options = {}) => new Promise((resolve, reject) => {
	const child = spawn(command, args, { cwd: projectRoot, stdio: 'inherit', ...options });
	child.once('error', reject);
	child.once('exit', (code, signal) => {
		if (signal) reject(new Error(`${command} was terminated by ${signal}`));
		else if (code !== 0) reject(new Error(`${command} exited with code ${code}`));
		else resolve();
	});
});

const accessIfFile = async (candidate) => {
	try {
		await access(candidate);
		return candidate;
	} catch {
		return null;
	}
};

const sdkRoots = [
	process.env.ANDROID_HOME,
	process.env.ANDROID_SDK_ROOT,
	process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : null,
].filter(Boolean);

let adbPath = process.platform === 'win32' ? 'adb.exe' : 'adb';
for (const sdkRoot of sdkRoots) {
	const candidate = await accessIfFile(path.join(sdkRoot, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'));
	if (candidate) {
		adbPath = candidate;
		break;
	}
}

const runAdb = (args) => new Promise((resolve, reject) => {
	execFile(adbPath, args, { cwd: projectRoot }, (error, stdout, stderr) => {
		if (error) {
			reject(new Error((stderr || stdout || error.message).trim()));
			return;
		}
		resolve(stdout.trim());
	});
});

console.log('[pwa:android] Building the production PWA. This can take a while because it processes the complete site.');
try {
	// On Windows npm is a PowerShell shim Node can't spawn, so run npm's CLI through Node.
	const npmCli = process.env.npm_execpath
		|| path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
	await run(process.execPath, [npmCli, 'run', 'build:pwa']);
} catch (error) {
	console.error(`[pwa:android] Production build failed: ${String(error?.message || error)}`);
	process.exitCode = 1;
	process.exit();
}

try {
	await runAdb(['reverse', `tcp:${port}`, `tcp:${port}`]);
} catch (error) {
	console.error('[pwa:android] Could not create the Android port reverse.');
	console.error(String(error?.message || error));
	console.error('Connect and authorize the Android device with USB debugging or Wireless debugging, then run this command again.');
	process.exitCode = 1;
	process.exit();
}

console.log(`[pwa:android] Phone URL: http://localhost:${port}/`);
console.log('[pwa:android] Install this URL from Chrome to test the production PWA. The website is precached; live samples stay runtime-served.');

const child = spawn(process.execPath, [productionServer, '--port', String(port)], {
	cwd: projectRoot,
	env: { ...process.env, NODE_ENV: 'production' },
	stdio: 'inherit',
});

const forwardSignal = (signal) => child.kill(signal);
process.once('SIGINT', () => forwardSignal('SIGINT'));
process.once('SIGTERM', () => forwardSignal('SIGTERM'));

child.once('error', (error) => {
	console.error(`[pwa:android] Could not start the production server: ${error.message}`);
	process.exitCode = 1;
});
child.once('exit', (code, signal) => {
	if (signal) process.exitCode = 1;
	else if (typeof code === 'number') process.exitCode = code;
});
