// @ts-check
import { defineConfig } from 'astro/config';
import { createReadStream, statSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import AstroPWA from '@vite-pwa/astro';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveSamplesHandler, startAutomaticSampleSync } from './scripts/live-samples-gateway.mjs';
import { touchHover } from './scripts/touch-hover.mjs';

const LIVE_SAMPLES_GATEWAY_URL = new URL('./scripts/live-samples-gateway.mjs', import.meta.url);
const LIVE_SAMPLES_GATEWAY_PATH = fileURLToPath(LIVE_SAMPLES_GATEWAY_URL);
const IS_CAPACITOR_BUILD = process.env.FRACTON_CAPACITOR_BUILD === '1';
const IS_PWA_DEV = process.env.FRACTON_PWA_DEV === '1';
const LIVE_SAMPLE_IMAGE_PREFIX = '/live-samples/images/';
const LIVE_SAMPLE_IMAGE_ROOT = path.resolve(fileURLToPath(new URL('./public/live-samples/images/', import.meta.url)));
/** @param {string} filePath */
const liveSampleImageContentType = (filePath) => ({
	'.avif': 'image/avif',
	'.bin': 'application/octet-stream',
	'.gif': 'image/gif',
	'.jpeg': 'image/jpeg',
	'.jpg': 'image/jpeg',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.webp': 'image/webp',
}[path.extname(filePath).toLowerCase()] || 'application/octet-stream');

/**
 * @param {string} pathname
 * @param {import('node:http').ServerResponse} response
 * @param {import('vite').Connect.NextFunction} next
 */
const serveLocalLiveSampleImage = async (pathname, response, next) => {
	let relativePath;
	try {
		relativePath = decodeURIComponent(pathname.slice(LIVE_SAMPLE_IMAGE_PREFIX.length));
	} catch {
		return next();
	}
	if (!relativePath || relativePath.includes('\0')) return next();
	const filePath = path.resolve(LIVE_SAMPLE_IMAGE_ROOT, relativePath);
	const relativeToRoot = path.relative(LIVE_SAMPLE_IMAGE_ROOT, filePath);
	if (!relativeToRoot || relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) return next();
	try {
		const fileStat = await stat(filePath);
		if (!fileStat.isFile()) return next();
		response.statusCode = 200;
		response.setHeader('Cache-Control', 'no-store');
		response.setHeader('Content-Type', liveSampleImageContentType(filePath));
		response.setHeader('Content-Length', String(fileStat.size));
		createReadStream(filePath).on('error', () => response.destroy()).pipe(response);
		return;
	} catch (error) {
		if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return next();
		return next(error);
	}
};

/** @returns {import('astro').AstroIntegration} */
const navigationMotionPlugin = () => ({
	name: 'fracton-navigation-motion',
	hooks: {
		'astro:config:setup': ({ injectScript }) => {
			injectScript('page', `import '/src/scripts/navigation-motion.js';`);
		},
	},
});

/**
 * The website remains a static Astro/PWA build. During local development we
 * mount the live-sample gateway into Astro's same-origin dev server so the
 * browser can request first-party source data without a CORS workaround.
 * Production deployments can run the same gateway as a small sidecar and
 * reverse-proxy /api/live-samples to it.
 * @returns {import('astro').AstroIntegration}
 */
