// Pulls EffectIndex's public Subjective Effect Index pages into a bundled
// local snapshot. It is limited to effect explainer content:
// TripSit/PsychonautWiki data are still used separately for substance mapping.
//
// Run on demand:
//   npm run sync:effectindex

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sanitizeEffectHtml } from '../src/lib/effect-html.mjs';
import { writeReferenceSource } from './lib/reference-dataset.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const publicDir = path.resolve(projectRoot, 'public');
const publicFile = path.resolve(publicDir, 'effectindex-effects.json');
const effectAssetsDir = path.resolve(publicDir, 'images/effectindex');
const effectAssetsPublicPath = '/images/effectindex';

const BASE_URL = 'https://www.effectindex.com';
const EFFECTS_INDEX_URL = `${BASE_URL}/effects`;
const USER_AGENT = 'Fracton sync-effectindex (+https://fracton.me)';
const localMediaByUrl = new Map();

function assertSafeOutputPath(targetPath) {
  const resolved = path.resolve(targetPath);
  const publicRoot = publicDir + path.sep;
  if (
    resolved !== publicDir &&
    !resolved.startsWith(publicRoot)
  ) {
    throw new Error(`[sync-effectindex] Refusing unsafe output path: ${resolved}`);
  }
  if (resolved.includes(`${path.sep}substances${path.sep}`)) {
    throw new Error(`[sync-effectindex] Refusing to write content pages: ${resolved}`);
  }
}

async function safeWriteJson(targetPath, value) {
  assertSafeOutputPath(targetPath);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': USER_AGENT },
  });
  if (!response.ok) throw new Error(`${url} responded ${response.status} ${response.statusText}`);
  return response.text();
}

function extensionFromMedia(url, contentType = '') {
  const pathname = new URL(url).pathname;
  const ext = path.extname(pathname).toLowerCase();
  if (/^\.(png|jpe?g|webp|gif|svg|mp4|webm|avif)$/.test(ext)) return ext;
  if (contentType.includes('image/png')) return '.png';
  if (contentType.includes('image/jpeg')) return '.jpg';
  if (contentType.includes('image/webp')) return '.webp';
  if (contentType.includes('image/gif')) return '.gif';
  if (contentType.includes('image/svg')) return '.svg';
  if (contentType.includes('video/mp4')) return '.mp4';
  if (contentType.includes('video/webm')) return '.webm';
  return '.bin';
}

function mediaAssetName(url, contentType = '') {
  const parsed = new URL(url);
  const basename = decodeURIComponent(path.basename(parsed.pathname, path.extname(parsed.pathname)))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'effect-media';
  const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 12);
  return `${basename}-${hash}${extensionFromMedia(url, contentType)}`;
}

async function localizeMediaUrl(url, assetKey = url) {
  if (localMediaByUrl.has(assetKey)) return localMediaByUrl.get(assetKey);

  const response = await fetch(url, {
    headers: { Accept: 'image/*,video/*,*/*;q=0.2', 'User-Agent': USER_AGENT },
  });
  if (!response.ok) throw new Error(`${url} responded ${response.status} ${response.statusText}`);

  const contentType = response.headers.get('content-type') || '';
  const assetName = mediaAssetName(assetKey, contentType);
  const targetPath = path.resolve(effectAssetsDir, assetName);
  assertSafeOutputPath(targetPath);
  await fs.mkdir(effectAssetsDir, { recursive: true });
  await fs.writeFile(targetPath, Buffer.from(await response.arrayBuffer()));

  const localPath = `${effectAssetsPublicPath}/${assetName}`;
  localMediaByUrl.set(assetKey, localPath);
  return localPath;
}

const text = (value) => (value == null ? '' : String(value).trim());

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function streamableIdFromUrl(url) {
  try {
    const parsed = new URL(decodeEntities(url));
    if (!/(^|\.)streamable\.com$/i.test(parsed.hostname)) return '';
    const parts = parsed.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'e' || parts[0] === 'o') && parts[1]) return parts[1];
    return parts[0] || '';
  } catch {
    return '';
  }
}

async function streamableVideoUrl(id) {
  if (!id) return '';
  const response = await fetch(`https://api.streamable.com/videos/${encodeURIComponent(id)}`, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
  });
  if (!response.ok) throw new Error(`Streamable ${id} responded ${response.status} ${response.statusText}`);
  const data = await response.json();
  return data?.files?.mp4?.url || data?.files?.['mp4-mobile']?.url || '';
}

