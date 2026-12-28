// Shared by the Samples sheet and the public index generator.
const imagePath = /^\/live-samples\/images\/([a-z0-9-]+\/[\w-]+\.(?:png|webp|avif|jpe?g))$/i;

export function pillPhotoFiles(r) {
	if (r.statisticsOnly || r.aggregate || r.imageType !== 'photo' || !r.id) return [];
	// Some sources have no form field. Use their named tablet warning series
	// and per-unit results, excluding explicitly non-tablet reports.
	if (!/\b(?:pill|pills|tablet|tablets)\b/i.test(r.form) && !(
		!r.form && !/crystal|kristall|pulver|powder|liquid|capsule|kapsel|blotter|lösung/i.test(r.title) &&
		// Red Alert can supply both tablet faces without a text description.
		((r.sourceId === 'trimbos' && r.imageLayout === 'side-by-side') ||
			(r.sourceId === 'saferparty' && /\(MDMA\)$/i.test(r.title)) ||
			(['drugchecking-berlin','triptalks','saferparty','checkit'].includes(r.sourceId) && r.sampleDoseUnit === 'mg' && r.sampleDose > 0))
	)) return [];
	return [...new Set([r.imageLocalPath, ...(r.imageLocalSources || [])])]
		.map(path => imagePath.exec(path)?.[1]).filter(Boolean).slice(0, 2);
}
