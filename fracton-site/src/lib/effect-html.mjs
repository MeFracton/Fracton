import sanitizeHtml from 'sanitize-html';

const EFFECT_CLASSES = [
	'alignCenter', 'artist', 'artistTitle', 'body', 'body-text', 'caption',
	'captionedImage', 'captionedImage__caption', 'column', 'columns', 'disc',
	'floatRight', 'headeredTextbox', 'headers', 'headersContainer',
	'headersContainerText', 'label', 'mainHeader', 'panel', 'panel-content',
	'panel-header', 'reference', 'right', 'separator', 'subHeader',
	'subarticle-anchor', 'table-of-contents', 'table-of-contents-content',
	'table-of-contents-list', 'table-of-contents-list-item',
	'table-of-contents-sublist-subitem', 'title', 'withBorder',
];

const SAFE_STYLE_VALUE = /^(?:#[0-9a-f]{3,8}|(?:0|0\.5|1(?:\.0)?)|(?:\d+(?:\.\d+)?(?:px|em|%))|auto|bold|italic|none|pre|relative|absolute|cover)$/i;

const isHttpUrl = (value) => /^https?:\/\//i.test(String(value || ''));
const isLocalEffectMedia = (value) => /^\/images\/effectindex\/[a-z0-9._/-]+$/i.test(String(value || ''));

const EFFECT_SLUG_ALIASES = Object.freeze({
	'acuity-enhancement': 'visual-acuity-enhancement',
	'acuity-suppression': 'visual-acuity-suppression',
	'emotion-enhancement': 'emotion-intensification',
	'memory-suppressionshort': 'memory-suppression',
	'pattern-recognition-enhancement': 'increased-pareidolia',
	'spontaneous-bodily-sensations': 'spontaneous-tactile-sensations',
	'stimulating': 'stimulation',
	'suggestibility-enhancement': 'increased-suggestibility',
	'sweating': 'increased-perspiration',
});

const SOURCE_ONLY_EFFECT_LINKS = Object.freeze({
	dreams: '/articles/dreams',
});

const REMOVED_EFFECT_LINKS = new Set(['psychedelic-therapy']);

const normalizedBaseUrl = (value) => String(value || 'https://www.effectindex.com').replace(/\/+$/, '');

const normalizeRawEffectSlug = (value) => {
	let slug = String(value || '').trim();
	try {
		slug = decodeURIComponent(slug);
	} catch {}
	return slug.toLowerCase();
};

export const normalizeEffectSlug = (value) => {
	const slug = normalizeRawEffectSlug(value);
	return EFFECT_SLUG_ALIASES[slug] || slug;
};

const normalizeHref = (value, baseUrl) => {
	const href = String(value || '').trim();
	const effectMatch = href.match(/^\/effects\/([^/?#]+)\/?([?#].*)?$/i);
	if (effectMatch) {
		const sourceSlug = normalizeRawEffectSlug(effectMatch[1]);
		const canonicalSlug = normalizeEffectSlug(sourceSlug);
		const suffix = effectMatch[2] || '';

		if (SOURCE_ONLY_EFFECT_LINKS[sourceSlug]) {
			return `${normalizedBaseUrl(baseUrl)}${SOURCE_ONLY_EFFECT_LINKS[sourceSlug]}${suffix}`;
		}
		if (REMOVED_EFFECT_LINKS.has(sourceSlug)) return '';
		return `${normalizedBaseUrl(baseUrl)}/effects/${canonicalSlug}${suffix}`;
	}
	if (href.startsWith('/') && !href.startsWith('//')) return `${normalizedBaseUrl(baseUrl)}${href}`;
	return href;
};

const decodeHtmlText = (value) => String(value || '')
	.replace(/<[^>]+>/g, ' ')
	.replace(/&#x([0-9a-f]+);/gi, (match, code) => {
		const point = Number.parseInt(code, 16);
		return point <= 0x10ffff ? String.fromCodePoint(point) : match;
	})
	.replace(/&#(\d+);/g, (match, code) => {
		const point = Number.parseInt(code, 10);
		return point <= 0x10ffff ? String.fromCodePoint(point) : match;
	})
	.replace(/&nbsp;/gi, ' ')
	.replace(/&#39;|&apos;/gi, "'")
	.replace(/&quot;/gi, '"')
	.replace(/&amp;/gi, '&')
	.replace(/&lt;/gi, '<')
	.replace(/&gt;/gi, '>')
	.replace(/\s+/g, ' ')
	.trim();

const escapeAttribute = (value) => String(value || '')
	.replace(/&/g, '&amp;')
	.replace(/"/g, '&quot;')
	.replace(/</g, '&lt;')
	.replace(/>/g, '&gt;');

const attributeValue = (tag, name) => {
	const match = String(tag || '').match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
	return match ? (match[1] ?? match[2] ?? match[3] ?? '') : null;
};

const figureImageAlt = (figure) => {
	const caption = String(figure || '').match(/<(div|span)\b[^>]*class=(['"])[^'"]*\bcaption\b[^'"]*\2[^>]*>([\s\S]*?)<\/\1>/i)?.[3];
	if (caption) return decodeHtmlText(caption);

	const title = String(figure || '').match(/<(div|span)\b[^>]*class=(['"])[^'"]*\btitle\b[^'"]*\2[^>]*>([\s\S]*?)<\/\1>/i)?.[3];
	if (title) return decodeHtmlText(title);

	const figcaption = String(figure || '').match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i)?.[1];
	const fallback = decodeHtmlText(figcaption);
	return /^(?:by\s+)?unknown$/i.test(fallback) ? '' : fallback;
};

const ensureImageAlt = (tag, contextualAlt = '') => {
	if (attributeValue(tag, 'alt') !== null) return tag;
	const title = decodeHtmlText(attributeValue(tag, 'title') || '');
	const alt = contextualAlt || title;
	return String(tag).replace(/\s*(\/?)>$/, ` alt="${escapeAttribute(alt)}"$1>`);
};

export const ensureEffectImageAlts = (value) => String(value || '')
	.replace(/<figure\b[^>]*>[\s\S]*?<\/figure>/gi, (figure) => {
		const alt = figureImageAlt(figure);
		return figure.replace(/<img\b[^>]*>/gi, (tag) => ensureImageAlt(tag, alt));
	})
	.replace(/<img\b[^>]*>/gi, (tag) => ensureImageAlt(tag));

/**
 * Allowlist sanitizer for bundled Subjective Effect Index fragments.
 * Remote media and Streamable iframes are permitted only during the import
 * pass; rendered app pages accept locally bundled EffectIndex media only.
 */
export function sanitizeEffectHtml(value, options = {}) {
	const baseUrl = options.baseUrl || 'https://www.effectindex.com';
	const allowRemoteMedia = options.allowRemoteMedia === true;
	const allowStreamableIframes = options.allowStreamableIframes === true;
	const normalizeMediaUrl = (value) => {
		const raw = String(value || '').trim();
		if (!raw) return '';
		const normalized = raw.startsWith('/') && !raw.startsWith('//') && allowRemoteMedia
			? `${baseUrl}${raw}`
			: raw;
		const allowed = allowRemoteMedia
			? isHttpUrl(normalized) || isLocalEffectMedia(normalized)
			: isLocalEffectMedia(normalized);
		return allowed ? normalized : '';
	};

	return sanitizeHtml(ensureEffectImageAlts(value), {
		allowedTags: [
			'a', 'br', 'div', 'figcaption', 'figure', 'h3', 'h4', 'hr', 'img',
			'li', 'ol', 'p', 'span', 'strong', 'em', 'b', 'i', 'sup', 'ul',
			'video', 'source', ...(allowStreamableIframes ? ['iframe'] : []),
		],
		allowedAttributes: {
			'*': ['class', 'style'],
			a: ['href', 'target', 'rel'],
			img: ['src', 'alt', 'width', 'height', 'loading', 'decoding'],
			video: ['src', 'poster', 'controls', 'autoplay', 'loop', 'muted', 'playsinline', 'preload'],
			source: ['src', 'type'],
			iframe: ['src'],
		},
		allowedClasses: { '*': EFFECT_CLASSES },
		allowedSchemes: ['http', 'https'],
		allowProtocolRelative: false,
		allowedStyles: {
			'*': {
				'background-color': [SAFE_STYLE_VALUE],
				'border-radius': [SAFE_STYLE_VALUE],
				display: [SAFE_STYLE_VALUE],
				'font-style': [SAFE_STYLE_VALUE],
				'font-weight': [SAFE_STYLE_VALUE],
				height: [SAFE_STYLE_VALUE],
				left: [SAFE_STYLE_VALUE],
				'margin-bottom': [SAFE_STYLE_VALUE],
				'margin-top': [SAFE_STYLE_VALUE],
				'max-height': [SAFE_STYLE_VALUE],
				'max-width': [SAFE_STYLE_VALUE],
				'object-fit': [SAFE_STYLE_VALUE],
				opacity: [SAFE_STYLE_VALUE],
				'padding-bottom': [SAFE_STYLE_VALUE],
				position: [SAFE_STYLE_VALUE],
				top: [SAFE_STYLE_VALUE],
				'white-space': [SAFE_STYLE_VALUE],
				width: [SAFE_STYLE_VALUE],
			},
		},
		transformTags: {
			a: (tagName, attributes) => {
				const href = normalizeHref(attributes.href, baseUrl);
				const external = isHttpUrl(href);
				return {
					tagName,
					attribs: {
						...(href ? { href } : {}),
						...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
					},
				};
			},
			img: (tagName, attributes) => {
				const { src: _unsafeSrc, ...safeAttributes } = attributes;
				const src = normalizeMediaUrl(attributes.src);
				return {
					tagName,
					attribs: {
						...safeAttributes,
						...(src ? { src } : {}),
						alt: attributes.alt || '',
						loading: attributes.loading || 'lazy',
						decoding: attributes.decoding || 'async',
					},
				};
			},
			video: (tagName, attributes) => {
				const { src: _unsafeSrc, poster: _unsafePoster, ...safeAttributes } = attributes;
				const src = normalizeMediaUrl(attributes.src);
				const poster = normalizeMediaUrl(attributes.poster);
				return {
					tagName,
					attribs: {
						...safeAttributes,
						...(src ? { src } : {}),
						...(poster ? { poster } : {}),
					},
				};
			},
			source: (tagName, attributes) => ({
				tagName,
				attribs: { ...attributes, src: normalizeMediaUrl(attributes.src) },
			}),
		},
		exclusiveFilter: (frame) => {
			if (frame.tag === 'iframe') {
				if (!allowStreamableIframes) return true;
				try {
					const host = new URL(frame.attribs.src || '').hostname;
					return !/(^|\.)streamable\.com$/i.test(host);
				} catch {
					return true;
				}
			}
			if (frame.tag === 'img' || frame.tag === 'source') return !frame.attribs.src;
			return false;
		},
	});
}
