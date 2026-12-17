import { readStorageText, writeStorageText } from '../client/storage';

/**
 * How the journal draws timing, chosen in onboarding or More › Customisability ›
 * Journal appearance.
 *
 * - The "Active now" card: the effect graph (default) or phase bars.
 * - The experience page timeline: the effect graph (default) or phase bars.
 *
 * The graph is the fuller view: stacked doses add up, so a redose shows as a
 * boost and a longer peak. The bars show each substance's phases on their own.
 */
export type TimingStyle = 'bars' | 'graph';

export const JOURNAL_APPEARANCE_EVENT = 'dosing:journal-appearance-changed';

const settings = {
	activeNow: { key: 'dosing.activeNowStyle.v1', fallback: 'graph' as TimingStyle },
	experience: { key: 'dosing.experienceTimelineStyle.v1', fallback: 'graph' as TimingStyle },
};

export type JournalAppearanceSetting = keyof typeof settings;

const get = (setting: JournalAppearanceSetting): TimingStyle => {
	const value = readStorageText(settings[setting].key);
	return value === 'bars' || value === 'graph' ? value : settings[setting].fallback;
};

const set = (setting: JournalAppearanceSetting, style: TimingStyle): void => {
	writeStorageText(settings[setting].key, style);
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(JOURNAL_APPEARANCE_EVENT, { detail: { setting, style } }));
};

/** The Active now card at the top of the Journal can be turned off outright. */
const CARD_KEY = 'dosing.activeNowCard.v1';
const isCardShown = (): boolean => readStorageText(CARD_KEY) !== 'off';
const setCardShown = (shown: boolean): void => {
	writeStorageText(CARD_KEY, shown ? 'on' : 'off');
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(JOURNAL_APPEARANCE_EVENT, { detail: { setting: 'card', shown } }));
};

export const journalAppearance = { event: JOURNAL_APPEARANCE_EVENT, get, set, isCardShown, setCardShown };
