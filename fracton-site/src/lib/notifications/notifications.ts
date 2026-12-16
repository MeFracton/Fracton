import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
	getEntryKeypoints,
	type EntryKeypoints as JournalEntryKeypoints,
	type EntryTimingLike,
} from '../journal/timing';
import { readStorageJson, readStorageText, writeStorageJson, writeStorageText } from '../client/storage';

const PREFS_KEY = 'dosing.notifications.v1';

export type PhaseKey = 'comeup' | 'peak' | 'comedown' | 'baseline';

export interface NotificationPrefs {
	enabled: boolean;
}

export interface NotificationPermissionResult {
	granted: boolean;
	exactAlarmBlocked: boolean;
}

export type EntryKeypoints = JournalEntryKeypoints;

export interface ScheduleParams {
	entryId: string;
	substance: string;
	kp: EntryKeypoints;
}

// Loose shape of the stored journal; only what the keypoints need.
interface EntryLike {
	id: string;
	time: string;
	substance: string;
	timing?: EntryTimingLike | null;
	liveLog?: Partial<Record<'firstEffects' | 'fullEffects' | 'windingDown' | 'baseline', string>>;
}

const keypointsFromEntry = (entry: EntryLike): EntryKeypoints | null =>
	getEntryKeypoints(entry, { requireCurve: false });

const isNative = (): boolean => {
	try { return Capacitor.isNativePlatform(); } catch { return false; }
};

const readPrefs = (): NotificationPrefs => {
	const parsed = readStorageJson<Partial<NotificationPrefs>>(PREFS_KEY, {});
	return { enabled: Boolean(parsed?.enabled) };
};

const writePrefs = (prefs: NotificationPrefs): void => {
	writeStorageJson(PREFS_KEY, prefs);
	window.dispatchEvent(new CustomEvent('dosing:notifications-changed'));
};

// Hash entryId+phase into a 31-bit positive int for Capacitor's numeric id field.
const phaseOrder: PhaseKey[] = ['comeup', 'peak', 'comedown', 'baseline'];
const notificationIdFor = (entryId: string, phase: PhaseKey): number => {
	const s = `${entryId}:${phase}`;
	let h = 0;
	for (let i = 0; i < s.length; i++) {
		h = ((h << 5) - h + s.charCodeAt(i)) | 0;
	}
	return Math.abs(h) || 1;
};

const phaseLabels: Record<PhaseKey, string> = {
	comeup: 'Come-up starting',
	peak: 'Peak reached',
	comedown: 'Offset',
	baseline: 'Back to baseline',
};

// Notification title privacy:
// - Rich: "{substance}: {phase}" shows the substance on the lock screen.
// - Generic: no substance name.
const RICH_TITLES_PREF_KEY = 'dosing.notifications.richTitles.v1';
const buildNotificationTitle = (substance: string, phase: PhaseKey): { title: string; body: string } => {
	const rich = { title: `${substance}: ${phaseLabels[phase]}`, body: 'Tap to open your journal.' };
	const generic = { title: 'Session update', body: 'Open your journal for details.' };
	try {
		const vaultRaw = readStorageText('dosing.journal.vault.v1');
		if (vaultRaw) {
			const meta = readStorageJson<{ notifRichTitles?: boolean } | null>('dosing.vault.meta', null);
			return meta && meta.notifRichTitles ? rich : generic;
		}
		const raw = readStorageText(RICH_TITLES_PREF_KEY);
		if (raw == null) return generic;
		return raw === 'true' ? rich : generic;
	} catch { return generic; }
};

const pendingWithTimeout = async (
	plugin: typeof LocalNotifications,
	ms: number,
): Promise<number | null> => {
	const timeout = new Promise<null>((resolve) => {
		setTimeout(() => resolve(null), ms);
	});
	const pending = await Promise.race([plugin.getPending(), timeout]);
	if (!pending || !('notifications' in pending)) return null;
	return pending.notifications.length;
};

const withTimeout = async <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
	const timeout = new Promise<T>((_, reject) => {
		setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms);
	});
	return Promise.race([promise, timeout]);
};

