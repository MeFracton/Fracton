import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const astroCli = path.join(projectRoot, 'node_modules', 'astro', 'bin', 'astro.mjs');

const forwardedArgs = process.argv.slice(2);
const hasHostFlag = forwardedArgs.some((argument) => argument === '--host' || argument.startsWith('--host='));
if (!hasHostFlag) forwardedArgs.unshift('--host', '127.0.0.1');

const child = spawn(process.execPath, [astroCli, 'dev', ...forwardedArgs], {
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
	console.error(`[dev:pwa] Could not start Astro: ${error.message}`);
	process.exitCode = 1;
});

child.once('exit', (code, signal) => {
	if (signal) process.exitCode = 1;
	else if (typeof code === 'number') process.exitCode = code;
});
