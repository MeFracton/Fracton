import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ACCENT_PRESETS, ACCENT_STORAGE_KEY, DEFAULT_ACCENT, accentPreferences } from '../src/lib/preferences/accent.ts';

const installDomStub = () => {
	const store = new Map();
	const events = [];
	const root = { dataset: {} };
	globalThis.localStorage = {
		getItem: (key) => (store.has(key) ? store.get(key) : null),
		setItem: (key, value) => { store.set(key, String(value)); },
		removeItem: (key) => { store.delete(key); },
		clear: () => { store.clear(); },
	};
	globalThis.document = { documentElement: root };
	globalThis.window = {
		dispatchEvent: (event) => { events.push(event); return true; },
	};
	return { store, events, root };
};

test('accentPreferences normalizes, persists, applies, and dispatches change events', () => {
	const { store, events, root } = installDomStub();

	assert.equal(accentPreferences.get(), DEFAULT_ACCENT);
	assert.equal(accentPreferences.normalize('not-a-color'), DEFAULT_ACCENT);
	assert.equal(accentPreferences.isValid('teal'), true);
	assert.equal(accentPreferences.isValid('nope'), false);

	const applied = accentPreferences.set('rose');
	assert.equal(applied, 'rose');
	assert.equal(store.get(ACCENT_STORAGE_KEY), 'rose');
	assert.equal(root.dataset.accent, 'rose');
	assert.equal(events.length, 1);
	assert.equal(events[0].type, 'dosing:accent-changed');
	assert.equal(events[0].detail.accent, 'rose');

	store.set(ACCENT_STORAGE_KEY, 'invalid-value');
	assert.equal(accentPreferences.get(), DEFAULT_ACCENT);
});

test('every non-default accent preset has dark and light tokens in tokens.css and boot coverage', () => {
	const tokensCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
	const pwaRegistration = readFileSync(new URL('../src/components/PwaRegistration.astro', import.meta.url), 'utf8');

	for (const preset of ACCENT_PRESETS) {
		assert.match(pwaRegistration, new RegExp(`'${preset.id}'`), `PwaRegistration.astro should allow ${preset.id}`);
		if (preset.id === DEFAULT_ACCENT) continue;
		assert.match(
			tokensCss,
			new RegExp(`:root\\[data-accent='${preset.id}'\\]`),
			`tokens.css should define dark tokens for ${preset.id}`,
		);
		assert.match(
			tokensCss,
			new RegExp(`:root\\[data-theme='light'\\]\\[data-accent='${preset.id}'\\]`),
			`tokens.css should define light tokens for ${preset.id}`,
		);
	}
});
