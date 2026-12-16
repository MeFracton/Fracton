/* Normalise a route pathname or old route ID to its public URL. */
export function normalizeFractonPath(value: string): string {
	const normalized = String(value || '')
		.replaceAll('\\', '/')
		.replace(/^\/+|\/+$/g, '');

	if (!normalized || normalized === 'index') return '/';

	const segments = normalized.split('/').filter(Boolean);
	if (segments.at(-1) === 'index') segments.pop();
	return segments.length ? `/${segments.join('/')}/` : '/';
}
