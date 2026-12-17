import { readStorageText, writeStorageText } from '../client/storage';

/**
 * Journal calendar choices (More › Customisability › Journal › Calendar).
 *
 * - weekStart: the first column of every month, Monday (default) or Sunday.
 * - dots: the coloured substance dots under days with entries.
 * - weekends: tint Saturday and Sunday so weeks are easier to read.
 */
export type WeekStart = 'monday' | 'sunday';

export const CALENDAR_PREFS_EVENT = 'dosing:calendar-prefs-changed';

const KEYS = {
	weekStart: 'dosing.calendarWeekStart.v1',
	dots: 'dosing.calendarDots.v1',
	weekends: 'dosing.calendarWeekends.v1',
};

const emit = () => {
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CALENDAR_PREFS_EVENT));
};

const getWeekStart = (): WeekStart => (readStorageText(KEYS.weekStart) === 'sunday' ? 'sunday' : 'monday');
const setWeekStart = (value: WeekStart) => { writeStorageText(KEYS.weekStart, value); emit(); };
const showsDots = (): boolean => readStorageText(KEYS.dots) !== 'off';
const setDots = (on: boolean) => { writeStorageText(KEYS.dots, on ? 'on' : 'off'); emit(); };
const tintsWeekends = (): boolean => readStorageText(KEYS.weekends) === 'on';
const setWeekends = (on: boolean) => { writeStorageText(KEYS.weekends, on ? 'on' : 'off'); emit(); };

/** Weekday letters in display order. */
const weekdayLetters = (start: WeekStart = getWeekStart()): string[] => (start === 'sunday'
	? ['S', 'M', 'T', 'W', 'T', 'F', 'S']
	: ['M', 'T', 'W', 'T', 'F', 'S', 'S']);

/** Blank cells before the 1st of a month (JS getDay: 0 = Sunday). */
const leadingBlanks = (firstOfMonth: Date, start: WeekStart = getWeekStart()): number => (start === 'sunday'
	? firstOfMonth.getDay()
	: (firstOfMonth.getDay() + 6) % 7);

export const calendarPreferences = {
	event: CALENDAR_PREFS_EVENT,
	getWeekStart,
	setWeekStart,
	showsDots,
	setDots,
	tintsWeekends,
	setWeekends,
	weekdayLetters,
	leadingBlanks,
};
