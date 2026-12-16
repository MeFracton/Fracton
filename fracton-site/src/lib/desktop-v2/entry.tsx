import '@vitejs/plugin-react/preamble';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import DesktopV2App from '../../components/desktop-v2/DesktopV2App';
import { vault } from '../crypto/vault';
import '../../styles/desktop-v2/tailwind.css';
import '../../styles/desktop-v2/shell.css';
import '../../styles/desktop-v2/directory.css';
import '../../styles/desktop-v2/workspaces.css';
import '../../styles/desktop-v2/reference.css';
import '../../styles/desktop-v2/samples.css';
import '../../styles/desktop-v2/native.css';
import '../../styles/desktop-v2/more-dialog.css';

/* React entry for desktop-v2. Keep app imports below this line so they stay in the desktop chunk. */
export function mountDesktopV2(container: HTMLElement) {
	// Shared journal/storage modules use the same global vault bridge
	// as the mobile app. Desktop owns the UI but not a separate data model.
	(window as Window & { dosingVault?: typeof vault }).dosingVault = vault;
	window.dispatchEvent(new CustomEvent('dosing:vault-ready'));
	void vault.tryRestoreFromCache().then((restored) => {
		if (restored) window.dispatchEvent(new CustomEvent('dosing:vault-unlocked'));
	}).catch(() => {});

	const root = createRoot(container);
	root.render(createElement(DesktopV2App));
	return {
		unmount: () => root.unmount(),
	};
}
