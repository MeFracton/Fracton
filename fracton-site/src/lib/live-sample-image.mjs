// Shared image rules for the persisted importer and the live image relay.
// Saferparty stores its photos in Dataverse image columns: record properties
// expose 144px thumbnails, while the $value endpoint can return the original.

export const SAFERPARTY_IMAGE_HOST = 'apim-prod-5bejvyi372n5u.azure-api.net';
export const SAFERPARTY_API_URL = `https://${SAFERPARTY_IMAGE_HOST}/v1/is_warnings`;
// The browser imports this module too, so never read Node's process at load time.
const runtimeApiKey = globalThis.process?.env?.SAFERPARTY_API_KEY;
export const SAFERPARTY_API_KEY = runtimeApiKey
	// The public key Saferparty's own warnings app (saferparty-warnungen.viu.ch) sends.
	|| (typeof window === 'undefined' ? 'd3a1b09476fd49c2a8760f9636593ea2' : '');
export const SAFERPARTY_IMAGE_HEADERS = Object.freeze({
	Origin: 'https://www.saferparty.ch',
	Referer: 'https://www.saferparty.ch/warnungen/',
	'Ocp-Apim-Subscription-Key': SAFERPARTY_API_KEY,
});

export const isSaferpartyImageUrl = (value) => {
	try {
		const url = new URL(String(value || ''));
		return url.protocol === 'https:'
			&& url.hostname.toLowerCase() === SAFERPARTY_IMAGE_HOST
			&& /^\/v1\/is_warnings\([^/]+\)\/is_picture_(?:front|back|side)\/\$value$/i.test(url.pathname);
	} catch {
		return false;
	}
};

export const saferpartyFullImageUrl = (warningId, field) => {
	const id = String(warningId || '').trim();
	const pictureField = String(field || '').trim().toLowerCase().startsWith('is_picture_')
		? String(field || '').trim().toLowerCase()
		: `is_picture_${String(field || '').trim().toLowerCase()}`;
	if (!id || !/^is_picture_(?:front|back|side)$/i.test(pictureField)) return '';
	return `${SAFERPARTY_API_URL}(${encodeURIComponent(id)})/${pictureField}/$value?size=full`;
};

export const saferpartyFullImageUrlFromLegacyId = (value) => {
	const match = String(value || '').trim().match(/^saferparty:([^:]+):(front|back|side)$/i);
	return match ? saferpartyFullImageUrl(match[1], match[2]) : '';
};

// Drug Lab uses the same slot for real photos and publisher artwork; the caption decides.
export const drugLabImageKind = (value, context = '') => {
	let pathname = String(value || '');
	try {
		const url = new URL(String(value || ''));
		if (!/^(?:www\.)?druglab\.fr$/i.test(url.hostname)) return '';
		pathname = `${url.pathname} ${url.search}`;
	} catch {
		if (!/druglab\.fr/i.test(pathname)) return '';
	}
	const sourcePath = pathname.toLowerCase();
	if (/(?:chemical[_ -]?structure|(?:^|[/_-])images-1\.png(?:$|[?&])|(?:^|[/_-])image\.png(?:$|[?&])|(?:^|[/_-])[^/]+\.svg(?:$|[?&]))/i.test(sourcePath)) {
		return 'chemical-structure';
	}
	if (/(?:photo\s+d['’]illustration|image\s+d['’]illustration|\billustration\b|(?:^|[/_-])type-[^/]+|produit[-_]inconnu)/i.test(`${sourcePath} ${String(context || '')}`)) {
		return 'illustration';
	}
	return 'photo';
};

export const isDrugLabIllustrationImage = (value, context = '') => drugLabImageKind(value, context) === 'illustration';

export const imageContentTypeFromBytes = (value) => {
	const bytes = value instanceof Uint8Array ? value : new Uint8Array(value || []);
	const startsWith = (signature, offset = 0) => signature.every((byte, index) => bytes[offset + index] === byte);
	if (startsWith([0xff, 0xd8, 0xff])) return 'image/jpeg';
	if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
	if (startsWith([0x47, 0x49, 0x46, 0x38])) return 'image/gif';
	if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
	if (startsWith([0x00, 0x00, 0x01, 0x00])) return 'image/x-icon';
	if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp') {
		const brand = String.fromCharCode(...bytes.subarray(8, Math.min(bytes.length, 16))).toLowerCase();
		if (/avif|avis/.test(brand)) return 'image/avif';
	}
	const text = String.fromCharCode(...bytes.subarray(0, Math.min(bytes.length, 256)))
		.replace(/^\uFEFF/, '')
		.trimStart()
		.toLowerCase();
	if (text.startsWith('<svg') || (text.startsWith('<?xml') && text.includes('<svg'))) return 'image/svg+xml';
	return '';
};
