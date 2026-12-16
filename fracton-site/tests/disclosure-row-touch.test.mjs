import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testsDir, '..');
const disclosureRowSource = fs.readFileSync(
	path.join(projectRoot, 'src', 'components', 'ui', 'DisclosureRow.astro'),
	'utf8',
);

test('disclosure hover feedback is restricted to hover-capable pointers', () => {
	assert.match(
		disclosureRowSource,
		/@media \(hover: hover\) and \(pointer: fine\)\s*{[\s\S]*?\.dosely-disclosure-row__summary:hover/,
	);
	assert.doesNotMatch(
		disclosureRowSource,
		/}\s*\.dosely-disclosure-row__summary:hover\s*{/,
	);
});
