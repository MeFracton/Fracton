// Pulls the dose.wiki icon library (Josie Icons, MIT) and keeps the icons Fracton uses:
// one drawing per substance, the class icons and the subjective-effect icons.
//
// Run on demand:
//   npm run sync:dosewiki-icons

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const searchFile = path.resolve(projectRoot, 'public/substance-search.json');
const publicDir = path.resolve(projectRoot, 'public/icons/dosewiki');
const uiFile = path.resolve(projectRoot, 'src/generated/dosewiki-icons.json');
const effectsFile = path.resolve(projectRoot, 'src/generated/dosewiki-effect-icons.json');
const ORIGIN = 'https://dose.wiki';
const HEADERS = { 'User-Agent': 'Fracton sync-dosewiki-icons (+https://fracton.me)' };

const key = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

async function fetchText(url) {
  const response = await fetch(url, { headers: HEADERS });
  if (!response.ok) throw new Error(`${url} responded ${response.status} ${response.statusText}`);
  return response.text();
}

// Fracton category → dose.wiki icon. Categories without a fitting drawing keep Fracton's own icon.
const CLASS_ICONS = {
  'class-psychedelic': 'dose-class-psychedelic',
  'class-stimulant': 'dose-class-stimulant',
  'class-depressant': 'dose-class-depressant',
  'class-dissociative': 'dose-class-dissociative',
  'class-opioid': 'dose-class-opioid',
  'class-cannabinoid': 'dose-chemical-cannabinoid',
  'class-benzodiazepine': 'dose-chemical-benzodiazepine',
  'class-entactogen': 'dose-class-entactogen',
  'class-empathogen': 'dose-class-entactogen',
  'class-nootropic': 'dose-brain-circuit',
  'class-deliriant': 'dose-class-deliriant',
  'class-barbiturate': 'dose-chemical-barbiturate',
  'class-antidepressants': 'dose-class-antidepressant',
  'class-antipsychotic': 'dose-class-antipsychotic',
  'class-eugeroics': 'dose-class-eugeroic',
  'class-hallucinogens': 'dose-class-hallucinogen',
  'class-hypnotic': 'dose-class-hypnotic',
  'class-oneirogen': 'dose-class-oneirogen',
  'class-ssri': 'dose-class-antidepressant',
  'class-supplement': 'dose-sprout',
  'class-research': 'dose-flask-conical',
  'class-habit': 'dose-risk-psychological-dependence',
};

// Fracton's effect groups → dose.wiki icon.
const EFFECT_GROUP_ICONS = {
  eye: 'site-eye',
  sound: 'site-ear',
  hand: 'dose-hand',
  smell: 'site-nose',
  brain: 'dose-brain',
  sparkles: 'dose-smile',
  pulse: 'dose-heart-pulse',
  orbit: 'psychedelic-geometry',
  warning: 'dose-shield-alert',
  circle: 'dose-circle-dashed',
};