async function localizeIframeHtml(html) {
  let localized = html;
  const iframes = Array.from(new Set(
    [...localized.matchAll(/<iframe\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/iframe>/gi)].map((match) => match[0])
  ));

  for (const iframeHtml of iframes) {
    const src = iframeHtml.match(/\bsrc="([^"]+)"/i)?.[1] || '';
    const streamableId = streamableIdFromUrl(src);
    if (!streamableId) {
      localized = localized.split(iframeHtml).join('');
      continue;
    }

    try {
      const remoteVideoUrl = await streamableVideoUrl(streamableId);
      if (!remoteVideoUrl) throw new Error(`Streamable ${streamableId} did not provide a video URL`);
      const localVideoUrl = await localizeMediaUrl(remoteVideoUrl, `https://streamable.com/video/${streamableId}.mp4`);
      const videoHtml = `<video src="${localVideoUrl}" autoplay loop muted playsinline preload="metadata" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;border-radius:0;"></video>`;
      localized = localized.split(iframeHtml).join(videoHtml);
    } catch (error) {
      console.warn(`[sync-effectindex] Could not localize Streamable embed ${src}: ${error.message}`);
      localized = localized.split(iframeHtml).join('');
    }
  }

  return localized.replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '');
}

async function localizeMediaHtml(html) {
  let localized = await localizeIframeHtml(html);
  const mediaUrls = Array.from(new Set(
    [
      ...localized.matchAll(/<(?:img|video|source)\b[^>]*\b(?:src|poster)="(https?:\/\/[^"]+)"[^>]*>/gi),
      ...localized.matchAll(/<a\b[^>]*\bhref="(https?:\/\/[^"]+\.(?:png|jpe?g|webp|gif|svg|mp4|webm|avif)(?:\?[^"]*)?)"[^>]*>/gi),
    ].map((match) => match[1])
  ));
  const replacements = new Map();
  const failed = [];

  for (const url of mediaUrls) {
    try {
      replacements.set(url, await localizeMediaUrl(url));
    } catch (error) {
      failed.push(url);
      console.warn(`[sync-effectindex] Could not localize ${url}: ${error.message}`);
    }
  }

  for (const [remoteUrl, localPath] of replacements) {
    localized = localized.split(remoteUrl).join(localPath);
  }
  for (const remoteUrl of failed) {
    const escapedUrl = escapeRegExp(remoteUrl);
    localized = localized
      .replace(new RegExp(`<figure\\b[^>]*>[\\s\\S]*?${escapedUrl}[\\s\\S]*?<\\/figure>`, 'gi'), '')
      .replace(new RegExp(`<(?:img|video|source)\\b[^>]*\\b(?:src|poster)="${escapedUrl}"[^>]*>`, 'gi'), '')
      .replace(new RegExp(`<a\\b[^>]*\\bhref="${escapedUrl}"[^>]*>([\\s\\S]*?)<\\/a>`, 'gi'), '$1');
  }
  return localized.replace(/<figure\b[^>]*>(?:(?!<\/figure>)[\s\S])*?<\/figure>/gi, (figure) =>
    /<(?:img|video|source)\b/i.test(figure) ? figure : ''
  );
}

