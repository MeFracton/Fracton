import type { PWAInstallElement } from '@khmyznikov/pwa-install';

const CHROME_FLAG = 'chrome://flags/#web-app-short-edges-cutout-mode';
const boundRoots = new WeakSet<HTMLElement>();
let installPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let activeInstaller: PWAInstallElement | null = null;
let lastTrigger: HTMLElement | null = null;

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const ua = navigator.userAgent;
const ios = /iPhone|iPad|iPod/i.test(ua)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const android = /Android/i.test(ua);
const embedded = /FBAN|FBAV|Instagram|Line\/|; wv\)|\bGSA\//i.test(ua);
const iosSafari = ios && !embedded && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
const androidChrome = android && !embedded && /Chrome/i.test(ua)
  && !/SamsungBrowser|Firefox|FxiOS|EdgA|OPR|Opera|Vivaldi/i.test(ua)
  && !(navigator as Navigator & { brave?: unknown }).brave;

const mac = !ios && /Macintosh|Mac OS X/i.test(ua);
const edgeDesktop = /Edg\//.test(ua);
const firefox = /Firefox\//.test(ua);
const windows = /Windows NT/i.test(ua);
const safariDesktop = mac && /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);

// Desktop browsers have no shared install UI, so name each browser's own route.
const desktopInstructions = () => edgeDesktop
  ? 'In Edge, click the install icon in the address bar, or open the … menu and choose Apps, then Install Fracton.'
  : safariDesktop
    ? 'In Safari, choose File, then Add to Dock. Fracton then opens from the Dock in its own window.'
    // Firefox 143+ on Windows installs sites as taskbar web apps; it has no
    // install prompt event, so the user starts it from the address bar.
    : firefox && windows
      ? 'In Firefox, click the Add to taskbar icon at the right of the address bar. Fracton then opens from the taskbar in its own window. This needs Firefox 143 or newer.'
      : firefox
        ? 'Firefox can only install web apps on Windows. Use Chrome or Edge to install it here (or Safari on a Mac).'
      : /Chrome\//.test(ua)
        ? 'In Chrome, click the install icon at the right of the address bar, or open the ⋮ menu and choose Cast, save and share, then Install page as app.'
        : 'Open fracton.me in Chrome or Edge (or Safari on a Mac), then install it from the browser.';

const setDesktopStatus = (message: string) => {
  document.querySelectorAll<HTMLElement>('[data-pwa-desktop-status]').forEach((status) => {
    status.textContent = message;
  });
};

const setInstallStatus = (message: string) => {
  document.querySelectorAll<HTMLElement>('[data-pwa-install-status]').forEach((status) => {
    status.textContent = message;
  });
};

const fallbackInstructions = () => ios
  ? 'Open Fracton in Safari, tap Share, then Add to Home Screen. Leave Open as Web App on if shown, then tap Add and open the new icon.'
  : android
    ? 'Open Fracton in Chrome, open the three-dot menu and choose Install app or Add to home screen, then Install. Open Fracton from its new icon.'
    : 'Open fracton.me on your phone in Safari on iPhone or iPad, or Chrome on Android, and tap Install Fracton.';

const updateInstallControls = () => {
  const alreadyInstalled = installed || isStandalone();
  document.querySelectorAll<HTMLButtonElement>('[data-pwa-install]').forEach((button) => {
    button.hidden = alreadyInstalled;
  });
  document.querySelectorAll<HTMLElement>('[data-pwa-installed]').forEach((badge) => {
    badge.hidden = !alreadyInstalled;
  });
  document.querySelectorAll<HTMLElement>('[data-pwa-browser-advice]').forEach((advice) => {
    advice.hidden = alreadyInstalled;
  });
  document.querySelectorAll<HTMLElement>('[data-pwa-chrome-tip]').forEach((tip) => {
    tip.hidden = alreadyInstalled || ios;
  });
};

const restoreFocus = () => {
  if (lastTrigger?.isConnected && !lastTrigger.hidden) lastTrigger.focus({ preventScroll: true });
};

const completeInstallation = () => {
  installed = true;
  installPrompt = null;
  activeInstaller?.hideDialog();
  updateInstallControls();
  setInstallStatus('Fracton is installed. Open it from your home screen or app drawer.');
  setDesktopStatus('Fracton is installed. Open it from the Start menu, Dock or app launcher.');
};

// Save Chrome's one-use prompt before the install component is loaded on demand.
window.addEventListener('beforeinstallprompt', (event) => {
  if (installed || isStandalone()) return;
  event.preventDefault();
  installPrompt = event as BeforeInstallPromptEvent;
});
window.addEventListener('appinstalled', completeInstallation);

const createInstaller = async (root: HTMLElement): Promise<PWAInstallElement | null> => {
  await import('@khmyznikov/pwa-install');
  if (!root.isConnected || installed || isStandalone()) return null;

  const installer = document.createElement('pwa-install') as PWAInstallElement;
  installer.manifestUrl = '/manifest.webmanifest';
  installer.manifestId = '/substances/';
  installer.name = 'Fracton';
  installer.description = 'Substance reference, combination checker, and your private journal.';
  installer.icon = '/apple-touch-icon-180x180.png?v=2';
  installer.installDescription = 'Open Fracton from your home screen, with offline access and no account needed.';
  installer.manualApple = true;
  installer.manualChrome = true;
  installer.externalPromptEvent = installPrompt;
  installer.tabIndex = -1;
  installer.setAttribute('aria-label', 'Install Fracton');

  installer.addEventListener('pwa-install-success-event', completeInstallation);
  installer.addEventListener('pwa-install-backend-event', (event) => {
    if ((event as CustomEvent<{ backend: string }>).detail.backend === 'beforeinstallprompt') {
      installPrompt = null;
    }
  });
  installer.addEventListener('pwa-user-choice-result-event', (event) => {
    if ((event as CustomEvent<{ message: string }>).detail.message === 'accepted') {
      setInstallStatus('Finish installing, then open Fracton from its new home-screen icon.');
    }
    restoreFocus();
  });
  installer.addEventListener('pwa-install-fail-event', (event) => {
    const { fallbackAvailable } = (event as CustomEvent<{ fallbackAvailable?: boolean }>).detail;
    if (fallbackAvailable) {
      setInstallStatus('Tap Install again to continue with your browser’s installation prompt.');
    } else {
      installer.hideDialog();
      setInstallStatus(fallbackInstructions());
      restoreFocus();
    }
  });

  root.append(installer);
  activeInstaller = installer;
  await installer.updateComplete;
  return installer;
};

