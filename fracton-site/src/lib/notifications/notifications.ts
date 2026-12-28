import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
	getEntryKeypoints,
	type EntryKeypoints as JournalEntryKeypoints,
	type EntryTimingLike,
} from '../journal/timing';
import { readStorageJson, readStorageText, writeStorageJson, writeStorageText } from '../client/storage';

const PREFS_KEY = 'dosing.notifications.v1';

export type PhaseKey = 'comeup' | 'peak' | 'comedown' | 'baseline' | 'modelEnd';

export interface NotificationPrefs {
	enabled: boolean;
}

export interface NotificationPermissionResult {
	granted: boolean;
	exactAlarmBlocked: boolean;
}

export type EntryKeypoints = JournalEntryKeypoints;

// Loose shape of the stored journal; only what the keypoints need.
interface EntryLike {
	id: string;
	time: string;
	substance: string;
	timing?: EntryTimingLike | null;
	liveLog?: Partial<Record<'firstEffects' | 'fullEffects' | 'windingDown' | 'baseline', string>>;
}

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
const notificationIdFor = (entryId: string, phase: string): number => {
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
	modelEnd: 'End of timing estimate',
};

// Notification title privacy:
// - Rich: "{substance}: {phase}" shows the substance on the lock screen.
// - Generic: no substance name.
const RICH_TITLES_PREF_KEY = 'dosing.notifications.richTitles.v1';
const isVaultEnabledInStorage = (): boolean => (
	readStorageText('dosing.journal.vault.present') === '1'
	|| Boolean(readStorageText('dosing.journal.vault.v1'))
);
export const buildNotificationTitle = (substance: string, phase: PhaseKey): { title: string; body: string } => {
	const rich = { title: `${substance}: ${phaseLabels[phase]}`, body: 'Tap to open your journal.' };
	const generic = { title: 'Session update', body: 'Open your journal for details.' };
	try {
		if (isVaultEnabledInStorage()) {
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

// Phase notifications follow each substance's combined phases, the way the experience
// graph draws them: a redose extends a phase or starts a new come-up instead of sending
// every notification again. Any change to a dose reschedules them all from the journal.
type JournalLike = { experiences?: Array<{ id: string; entries?: Array<Record<string, unknown>> }> };
const COMBINED_PHASE_KEYS: Record<string, PhaseKey> = { 'Come up': 'comeup', Peak: 'peak', Offset: 'comedown' };
const groupNotificationId = (experienceId: string, key: string, index: number) => notificationIdFor(`${experienceId}:${key}`, String(index));

const plannedPhaseNotifications = async (journal: JournalLike, now: number) => {
	const [{ pwLocal }, { findPsychonautWikiRoute }, { generateCurveData, relativeDose, substancePhaseTimeline }, { substanceKeyFor }] = await Promise.all([
		import('../pw-local'), import('../journal/experience-chart'), import('../journal/experience-graph'), import('../journal/presentation'),
	]);
	const index = await pwLocal.loadBaseIndex('/psychonautwiki-profiles.json').catch(() => ({ entries: {} }));
	const planned: Array<{ id: number; at: number; substance: string; phase: PhaseKey; experienceId: string }> = [];
	for (const experience of journal.experiences || []) {
		const groups = new Map<string, Array<{ entry: Record<string, unknown>; t0: number; kp: JournalEntryKeypoints | null; q: number | null; curve: [number, number][] }>>();
		for (const entry of experience.entries || []) {
			const t0 = new Date(String(entry.time || '')).getTime();
			if (!Number.isFinite(t0)) continue;
			const route = findPsychonautWikiRoute(entry, index);
			let kp: JournalEntryKeypoints | null = null;
			try { kp = getEntryKeypoints(entry as never, { fallbackTiming: route?.duration || {}, requireCurve: true, fillMissingPhases: true }); } catch { kp = null; }
			const q = relativeDose(entry, route?.dose);
			const key = substanceKeyFor(entry) || String(entry.substance || '').toLowerCase();
			groups.set(key, [...(groups.get(key) || []), { entry, t0, kp, q, curve: kp && q != null ? generateCurveData(kp, q) : [] }]);
		}
		for (const [key, doses] of groups) {
			const { timeline } = substancePhaseTimeline(doses);
			const end = timeline[timeline.length - 1]?.time;
			if (end == null || end <= now) continue;
			const doseTimes = new Set(doses.map((dose) => dose.t0));
			const substance = String(doses[0].entry.substance || 'Substance');
			timeline.forEach((change, position) => {
				const phase = change.phase ? COMBINED_PHASE_KEYS[change.phase] : position === timeline.length - 1 ? (change.modelEnd ? 'modelEnd' : 'baseline') : undefined;
				// Onset needs no notification, and a come-up that starts as the dose is taken is no news.
				if (!phase || change.time <= now || (phase === 'comeup' && doseTimes.has(change.time))) return;
				planned.push({ id: groupNotificationId(experience.id, key, position), at: change.time, substance, phase, experienceId: experience.id });
			});
		}
	}
	return planned;
};

let rescheduleRun = Promise.resolve();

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

	// After a dose is added, edited, stamped or removed: schedule every substance's phases again.
	async scheduleEntry(_entry?: EntryLike): Promise<void> { await this.rescheduleAll(); },
	async rescheduleEntry(_entry?: EntryLike): Promise<void> { await this.rescheduleAll(); },
	async cancelForEntry(_entryId?: string): Promise<void> { await this.rescheduleAll(); },

	/** Replace all pending phase notifications with the combined phases of the current journal. */
	rescheduleAll(): Promise<void> {
		rescheduleRun = rescheduleRun.then(() => this.rescheduleNow()).catch((err) => console.error('notifications.reschedule failed', err));
		return rescheduleRun;
	},

	async rescheduleNow(): Promise<void> {
		if (!isNative()) return;
		const vault = (window as typeof window & { dosingVault?: { isEnabled(): boolean; isUnlocked(): boolean } }).dosingVault;
		// A locked journal can't be read; keep what's scheduled until it's unlocked.
		if (vault?.isEnabled() && !vault.isUnlocked()) return;
		const plugin = LocalNotifications;
		const pending = await plugin.getPending().catch(() => ({ notifications: [] as Array<{ id: number; extra?: { phase?: string } }> }));
		const phaseIds = pending.notifications.filter((item) => item.extra?.phase).map((item) => ({ id: item.id }));
		if (phaseIds.length) await plugin.cancel({ notifications: phaseIds }).catch(() => undefined);
		if (!this.isEnabled()) return;
		const { readJournal } = await import('../journal/store');
		const planned = await plannedPhaseNotifications(readJournal() as JournalLike, Date.now());
		if (!planned.length) return;
		await plugin.schedule({
			notifications: planned.map(({ id, at, substance, phase, experienceId }) => {
				const { title, body } = buildNotificationTitle(substance, phase);
				return { id, title, body, schedule: { at: new Date(at), allowWhileIdle: true }, extra: { experienceId, phase } };
			}),
		});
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