function decodeEntities(value) {
  return text(value)
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function stripTags(value) {
  return decodeEntities(text(value).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
}

function slugify(value) {
  return text(value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sanitizeFragment(value) {
  return sanitizeEffectHtml(value, {
    baseUrl: BASE_URL,
    allowRemoteMedia: true,
    allowStreamableIframes: true,
  });
}

function extractFirst(html, regex) {
  const match = html.match(regex);
  return match ? match[1] : '';
}

function extractAll(html, regex) {
  return [...html.matchAll(regex)].map((match) => match[1]).filter(Boolean);
}

function extractEffectSlugs(indexHtml) {
  return Array.from(new Set(
    extractAll(indexHtml, /href="\/effects\/([a-z0-9-]+)"/g)
      .filter((slug) => !['index'].includes(slug))
  )).sort();
}

function extractArticle(html) {
  const articleStart = html.indexOf('<article>');
  if (articleStart < 0) return '';
  const articleEnd = html.indexOf('</article>', articleStart);
  return articleEnd > articleStart ? html.slice(articleStart, articleEnd + '</article>'.length) : '';
}

function findBalancedDivEnd(html, start) {
  const tagPattern = /<\/?div\b[^>]*>/gi;
  tagPattern.lastIndex = start;
  let depth = 0;
  let match;

  while ((match = tagPattern.exec(html))) {
    if (match[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) return tagPattern.lastIndex;
    } else {
      depth += 1;
    }
  }

  return -1;
}

function extractDescriptionHtml(articleHtml) {
  const marker = articleHtml.match(/<div\b[^>]*class="[^"]*\bvcode-document\b[^"]*"[^>]*>/i);
  if (!marker?.[0]) return '';
  const start = marker.index ?? -1;
  if (start < 0) return '';
  const contentStart = start + marker[0].length;
  const end = findBalancedDivEnd(articleHtml, start);
  if (end < 0) return '';
  return sanitizeFragment(articleHtml.slice(contentStart, end - '</div>'.length));
}

function extractListSection(articleHtml, headingId) {
  const heading = articleHtml.indexOf(`id="${headingId}"`);
  if (heading < 0) return '';
  const sectionStart = articleHtml.lastIndexOf('<div', heading);
  const nextSection = articleHtml.indexOf('<div><hr><h3', heading + 1);
  const sectionEnd = nextSection > heading ? nextSection : articleHtml.indexOf('</article>', heading);
  if (sectionStart < 0 || sectionEnd < 0) return '';
  return articleHtml.slice(sectionStart, sectionEnd);
}

async function parseEffectPage(slug, html) {
  const article = extractArticle(html);
  const title = stripTags(extractFirst(article, /<h1>([\s\S]*?)<\/h1>/)) || slug;
  const descriptionHtml = sanitizeEffectHtml(await localizeMediaHtml(extractDescriptionHtml(article)));
  const summary = decodeEntities(extractFirst(html, /<meta name="description" content="([^"]*)"/)) || stripTags(descriptionHtml).slice(0, 280);
  const tagsSection = extractListSection(article, 'contributors') ? article.slice(0, article.indexOf('id="contributors"')) : article;
  const tags = Array.from(new Set(extractAll(tagsSection, /class="effectDescription__tag">([^<]+)</g).map((item) => decodeEntities(item))));
  const contributors = Array.from(new Set(extractAll(article, /\/profiles\/[^"<>]+[^>]*>([^<]+)<\/a>/g).map((item) => decodeEntities(item))));
  const referencesSection = extractListSection(article, 'references');
  const references = [...referencesSection.matchAll(/<span class="citationText">([\s\S]*?)<\/span>(?:<span class="citationSeparator">[\s\S]*?<\/span><a href="([^"]+)")?/g)]
    .map((match) => ({ text: stripTags(match[1]), url: match[2] || null }))
    .filter((reference) => reference.text);

  return {
    slug,
    title,
    summary,
    tags,
    contributors,
    descriptionHtml,
    references,
    sourceUrl: `${BASE_URL}/effects/${slug}`,
  };
}

async function main() {
  const indexHtml = await fetchText(EFFECTS_INDEX_URL);
  const slugs = extractEffectSlugs(indexHtml);
  const effects = [];

  for (const [index, slug] of slugs.entries()) {
    const html = await fetchText(`${BASE_URL}/effects/${slug}`);
    const effect = await parseEffectPage(slug, html);
    if (effect.descriptionHtml) effects.push(effect);
    await new Promise((resolve) => setTimeout(resolve, 35));
    if ((index + 1) % 25 === 0) console.log(`[sync-effectindex] fetched ${index + 1}/${slugs.length}`);
  }

  const output = {
    schemaVersion: 1,
    source: 'effectindex',
    attribution: 'Subjective Effect Index content from EffectIndex - https://www.effectindex.com/',
    license: 'CC-BY-NC-SA-4.0',
    fetchedAt: new Date().toISOString(),
    sourceUrls: {
      effects: EFFECTS_INDEX_URL,
      repository: 'https://github.com/josikinzz/EffectIndex2.0',
      license: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    },
    effects: effects.sort((a, b) => a.title.localeCompare(b.title)),
  };

  for (const effect of output.effects) {
    effect.descriptionHtml = sanitizeEffectHtml(effect.descriptionHtml);
  }

  await writeReferenceSource(projectRoot, 'effectindex', output);
  await safeWriteJson(publicFile, {
    attribution: output.attribution,
    license: output.license,
    fetchedAt: output.fetchedAt,
    entries: Object.fromEntries(output.effects.map((effect) => [effect.slug, effect])),
  });

  console.log(`[sync-effectindex] wrote ${effects.length} EffectIndex effects`);
  console.log('[sync-effectindex] updated src/generated/reference-data.json');
  console.log(`[sync-effectindex] wrote ${path.relative(projectRoot, publicFile)}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
