import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { sanitizeEffectHtml } from '../src/lib/effect-html.mjs';

test('removes scripts, event handlers, and unsafe links', () => {
	const result = sanitizeEffectHtml(`
		<script>alert('x')</script>
		<p onclick="alert('x')">Safe text</p>
		<a href="javascript:alert('x')">Unsafe link</a>
	`);

	assert.doesNotMatch(result, /script|onclick|javascript:/i);
	assert.match(result, /Safe text/);
});

test('keeps effect links external and marks them as isolated', () => {
	const result = sanitizeEffectHtml(`
		<a href="/effects/drifting">Effect</a>
		<a href="https://example.com/source">Source</a>
	`);

	assert.match(result, /href="https:\/\/www\.effectindex\.com\/effects\/drifting" target="_blank" rel="noopener noreferrer"/);
	assert.match(result, /href="https:\/\/example\.com\/source" target="_blank" rel="noopener noreferrer"/);
});

test('normalizes historical effect slugs and preserves deep-link suffixes', () => {
	const result = sanitizeEffectHtml(`
		<a href="/effects/acuity-enhancement">Visual acuity</a>
		<a href="/effects/emotion-enhancement/">Emotion</a>
		<a href="/effects/memory-suppressionShort?s=short-term#details">Memory</a>
		<a href="/effects/pattern-recognition-enhancement">Patterns</a>
	`);

	assert.match(result, /href="https:\/\/www\.effectindex\.com\/effects\/visual-acuity-enhancement" target="_blank" rel="noopener noreferrer"/);
	assert.match(result, /href="https:\/\/www\.effectindex\.com\/effects\/emotion-intensification" target="_blank" rel="noopener noreferrer"/);
	assert.match(result, /href="https:\/\/www\.effectindex\.com\/effects\/memory-suppression\?s=short-term#details" target="_blank" rel="noopener noreferrer"/);
	assert.match(result, /href="https:\/\/www\.effectindex\.com\/effects\/increased-pareidolia" target="_blank" rel="noopener noreferrer"/);
});

test('keeps unknown effect links external without creating local routes', () => {
	const result = sanitizeEffectHtml(`
		<a href="/effects/perspective-distortion">Perspective</a>
		<a href="/effects/dreams">Dreams</a>
		<a href="/effects/psychedelic-therapy">Therapy</a>
		<a href="/effects/not-in-the-snapshot">Unknown</a>
	`);

	assert.match(result, /href="https:\/\/www\.effectindex\.com\/effects\/perspective-distortion" target="_blank" rel="noopener noreferrer"/);
	assert.match(result, /href="https:\/\/www\.effectindex\.com\/articles\/dreams" target="_blank" rel="noopener noreferrer"/);
	assert.doesNotMatch(result, /href="[^"]*(?:psychedelic-therapy)/);
	assert.match(result, /href="https:\/\/www\.effectindex\.com\/effects\/not-in-the-snapshot" target="_blank" rel="noopener noreferrer"/);
	assert.match(result, />Therapy<\/a>/);
	assert.match(result, />Unknown<\/a>/);
});

test('rendered pages allow only locally bundled effect media', () => {
	const result = sanitizeEffectHtml(`
		<img src="https://example.com/remote.jpg" alt="Remote">
		<img src="/images/effectindex/local.webp" alt="Local">
		<video src="/images/effectindex/local.mp4" poster="https://example.com/poster.jpg" controls></video>
	`);

	assert.doesNotMatch(result, /remote\.jpg|poster\.jpg/);
	assert.match(result, /\/images\/effectindex\/local\.webp/);
	assert.match(result, /\/images\/effectindex\/local\.mp4/);
});

test('adds meaningful image alt text from EffectIndex captions and safe empty fallbacks', () => {
	const result = sanitizeEffectHtml(`
		<figure>
			<img src="/images/effectindex/captioned.webp">
			<figcaption><div class="caption">A <strong>visual replication</strong> of drifting &amp; morphing.</div></figcaption>
		</figure>
		<figure>
			<img src="/images/effectindex/titled.webp">
			<figcaption><span class="title">Geometric landscape</span> by <span class="artist">Artist</span></figcaption>
		</figure>
		<img src="/images/effectindex/decorative.webp">
		<img src="/images/effectindex/existing.webp" alt="Existing description">
	`);

	assert.match(result, /<img(?=[^>]*src="\/images\/effectindex\/captioned\.webp")(?=[^>]*alt="A visual replication of drifting &amp; morphing\.")[^>]*>/);
	assert.match(result, /<img(?=[^>]*src="\/images\/effectindex\/titled\.webp")(?=[^>]*alt="Geometric landscape")[^>]*>/);
	assert.match(result, /<img(?=[^>]*src="\/images\/effectindex\/decorative\.webp")(?=[^>]*alt="")[^>]*>/);
	assert.match(result, /<img(?=[^>]*src="\/images\/effectindex\/existing\.webp")(?=[^>]*alt="Existing description")[^>]*>/);
});

test('the import pass accepts source media but limits embedded frames', () => {
	const result = sanitizeEffectHtml(`
		<img src="/media/example.jpg" alt="Source image">
		<iframe src="https://streamable.com/e/abc123"></iframe>
		<iframe src="https://example.com/embed"></iframe>
	`, {
		allowRemoteMedia: true,
		allowStreamableIframes: true,
	});

	assert.match(result, /https:\/\/www\.effectindex\.com\/media\/example\.jpg/);
	assert.match(result, /https:\/\/streamable\.com\/e\/abc123/);
	assert.doesNotMatch(result, /example\.com\/embed/);
});

test('rendered pages remove all remote embeds', () => {
	const result = sanitizeEffectHtml('<iframe src="https://streamable.com/e/abc123"></iframe>');
	assert.equal(result, '');
});

test('the bundled EffectIndex snapshot renders without local effect routes or missing image alt attributes', () => {
	const referenceData = JSON.parse(fs.readFileSync(new URL('../src/generated/reference-data.json', import.meta.url), 'utf8'));
	const effects = referenceData?.sources?.effectindex?.effects || [];
	for (const effect of effects) {
		const rendered = sanitizeEffectHtml(effect.descriptionHtml || '');
		assert.doesNotMatch(rendered, /href="\/effects\//, `${effect.slug} renders a local effect route`);
		for (const image of rendered.matchAll(/<img\b[^>]*>/gi)) {
			assert.match(image[0], /\balt="[^"]*"/i, `${effect.slug} renders an image without alt text`);
		}
	}
});
