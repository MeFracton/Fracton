import type { DocBlock, DocItem, ExperienceDocument } from './experience-document';

/**
 * The experience as a real A4 document: selectable text, a light print layout,
 * page breaks between rows and page numbers. The graph keeps the app's own
 * background, since its axis colours follow the app theme.
 */
type Rgb = [number, number, number];

const INK: Rgb = [20, 23, 28];
const TEXT: Rgb = [52, 58, 66];
const MUTED: Rgb = [104, 111, 122];
const RULE: Rgb = [226, 229, 234];
const CHIP: Rgb = [244, 246, 249];
const ACCENT: Rgb = [28, 98, 160];

// Any CSS colour to RGB, through a canvas (substance colours and the app background).
function rgb(color: string, fallback: Rgb): Rgb {
	const ctx = document.createElement('canvas').getContext('2d');
	if (!ctx) return fallback;
	ctx.fillStyle = `rgb(${fallback.join(',')})`;
	ctx.fillStyle = color;
	const value = String(ctx.fillStyle);
	const hex = value.match(/^#([0-9a-f]{6})$/i);
	if (hex) return [0, 2, 4].map((index) => parseInt(hex[1].slice(index, index + 2), 16)) as Rgb;
	const parts = value.match(/[\d.]+/g)?.map(Number);
	return parts && parts.length >= 3 ? [parts[0], parts[1], parts[2]] : fallback;
}

// The PDF's built-in Helvetica font uses WinAnsiEncoding (Latin-1 + CP1252).
// Map Greek dose/chemical symbols, dashes, and extended Latin characters instead of dropping them.
const REPLACEMENTS: Record<string, string> = {
	'μ': 'µ',
	'Μ': 'M',
	'α': 'alpha',
	'Α': 'Alpha',
	'β': 'beta',
	'Β': 'Beta',
	'γ': 'gamma',
	'Γ': 'Gamma',
	'δ': 'delta',
	'Δ': 'Delta',
	'ω': 'omega',
	'Ω': 'Omega',
	'ϕ': 'phi',
	'φ': 'phi',
	'Φ': 'Phi',
	'ł': 'l',
	'Ł': 'L',
	'đ': 'd',
	'Đ': 'D',
	'ı': 'i',
	'İ': 'I',
	'→': '->',
	'←': '<-',
	'↔': '<->',
	'≈': '~',
	'≥': '>=',
	'≤': '<=',
	'−': '-',
	'‐': '-',
	'‑': '-',
	'‒': '-',
	'―': '-',
	'✓': 'v',
	'✔': 'v',
	'✕': 'x',
	'★': '*',
	'☆': '*',
	'\u00a0': ' ',
	'\u2009': ' ',
	'\u202f': ' ',
	'\u200b': '',
};
const CP1252 = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const isWinAnsiChar = (char: string): boolean => {
	const code = char.codePointAt(0) || 0;
	return (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || CP1252.has(char) || char === '\n';
};
export const sanitizePdfText = (value: string): string => Array.from(String(value || ''), (char) => {
	if (REPLACEMENTS[char] != null) return REPLACEMENTS[char];
	if (isWinAnsiChar(char)) return char;
	const ascii = char.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
	return Array.from(ascii, (part) => (isWinAnsiChar(part) ? part : '')).join('');
}).join('').replace(/[ \t]+/g, ' ').trim();
const safe = sanitizePdfText;

export async function renderExperiencePdf(doc: ExperienceDocument, graph: HTMLCanvasElement | null, appBackground: string): Promise<Blob> {
	const { jsPDF } = await import('jspdf');
	const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
	pdf.setProperties({ title: safe(doc.title), subject: 'Experience report', creator: 'Fracton' });
	const W = pdf.internal.pageSize.getWidth();
	const H = pdf.internal.pageSize.getHeight();
	const M = 50;
	const CW = W - M * 2;
	const BOTTOM = H - 58;
	let y = M;

	const style = (size: number, weight: 'normal' | 'bold', color: Rgb) => {
		pdf.setFont('helvetica', weight);
		pdf.setFontSize(size);
		pdf.setTextColor(...color);
	};
	const lines = (value: string, size: number, weight: 'normal' | 'bold', width: number): string[] => {
		pdf.setFont('helvetica', weight);
		pdf.setFontSize(size);
		return pdf.splitTextToSize(safe(value), width) as string[];
	};
	const lineHeight = (size: number) => size * 1.38;

	const runningHeader = () => {
		style(8, 'normal', MUTED);
		pdf.text(lines(doc.title, 8, 'normal', CW - 80)[0] || '', M, M, { baseline: 'top' });
		style(8, 'bold', ACCENT);
		pdf.text('FRACTON', W - M, M, { baseline: 'top', align: 'right', charSpace: 1.2 });
		pdf.setDrawColor(...RULE);
		pdf.setLineWidth(0.6);
		pdf.line(M, M + 16, W - M, M + 16);
		y = M + 30;
	};
	const ensure = (height: number) => {
		if (y + height <= BOTTOM) return;
		pdf.addPage();
		runningHeader();
	};
	const write = (value: string, size: number, weight: 'normal' | 'bold', color: Rgb, x: number, width: number, gapAfter = 0) => {
		for (const line of lines(value, size, weight, width)) {
			ensure(lineHeight(size));
			style(size, weight, color);
			pdf.text(line, x, y, { baseline: 'top' });
			y += lineHeight(size);
		}
		y += gapAfter;
	};
	const writeNotes = (notes: DocBlock[], x: number, width: number) => {
		notes.forEach((note) => {
			if (note.kind === 'heading') { y += 2; write(note.text, 10.5, 'bold', INK, x, width, 3); return; }
			if (note.kind === 'bullet') {
				// Start the bullet's first line on the page it will be drawn on.
				ensure(lineHeight(10));
				pdf.setFillColor(...MUTED);
				pdf.circle(x + 3.5, y + 6, 1.6, 'F');
				write(note.text, 10, 'normal', TEXT, x + 12, width - 12, 3);
				return;
			}
			write(note.text, 10, 'normal', TEXT, x, width, 5);
		});
	};

	// Title block.
	style(9, 'bold', ACCENT);
	pdf.text('FRACTON', M, y, { baseline: 'top', charSpace: 1.6 });
	style(9, 'normal', MUTED);
	pdf.text('Experience report', W - M, y, { baseline: 'top', align: 'right' });
	y += 26;
	write(doc.title, 24, 'bold', INK, M, CW, 4);
	write(doc.subtitle, 10.5, 'normal', MUTED, M, CW, 12);

	// Substances as pills.
	if (doc.substances.length) {
		let x = M;
		const height = 21;
		doc.substances.forEach((substance) => {
			const label = safe(substance.amount ? `${substance.name}   ${substance.amount}` : substance.name);
			style(9.5, 'bold', INK);
			const width = Math.min(CW, pdf.getTextWidth(label) + 30);
			if (x > M && x + width > M + CW) { x = M; y += height + 7; }
			pdf.setFillColor(...CHIP);
			pdf.setDrawColor(...RULE);
			pdf.roundedRect(x, y, width, height, height / 2, height / 2, 'FD');
			pdf.setFillColor(...rgb(substance.color, ACCENT));
			pdf.circle(x + 12, y + height / 2, 3.6, 'F');
			style(9.5, 'bold', INK);
			pdf.text(label, x + 21, y + height / 2, { baseline: 'middle' });
			x += width + 7;
		});
		y += height + 20;
	}

	// The graph on the app's own background.
	if (graph) {
		const pad = 10;
		let imageWidth = CW - pad * 2;
		let imageHeight = imageWidth * graph.height / graph.width;
		if (imageHeight > 270) { imageHeight = 270; imageWidth = imageHeight * graph.width / graph.height; }
		ensure(imageHeight + pad * 2);
		pdf.setFillColor(...rgb(appBackground, [17, 22, 28]));
		pdf.roundedRect(M, y, CW, imageHeight + pad * 2, 10, 10, 'F');
		pdf.addImage(graph.toDataURL('image/png'), 'PNG', M + (CW - imageWidth) / 2, y + pad, imageWidth, imageHeight, undefined, 'FAST');
		y += imageHeight + pad * 2 + 22;
	}

	const section = (label: string) => {
		ensure(70);
		style(9.5, 'bold', ACCENT);
		pdf.text(label.toUpperCase(), M, y, { baseline: 'top', charSpace: 1.1 });
		y += 16;
		pdf.setDrawColor(...RULE);
		pdf.setLineWidth(0.6);
		pdf.line(M, y, W - M, y);
		y += 12;
	};

	const item = (entry: DocItem) => {
		const column = 66;
		const x = M + column;
		const width = CW - column - 14;
		// Keep the time, title and dose together on one page.
		const head = lineHeight(11.5) * lines(entry.title, 11.5, 'bold', width).length
			+ (entry.meta ? lineHeight(10) * lines(entry.meta, 10, 'normal', width).length : 0);
		ensure(Math.max(head, 30) + 6);
		const top = y;
		style(11, 'bold', INK);
		pdf.text(safe(entry.when), M, top, { baseline: 'top' });
		if (entry.whenSub) {
			style(8.5, 'normal', MUTED);
			pdf.text(safe(entry.whenSub), M, top + 15, { baseline: 'top' });
		}
		if (entry.color) {
			pdf.setFillColor(...rgb(entry.color, ACCENT));
			pdf.circle(x + 4, top + 7, 4, 'F');
		}
		const textX = x + (entry.color ? 14 : 0);
		const textWidth = width - (entry.color ? 14 : 0);
		write(entry.title, 11.5, 'bold', INK, textX, textWidth, 1);
		if (entry.meta) write(entry.meta, 10, 'normal', TEXT, textX, textWidth, 2);
		entry.details.forEach((detail) => write(detail, 8.5, 'normal', MUTED, textX, textWidth, 1));
		if (entry.notes.length) { y += 5; writeNotes(entry.notes, textX, textWidth); }
		y = Math.max(y, top + 30) + 8;
		ensure(12);
		pdf.setDrawColor(...RULE);
		pdf.setLineWidth(0.5);
		pdf.line(M, y, W - M, y);
		y += 12;
	};

	if (doc.overview) {
		section('Overview');
		doc.overview.facts.forEach((fact) => write(fact, 10.5, 'normal', TEXT, M, CW, 3));
		if (doc.overview.notes.length) { y += 4; writeNotes(doc.overview.notes, M, CW); }
		y += 14;
	}
	if (doc.notes.length) {
		section('Notes');
		writeNotes(doc.notes, M, CW);
		y += 14;
	}
	section('Doses');
	if (doc.entries.length) doc.entries.forEach(item);
	else write('No doses recorded.', 10.5, 'normal', MUTED, M, CW, 14);
	if (doc.checkIns.length) {
		y += 10;
		section('Check-ins');
		doc.checkIns.forEach(item);
	}

	// Footer on every page.
	const pages = pdf.getNumberOfPages();
	for (let page = 1; page <= pages; page += 1) {
		pdf.setPage(page);
		pdf.setDrawColor(...RULE);
		pdf.setLineWidth(0.6);
		pdf.line(M, H - 40, W - M, H - 40);
		style(8, 'normal', MUTED);
		pdf.text(safe(`Exported from Fracton · fracton.me · ${doc.timeNote}`), M, H - 30, { baseline: 'top' });
		pdf.text(`Page ${page} of ${pages}`, W - M, H - 30, { baseline: 'top', align: 'right' });
	}
	return pdf.output('blob');
}
