import { cpus } from 'node:os';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const IMAGE_ROOT = fileURLToPath(new URL('../public/live-samples/images/', import.meta.url));
const CARD_WIDTH = 720;
const CARD_QUALITY = 80;
const WORKERS = Math.max(2, Math.min(6, (cpus().length || 4) - 1));
const SOURCE_EXTENSIONS = /\.(?:avif|gif|jpe?g|png|svg|webp)$/iu;

sharp.cache({ items: 128, memory: 256, files: 0 });
sharp.concurrency(Math.min(4, cpus().length || 1));

const walk = async (directory) => {
	const files = [];
	for (const entry of await readdir(directory, { withFileTypes: true })) {
		const filePath = path.join(directory, entry.name);
		if (entry.isDirectory()) files.push(...await walk(filePath));
		else files.push(filePath);
	}
	return files;
};

const previewPathFor = (filePath) => `${filePath.replace(/\.[^.]+$/u, '')}.card.webp`;

const generateOne = async (sourcePath) => {
	const outputPath = previewPathFor(sourcePath);
	const [sourceStat, outputStat] = await Promise.all([
		stat(sourcePath),
		stat(outputPath).catch(() => null),
	]);
	if (outputStat?.size > 0 && outputStat.mtimeMs >= sourceStat.mtimeMs) return 'skipped';
	await sharp(sourcePath, { animated: false, failOn: 'none' })
		.rotate()
		.resize({ width: CARD_WIDTH, height: CARD_WIDTH, fit: 'inside', withoutEnlargement: true })
		.webp({ quality: CARD_QUALITY, effort: 4 })
		.toFile(outputPath);
	return 'generated';
};

const files = (await walk(IMAGE_ROOT))
	.filter((filePath) => SOURCE_EXTENSIONS.test(filePath) && !filePath.endsWith('.card.webp'));
let cursor = 0;
let generated = 0;
let skipped = 0;
let failed = 0;

const consume = async () => {
	while (cursor < files.length) {
		const filePath = files[cursor];
		cursor += 1;
		try {
			if (await generateOne(filePath) === 'generated') generated += 1;
			else skipped += 1;
		} catch (error) {
			failed += 1;
			console.warn(`Thumbnail failed: ${path.relative(process.cwd(), filePath)} — ${error?.message || error}`);
		}
		if ((generated + skipped + failed) % 250 === 0) {
			console.log(`Thumbnail progress: ${generated + skipped + failed}/${files.length}`);
		}
	}
};

await Promise.all(Array.from({ length: Math.min(WORKERS, Math.max(files.length, 1)) }, consume));
console.log(`Card thumbnails complete. Source files: ${files.length}; generated: ${generated}; unchanged: ${skipped}; failures: ${failed}.`);
