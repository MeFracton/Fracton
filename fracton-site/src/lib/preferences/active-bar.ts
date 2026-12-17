import { readStorageText, writeStorageText } from '../client/storage';

/**
 * The "Active now" bar shown above the bottom navigation on every page (and in
 * the desktop sidebar). Off unless the person turns it on, in onboarding or in
 * More › Customisability › Journal appearance.
 */
export const ACTIVE_BAR_KEY = 'dosing.activeBar.v1';
export const ACTIVE_BAR_EVENT = 'dosing:active-bar-changed';

const isEnabled = (): boolean => readStorageText(ACTIVE_BAR_KEY) === 'on';

const setEnabled = (enabled: boolean): void => {
	writeStorageText(ACTIVE_BAR_KEY, enabled ? 'on' : 'off');
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ACTIVE_BAR_EVENT, { detail: { enabled } }));
};

export const activeBarPreference = { key: ACTIVE_BAR_KEY, event: ACTIVE_BAR_EVENT, isEnabled, setEnabled };
