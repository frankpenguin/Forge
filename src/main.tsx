import { render } from 'preact';
import { App } from './ui/app';
import { init, setState, getState } from './ui/store';
import './ui/styles.css';
import { ENGINE_VERSION } from './engine/types';

(globalThis as { __ENGINE__?: string }).__ENGINE__ = ENGINE_VERSION;
render(<App />, document.getElementById('app')!);
void init();

// Service Worker: Offline-Betrieb. Updates werden nie während eines Trainings eingespielt.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', async () => {
    try {
      // Nur bei echten Updates neu laden – nie bei der Erstinstallation (sonst gehen Eingaben verloren)
      const hadController = !!navigator.serviceWorker.controller;
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      const offerUpdate = (sw: ServiceWorker) => {
        (window as unknown as { __applyUpdate?: () => void }).__applyUpdate = () => {
          if (getState().workout) return;
          sw.postMessage({ type: 'SKIP_WAITING' });
        };
        setState({ updateReady: true });
      };
      if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        sw?.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(sw);
        });
      });
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloading || !hadController || getState().workout) return;
        reloading = true;
        location.reload();
      });
      // Bei Rückkehr in die App nach Updates suchen (nur mit Netz relevant)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) void reg.update().catch(() => undefined);
      });
    } catch {
      /* ohne Service Worker weiter (z. B. Safari privat) */
    }
  });
}
