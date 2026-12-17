import { readStorageJson, writeStorageJson } from '../client/storage';

/**
 * "Outside the app" settings for what's active from the journal
 * (More › Customisability › Journal appearance). Both are off until turned on.
 *
 * - notification: an ongoing notification with the phase and time left
 *   (Android app: also on the lock screen and as a Live Update; web: a
 *   notification that updates while Fracton is open).
 * - widget: a small floating bubble over other apps when you leave the
 *   Android app. Tap it for details or to come back.
 */
export const LIVE_ACTIVITY_KEY = 'dosing.liveActivity.v1';
export const LIVE_ACTIVITY_EVENT = 'dosing:live-activity-changed';

export type WidgetSize = 'small' | 'medium' | 'large';
export type WidgetTap = 'expand' | 'open';

export interface LiveActivitySettings {
	notification: boolean;
	widget: boolean;
	/** Show substance names on the lock screen (off: "Active now" and the end time). */
	lockScreenNames: boolean;
	widgetSize: WidgetSize;
	/** 100, 85 or 70 (percent). */
	widgetOpacity: number;
	/** What a tap on the collapsed widget does. */
	widgetTap: WidgetTap;
}

export const WIDGET_SIZES: ReadonlyArray<{ id: WidgetSize; label: string }> = [
	{ id: 'small', label: 'Small' },
	{ id: 'medium', label: 'Medium' },
	{ id: 'large', label: 'Large' },
];
export const WIDGET_OPACITIES: ReadonlyArray<{ id: number; label: string }> = [
	{ id: 100, label: 'Solid' },
	{ id: 85, label: '85%' },
	{ id: 70, label: '70%' },
];
export const WIDGET_TAPS: ReadonlyArray<{ id: WidgetTap; label: string }> = [
	{ id: 'expand', label: 'Show details' },
	{ id: 'open', label: 'Open Fracton' },
];

const get = (): LiveActivitySettings => {
	const stored = readStorageJson<Partial<LiveActivitySettings>>(LIVE_ACTIVITY_KEY, {});
	return {
		notification: stored?.notification === true,
		widget: stored?.widget === true,
		lockScreenNames: stored?.lockScreenNames === true,
		widgetSize: WIDGET_SIZES.some((size) => size.id === stored?.widgetSize) ? stored!.widgetSize! : 'medium',
		widgetOpacity: WIDGET_OPACITIES.some((opacity) => opacity.id === stored?.widgetOpacity) ? stored!.widgetOpacity! : 100,
		widgetTap: WIDGET_TAPS.some((tap) => tap.id === stored?.widgetTap) ? stored!.widgetTap! : 'expand',
	};
};

const set = (patch: Partial<LiveActivitySettings>): void => {
	const next = { ...get(), ...patch };
	writeStorageJson(LIVE_ACTIVITY_KEY, next);
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LIVE_ACTIVITY_EVENT, { detail: next }));
};

export const liveActivityPreference = { key: LIVE_ACTIVITY_KEY, event: LIVE_ACTIVITY_EVENT, get, set };
