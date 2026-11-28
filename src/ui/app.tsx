import { useStore, setState } from './store';
import { Onboarding } from './screens/Onboarding';
import { Today } from './screens/Today';
import { Live } from './screens/Live';
import { Progress } from './screens/Progress';
import { Coach } from './screens/Coach';
import type { Tab } from './store';

const TABS: [Tab, string][] = [
  ['today', 'Heute'],
  ['training', 'Training'],
  ['progress', 'Entwicklung'],
  ['coach', 'Coach'],
];

export function App() {
  const s = useStore();
  if (!s.ready) return <main class="muted">Lade …</main>;
  if (s.error && !s.profile)
    return (
      <main>
        <div class="banner err">{s.error}</div>
        <p class="small">Tipp: Privates Surfen deaktivieren oder App neu starten. Daten sind sonst nicht speicherbar.</p>
      </main>
    );
  if (s.onboarding) return <Onboarding />;
  const live = !!s.workout;
  return (
    <>
      {live && s.tab !== 'training' && (
        <button class="live-bar" onClick={() => setState({ tab: 'training' })}>
          <span>Training läuft: {s.workout!.plan.name}</span>
          <span>Öffnen →</span>
        </button>
      )}
      {s.updateReady && !live && (
        <div class="banner" style="margin:8px 16px">
          Neue Version bereit.{' '}
          <button class="primary" onClick={() => (window as unknown as { __applyUpdate?: () => void }).__applyUpdate?.()}>
            Aktualisieren
          </button>
        </div>
      )}
      {s.error && (
        <div class="banner err" style="margin:8px 16px" onClick={() => setState({ error: null })}>
          {s.error} (antippen zum Schliessen)
        </div>
      )}
      {s.tab === 'today' && <Today />}
      {s.tab === 'training' && <Live />}
      {s.tab === 'progress' && <Progress />}
      {s.tab === 'coach' && <Coach />}
      {s.toast && (
        <div class="toast" role="status" aria-live="polite">
          {s.toast}
        </div>
      )}
      <nav class="tabs">
        {TABS.map(([t, name]) => (
          <button key={t} class={s.tab === t ? 'on' : ''} onClick={() => setState({ tab: t })}>
            <span>{name}</span>
            {t === 'training' && live ? <span class="dot" /> : <span style="height:8px" />}
          </button>
        ))}
      </nav>
    </>
  );
}
