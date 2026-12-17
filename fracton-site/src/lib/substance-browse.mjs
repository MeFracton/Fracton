import dosewikiIcons from '../generated/dosewiki-icons.json';

export const categoryGroups = [
  { id: 'class-psychedelic', label: 'Psychedelic', tags: ['class-psychedelic'], accent: '#c78cff', icon: 'sparkles' },
  { id: 'class-stimulant', label: 'Stimulant', tags: ['class-stimulant', 'class-stimulants'], accent: '#7aa2ff', icon: 'zap' },
  { id: 'class-depressant', label: 'Depressant', tags: ['class-depressant'], accent: '#8f97aa', icon: 'moon' },
  { id: 'class-dissociative', label: 'Dissociative', tags: ['class-dissociative', 'class-dissociatives'], accent: '#82aaff', icon: 'orbit' },
  { id: 'class-opioid', label: 'Opioid', tags: ['class-opioid', 'class-opioids'], accent: '#f29c6b', icon: 'shield' },
  { id: 'class-cannabinoid', label: 'Cannabinoid', tags: ['class-cannabinoid'], accent: '#63d5ae', icon: 'leaf' },
  { id: 'class-benzodiazepine', label: 'Benzodiazepine', tags: ['class-benzodiazepine'], accent: '#8aa4ff', icon: 'bed' },
  { id: 'class-entactogen', label: 'Entactogen', tags: ['class-entactogen'], accent: '#7db8ff', icon: 'heart' },
  { id: 'class-empathogen', label: 'Empathogen', tags: ['class-empathogen'], accent: '#6aa8ff', icon: 'users' },
  { id: 'class-nootropic', label: 'Nootropic', tags: ['class-nootropic'], accent: '#7bded0', icon: 'brain' },
  { id: 'class-deliriant', label: 'Deliriant', tags: ['class-deliriant'], accent: '#d59bff', icon: 'alert' },
  { id: 'class-barbiturate', label: 'Barbiturate', tags: ['class-barbiturate'], accent: '#9ca3af', icon: 'moon' },
  { id: 'class-antidepressants', label: 'Antidepressant', tags: ['class-antidepressants'], accent: '#6fd0a8', icon: 'sun' },
  { id: 'class-antipsychotic', label: 'Antipsychotic', tags: ['class-antipsychotic'], accent: '#95b4ff', icon: 'circle' },
  { id: 'class-eugeroics', label: 'Eugeroic', tags: ['class-eugeroics'], accent: '#f5c66b', icon: 'sun' },
  { id: 'class-hallucinogens', label: 'Hallucinogen', tags: ['class-hallucinogens'], accent: '#b990ff', icon: 'eye' },
  { id: 'class-hypnotic', label: 'Hypnotic', tags: ['class-hypnotic'], accent: '#a1a1aa', icon: 'bed' },
  { id: 'class-oneirogen', label: 'Oneirogen', tags: ['class-oneirogen'], accent: '#9aa8ff', icon: 'moon' },
  { id: 'class-ssri', label: 'SSRI', tags: ['class-ssri'], accent: '#72c8a9', icon: 'circle' },
  { id: 'class-supplement', label: 'Supplement', tags: ['class-supplement'], accent: '#82d681', icon: 'plus' },
  { id: 'class-common', label: 'Common', tags: ['class-common'], accent: '#b8c0cc', icon: 'bookmark' },
  { id: 'class-research', label: 'Research', tags: ['class-research'], accent: '#6bbde8', icon: 'flask' },
  { id: 'class-habit', label: 'Habit-forming', tags: ['class-habit'], accent: '#ee9a6f', icon: 'repeat' },
  { id: 'class-tentative', label: 'Tentative', tags: ['class-tentative'], accent: '#e0b85a', icon: 'alert' },
  { id: 'class-inactive', label: 'Inactive', tags: ['class-inactive'], accent: '#8f97aa', icon: 'pause' },
];

export const featuredSlugs = ['mdma', 'lsd', 'ketamine', 'psilocybin-mushrooms', 'cannabis-thc', 'cocaine', 'amphetamine', '2c-b', 'dmt', 'ghb-gbl', 'mescaline', 'alcohol', 'nitrous-oxide', 'dxm', 'morphine', 'oxycodone'];

