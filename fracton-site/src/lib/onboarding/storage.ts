/* Versioned onboarding key. Bump it when existing users should see the onboarding again. */
export const ONBOARDING_VERSION = 'v2';
const STORAGE_KEY = `dosing_onboarding_${ONBOARDING_VERSION}_completed`;

/* Onboarding completion, stored in localStorage. */
export const onboardingStorage = {
	isComplete(): boolean {
		try {
			return localStorage.getItem(STORAGE_KEY) === 'true';
		} catch {
			return false;
		}
	},

	setComplete(): void {
		try {
			localStorage.setItem(STORAGE_KEY, 'true');
		} catch {}
	},
};
