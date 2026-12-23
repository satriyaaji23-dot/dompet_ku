/**
 * Utilitas PWA (Service Worker registration & Install App prompt)
 */
let deferredInstallPrompt = null;

export function isStandaloneMode() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function setInstallButtonsVisible(visible) {
  document.querySelectorAll('[data-install-app]').forEach((btn) => {
    btn.hidden = !visible;
  });
}

export function initPWA({ onInstalled } = {}) {
  if (
    'serviceWorker' in navigator &&
    (window.location.protocol === 'https:' || window.location.protocol === 'http:')
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Gagal mendaftarkan Service Worker:', err);
      });
    });
  }

  if (isStandaloneMode()) {
    setInstallButtonsVisible(false);
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!isStandaloneMode()) {
      setInstallButtonsVisible(true);
    }
  });

  document.querySelectorAll('[data-install-app]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      btn.disabled = true;
      try {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setInstallButtonsVisible(false);
          deferredInstallPrompt = null;
        }
      } finally {
        btn.disabled = false;
      }
    });
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    setInstallButtonsVisible(false);
    if (typeof onInstalled === 'function') {
      onInstalled();
    }
  });
}