const liveSamplesDevGateway = () => ({
	name: 'fracton-live-samples-dev-gateway',
	hooks: {
		'astro:server:setup': ({ server }) => {
			let handler = createLiveSamplesHandler();
			startAutomaticSampleSync(server.httpServer || server);
			let gatewayVersion = 0;
			let gatewayMtime = statSync(LIVE_SAMPLES_GATEWAY_PATH).mtimeMs;
			/** @type {Promise<void> | null} */
			let gatewayReload = null;
			const reloadGatewayIfChanged = () => {
				let nextMtime = gatewayMtime;
				try {
					nextMtime = statSync(LIVE_SAMPLES_GATEWAY_PATH).mtimeMs;
				} catch {
					return Promise.resolve();
				}
				if (nextMtime === gatewayMtime) return Promise.resolve();
				if (gatewayReload) return gatewayReload;
				gatewayVersion += 1;
				gatewayReload = import(/* @vite-ignore */ LIVE_SAMPLES_GATEWAY_URL.href + '?v=' + gatewayVersion)
					.then((module) => {
						handler = module.createLiveSamplesHandler();
						gatewayMtime = nextMtime;
					})
					.catch(() => {})
					.finally(() => {
						gatewayReload = null;
					});
				return gatewayReload;
			};
			server.watcher?.on('change', (changedPath) => {
				if (path.resolve(String(changedPath)) !== path.resolve(LIVE_SAMPLES_GATEWAY_PATH)) return;
				void reloadGatewayIfChanged();
			});
			server.middlewares.use(async (request, response, next) => {
				const pathname = String(request.url || '').split('?', 1)[0];
				if (pathname.startsWith(LIVE_SAMPLE_IMAGE_PREFIX)) return serveLocalLiveSampleImage(pathname, response, next);
				if (pathname !== '/api/live-samples'
					&& pathname !== '/api/live-samples/status'
					&& pathname !== '/api/live-samples/pill-index'
					&& pathname !== '/api/live-samples/statistics'
					&& pathname !== '/api/live-samples/alerts'
					&& pathname !== '/api/live-sample-detail'
					&& pathname !== '/api/live-sample-image'
					&& pathname !== '/api/live-sample-pdf-image'
					&& pathname !== '/api/live-sample-pdf-info'
					&& pathname !== '/api/substancewiki-profiles') return next();
				await reloadGatewayIfChanged();
				return handler(request, response, next);
			});
		},
	},
});