export const notifications = {
	isAvailable(): boolean { return isNative(); },
	isEnabled(): boolean { return this.isAvailable() && readPrefs().enabled; },
	setEnabled(enabled: boolean): void { writePrefs({ enabled: this.isAvailable() && enabled }); },
	getRichTitlesPreference(): boolean { return readStorageText(RICH_TITLES_PREF_KEY) === 'true'; },
	setRichTitlesPreference(enabled: boolean): void {
		writeStorageText(RICH_TITLES_PREF_KEY, String(enabled));
		window.dispatchEvent(new CustomEvent('dosing:notifications-changed'));
	},

	async syncPermissionState(): Promise<boolean> {
		const enabled = this.isEnabled();
		if (!enabled) return false;
		const granted = await this.checkPermission();
		if (granted) return true;
		await this.disable();
		return false;
	},

	async checkPermission(): Promise<boolean> {
		if (isNative()) {
			try {
				const plugin = LocalNotifications;
				const res = await plugin.checkPermissions();
				return res.display === 'granted';
			} catch { return false; }
		}
		return false;
	},

	async enable(): Promise<boolean> {
		const result = await this.requestPermission();
		writePrefs({ enabled: result.granted });
		return result.granted;
	},

	async requestPermission(): Promise<NotificationPermissionResult> {
		let result: NotificationPermissionResult = { granted: false, exactAlarmBlocked: false };
		if (isNative()) {
			const plugin = LocalNotifications;
			try {
				const res = await plugin.requestPermissions();
				result.granted = res.display === 'granted';
			} catch (err) {
				console.error('notifications.requestPermissions failed', err);
				return result;
			}
			// Android 14+ turns exact alarms off by default; inexact alarms are fine (a few minutes late).
			if (result.granted) {
				const exact = await plugin.checkExactNotificationSetting().catch(() => null);
				result.exactAlarmBlocked = Boolean(exact?.exact_alarm && exact.exact_alarm !== 'granted');
			}
		}
		return result;
	},

	async disable(): Promise<void> {
		writePrefs({ enabled: false });
		await this.cancelAll();
	},

	async scheduleForEntry(params: ScheduleParams): Promise<void> {
		if (!this.isEnabled() || !isNative()) return;
		const { entryId, substance, kp } = params;
		const now = Date.now();
		const boundaries: Array<{ t: number; phase: PhaseKey }> = [];
		if (kp.t1 && kp.t1 > now) boundaries.push({ t: kp.t1, phase: 'comeup' });
		if (kp.t2 && kp.t2 > now) boundaries.push({ t: kp.t2, phase: 'peak' });
		if (kp.t3 && kp.t3 > now) boundaries.push({ t: kp.t3, phase: 'comedown' });
		if (kp.t4 && kp.t4 > now) boundaries.push({ t: kp.t4, phase: 'baseline' });
		if (!boundaries.length) return;
		try {
			const plugin = LocalNotifications;
			await plugin.schedule({
				notifications: boundaries.map(({ t, phase }) => {
					const { title, body } = buildNotificationTitle(substance, phase);
					return {
						id: notificationIdFor(entryId, phase),
						title,
						body,
						schedule: { at: new Date(t), allowWhileIdle: true },
						extra: { entryId, phase },
					};
				}),
			});
		} catch (err) {
			console.error('notifications.schedule failed', err);
		}
	},

	// Schedule from an entry. Does nothing if notifications are off, timings are missing or all phases are past.
	async scheduleEntry(entry: EntryLike): Promise<void> {
		if (!this.isEnabled() || !isNative()) return;
		const kp = keypointsFromEntry(entry);
		if (!kp) return;
		await this.scheduleForEntry({ entryId: entry.id, substance: entry.substance, kp });
	},

	// Cancel and reschedule an entry after an edit or live-log stamp.
	async rescheduleEntry(entry: EntryLike): Promise<void> {
		await this.cancelForEntry(entry.id);
		await this.scheduleEntry(entry);
	},

	async cancelForEntry(entryId: string): Promise<void> {
		if (!isNative()) return;
		try {
			const plugin = LocalNotifications;
			await plugin.cancel({
				notifications: phaseOrder.map((phase) => ({ id: notificationIdFor(entryId, phase) })),
			});
		} catch {}
	},

	async cancelPhase(entryId: string, phase: PhaseKey): Promise<void> {
		if (!isNative()) return;
		try {
			const plugin = LocalNotifications;
			await plugin.cancel({ notifications: [{ id: notificationIdFor(entryId, phase) }] });
		} catch {}
	},

	async sendTest(): Promise<string> {
		if (!isNative()) return 'not-native';
		const plugin = LocalNotifications;
		const perm = await withTimeout(plugin.checkPermissions(), 3000, 'checkPermissions');
		if (perm.display !== 'granted') return `perm=${perm.display}`;
		const exactRes = await withTimeout(plugin.checkExactNotificationSetting(), 3000, 'checkExactNotificationSetting').catch(() => null);
		const exact = exactRes?.exact_alarm;
		if (exact && exact !== 'granted') return `exact=${exact}`;
		const at = new Date(Date.now() + 10_000);
		const scheduled = await withTimeout(plugin.schedule({
			notifications: [{
				id: 999001,
				title: 'Fracton test',
				body: 'If you see this, phase notifications will work.',
				schedule: { at, allowWhileIdle: true },
			}],
		}), 4000, 'schedule');
		// getPending can stall on some WebViews; don't block feedback on it.
		const pending = await pendingWithTimeout(plugin, 1200);
		if (pending == null) {
			return `scheduled ${at.toLocaleTimeString()} - pending=unknown`;
		}
		const fallbackCount = scheduled.notifications.length;
		return `scheduled ${at.toLocaleTimeString()} - pending=${pending ?? fallbackCount}`;
	},

	async cancelAll(): Promise<void> {
		if (!isNative()) return;
		try {
			const plugin = LocalNotifications;
			const pending = await plugin.getPending();
			if (pending.notifications.length) {
				await plugin.cancel({
					notifications: pending.notifications.map((n) => ({ id: n.id })),
				});
			}
		} catch {}
	},
};

export type DosingNotifications = typeof notifications;
