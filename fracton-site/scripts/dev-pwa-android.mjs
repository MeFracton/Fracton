import { execFile, spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const astroCli = path.join(projectRoot, 'node_modules', 'astro', 'bin', 'astro.mjs');
const defaultPort = 4321;

const argumentValue = (name) => {
	const exact = process.argv.find((argument) => argument === name);
	if (exact) {
		const index = process.argv.indexOf(exact);
		return process.argv[index + 1];
	}
	const prefix = `${name}=`;
	return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
};

const port = Number(argumentValue('--port') || defaultPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
	throw new Error(`Invalid port: ${port}`);
}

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

try {
	await runAdb(['reverse', `tcp:${port}`, `tcp:${port}`]);
} catch (error) {
	console.error('[dev:pwa:android] Could not create the Android port reverse.');
	console.error(String(error?.message || error));
	console.error('Connect and authorize the Android device with USB debugging or Wireless debugging, then run this command again.');
	process.exitCode = 1;
	process.exit();
}

console.log(`[dev:pwa:android] Phone URL: http://localhost:${port}/substances/`);
console.log('[dev:pwa:android] The phone is being served from this PC; no build or upload is performed.');

const forwardedArgs = process.argv.slice(2).filter((argument, index, args) => {
	if (argument === '--port') return false;
	if (index > 0 && args[index - 1] === '--port') return false;
	return !argument.startsWith('--port=');
});
if (!forwardedArgs.some((argument) => argument === '--host' || argument.startsWith('--host='))) {
	forwardedArgs.unshift('--host', '127.0.0.1');
}

const child = spawn(process.execPath, [astroCli, 'dev', '--port', String(port), ...forwardedArgs], {
	cwd: projectRoot,
	env: {
		...process.env,
		FRACTON_PWA_DEV: '1',
		// Stay in the foreground: Astro's background launcher has a 30-second startup limit.
		ASTRO_DEV_BACKGROUND: '1',
	},
	stdio: 'inherit',
});

const forwardSignal = (signal) => child.kill(signal);
process.once('SIGINT', () => forwardSignal('SIGINT'));
process.once('SIGTERM', () => forwardSignal('SIGTERM'));

child.once('error', (error) => {
	console.error(`[dev:pwa:android] Could not start Astro: ${error.message}`);
	process.exitCode = 1;
});

child.once('exit', (code, signal) => {
	if (signal) process.exitCode = 1;
	else if (typeof code === 'number') process.exitCode = code;
});
