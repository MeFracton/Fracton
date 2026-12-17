// dose.wiki legality (CC0), written by scripts/sync-dosewiki-legality.mjs. The file is large, so it is
// read from disk at build time instead of going through the bundler; nothing of it reaches the browser.
import fs from 'node:fs';
import path from 'node:path';

type LegalEntry = { name: string; status: string; kind: string; notes: string; law: string };
export type SubstanceLegality = {
	dosewikiSlug: string;
	international: string[];
	countries: LegalEntry[];
	usStatesNote?: string;
	usStates: LegalEntry[];
};

let cache: Record<string, SubstanceLegality> | null = null;

export function getSubstanceLegality(slug: string): SubstanceLegality | null {
	if (!cache) {
		try {
			const file = path.resolve(process.cwd(), 'src/generated/dosewiki-legality.json');
			cache = JSON.parse(fs.readFileSync(file, 'utf8')).substances || {};
		} catch {
			cache = {};
		}
	}
	return cache![slug] || null;
}
