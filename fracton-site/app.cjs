// Startup file for the Node.js app on the web host. Serves the built site,
// the sample images and the samples API (scripts/serve-production-pwa.mjs).
// The host passes the port in PORT. Set LIVE_SAMPLES_AUTO_SYNC=1 to keep samples updated.
import('./scripts/serve-production-pwa.mjs').catch((error) => {
	console.error('[app] Could not start Fracton', error);
	process.exit(1);
});