function buildMatcher(search) {
  const byTitle = new Map();
  const byAlias = new Map();
  for (const item of search) {
    const slug = String(item.href || '').replace(/^\/substances\//, '').replace(/\/$/, '');
    if (!slug) continue;
    for (const value of [slug, item.title]) if (key(value) && !byTitle.has(key(value))) byTitle.set(key(value), slug);
    for (const alias of item.aliases || []) {
      const k = key(alias);
      if (k) byAlias.set(k, byAlias.has(k) && byAlias.get(k) !== slug ? null : slug);
    }
  }
  return (name) => byTitle.get(key(name)) || byAlias.get(key(name)) || null;
}

const page = await fetchText(`${ORIGIN}/about/icons`);
const spritePath = page.match(/\/icons\/josie\.[a-f0-9]+\.svg/)?.[0];
if (!spritePath) throw new Error('[sync-dosewiki-icons] Could not find the icon sprite on dose.wiki/about/icons');
const [sprite, license] = await Promise.all([fetchText(`${ORIGIN}${spritePath}`), fetchText(`${ORIGIN}/icons/LICENSE.txt`)]);
const symbols = new Map([...sprite.matchAll(/<symbol id="([^"]+)" viewBox="0 0 24 24">([\s\S]*?)<\/symbol>/g)].map((m) => [m[1], m[2].trim()]));
if (symbols.size < 500) throw new Error(`[sync-dosewiki-icons] Only ${symbols.size} icons found; the sprite format may have changed`);

const search = JSON.parse(await fs.readFile(searchFile, 'utf8'));
const match = buildMatcher(search);

// Substances: dose.wiki slug → Fracton slug; the first drawing wins when two map to one page.
const substances = new Map();
for (const [id, markup] of symbols) {
  if (!id.startsWith('dose-substance-')) continue;
  const slug = match(id.slice('dose-substance-'.length));
  if (slug && !substances.has(slug)) substances.set(slug, markup);
}
const substanceSprite = `<svg xmlns="http://www.w3.org/2000/svg">\n<!-- Josie Icons via dose.wiki, MIT License, Copyright (c) 2026 Josie. See LICENSE.txt beside this file. -->\n${[...substances]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([slug, markup]) => `<symbol id="${slug}" viewBox="0 0 24 24">${markup}</symbol>`)
  .join('\n')}\n</svg>\n`;

const pick = (map) => Object.fromEntries(Object.entries(map).filter(([, id]) => symbols.has(id)).map(([name, id]) => [name, symbols.get(id)]));

// Effects: keyed like effect-catalog's normalizeEffectKey (lowercase, hyphenated), which the icon ids already are.
// Effect-index drawings come first, then dose.wiki's other effect drawings; substance, target, chemistry,
// class, action and brand icons are left out.
const NOT_EFFECTS = /^dose-(substance|target|chemical|class|action|file|git|align|arrow|chevrons|layout|list|user|mail|message|circle|corner|flip|grid|image|link|log|redo|undo|rotate|repeat|refresh|ticket|table|text|book|calendar|clock|code|key|lock|pin|square|swatch|sticky|settings|sliders|panel|columns|rows|maximize|full|move|lasso|grip|braces|brackets|bold|italic|underline|type|spell|save|send|search|scissors|pause|power|loader|inbox|import|keyboard|monitor|smartphone|dot|empty|copy|check|x|tag|tags|track|wifi|unlink|unplug|workflow|merge|split|database|archive|award|badge|briefcase|bug|construction|content|cookie|cog|cogs|dosewiki|effectindex|mindstate|piru|kofi|patreon|medium|substack|artstation|bandcamp|behance|bluesky|deviantart|discord|dribbble|facebook|github|instagram|linktree|reddit|soundcloud|spotify|telegram|threads|tiktok|tumblr|twitch|vimeo|wikipedia|youtube)\b/;
const effects = {};
const effectRank = (id) => (id.startsWith('esei-') ? 0 : id.startsWith('dose-') ? 2 : id.startsWith('site-') ? 3 : 1);
for (const [id, markup] of [...symbols].sort(([a], [b]) => effectRank(a) - effectRank(b))) {
  if (id.startsWith('site-') || NOT_EFFECTS.test(id)) continue;
  effects[id.replace(/^(esei|dose)-/, '')] ??= markup;
}

await fs.mkdir(publicDir, { recursive: true });
await fs.writeFile(path.join(publicDir, 'substances.svg'), substanceSprite, 'utf8');
await fs.writeFile(path.join(publicDir, 'LICENSE.txt'), license, 'utf8');
await fs.writeFile(uiFile, `${JSON.stringify({ substances: [...substances.keys()].sort(), classes: pick(CLASS_ICONS) })}\n`, 'utf8');
await fs.writeFile(effectsFile, `${JSON.stringify({ groups: pick(EFFECT_GROUP_ICONS), effects })}\n`, 'utf8');
console.log(`[sync-dosewiki-icons] ${symbols.size} icons; ${substances.size} substance drawings, ${Object.keys(pick(CLASS_ICONS)).length} categories, ${Object.keys(effects).length} effects.`);
