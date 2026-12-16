import { readStorageText, removeStorage, writeStorageText } from '../client/storage';

const COMPLETE_KEY = 'dosing.experienceTutorial.v1.completed';
const PENDING_KEY = 'dosing.experienceTutorial.v1.pending';
const REPLAY_KEY = 'dosing.experienceTutorial.v1.replay';

export const experienceTutorial = {
	keys: { complete: COMPLETE_KEY, pending: PENDING_KEY, replay: REPLAY_KEY },
	isComplete: (): boolean => readStorageText(COMPLETE_KEY) === 'true',
	getPendingExperience: (): string => readStorageText(PENDING_KEY) || '',
	isReplayRequested: (): boolean => readStorageText(REPLAY_KEY) === 'true',
	setPendingExperience: (experienceId: string): void => { writeStorageText(PENDING_KEY, experienceId); },
	requestReplay: (): void => { writeStorageText(REPLAY_KEY, 'true'); },
	markComplete: (): void => {
		writeStorageText(COMPLETE_KEY, 'true');
		removeStorage(PENDING_KEY);
		removeStorage(REPLAY_KEY);
	},
};
