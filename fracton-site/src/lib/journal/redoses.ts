export interface RedoseDraft {
	minutesAfterPrevious: string | number;
	dose: string | number;
	doseUnknown?: boolean;
}

export interface ScheduledRedose {
	time: string;
	/** null: the amount isn't known. */
	dose: number | null;
}

/** Add elapsed minutes, retaining the actual instant across midnight and DST changes. */
export const redoseTimestamps = (
	startTime: string,
	offsets: Array<string | number>,
): number[] | null => {
	let timestamp = new Date(startTime).getTime();
	if (!Number.isFinite(timestamp)) return null;
	const timestamps: number[] = [];
	for (const raw of offsets) {
		const text = String(raw).trim();
		const minutes = Number(text);
		if (!/^\d+$/.test(text) || !Number.isSafeInteger(minutes) || minutes <= 0) return null;
		timestamp += minutes * 60_000;
		if (!Number.isFinite(timestamp) || !Number.isFinite(new Date(timestamp).getTime())) return null;
		timestamps.push(timestamp);
	}
	return timestamps;
};

export const scheduleRedoses = (startTime: string, drafts: RedoseDraft[]): ScheduledRedose[] | null => {
	const timestamps = redoseTimestamps(startTime, drafts.map((draft) => draft.minutesAfterPrevious));
	if (!timestamps) return null;
	const scheduled: ScheduledRedose[] = [];
	for (let index = 0; index < drafts.length; index += 1) {
		const time = new Date(timestamps[index]).toISOString();
		if (drafts[index].doseUnknown) {
			scheduled.push({ time, dose: null });
			continue;
		}
		const raw = String(drafts[index].dose).trim();
		const dose = Number(raw);
		if (!raw || !Number.isFinite(dose) || dose <= 0) return null;
		scheduled.push({ time, dose });
	}
	return scheduled;
};

export const journalRedoses = { timestamps: redoseTimestamps, schedule: scheduleRedoses };