const bindDesktop = () => {
  document.querySelectorAll<HTMLElement>('[data-pwa-desktop]').forEach((root) => {
    if (boundRoots.has(root)) return;
    boundRoots.add(root);
    const button = root.querySelector<HTMLButtonElement>('[data-pwa-desktop-install]');
    button?.addEventListener('click', async () => {
      if (installed || isStandalone()) return;
      setDesktopStatus('');
      // Chrome and Edge hand over a one-use prompt; every other browser needs its menu.
      const prompt = installPrompt;
      if (!prompt) { setDesktopStatus(desktopInstructions()); return; }
      installPrompt = null;
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        if (outcome === 'accepted') setDesktopStatus('Installing… Fracton opens in its own window when it’s done.');
      } catch {
        setDesktopStatus(desktopInstructions());
      }
    });
  });
};

const bind = () => {
  bindDesktop();
  document.querySelectorAll<HTMLElement>('[data-pwa-setup]').forEach((root) => {
    if (boundRoots.has(root)) return;
    boundRoots.add(root);

    const button = root.querySelector<HTMLButtonElement>('[data-pwa-install]');
    const label = root.querySelector<HTMLElement>('[data-pwa-install-label]');
    const advice = root.querySelector<HTMLElement>('[data-pwa-browser-advice]');
    const adviceTitle = root.querySelector<HTMLElement>('[data-pwa-browser-advice-title]');
    const adviceText = root.querySelector<HTMLElement>('[data-pwa-browser-advice-text]');
    const copyButton = root.querySelector<HTMLButtonElement>('[data-pwa-copy-flag]');
    let installerReady: Promise<PWAInstallElement | null> | null = null;

    if (advice && adviceTitle && adviceText && (ios || android)) {
      const recommended = iosSafari || androidChrome;
      advice.dataset.recommended = String(recommended);
      if (ios) {
        adviceTitle.textContent = recommended ? 'Safari required · ready to install' : 'Open in Safari to install';
        adviceText.textContent = recommended
          ? 'Tap Install web app above, or use Safari’s Share menu → Add to Home Screen.'
          : 'Safari is required to install the web app on iPhone and iPad. Other browsers cannot install it properly — open fracton.me in Safari first.';
      } else {
        adviceTitle.textContent = recommended ? 'Chrome ready · install web app' : 'Use Chrome to install the web app';
        adviceText.textContent = recommended
          ? 'Tap Install web app above, or open Chrome’s menu and choose Install app.'
          : 'Chrome is required to install the web app properly on Android. Open fracton.me in Chrome, or download the Android APK below instead.';
      }
      if (embedded) adviceText.textContent = 'This in-app browser cannot install web apps. ' + adviceText.textContent;
    }

    button?.addEventListener('click', async () => {
      if (installed || isStandalone()) return;
      lastTrigger = button;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      if (label) label.textContent = 'Opening…';
      setInstallStatus('');
      try {
        installerReady ??= createInstaller(root);
        const installer = await installerReady;
        if (!installer || !root.isConnected || installed || isStandalone()) return;
        // Use the library's illustrated Android guide when Chrome has no native prompt yet.
        if (android && !installPrompt && !installer.isWebInstallSupported) {
          installer.isAndroidFallback = true;
        }
        if (!ios && !android && !installer.isInstallAvailable) {
          setInstallStatus(fallbackInstructions());
          return;
        }
        installer.showDialog(true);
        await installer.updateComplete;
        installer.focus({ preventScroll: true });
      } catch {
        installerReady = null;
        if (activeInstaller?.parentElement === root) {
          activeInstaller.remove();
          activeInstaller = null;
        }
        if (root.isConnected) setInstallStatus(fallbackInstructions());
      } finally {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        if (label) label.textContent = 'Install web app';
      }
    });

    if (copyButton) {
      copyButton.hidden = false;
      copyButton.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(CHROME_FLAG);
          copyButton.textContent = 'Copied';
          setInstallStatus('Address copied. Paste it into Chrome’s address bar.');
          window.setTimeout(() => { copyButton.textContent = 'Copy'; }, 2500);
        } catch {
          setInstallStatus('Press and hold the Chrome flag address above to copy it, then paste it into Chrome’s address bar.');
        }
      });
    }
  });
  updateInstallControls();
  if (isStandalone()) setInstallStatus('You’re already using the installed app.');
};

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !activeInstaller?.isConnected || activeInstaller.isDialogHidden) return;
  activeInstaller.hideDialog();
  restoreFocus();
});
document.addEventListener('astro:before-swap', () => {
  activeInstaller?.hideDialog();
  activeInstaller = null;
  lastTrigger = null;
});
document.addEventListener('astro:page-load', bind);
bind();
