import { readStorageJson, removeStorage, writeStorageJson } from '../client/storage';

/**
 * Whether the desktop sidebar shows the "Worth a visit" list of other projects.
 * Hidden from the list's own close button; shown again in More › Customisability.
 * More runs in an iframe on desktop, so the sidebar also listens for the
 * storage event that a change there fires in the parent window.
 */
export const SIDEBAR_PROJECTS_KEY = 'fracton.sidebarProjectsHidden.v1';
export const SIDEBAR_PROJECTS_EVENT = 'dosing:sidebar-projects-changed';

const isShown = (): boolean => readStorageJson<boolean>(SIDEBAR_PROJECTS_KEY, false) !== true;

const setShown = (shown: boolean): void => {
	if (shown) removeStorage(SIDEBAR_PROJECTS_KEY);
	else writeStorageJson(SIDEBAR_PROJECTS_KEY, true);
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SIDEBAR_PROJECTS_EVENT));
};

export const sidebarProjectsPreference = { key: SIDEBAR_PROJECTS_KEY, event: SIDEBAR_PROJECTS_EVENT, isShown, setShown };
