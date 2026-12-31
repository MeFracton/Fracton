// Shared by the Samples sheet and the public index generator.
const imagePath = /^\/live-samples\/images\/([a-z0-9-]+\/[\w-]+\.(?:png|webp|avif|jpe?g))$/i;

/** "Marvel (MDMA)": a logo with what was in it. LSD that way is a blotter. */
const namedPill = (r) => r.sourceId === 'saferparty' && /^[^(]+\((?!.*\bLSD\b).+\)$/i.test(r.title || '') && !/sold as/i.test(r.title);

/** Whether a report is about a pill. Berlin, Triptalks, Saferparty and Trimbos have no form field. */
export function isPillReport(r) {
	if (r.aggregate || r.statisticsOnly) return false;
	if (r.form) return /\b(?:pills?|tablets?)\b/i.test(r.form) || r.sourceId === 'trimbos';
	if (/crystal|kristall|pulver|powder|liquid|capsule|kapsel|blotter|filz|felt|lösung/i.test(r.title || '')) return false;
	if (r.sourceId === 'trimbos') return true;
	if (!['drugchecking-berlin', 'triptalks', 'saferparty', 'checkit'].includes(r.sourceId)) return false;
	return (r.sampleDoseUnit === 'mg' && r.sampleDose > 0)
		|| namedPill(r);
}

export function pillPhotoFiles(r) {
	if (r.statisticsOnly || r.aggregate || r.imageType !== 'photo' || !r.id) return [];
	// Some sources have no form field. Use their named tablet warning series
	// and per-unit results, excluding explicitly non-tablet reports.
	if (!/\b(?:pill|pills|tablet|tablets)\b/i.test(r.form) && !(
		!r.form && !/crystal|kristall|pulver|powder|liquid|capsule|kapsel|blotter|lösung/i.test(r.title) &&
		// Red Alert can supply both tablet faces without a text description.
		((r.sourceId === 'trimbos' && r.imageLayout === 'side-by-side') ||
			(r.sourceId === 'saferparty' && /\(MDMA\)$/i.test(r.title)) || namedPill(r) ||
			(['drugchecking-berlin','triptalks','saferparty','checkit'].includes(r.sourceId) && r.sampleDoseUnit === 'mg' && r.sampleDose > 0))
	)) return [];
	return [...new Set([r.imageLocalPath, ...(r.imageLocalSources || [])])]
		.map(path => imagePath.exec(path)?.[1]).filter(Boolean).slice(0, 2);
}
