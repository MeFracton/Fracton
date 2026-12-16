export const LIVE_LOG_AUTOENABLE_MS = 6 * 60 * 60 * 1000;
export const LIVE_LOG_FUTURE_GRACE_MS = 5 * 60 * 1000;

export interface LiveLogAvailability {
	toggleable: boolean;
	defaultOn: boolean;
}

export const evaluateLiveLogState = (
	dateValue: unknown,
	timeValue: unknown,
	now = Date.now(),
): LiveLogAvailability => {
	const timestamp = new Date(`${String(dateValue ?? '')}T${String(timeValue ?? '')}`).getTime();
	if (Number.isNaN(timestamp)) return { toggleable: false, defaultOn: false };
	const delta = now - timestamp;
	return {
		toggleable: true,
		defaultOn: delta >= -LIVE_LOG_FUTURE_GRACE_MS && delta <= LIVE_LOG_AUTOENABLE_MS,
	};
};

export const liveLog = {
	autoEnableMs: LIVE_LOG_AUTOENABLE_MS,
	futureGraceMs: LIVE_LOG_FUTURE_GRACE_MS,
	evaluate: evaluateLiveLogState,
};
