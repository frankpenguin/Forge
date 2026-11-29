import { useRef, useState } from 'preact/hooks';
import { EXERCISES, getExercise } from '../../engine/library';
import { label } from '../../engine/planner';
import * as repo from '../../data/repo';
import { reloadData, toast, uid, useStore } from '../store';

/** Satz nachträglich zu einer abgeschlossenen Einheit hinzufügen. */
export function AddSetSheet({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const s = useStore();
  const inSession = [...new Set(s.history.sets.filter((x) => x.sessionId === sessionId && x.type === 'work').map((x) => x.exerciseId))];
  const planned = (s.history.sessions.find((x) => x.id === sessionId)?.planned ?? []).map((p) => p.exerciseId).filter((id) => !inSession.includes(id));
  const others = EXERCISES.map((e) => e.id).filter((id) => !inSession.includes(id) && !planned.includes(id)).sort((a, b) => getExercise(a).name.localeCompare(getExercise(b).name, 'de'));
  const [exerciseId, setExerciseId] = useState(inSession[inSession.length - 1] ?? planned[0] ?? others[0]!);
  const [reps, setReps] = useState('');
  const [load, setLoad] = useState('');
  const [rir, setRir] = useState('');
  const [count, setCount] = useState('1');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  // Feste IDs pro geöffnetem Formular: ein zweiter Tipp speichert dieselben Sätze, also nichts doppelt.
  const batch = useRef(uid());
  const ex = getExercise(exerciseId);

  async function save() {
    const r = Number(reps);
    const l = load === '' ? null : Number(load.replace(',', '.'));
    const ri = rir === '' ? null : Number(rir);
    const n = Math.min(10, Math.max(1, Number(count) || 1));
    if (!Number.isFinite(r) || r <= 0 || r > 600) return toast(ex.measure === 'seconds' ? 'Sekunden angeben.' : 'Wiederholungen angeben.');
    if (ex.loadType !== 'bodyweight' && (l == null || !Number.isFinite(l) || l < 0)) return toast('Gewicht angeben (0 = ohne).');
    if (ri != null && (!Number.isFinite(ri) || ri < 0 || ri > 10)) return toast('RIR 0–10 oder leer.');
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const ids = Array.from({ length: n }, (_, i) => `${batch.current}-${i}`);
      await repo.addHistoricSets({ sessionId, exerciseId, reps: ex.measure === 'seconds' ? null : r, seconds: ex.measure === 'seconds' ? r : null, load: l, rir: ri }, ids);
      await reloadData();
      toast(`${n} ${n === 1 ? 'Satz' : 'Sätze'} nachgetragen. Empfehlungen sind aktualisiert.`);
      onClose();
    } catch {
      toast('Speichern fehlgeschlagen. Bitte nochmals versuchen.');
      saving.current = false;
      setBusy(false);
    }
  }

  const opt = (id: string) => (
    <option key={id} value={id}>
      {label(getExercise(id))}
    </option>
  );
  return (
    <div class="sheet-bg" onClick={onClose}>
      <div class="sheet stack" onClick={(e) => e.stopPropagation()}>
        <div class="row between">
          <h2 style="margin:0">Satz nachtragen</h2>
          <button onClick={onClose}>Abbrechen</button>
        </div>
        <label>
          Übung
          <select value={exerciseId} onChange={(e) => setExerciseId(e.currentTarget.value)}>
            {inSession.length > 0 && <optgroup label="In dieser Einheit">{inSession.map(opt)}</optgroup>}
            {planned.length > 0 && <optgroup label="Geplant">{planned.map(opt)}</optgroup>}
            <optgroup label="Alle Übungen">{others.map(opt)}</optgroup>
          </select>
        </label>
        <div class="grid2">
          <label>
            {ex.measure === 'seconds' ? 'Sekunden' : ex.measure === 'repsPerSide' ? 'Wdh. je Seite' : 'Wiederholungen'}
            <input inputMode="numeric" value={reps} onInput={(e) => setReps(e.currentTarget.value)} />
          </label>
          {ex.loadType !== 'bodyweight' ? (
            <label>
              Gewicht kg{ex.loadType === 'perHand' ? ' (pro Hand)' : ex.loadType === 'added' ? ' (Zusatz)' : ''}
              <input inputMode="decimal" value={load} onInput={(e) => setLoad(e.currentTarget.value)} />
            </label>
          ) : (
            <div />
          )}
          <label>
            Anzahl gleicher Sätze
            <input inputMode="numeric" value={count} onInput={(e) => setCount(e.currentTarget.value)} />
          </label>
          <label>
            RIR (optional)
            <input inputMode="numeric" value={rir} onInput={(e) => setRir(e.currentTarget.value)} />
          </label>
        </div>
        <button class="primary big" onClick={save} disabled={busy}>
          {busy ? 'Speichert …' : 'Speichern'}
        </button>
      </div>
    </div>
  );
}
