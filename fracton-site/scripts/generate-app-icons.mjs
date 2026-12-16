import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import sharp from 'sharp';
import ico from 'sharp-ico';

const root = new URL('../', import.meta.url);
const fontPath = new URL('../node_modules/@fontsource/eb-garamond/files/eb-garamond-greek-600-italic.woff', import.meta.url);
const backgroundColor = '#000000';
const foregroundColor = '#ffffff';

/* Extract the TrueType outline of a codepoint from a WOFF 1.0 font as an SVG path (Y down) plus its bounding box. */
function extractGlyphSvgPath(woff, codePoint) {
	if (woff.toString('ascii', 0, 4) !== 'wOFF') {
		throw new Error('Expected a WOFF 1.0 font file');
	}
	const numTables = woff.readUInt16BE(12);
	const tables = {};
	for (let i = 0; i < numTables; i += 1) {
		const o = 44 + i * 20;
		const tag = woff.toString('ascii', o, o + 4);
		const offset = woff.readUInt32BE(o + 4);
		const compLength = woff.readUInt32BE(o + 8);
		const origLength = woff.readUInt32BE(o + 12);
		const raw = woff.subarray(offset, offset + compLength);
		tables[tag] = compLength < origLength ? zlib.inflateSync(raw) : raw;
	}

	const indexToLocFormat = tables.head.readInt16BE(50);
	const cmap = tables.cmap;
	const numSub = cmap.readUInt16BE(2);
	let gid = 0;
	for (let i = 0; i < numSub; i += 1) {
		const subOff = cmap.readUInt32BE(4 + i * 8 + 4);
		if (cmap.readUInt16BE(subOff) !== 4) continue;
		const segCount = cmap.readUInt16BE(subOff + 6) / 2;
		const endOff = subOff + 14;
		const startOff = endOff + segCount * 2 + 2;
		const deltaOff = startOff + segCount * 2;
		const rangeOff = deltaOff + segCount * 2;
		for (let s = 0; s < segCount; s += 1) {
			const end = cmap.readUInt16BE(endOff + s * 2);
			const start = cmap.readUInt16BE(startOff + s * 2);
			if (codePoint >= start && codePoint <= end) {
				const delta = cmap.readInt16BE(deltaOff + s * 2);
				const ro = cmap.readUInt16BE(rangeOff + s * 2);
				gid = ro === 0
					? (codePoint + delta) & 0xffff
					: cmap.readUInt16BE(rangeOff + s * 2 + ro + (codePoint - start) * 2);
				break;
			}
		}
		if (gid) break;
	}
	if (!gid) throw new Error(`Glyph U+${codePoint.toString(16).toUpperCase()} not found`);

	const loca = tables.loca;
	const glyf = tables.glyf;
	const gOff = indexToLocFormat === 1 ? loca.readUInt32BE(gid * 4) : loca.readUInt16BE(gid * 2) * 2;
	const numContours = glyf.readInt16BE(gOff);
	const xMin = glyf.readInt16BE(gOff + 2);
	const yMin = glyf.readInt16BE(gOff + 4);
	const xMax = glyf.readInt16BE(gOff + 6);
	const yMax = glyf.readInt16BE(gOff + 8);
	if (numContours <= 0) throw new Error('Expected a simple TrueType glyph');

	let p = gOff + 10;
	const endPts = [];
	for (let i = 0; i < numContours; i += 1) {
		endPts.push(glyf.readUInt16BE(p));
		p += 2;
	}
	const numPts = endPts[endPts.length - 1] + 1;
	const instrLen = glyf.readUInt16BE(p);
	p += 2 + instrLen;

	const flags = [];
	while (flags.length < numPts) {
		const f = glyf.readUInt8(p);
		p += 1;
		flags.push(f);
		if (f & 8) {
			const repeat = glyf.readUInt8(p);
			p += 1;
			for (let r = 0; r < repeat; r += 1) flags.push(f);
		}
	}

	const xs = [];
	let x = 0;
	for (let i = 0; i < numPts; i += 1) {
		const f = flags[i];
		if (f & 2) {
			const dx = glyf.readUInt8(p);
			p += 1;
			x += (f & 16) ? dx : -dx;
		} else if (!(f & 16)) {
			x += glyf.readInt16BE(p);
			p += 2;
		}
		xs.push(x);
	}

	const ys = [];
	let y = 0;
	for (let i = 0; i < numPts; i += 1) {
		const f = flags[i];
		if (f & 4) {
			const dy = glyf.readUInt8(p);
			p += 1;
			y += (f & 32) ? dy : -dy;
		} else if (!(f & 32)) {
			y += glyf.readInt16BE(p);
			p += 2;
		}
		ys.push(y);
	}

	// Convert TrueType contours (Y-up) into SVG path commands (Y-down, origin at xMin, yMax)
	const commands = [];
	let start = 0;
	for (const end of endPts) {
		const pts = [];
		for (let i = start; i <= end; i += 1) {
			pts.push({ x: xs[i] - xMin, y: yMax - ys[i], on: Boolean(flags[i] & 1) });
		}
		start = end + 1;
		if (!pts.length) continue;

		const firstOn = pts.findIndex((pt) => pt.on);
		let startPt;
		let ordered;
		if (firstOn >= 0) {
			startPt = pts[firstOn];
			ordered = [...pts.slice(firstOn + 1), ...pts.slice(0, firstOn)];
		} else {
			const last = pts[pts.length - 1];
			startPt = { x: (last.x + pts[0].x) / 2, y: (last.y + pts[0].y) / 2, on: true };
			ordered = pts;
		}

		commands.push(`M${startPt.x} ${startPt.y}`);
		let i = 0;
		while (i < ordered.length) {
			const pt = ordered[i];
			if (pt.on) {
				commands.push(`L${pt.x} ${pt.y}`);
				i += 1;
			} else {
				const next = ordered[i + 1];
				if (next && next.on) {
					commands.push(`Q${pt.x} ${pt.y} ${next.x} ${next.y}`);
					i += 2;
				} else {
					const target = next ?? startPt;
					const mx = next ? (pt.x + next.x) / 2 : startPt.x;
					const my = next ? (pt.y + next.y) / 2 : startPt.y;
					commands.push(`Q${pt.x} ${pt.y} ${mx} ${my}`);
					if (!next && target === startPt) i += 1;
					else i += 1;
				}
			}
		}
		commands.push('Z');
	}

	return {
		d: commands.join(' '),
		width: xMax - xMin,
		height: yMax - yMin,
	};
}

