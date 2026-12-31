/** Adds what the photos say to samples: which design of its name a pill is, and its colours. Only for the server; the list of sorted pills is large. */
import { sampleShareCode } from './live-sample-utils.mjs';
import { coloursOfTones } from './pill-colours.mjs';
import { PILL_DESIGN_CODES } from './pill-design-codes.mjs';
import { logoOf } from './pill-names.mjs';
import { isPillReport } from './pill-reference.mjs';

/** The format of pill-index/looks.json. Raise it when the photos must be read again. */
export const LOOKS_VERSION = 1;
const numberOf = new Map(Object.values(PILL_DESIGN_CODES).flatMap((designs) => designs.flatMap(([, codes], index) => codes.split(' ').map((code) => [code, index + 1]))));

/** `looks` is looks.json: { tones: { code: [[light, a, b], …] }, designs: { code: number } }. What a person sorted goes first. */
export const withPillLook = (record, looks) => {
	if (!isPillReport(record)) return record;
	const code = sampleShareCode(record.id);
	// Sorted automatically, maybe before the pill got another name that has no such design.
	const automatic = looks?.designs?.[code];
	const pillNumber = numberOf.get(code) || (automatic && PILL_DESIGN_CODES[logoOf(code, record.title)?.slug]?.[automatic - 1] ? automatic : 0);
	const tones = looks?.tones?.[code];
	return pillNumber || tones ? { ...record, ...(pillNumber ? { pillNumber } : {}), ...(tones ? { photoColours: coloursOfTones(tones).join(' ') } : {}) } : record;
};
