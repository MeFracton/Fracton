import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import postcss from 'postcss';

const sourceRoot = path.resolve(import.meta.dirname, '../src');

const sourceFiles = async (directory) => {
	const entries = await readdir(directory, { withFileTypes: true });
	const nested = await Promise.all(entries.map((entry) => {
		const target = path.join(directory, entry.name);
		if (entry.isDirectory()) return sourceFiles(target);
		return /\.(?:astro|css)$/.test(entry.name) ? [target] : [];
	}));
	return nested.flat();
};

const styleSources = (source, file) => file.endsWith('.astro')
	? [...source.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/g)].map((match) => match[1])
	: [source];

const isInputGuarded = (rule) => {
	for (let parent = rule.parent; parent; parent = parent.parent) {
		if (parent.type === 'atrule'
			&& parent.name === 'media'
			&& /\b(?:hover|pointer)\s*:/.test(parent.params)) return true;
	}
	return false;
};