const phi = extractGlyphSvgPath(await fs.readFile(fontPath), 0x03d5);

const iconSvg = (size, { background = true, round = false, rounded = false, foreground = false } = {}) => {
	const heightRatio = foreground ? 0.56 : 0.72;
	const scale = (size * heightRatio) / phi.height;
	const tx = (size - phi.width * scale) / 2;
	const ty = (size - phi.height * scale) / 2;
	const radius = (size * 0.225).toFixed(2);

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
${background ? (round
		? `  <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${backgroundColor}"/>`
		: rounded
			? `  <rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="${backgroundColor}"/>`
			: `  <rect width="${size}" height="${size}" fill="${backgroundColor}"/>`) : ''}
  <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(6)})">
    <path d="${phi.d}" fill="${foregroundColor}"/>
  </g>
</svg>
`;
};

const renderIconBuffer = async (size, options = {}) =>
	sharp(Buffer.from(iconSvg(size, options))).png().toBuffer();

const writeIcon = async (relativePath, size, options = {}) => {
	const targetPath = fileURLToPath(new URL(relativePath, root));
	await fs.mkdir(path.dirname(targetPath), { recursive: true });
	await sharp(Buffer.from(iconSvg(size, options))).toFile(targetPath);
};

const writeIco = async (relativePath, sizes, options = {}) => {
	const targetPath = fileURLToPath(new URL(relativePath, root));
	await fs.mkdir(path.dirname(targetPath), { recursive: true });
	const images = await Promise.all(sizes.map(async (size) => sharp(await renderIconBuffer(size, options))));
	await ico.sharpsToIco(images, targetPath);
};

const densities = [
	['mdpi', 48, 108],
	['hdpi', 72, 162],
	['xhdpi', 96, 216],
	['xxhdpi', 144, 324],
	['xxxhdpi', 192, 432],
];

// Capacitor Android & iOS (OS applies its own icon mask)
await writeIcon('android/app/src/main/ic_launcher-playstore.png', 512);
await writeIcon('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024);

// Web & PWA (rounded for browser tabs & standalone icons; full-bleed for maskable/Apple touch)
await fs.writeFile(fileURLToPath(new URL('public/favicon.svg', root)), iconSvg(1024, { rounded: true }));
await writeIcon('public/apple-touch-icon-180x180.png', 180);
await writeIcon('public/maskable-icon-512x512.png', 512);
await writeIcon('public/pwa-64x64.png', 64, { rounded: true });
await writeIcon('public/pwa-192x192.png', 192, { rounded: true });
await writeIcon('public/pwa-512x512.png', 512, { rounded: true });
await writeIco('public/favicon.ico', [48], { rounded: true });

// Tauri Desktop (rounded squircle)
await writeIcon('src-tauri/icons/32x32.png', 32, { rounded: true });
await writeIcon('src-tauri/icons/64x64.png', 64, { rounded: true });
await writeIcon('src-tauri/icons/128x128.png', 128, { rounded: true });
await writeIcon('src-tauri/icons/128x128@2x.png', 256, { rounded: true });
await writeIcon('src-tauri/icons/icon.png', 512, { rounded: true });
await writeIcon('src-tauri/icons/StoreLogo.png', 50, { rounded: true });
await writeIcon('src-tauri/icons/Square30x30Logo.png', 30, { rounded: true });
await writeIcon('src-tauri/icons/Square44x44Logo.png', 44, { rounded: true });
await writeIcon('src-tauri/icons/Square71x71Logo.png', 71, { rounded: true });
await writeIcon('src-tauri/icons/Square89x89Logo.png', 89, { rounded: true });
await writeIcon('src-tauri/icons/Square107x107Logo.png', 107, { rounded: true });
await writeIcon('src-tauri/icons/Square142x142Logo.png', 142, { rounded: true });
await writeIcon('src-tauri/icons/Square150x150Logo.png', 150, { rounded: true });
await writeIcon('src-tauri/icons/Square284x284Logo.png', 284, { rounded: true });
await writeIcon('src-tauri/icons/Square310x310Logo.png', 310, { rounded: true });
await writeIco('src-tauri/icons/icon.ico', [16, 24, 32, 48, 64, 128, 256], { rounded: true });

for (const [density, launcherSize, foregroundSize] of densities) {
	await writeIcon(`android/app/src/main/res/mipmap-${density}/ic_launcher.webp`, launcherSize);
	await writeIcon(`android/app/src/main/res/mipmap-${density}/ic_launcher_round.webp`, launcherSize, { round: true });
	await writeIcon(`android/app/src/main/res/mipmap-${density}/ic_launcher_foreground.webp`, foregroundSize, {
		background: false,
		foreground: true,
	});
}

console.log('Generated Fracton app icons.');
