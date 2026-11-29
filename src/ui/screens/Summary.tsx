import { getExercise } from '../../engine/library';
import { label } from '../../engine/planner';
import { e1rm, totalLoad } from '../../engine/units';
import { summarizeEmom } from '../../engine/emom';
import { workSetsOf, elapsedMs, type WorkoutState } from '../../workout/machine';
import { useState } from 'preact/hooks';
import { setState, useStore } from '../store';
import { Recap } from '../components/Recap';
import { AddSetSheet } from '../components/AddSetSheet';
import { fmtClock, fmtNum, reasonText } from '../format';

export function Summary({ w }: { w: WorkoutState }) {
  const s = useStore();
  const [adding, setAdding] = useState(false);
  // Nachgetragene Sätze kommen aus der Historie hinzu
  const added = s.history.sets.filter((x) => x.sessionId === w.sessionId && x.note === 'nachgetragen');
  const bw = s.history.bodyweightKg;
  const prior = s.history.sets.filter((x) => x.sessionId !== w.sessionId && x.type === 'work');
  const bestBefore = (trackExercise: string): number => {
    const ex = getExercise(trackExercise);
    let b = 0;
    for (const p of prior) if (p.exerciseId === trackExercise && p.reps != null) b = Math.max(b, e1rm(totalLoad(ex, p.load, p.bodyweightKg ?? bw) ?? 0, p.reps, null) ?? 0);
    return b;
  };
  const work = [...w.sets.filter((x) => x.type === 'work'), ...s.history.sets.filter((x) => x.sessionId === w.sessionId && x.type === 'work' && x.note === 'nachgetragen')];
  // Status aus der Datenbank: Nachträge können eine ohne Sätze beendete Einheit zum Teiltraining machen
  const status = s.history.sessions.find((x) => x.id === w.sessionId)?.status ?? w.status;
  const statusText = status === 'completed' ? 'Abgeschlossen' : status === 'partial' ? 'Teiltraining – zählt vollständig' : 'Ohne Sätze beendet';
  return (
    <main>
      <h1>{w.plan.name}</h1>
      <div class="card">
        <div class="row between">
          <span class="pill ok">{statusText}</span>
          <span class="muted">{fmtClock(elapsedMs(w, w.endedAt ?? Date.now()))} min</span>
        </div>
        <p class="small muted">Alle Sätze sind lokal gespeichert.</p>
      </div>
      {w.emom && (
        <div class="card">
          <h3>EMOM</h3>
          {(() => {
            const sm = summarizeEmom(w.emom.results);
            return (
              <p>
                {sm.totalReps} Wiederholungen in {sm.rounds} Intervallen. Verlauf: Ø {sm.firstHalfMean.toFixed(1).replace('.', ',')} → {sm.secondHalfMean.toFixed(1).replace('.', ',')} Wdh.
                {sm.fatigueDrop > 0.1 ? ' Deutlicher Abfall in der zweiten Hälfte – nächstes Mal gleichmässiger pacen.' : ''}
              </p>
            );
          })()}
        </div>
      )}
      {w.exercises.map((x, i) => {
        const ex = getExercise(x.plan.exerciseId);
        const sets = workSetsOf(w, i);
        if (!sets.length) return x.status === 'skipped' || x.status === 'stopped' || x.status === 'pending' ? (
          <p class="small muted" key={i}>
            {label(ex)}: {x.status === 'stopped' ? 'gestoppt' : 'nicht absolviert'}
          </p>
        ) : null;
        const best = Math.max(...sets.map((st) => (st.reps != null ? (e1rm(totalLoad(ex, st.load, st.bodyweightKg ?? bw) ?? 0, st.reps, st.rir) ?? 0) : 0)));
        const before = bestBefore(ex.id);
        const pr = before > 0 && best > before * 1.005;
        return (
          <div class="card" key={i}>
            <div class="row between">
              <b>{label(ex)}</b>
              {pr && <span class="pill ok">Bestleistung</span>}
            </div>
            <div class="sets">
              {sets.map((st) => (
                <span class="pill" key={st.id}>
                  {ex.loadType === 'bodyweight' ? '' : `${fmtNum(st.load)}×`}
                  {st.reps ?? st.seconds}
                  {st.rir != null ? ` @${st.rir}` : ''}
                </span>
              ))}
            </div>
            {x.status === 'stopped' && (sets.some((st) => st.flags.includes('pain')) || w.sets.some((st) => st.exerciseIndex === i && st.flags.includes('pain')) ? <p class="small" style="color:var(--danger)">Wegen Beschwerden gestoppt. Nächstes Mal keine Steigerung.</p> : <p class="small muted">Aus Zeitgründen gekürzt.</p>)}
          </div>
        );
      })}
      {added.length > 0 && (
        <div class="card">
          <h3>Nachgetragen</h3>
          <div class="sets">
            {added.map((st) => (
              <span class="pill" key={st.id}>
                {label(getExercise(st.exerciseId))}: {getExercise(st.exerciseId).loadType === 'bodyweight' ? '' : `${fmtNum(st.load)}×`}
                {st.reps ?? st.seconds}
              </span>
            ))}
          </div>
        </div>
      )}
      <button onClick={() => setAdding(true)}>+ Satz nachtragen</button>
      <Recap sessionId={w.sessionId} />
      {w.decisions.length > 0 && (
        <details class="card">
          <summary>Coach-Entscheidungen ({w.decisions.length})</summary>
          <ul class="list small">
            {w.decisions.map((d) => (
              <li key={d.id}>
                {d.message}
                <div class="muted">{d.reasonCodes.map(reasonText).join(' · ')}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p class="muted small">{work.length} Arbeitssätze erfasst.</p>
      <button class="primary big" onClick={() => setState({ finished: null, tab: 'today' })}>
        Fertig
      </button>
      {adding && <AddSetSheet sessionId={w.sessionId} onClose={() => setAdding(false)} />}
    </main>
  );
}
