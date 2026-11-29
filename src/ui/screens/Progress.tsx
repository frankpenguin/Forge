import { useState } from 'preact/hooks';
import { getExercise, TEMPLATE_BY_ID } from '../../engine/library';
import { label } from '../../engine/planner';
import { exposures, hardSetsByMuscle, type Exposure } from '../../engine/history';
import { summarize } from '../../engine/progression';
import { exposureScore, isCoreTrack } from '../../engine/strategy';
import { muscleName } from '../../engine/cycle';
import { formatLoad } from '../../engine/units';
import type { Muscle, SetRecord } from '../../engine/types';
import * as repo from '../../data/repo';
import { reloadData, useStore, toast } from '../store';
import { fmtDate, fmtNum, fmtTime } from '../format';
import { Recap } from '../components/Recap';
import { AddSetSheet } from '../components/AddSetSheet';

const GOALS: Record<string, { load: number; text: string }> = {
  'bench_press@3-5': { load: 85, text: '85 kg × 3–5' },
  'dips@4-6': { load: 35, text: '+35 kg × 4–6' },
  'pullup@3-5': { load: 15, text: '+15 kg × 3–5' },
  'zercher_squat@3-5': { load: 100, text: '100 kg × 3–5' },
  'deadlift@3-5': { load: 130, text: '130 kg × 3–5' },
};

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 296 + 2, 52 - ((v - min) / span) * 48]);
  return (
    <svg class="spark" viewBox="0 0 300 56" role="img" aria-label="Verlauf">
      <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]!.toFixed(1)},${p[1]!.toFixed(1)}`).join(' ')} />
      <circle cx={pts[pts.length - 1]![0]} cy={pts[pts.length - 1]![1]} r="4" />
    </svg>
  );
}

export function Progress() {
  const s = useStore();
  const [tab, setTab] = useState<'lifts' | 'log'>('lifts');
  const h = s.history;
  const tracks = [...new Set(h.sets.filter((x) => x.type === 'work').map((x) => x.trackKey))].filter(isCoreTrack);
  tracks.sort((a, b) => (GOALS[b] ? 1 : 0) - (GOALS[a] ? 1 : 0) || a.localeCompare(b));
  const now = Date.now();
  const sessions = h.sessions.filter((x) => x.status === 'completed' || x.status === 'partial').sort((a, b) => b.startedAt - a.startedAt);
  const weeks = [0, 1, 2, 3].map((w) => sessions.filter((x) => x.startedAt > now - (w + 1) * 7 * 86_400_000 && x.startedAt <= now - w * 7 * 86_400_000).length);
  const muscles = hardSetsByMuscle(h, now - 7 * 86_400_000, now);
  const groups: [string, Muscle[]][] = [
    ['Brust', ['chest']],
    ['Schultern', ['front_delts', 'side_delts', 'rear_delts']],
    ['Trizeps', ['triceps']],
    ['Rücken', ['lats', 'upper_back']],
    ['Bizeps', ['biceps']],
    ['Beine', ['quads', 'hamstrings', 'glutes']],
    ['Waden', ['calves']],
  ];

  return (
    <main>
      <h1>Entwicklung</h1>
      <div class="seg">
        <button class={`chip ${tab === 'lifts' ? 'on' : ''}`} onClick={() => setTab('lifts')}>
          Übungen
        </button>
        <button class={`chip ${tab === 'log' ? 'on' : ''}`} onClick={() => setTab('log')}>
          Verlauf
        </button>
      </div>
      {tab === 'lifts' ? (
        <>
          <div class="card">
            <h3>Trainingsfrequenz (Einheiten pro Woche)</h3>
            <p>
              Diese Woche {weeks[0]} · davor {weeks[1]} · {weeks[2]} · {weeks[3]}
            </p>
            <h3>Harte Sätze, letzte 7 Tage</h3>
            <p class="small">
              {groups.map(([n, ms]) => `${n} ${fmtNum(Math.round(ms.reduce((a, m) => a + (muscles.get(m) ?? 0), 0) * 10) / 10)}`).join(' · ')}
            </p>
            <p class="small muted">EMOM-Runden zählen 0,4, Dropsätze 0,5, Sekundärmuskeln halb.</p>
          </div>
          {tracks.length === 0 && <p class="muted">Noch keine Daten. Nach den ersten Einheiten erscheint hier die Entwicklung.</p>}
          {tracks.map((tk) => (
            <TrackCard key={tk} tk={tk} exps={exposures(h, tk).filter((e) => e.source === 'history')} bw={h.bodyweightKg} />
          ))}
          <EmomList />
        </>
      ) : (
        <>
          {sessions.length === 0 && <p class="muted">Noch keine Einheiten.</p>}
          {sessions.map((se) => (
            <SessionCard key={se.id} id={se.id} />
          ))}
        </>
      )}
    </main>
  );
}

function TrackCard({ tk, exps, bw }: { tk: string; exps: Exposure[]; bw: number | null }) {
  const [id, range] = tk.split('@');
  const ex = getExercise(id!);
  if (!exps.length) return null;
  const chrono = [...exps].reverse();
  const goal = GOALS[tk];
  const last = exps[0]!;
  const vals = chrono.map((e) => (ex.loadType === 'bodyweight' ? e.sets.reduce((a, s2) => a + (s2.reps ?? s2.seconds ?? 0), 0) : Math.round(exposureScore(e, bw) * 10) / 10));
  return (
    <div class="card">
      <div class="row between">
        <b>
          {label(ex)} <span class="muted small">{range} Wdh.</span>
        </b>
        <span class="small muted">{exps.length}×</span>
      </div>
      <p>
        Zuletzt {fmtDate(last.date)}: {summarize(last, ex)}
      </p>
      <Spark values={vals} />
      <p class="small muted">
        {ex.loadType === 'bodyweight' ? 'Linie: Gesamtwiederholungen' : `Linie: geschätztes Maximum (Gesamtlast${ex.loadType === 'added' ? ' inkl. Körpergewicht' : ''})`}
        {goal ? ` · Ziel: ${goal.text}${last.workLoad != null ? ` (aktuell ${formatLoad(ex.loadType, last.workLoad)})` : ''}` : ''}
      </p>
    </div>
  );
}

function EmomList() {
  const s = useStore();
  const runs = [...s.emomHistory.values()];
  if (!runs.length) return null;
  return (
    <div class="card">
      <h3>EMOM</h3>
      <ul class="list">
        {runs.map((r) => (
          <li key={r.plan.key}>
            {r.plan.name}: {r.results.reduce((a, x) => a + x.reps, 0)} Wdh. in {r.results.length} Intervallen
            <div class="small muted">Nächstes Ziel: {r.plan.slots.filter((x) => !x.rest).map((x) => `${getExercise(x.exerciseId).name} ${x.targetReps}`).join(' / ')}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SessionCard({ id }: { id: string }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<SetRecord | null>(null);
  const [adding, setAdding] = useState(false);
  const [showRecap, setShowRecap] = useState(false);
  const se = s.history.sessions.find((x) => x.id === id)!;
  const sets = s.history.sets.filter((x) => x.sessionId === id).sort((a, b) => a.timestamp - b.timestamp);
  const tpl = se.templateId ? TEMPLATE_BY_ID.get(se.templateId) : undefined;
  const byEx = new Map<string, SetRecord[]>();
  for (const x of sets) byEx.set(`${x.exerciseIndex}-${x.exerciseId}`, [...(byEx.get(`${x.exerciseIndex}-${x.exerciseId}`) ?? []), x]);
  return (
    <div class="card">
      <button class="ghost" style="width:100%;text-align:left;padding:0" onClick={() => setOpen(!open)}>
        <div class="row between">
          <b>{tpl?.name ?? (se.mode === 'emom' ? 'EMOM' : 'Einheit')}</b>
          <span class="small muted">
            {fmtDate(se.startedAt)} {fmtTime(se.startedAt)}
          </span>
        </div>
        <div class="small muted">
          {se.status === 'partial' ? 'Teiltraining · ' : ''}
          {sets.filter((x) => x.type === 'work').length} Arbeitssätze{sets.some((x) => x.type === 'emom') ? ` · EMOM ${sets.filter((x) => x.type === 'emom').reduce((a, x) => a + (x.reps ?? 0), 0)} Wdh.` : ''}
          {se.note ? ` · ${se.note}` : ''}
        </div>
      </button>
      {open && (
        <div style="margin-top:8px">
          {[...byEx.entries()].map(([k, xs]) => {
            const ex = getExercise(xs[0]!.exerciseId);
            return (
              <div key={k} style="margin:8px 0">
                <div>{label(ex)}</div>
                <div class="sets">
                  {xs.map((x) => (
                    <button key={x.id} class={`pill ${x.type === 'drop' ? 'drop' : ''}`} onClick={() => setEdit(x)}>
                      {x.type === 'warmup' ? 'A ' : x.type === 'drop' ? '↘ ' : ''}
                      {ex.loadType === 'bodyweight' ? '' : `${fmtNum(x.load)}×`}
                      {x.reps ?? x.seconds}
                      {x.rir != null ? ` @${x.rir}` : ''}
                      {x.flags.includes('pain') ? ' ⚠' : ''}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          <div class="row wrap">
            <button onClick={() => setAdding(true)}>+ Satz nachtragen</button>
            <button onClick={() => setShowRecap(!showRecap)}>{showRecap ? 'Recap ausblenden' : 'Coach-Recap'}</button>
          </div>
          {showRecap && <Recap sessionId={id} />}
          <button
            class="danger small"
            onClick={async () => {
              if (!confirm('Diese Einheit endgültig löschen?')) return;
              await repo.deleteSession(id);
              await reloadData();
              toast('Einheit gelöscht.');
            }}
          >
            Einheit löschen
          </button>
        </div>
      )}
      {edit && <EditSet set={edit} onClose={() => setEdit(null)} />}
      {adding && <AddSetSheet sessionId={id} onClose={() => setAdding(false)} />}
    </div>
  );
}

function EditSet({ set, onClose }: { set: SetRecord; onClose: () => void }) {
  const [reps, setReps] = useState(String(set.reps ?? set.seconds ?? ''));
  const [load, setLoad] = useState(set.load == null ? '' : String(set.load).replace('.', ','));
  const [rir, setRir] = useState(set.rir == null ? '' : String(set.rir));
  const ex = getExercise(set.exerciseId);
  return (
    <div class="sheet-bg" onClick={onClose}>
      <div class="sheet stack" onClick={(e) => e.stopPropagation()}>
        <h2 style="margin:0">{label(ex)} bearbeiten</h2>
        <label>
          {ex.measure === 'seconds' ? 'Sekunden' : 'Wiederholungen'}
          <input inputMode="numeric" value={reps} onInput={(e) => setReps(e.currentTarget.value)} />
        </label>
        {ex.loadType !== 'bodyweight' && (
          <label>
            Gewicht (kg{ex.loadType === 'added' ? ', Zusatz' : ex.loadType === 'perHand' ? ', pro Hand' : ''})
            <input inputMode="decimal" value={load} onInput={(e) => setLoad(e.currentTarget.value)} />
          </label>
        )}
        <label>
          RIR (leer = unbekannt)
          <input inputMode="numeric" value={rir} onInput={(e) => setRir(e.currentTarget.value)} />
        </label>
        <div class="grid2">
          <button
            class="danger"
            onClick={async () => {
              if (!confirm('Satz löschen?')) return;
              await repo.deleteHistoricSet(set.id);
              await reloadData();
              onClose();
            }}
          >
            Löschen
          </button>
          <button
            class="primary"
            onClick={async () => {
              const r = Number(reps);
              const l = load === '' ? null : Number(load.replace(',', '.'));
              const ri = rir === '' ? null : Number(rir);
              if (!Number.isFinite(r) || r < 0 || (l != null && !Number.isFinite(l)) || (ri != null && (!Number.isFinite(ri) || ri < 0 || ri > 10))) return toast('Ungültige Eingabe.');
              await repo.updateHistoricSet(set.id, ex.measure === 'seconds' ? { seconds: r, load: l, rir: ri } : { reps: r, load: l, rir: ri });
              await reloadData();
              toast('Gespeichert. Empfehlungen sind aktualisiert.');
              onClose();
            }}
          >
            Speichern
          </button>
        </div>
      </div>
    </div>
  );
}
