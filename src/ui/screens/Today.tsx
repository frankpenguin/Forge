import { useMemo, useState } from 'preact/hooks';
import type { SessionMode } from '../../engine/types';
import { getExercise, TEMPLATES } from '../../engine/library';
import { label } from '../../engine/planner';
import { formatLoad } from '../../engine/units';
import { amount, exposures } from '../../engine/history';
import { summarize } from '../../engine/progression';
import { makePlan, startWorkout, useStore, setState } from '../store';
import { unlockAudio } from '../audio';
import { fmtDate, reasonText } from '../format';

const DURATIONS = [10, 20, 30, 45];
const MODES: [SessionMode, string][] = [
  ['auto', 'Automatisch'],
  ['emom', 'EMOM'],
  ['bodyweight', 'Bodyweight'],
  ['vacation', 'Urlaub'],
  ['recovery', 'Recovery'],
  ['deload', 'Entlastung'],
];

export function Today() {
  const s = useStore();
  const [minutes, setMinutes] = useState(s.profile?.defaultMinutes ?? 45);
  const [custom, setCustom] = useState('');
  const [mode, setMode] = useState<SessionMode>('auto');
  const [templateId, setTemplateId] = useState<string>('');
  const [readiness, setReadiness] = useState<number | null>(null);
  const [showWhy, setShowWhy] = useState(false);

  const plan = useMemo(() => makePlan({ minutes, mode, templateId: templateId || null, readiness }), [minutes, mode, templateId, readiness, s.history, s.profile, s.equipment]);
  const lastSession = s.history.sessions.filter((x) => x.status === 'completed' || x.status === 'partial').sort((a, b) => b.startedAt - a.startedAt)[0];
  const backupDue = s.history.sessions.length >= 3 && (!s.lastBackupAt || Date.now() - s.lastBackupAt > 7 * 86_400_000);

  if (s.workout) {
    return (
      <main>
        <h1>Heute</h1>
        <div class="card">
          <p>Training läuft: {s.workout.plan.name}</p>
          <button class="primary big" onClick={() => setState({ tab: 'training' })}>
            Zum Training
          </button>
        </div>
      </main>
    );
  }

  return (
    <main>
      <h1>Heute</h1>
      {backupDue && (
        <div class="banner">
          Letzte Sicherung ist über eine Woche her. Browserdaten können verloren gehen.{' '}
          <button class="ghost" onClick={() => setState({ tab: 'coach' })}>
            Jetzt sichern
          </button>
        </div>
      )}
      {!plan && <div class="banner err">Kein Plan möglich. Equipment-Profil prüfen.</div>}
      {plan && (
        <div class="card">
          <div class="row between">
            <h2 style="margin:0">{plan.name}</h2>
            <span class="pill">≈ {Math.round(plan.estimatedMinutes)} min</span>
          </div>
          <p class="coach" style="margin-top:10px">{plan.dayGoal}</p>
          {plan.emom ? (
            <ul class="list">
              <li>
                {plan.emom.rounds} Runden à {plan.emom.slots.length} × {plan.emom.intervalSec} s
              </li>
              {plan.emom.slots.map((sl, i) => (
                <li key={i}>
                  Minute {i + 1}: {sl.rest ? 'Pause' : `${label(getExercise(sl.exerciseId))} – ${sl.targetReps} Wdh.`}
                </li>
              ))}
            </ul>
          ) : (
            <ul class="list">
              {plan.exercises.map((pe) => {
                const ex = getExercise(pe.exerciseId);
                const last = exposures(s.history, pe.trackKey)[0];
                return (
                  <li key={pe.trackKey}>
                    <div class="row between">
                      <b>{label(ex)}</b>
                      <span>
                        {ex.loadType !== 'bodyweight' && pe.load != null ? `${formatLoad(ex.loadType, pe.load)} · ` : ''}
                        {pe.targets.join('/')}
                        {ex.measure === 'seconds' ? ' s' : ex.measure === 'repsPerSide' ? ' je Seite' : ''}
                      </span>
                    </div>
                    <div class="small muted">
                      {last ? `Zuletzt ${fmtDate(last.date)}: ${summarize(last, ex)}` : pe.target.needsConfirmation ? 'Startgewicht im ersten Satz bestätigen' : 'Erste Ausführung'}
                      {pe.superset ? ' · Supersatz' : ''}
                      {pe.substituted ? ' · Ersatz' : ''}
                    </div>
                    {pe.target.suggestVariant && <div class="small">Vorschlag: {label(getExercise(pe.target.suggestVariant))}</div>}
                  </li>
                );
              })}
            </ul>
          )}
          {plan.warnings.map((w) => (
            <p class="small" style="color:var(--warn)" key={w}>
              {w}
            </p>
          ))}
          <button class="ghost small" onClick={() => setShowWhy(!showWhy)}>
            {showWhy ? 'Begründung ausblenden' : 'Warum dieser Plan?'}
          </button>
          {showWhy && (
            <ul class="list small">
              {plan.decisions.map((d, i) => (
                <li key={i}>
                  {d.message}
                  <div class="muted">{d.reasonCodes.map(reasonText).join(' · ')}</div>
                </li>
              ))}
              {plan.exercises.map((pe) => (
                <li key={pe.trackKey + 'w'}>
                  <b>{getExercise(pe.exerciseId).name}:</b> {pe.target.message} {pe.notes.join(' ')}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <h3>Zeit</h3>
      <div class="seg">
        {DURATIONS.map((d) => (
          <button key={d} class={`chip ${minutes === d && !custom ? 'on' : ''}`} onClick={() => (setCustom(''), setMinutes(d))}>
            {d}′
          </button>
        ))}
        <input
          style="width:96px"
          inputMode="numeric"
          placeholder="eigene"
          value={custom}
          onInput={(e) => {
            const v = e.currentTarget.value;
            setCustom(v);
            const n = Number(v);
            if (n >= 5 && n <= 180) setMinutes(n);
          }}
        />
      </div>

      <div style="margin-top:16px">
        <button
          class="primary big"
          disabled={!plan}
          onClick={() => {
            unlockAudio();
            if (plan) void startWorkout(plan, readiness);
          }}
        >
          Training starten
        </button>
      </div>
      <details class="card" style="margin-top:16px">
        <summary>Modus, Einheit, Tagesform anpassen</summary>
      <h3>Modus</h3>
      <div class="seg">
        {MODES.map(([m, name]) => (
          <button key={m} class={`chip ${mode === m ? 'on' : ''}`} style="font-size:15px" onClick={() => setMode(m)}>
            {name}
          </button>
        ))}
      </div>

      <h3>Einheit</h3>
      <select value={templateId} onChange={(e) => setTemplateId(e.currentTarget.value)}>
        <option value="">Automatisch (nächste im Zyklus)</option>
        {TEMPLATES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} – {t.focus}
          </option>
        ))}
      </select>

      <h3>Tagesform (optional)</h3>
      <div class="seg">
        {[1, 2, 3, 4, 5].map((r) => (
          <button key={r} class={`chip ${readiness === r ? 'on' : ''}`} onClick={() => setReadiness(readiness === r ? null : r)}>
            {r}
          </button>
        ))}
      </div>
      <p class="small muted">1 = sehr müde, 5 = top. Bei 1–2 plant FORGE konservativ.</p>

      </details>
      {lastSession && (
        <p class="small muted" style="margin-top:12px">
          Letztes Training: {fmtDate(lastSession.startedAt)} · {s.history.sets.filter((x) => x.sessionId === lastSession.id && x.type === 'work').map(amount).length} Arbeitssätze
        </p>
      )}
    </main>
  );
}
