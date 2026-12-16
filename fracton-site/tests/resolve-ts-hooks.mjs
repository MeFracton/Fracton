export async function resolve(specifier, context, nextResolve) {
	try {
		return await nextResolve(specifier, context);
	} catch (error) {
		const relative = specifier.startsWith('.') || specifier.startsWith('/');
		if (error?.code !== 'ERR_MODULE_NOT_FOUND' || !relative || /\.[cm]?[jt]sx?$/.test(specifier)) throw error;
		for (const suffix of ['.ts', '/index.ts']) {
			try { return await nextResolve(specifier + suffix, context); } catch {}
		}
		throw error;
	}
}