export const iconPaths = {
  alert: ['M12 9v4', 'M12 17h.01', 'M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z'],
  bed: ['M4 11V5', 'M4 15h16', 'M4 19v-8h13a3 3 0 0 1 3 3v5', 'M4 11h5v4'],
  bookmark: ['M6 4h12v17l-6-3.5L6 21V4Z'],
  brain: ['M8.5 7.5A3 3 0 0 1 14 6a3 3 0 0 1 4 2.8 3.6 3.6 0 0 1-1 7A3.4 3.4 0 0 1 12 19a3.4 3.4 0 0 1-5-3.2 3.6 3.6 0 0 1-1-7 3 3 0 0 1 2.5-1.3Z', 'M12 6v13', 'M8 12h8'],
  circle: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z'],
  eye: ['M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
  flask: ['M9 3h6', 'M10 3v5.5L5.2 17a2.6 2.6 0 0 0 2.3 4h9a2.6 2.6 0 0 0 2.3-4L14 8.5V3', 'M7.7 15h8.6'],
  heart: ['M20.8 5.8a5.2 5.2 0 0 0-7.4 0L12 7.2l-1.4-1.4a5.2 5.2 0 1 0-7.4 7.4L12 22l8.8-8.8a5.2 5.2 0 0 0 0-7.4Z'],
  leaf: ['M5 19c8 0 14-6 14-14v0h-2C9 5 5 9 5 17v2Z', 'M5 19c3-5 7-8 12-10'],
  moon: ['M21 14.5A8.5 8.5 0 0 1 9.5 3 7 7 0 1 0 21 14.5Z'],
  orbit: ['M12 12m-2.2 0a2.2 2.2 0 1 0 4.4 0 2.2 2.2 0 1 0-4.4 0', 'M3 12c2.5-5 15.5-5 18 0-2.5 5-15.5 5-18 0Z', 'M12 3c5 2.5 5 15.5 0 18-5-2.5-5-15.5 0-18Z'],
  pause: ['M8 5v14', 'M16 5v14'],
  plus: ['M12 5v14', 'M5 12h14'],
  repeat: ['M17 2l4 4-4 4', 'M3 11V9a3 3 0 0 1 3-3h15', 'M7 22l-4-4 4-4', 'M21 13v2a3 3 0 0 1-3 3H3'],
  shield: ['M12 3 20 6v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6l8-3Z'],
  sparkles: ['M12 3l1.6 5.1L19 10l-5.4 1.9L12 17l-1.6-5.1L5 10l5.4-1.9L12 3Z', 'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z'],
  sun: ['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z', 'M12 1v2', 'M12 21v2', 'M4.2 4.2l1.4 1.4', 'M18.4 18.4l1.4 1.4', 'M1 12h2', 'M21 12h2', 'M4.2 19.8l1.4-1.4', 'M18.4 5.6l1.4-1.4'],
  users: ['M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2', 'M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  zap: ['M13 2 4 14h7l-1 8 10-13h-7l1-7Z'],
};

export const substanceCategoryPriority = [
	'class-opioid',
	'class-benzodiazepine',
	'class-barbiturate',
	'class-cannabinoid',
	'class-dissociative',
	'class-deliriant',
	'class-entactogen',
	'class-empathogen',
	'class-eugeroics',
	'class-nootropic',
	'class-hypnotic',
	'class-oneirogen',
	'class-ssri',
	'class-antidepressants',
	'class-antipsychotic',
	'class-supplement',
	'class-psychedelic',
	'class-hallucinogens',
	'class-stimulant',
	'class-depressant',
	'class-research',
	'class-habit',
	'class-common',
	'class-tentative',
	'class-inactive',
];

export const categoryTagAliases = {
	'class-antidepressant': 'class-antidepressants',
	'class-dissociatives': 'class-dissociative',
	'class-opioids': 'class-opioid',
	'class-stimulants': 'class-stimulant',
};

// dose.wiki's drawings (Josie Icons, MIT): one per substance and per category where it has one.
export const categoryIconMarkup = dosewikiIcons.classes;
const substanceIconSlugs = new Set(dosewikiIcons.substances);
export const DOSEWIKI_SUBSTANCE_SPRITE = '/icons/dosewiki/substances.svg';
export const hasSubstanceIcon = (slug) => substanceIconSlugs.has(String(slug || '').toLowerCase());

export const substanceCategoryIconMeta = Object.fromEntries(categoryGroups.map(({ id, label, accent, icon }) => [
  id, { tag: id, label, accent, paths: iconPaths[icon] || iconPaths.bookmark, markup: categoryIconMarkup[id] },
]));

export const substanceResultStyles = {
  priority: substanceCategoryPriority,
  aliases: categoryTagAliases,
  categories: substanceCategoryIconMeta,
  fallback: { label: 'Substance', accent: '#7aa2ff', paths: iconPaths.bookmark },
};
