import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveSamplesHandler, preloadLiveSampleRecords, startAutomaticSampleSync } from './live-samples-gateway.mjs';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const distRoot = path.resolve(projectRoot, 'dist');
// Sample images may sit in public/ (the repo layout), next to this app, or in a folder set by LIVE_SAMPLES_IMAGE_DIR.
const liveSampleImageRoots = [
	process.env.LIVE_SAMPLES_IMAGE_DIR,
	path.join(projectRoot, 'public', 'live-samples', 'images'),
	path.join(projectRoot, 'live-samples', 'images'),
].filter(Boolean).map((root) => path.resolve(projectRoot, root));
const defaultPort = 4321;

const argumentValue = (name) => {

	const exact = process.argv.find((argument) => argument === name);
	if (exact) return process.argv[process.argv.indexOf(exact) + 1];
	return process.argv.find((argument) => argument.startsWith(`${name}=`))?.slice(name.length + 1);
};

const port = Number(argumentValue('--port') || process.env.PORT || defaultPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid port: ${port}`);
const host = argumentValue('--host') || process.env.HOST || process.env.IP || '127.0.0.1';
if (!host || host.startsWith('-')) throw new Error(`Invalid host: ${host}`);

const contentTypes = {
	'.7z': 'application/x-7z-compressed',
	'.avif': 'image/avif',
	'.css': 'text/css; charset=utf-8',
	'.csv': 'text/csv; charset=utf-8',
	'.gif': 'image/gif',
	'.html': 'text/html; charset=utf-8',
	'.ico': 'image/x-icon',
	'.jpeg': 'image/jpeg',
	'.jpg': 'image/jpeg',
	'.js': 'text/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.map': 'application/json; charset=utf-8',
	'.mp3': 'audio/mpeg',
	'.mp4': 'video/mp4',
	'.pdf': 'application/pdf',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.txt': 'text/plain; charset=utf-8',
	'.webm': 'video/webm',
	'.webmanifest': 'application/manifest+json; charset=utf-8',
	'.webp': 'image/webp',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
	'.xml': 'application/xml; charset=utf-8',
	'.wasm': 'application/wasm',
};

const gatewayPaths = new Set([
	'/api/live-samples',
	'/api/live-samples/status',
	'/api/live-samples/pill-index',
	'/api/live-samples/alerts',
	'/api/live-samples/statistics',
	'/api/live-sample-detail',
	'/api/live-sample-image',
	'/api/live-sample-pdf-image',
	'/api/live-sample-pdf-info',
	'/api/substancewiki-profiles',
]);

const responseError = (response, statusCode, message) => {
	if (response.headersSent) {
		response.destroy();
		return;
	}
	response.statusCode = statusCode;
	response.setHeader('Content-Type', 'text/plain; charset=utf-8');
	response.end(message);
};

const serveStatic = async (request, response) => {
	let pathname;
	try {
		pathname = new URL(request.url || '/', 'http://localhost').pathname;
	} catch {
		responseError(response, 400, 'Bad request');
		return;
	}

	let relativePath;
	try {
		relativePath = decodeURIComponent(pathname).replace(/^\/+/, '');
	} catch {
		responseError(response, 400, 'Bad request');
		return;
	}
	if (relativePath.includes('\0')) {
		responseError(response, 400, 'Bad request');
		return;
	}

	const candidate = path.resolve(distRoot, relativePath);
	const relativeToRoot = path.relative(distRoot, candidate);
	if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
		responseError(response, 403, 'Forbidden');
		return;
	}

	const candidates = [];
	if (/^live-samples\/images(?:\/|$)/i.test(relativePath)) {
		const imageRelativePath = relativePath.replace(/^live-samples\/images\/?/i, '');
		for (const imageRoot of liveSampleImageRoots) {
			const imageCandidate = path.resolve(imageRoot, imageRelativePath);
			const relativeToImageRoot = path.relative(imageRoot, imageCandidate);
			if (imageRelativePath && !relativeToImageRoot.startsWith('..') && !path.isAbsolute(relativeToImageRoot)) candidates.push(imageCandidate);
		}
	}
	if (relativePath && !relativePath.endsWith('/')) {
		candidates.push(candidate);
		// Static output can emit /404 as 404.html; resolve extensionless requests to the file.
		candidates.push(`${candidate}.html`);
	}
	candidates.push(path.join(candidate, 'index.html'));
	if (!relativePath) candidates.unshift(path.join(distRoot, 'index.html'));

	let filePath = null;
	let fileStat = null;
	for (const candidatePath of candidates) {
		try {
			const candidateStat = await stat(candidatePath);
			if (candidateStat.isFile()) {
				filePath = candidatePath;
				fileStat = candidateStat;
				break;
			}
		} catch (error) {
			if (error?.code !== 'ENOENT') {
				responseError(response, 500, 'Could not read the production build');
				return;
			}
		}
	}

	if (!filePath || !fileStat) {
		// Unknown pages get the app's own page-not-found screen, still with a 404 status.
		const notFoundPath = path.join(distRoot, '404.html');
		const notFoundStat = request.method === 'GET' || request.method === 'HEAD'
			? await stat(notFoundPath).catch(() => null)
			: null;
		if (!notFoundStat?.isFile()) {
			responseError(response, 404, 'Not found');
			return;
		}
		response.statusCode = 404;
		response.setHeader('Content-Type', 'text/html; charset=utf-8');
		response.setHeader('Content-Length', String(notFoundStat.size));
		response.setHeader('Cache-Control', 'no-cache');
		if (request.method === 'HEAD') {
			response.end();
			return;
		}
		createReadStream(notFoundPath).pipe(response);
		return;
	}

	response.statusCode = 200;
	response.setHeader('Content-Type', contentTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
	response.setHeader('Content-Length', String(fileStat.size));
	// Browsers request single byte ranges for video startup and seeking.
	let range;
	if (filePath.endsWith('.mp4')) {
		response.setHeader('Accept-Ranges', 'bytes');
		const match = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.range || '');
		if (request.method === 'GET' && match && (match[1] || match[2]) && !request.headers['if-range']) {
			const size = fileStat.size;
			const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
			const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
			if (start > end) {
				response.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Content-Length': 0 });
				response.end();
				return;
			}
			range = { start, end };
			response.statusCode = 206;
			response.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
			response.setHeader('Content-Length', String(end - start + 1));
		}
	}
	// Hashed assets cache forever; HTML and the service worker are revalidated.
	if (/\.(?:[a-f0-9]{8,})\.[^./]+$/i.test(path.basename(filePath))) {
		response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
	} else if (path.basename(filePath) === 'sw.js' || path.basename(filePath) === 'manifest.webmanifest') {
		response.setHeader('Cache-Control', 'no-cache');
	} else {
		// Keep the shell available for standalone launches while the local bridge is down.
		response.setHeader('Cache-Control', 'public, max-age=60, stale-if-error=31536000');
	}
	if (request.method === 'HEAD') {
		response.end();
		return;
	}
	const stream = createReadStream(filePath, range);
	response.on('close', () => stream.destroy());
	stream.on('error', () => response.destroy()).pipe(response);
};

const gatewayHandler = createLiveSamplesHandler();
preloadLiveSampleRecords();
/*
 * The journal lives in this origin's storage, so the page is kept from loading code from
 * anywhere else and from being framed by other origins (same-origin framing is allowed for
 * the desktop Settings pop-up). Images, media and PDFs stay open to https: because
 * drug-checking services host sample photos on their own domains and the app falls back to
 * them when the local proxy has no copy. Inline scripts and styles are allowed because the
 * pages are built with them; 'wasm-unsafe-eval' is required by the Argon2id implementation.
 */
const CONTENT_SECURITY_POLICY = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob: https:",
	"media-src 'self' data: blob: https:",
	"font-src 'self' data:",
	"connect-src 'self' data: blob: https:",
	"worker-src 'self' blob:",
	"frame-src 'self' blob: https:",
	"form-action 'self'",
	"base-uri 'self'",
	"object-src 'none'",
	"frame-ancestors 'self'",
].join('; ');

const setSecurityHeaders = (response) => {
	response.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
	response.setHeader('X-Content-Type-Options', 'nosniff');
	response.setHeader('X-Frame-Options', 'SAMEORIGIN');
	response.setHeader('Referrer-Policy', 'no-referrer');
	response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
	response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=(), browsing-topics=()');
	// Only meaningful over https; browsers ignore it on plain http, including local testing.
	response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
};

const server = createServer((request, response) => {
	setSecurityHeaders(response);
	// www. is a separate site to browsers (own install, offline copy and journal), so send it to the main address.
	const host = String(request.headers.host || '');
	if (/^www\./i.test(host)) {
		response.statusCode = 301;
		response.setHeader('Location', `https://${host.slice(4)}${request.url || '/'}`);
		response.end();
		return;
	}
	const pathname = String(request.url || '').split('?', 1)[0];
	if (gatewayPaths.has(pathname)) {
		void gatewayHandler(request, response, () => serveStatic(request, response)).catch((error) => {
			console.error('[serve:pwa] Live-sample request failed:', error);
			responseError(response, 500, 'The live-sample gateway could not complete this request.');
		});
		return;
	}
	void serveStatic(request, response).catch((error) => {
		console.error('[serve:pwa] Static request failed:', error);
		responseError(response, 500, 'The production build could not complete this request.');
	});
});

server.requestTimeout = 0;
server.headersTimeout = 30_000;
server.keepAliveTimeout = 5_000;
server.on('clientError', (_error, socket) => {
	if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
});

try {
	const distStat = await stat(distRoot);
	if (!distStat.isDirectory()) throw new Error(`${distRoot} is not a directory`);
} catch {
	throw new Error(`No production build found at ${distRoot}. Run npm run build:pwa first.`);
}

server.listen(port, host, () => {
	const displayHost = host === '0.0.0.0' || host === '::' ? 'the PC LAN address' : host;
	console.log(`[serve:pwa] Production PWA: http://${displayHost}:${port}/substances/`);
	console.log('[serve:pwa] Serving the built site locally; live samples remain runtime-served by the local gateway.');
});
startAutomaticSampleSync(server);

const close = () => server.close(() => process.exit(0));
process.once('SIGINT', close);
process.once('SIGTERM', close);
