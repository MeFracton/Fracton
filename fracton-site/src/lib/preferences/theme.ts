import { readStorageText, removeStorage, writeStorageText } from '../client/storage';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = Exclude<ThemeMode, 'system'>;

const THEME_STORAGE_KEY = 'dosing.theme.v1';
const THEME_MODE_KEY = 'dosing.more.themeMode.v1';

const systemTheme = (): ResolvedTheme => {
	if (typeof window === 'undefined') return 'dark';
	return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
};

const getMode = (): ThemeMode => {
	const savedMode = readStorageText(THEME_MODE_KEY);
	if (savedMode === 'light' || savedMode === 'dark' || savedMode === 'system') return savedMode;
	const storedTheme = readStorageText(THEME_STORAGE_KEY);
	return storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : 'system';
};

const resolve = (mode: ThemeMode = getMode()): ResolvedTheme => mode === 'system' ? systemTheme() : mode;

/** Pure black: dark mode with a true black background, for OLED screens. */
const BLACK_STORAGE_KEY = 'dosing.theme.black.v1';
const isBlack = (): boolean => readStorageText(BLACK_STORAGE_KEY) === '1';

/** Turn off most animations and transitions in the app. */
const REDUCE_MOTION_STORAGE_KEY = 'dosing.motion.reduced.v1';
const isReducedMotion = (): boolean => readStorageText(REDUCE_MOTION_STORAGE_KEY) === '1';

/** Finer animation choices (More › Customisability › Motion), used while Reduce motion is off. */
export type PageMotion = 'slide' | 'fade' | 'off';
export type MotionSpeed = 'normal' | 'fast';
export const PAGE_MOTIONS: { id: PageMotion; label: string }[] = [
	{ id: 'slide', label: 'Slide' },
	{ id: 'fade', label: 'Fade' },
	{ id: 'off', label: 'Off' },
];
export const MOTION_SPEEDS: { id: MotionSpeed; label: string }[] = [
	{ id: 'normal', label: 'Normal' },
	{ id: 'fast', label: 'Fast' },
];
const PAGE_MOTION_STORAGE_KEY = 'dosing.motion.pages.v1';
const MOTION_SPEED_STORAGE_KEY = 'dosing.motion.speed.v1';
const RIPPLE_STORAGE_KEY = 'dosing.motion.ripple.v1';
const getPageMotion = (): PageMotion => {
	const value = readStorageText(PAGE_MOTION_STORAGE_KEY);
	return value === 'fade' || value === 'off' ? value : 'slide';
};
const getMotionSpeed = (): MotionSpeed => (readStorageText(MOTION_SPEED_STORAGE_KEY) === 'fast' ? 'fast' : 'normal');
const isRippleOn = (): boolean => readStorageText(RIPPLE_STORAGE_KEY) !== '0';

const apply = (root: HTMLElement = document.documentElement): ResolvedTheme => {
	const theme = resolve();
	root.dataset.theme = theme;
	root.style.colorScheme = theme;
	root.toggleAttribute('data-black', theme === 'dark' && isBlack());
	root.toggleAttribute('data-reduce-motion', isReducedMotion());
	const pages = getPageMotion();
	if (pages === 'slide') root.removeAttribute('data-page-motion');
	else root.setAttribute('data-page-motion', pages);
	root.toggleAttribute('data-motion-fast', getMotionSpeed() === 'fast');
	root.toggleAttribute('data-no-ripple', !isRippleOn());
	(window as Window & { __dosingSyncPwaSystemBars?: () => void }).__dosingSyncPwaSystemBars?.();
	return theme;
};

const setBlack = (enabled: boolean): boolean => {
	writeStorageText(BLACK_STORAGE_KEY, enabled ? '1' : '0');
	const theme = apply();
	window.dispatchEvent(new CustomEvent('dosing:theme-mode-changed', { detail: { mode: getMode(), theme, black: enabled } }));
	return enabled;
};

const setReducedMotion = (enabled: boolean): boolean => {
	writeStorageText(REDUCE_MOTION_STORAGE_KEY, enabled ? '1' : '0');
	apply();
	window.dispatchEvent(new CustomEvent('dosing:motion-changed', { detail: { reduced: enabled } }));
	return enabled;
};

const motionChanged = () => {
	apply();
	window.dispatchEvent(new CustomEvent('dosing:motion-changed', { detail: { reduced: isReducedMotion() } }));
};
const setPageMotion = (value: PageMotion) => { writeStorageText(PAGE_MOTION_STORAGE_KEY, value); motionChanged(); };
const setMotionSpeed = (value: MotionSpeed) => { writeStorageText(MOTION_SPEED_STORAGE_KEY, value); motionChanged(); };
const setRipple = (enabled: boolean) => { writeStorageText(RIPPLE_STORAGE_KEY, enabled ? '1' : '0'); motionChanged(); };

const setMode = (mode: ThemeMode): ResolvedTheme => {
	const normalized: ThemeMode = mode === 'light' || mode === 'dark' ? mode : 'system';
	writeStorageText(THEME_MODE_KEY, normalized);
	if (normalized === 'system') removeStorage(THEME_STORAGE_KEY);
	else writeStorageText(THEME_STORAGE_KEY, normalized);
	const shown = apply();
	window.dispatchEvent(new CustomEvent('dosing:theme-mode-changed', { detail: { mode: normalized, theme: shown } }));
	return shown;
};

export const themePreferences = {
	keys: { theme: THEME_STORAGE_KEY, mode: THEME_MODE_KEY, black: BLACK_STORAGE_KEY, reducedMotion: REDUCE_MOTION_STORAGE_KEY },
	getMode,
	systemTheme,
	resolve,
	apply,
	setMode,
	isBlack,
	setBlack,
	isReducedMotion,
	setReducedMotion,
	getPageMotion,
	setPageMotion,
	getMotionSpeed,
	setMotionSpeed,
	isRippleOn,
	setRipple,
};
