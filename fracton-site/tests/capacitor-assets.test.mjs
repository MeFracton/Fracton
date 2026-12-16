import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const capacitorConfig = await readFile(new URL('../capacitor.config.ts', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const stagingScript = await readFile(new URL('../scripts/prepare-capacitor-web.mjs', import.meta.url), 'utf8');
const nativeBuildScript = await readFile(new URL('../scripts/build-capacitor.mjs', import.meta.url), 'utf8');
const astroConfig = await readFile(new URL('../astro.config.mjs', import.meta.url), 'utf8');
const androidBuild = await readFile(new URL('../android/app/build.gradle', import.meta.url), 'utf8');
const gradleProperties = await readFile(new URL('../android/gradle.properties', import.meta.url), 'utf8');
const liveSamplesClient = await readFile(new URL('../src/scripts/substance-live-samples.js', import.meta.url), 'utf8');
const liveSamplesGateway = await readFile(new URL('../scripts/live-samples-gateway.mjs', import.meta.url), 'utf8');

test('Android repeat builds use safe Gradle caching and parallel execution', () => {
	assert.match(gradleProperties, /^org\.gradle\.parallel=true$/m);
	assert.match(gradleProperties, /^org\.gradle\.caching=true$/m);
});