/** @type {Partial<import('vite-plugin-pwa').ManifestOptions>} */
const PWA_MANIFEST = {
	// Preserve the app's existing start_url-based identity for installation.
	id: '/substances/',
	name: 'Fracton',
	short_name: 'Fracton',
	description: 'Local-first substance reference, public drug-checking samples, combination checker, and private experience journal.',
	// Match the document's dark first-paint fallback. Once the page loads,
	// its theme-color meta overrides this with the user's resolved theme.
	theme_color: '#11161c',
	background_color: '#11161c',
	display: 'standalone',
	orientation: 'portrait',
	scope: '/',
	start_url: '/substances/',
	categories: ['education', 'medical', 'reference'],
	icons: [
		{ src: '/pwa-64x64.png?v=3', sizes: '64x64', type: 'image/png', purpose: 'any' },
		{ src: '/pwa-192x192.png?v=3', sizes: '192x192', type: 'image/png', purpose: 'any' },
		{ src: '/pwa-512x512.png?v=3', sizes: '512x512', type: 'image/png', purpose: 'any' },
		{ src: '/maskable-icon-512x512.png?v=3', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
	],
};

/**
 * The PWA plugin only emits the manifest in builds (its dev mode also brings a
 * service worker, which ordinary development deliberately removes). Without a
 * manifest Chrome and Edge treat localhost as not installable, so serve the
 * same manifest in dev with the icons the build generates.
 * @returns {import('astro').AstroIntegration}
 */
const devManifest = () => ({
	name: 'fracton-dev-manifest',
	hooks: {
		'astro:server:setup': ({ server }) => {
			const body = JSON.stringify(PWA_MANIFEST);
			server.middlewares.use((request, response, next) => {
				if (IS_PWA_DEV || String(request.url || '').split('?', 1)[0] !== '/manifest.webmanifest') return next();
				response.statusCode = 200;
				response.setHeader('Content-Type', 'application/manifest+json');
				response.setHeader('Cache-Control', 'no-store');
				response.end(body);
			});
		},
	},
});

// https://astro.build/config
export default defineConfig({
	site: 'https://fracton.me',
	publicDir: IS_CAPACITOR_BUILD ? './public-capacitor' : './public',
	outDir: IS_CAPACITOR_BUILD ? './dist-capacitor' : './dist',
	// Explicit, so prefetch() in app-runtime keeps working: hovered links load before the click.
	prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
	vite: {
		plugins: [tailwindcss()],
		css: { postcss: { plugins: [touchHover()] } },
		// Dev only: these are imported lazily (desktop, crypto, charts, native
		// plugins), so Vite found them mid-session, re-bundled, and answered
		// already-open pages with "504 Outdated Optimize Dep". Bundle them up front.
		optimizeDeps: {
			include: [
				'@capacitor/app', '@capacitor/core', '@capacitor/keyboard', '@capacitor/local-notifications',
				'@capacitor/status-bar', '@capawesome/capacitor-android-edge-to-edge-support',
				'@khmyznikov/pwa-install', 'capacitor-secure-storage-plugin', 'class-variance-authority', 'cmdk',
				'echarts/charts', 'echarts/components', 'echarts/core', 'echarts/renderers', 'hash-wasm',
				'lucide-react', 'qrcode', 'radix-ui', 'react', 'react-dom', 'react-dom/client',
				'react/jsx-runtime', 'react/jsx-dev-runtime', 'smiles-drawer',
			],
		},
		server: {
			watch: {
				// Imported sample media is persistent data, not source code. Watching
				// tens of thousands of originals/derivatives makes HMR spend its time
				// rescanning the image store whenever a thumbnail batch is generated.
				// Build output too: an APK build writes thousands of pages into
				// dist-capacitor/ and android/, and watching them slowed every page.
				ignored: [
					'**/public/live-samples/images/**',
					'**/dist/**',
					'**/dist-capacitor/**',
					'**/android/**',
					'**/ios/**',
					'**/public/downloads/**',
				],
			},
		},
		build: {
			chunkSizeWarningLimit: 1200,
			rollupOptions: {
				output: {
					manualChunks(id) {
						const path = id.replace(/\\/g, '/');
						// Desktop code is reached only through bootstrap's import('./entry'), so
						// Rollup keeps it in that lazy chunk by itself. Don't name a manual
						// chunk for it: a manual chunk also takes in every shared module it
						// imports (storage, preferences, journal), and phone pages then had to
						// load the whole desktop chunk to reach those helpers.
						if (/\/node_modules\/(react|react-dom|scheduler|radix-ui|@radix-ui|cmdk|lucide-react|react-remove-scroll|react-remove-scroll-bar|react-style-singleton|use-callback-ref|use-sidecar|aria-hidden|focus-guards|focus-scope|detect-node-es)(\/|$)/.test(path)) return 'desktop-v2-vendor';
						if (!id.includes('node_modules')) return;
						// Keep the large charting stack lazy-loadable without pulling its
						// zrender dependency into a shared vendor chunk used by every page.
						if (id.includes('echarts') || id.includes('zrender')) return 'vendor-echarts';
						if (id.includes('@capacitor')) return 'vendor-capacitor';
					},
				},
			},
		},
	},
	integrations: [
		react({
			// Keep React's JSX transform reserved for the future desktop app.
			include: [
				'**/src/components/desktop-v2/**/*.{jsx,tsx}',
				'**/src/lib/desktop-v2/**/*.{jsx,tsx}',
			],
		}),
		navigationMotionPlugin(),
		liveSamplesDevGateway(),
		devManifest(),
		AstroPWA({
			strategies: 'injectManifest',
			srcDir: 'src',
			filename: 'sw.ts',
			// Journal and editor screens can contain unsaved work, so install updates
			// in the background and let the user choose when the app reloads.
			registerType: 'prompt',
			// Registration is handled once by PwaRegistration.astro on every page.
			injectRegister: false,
			manifest: PWA_MANIFEST,
			injectManifest: {
				rollupFormat: 'iife',
				// The worker completes one bounded, all-or-nothing installation of the
				// whole app and reference library. Runtime-served samples remain out.
				globPatterns: ['**/*'],
				globIgnores: [
					'manifest.webmanifest',
					'.htaccess',
					'live-samples/**/*',
					// App installers are downloaded from GitHub releases.
					'downloads/**/*',
					// The landing page streams its optional tour only on demand.
					'videos/**/*',
					'**/*.map',
				],
				maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
			},
			devOptions: {
				enabled: IS_PWA_DEV,
			},
		}),
	],
});
