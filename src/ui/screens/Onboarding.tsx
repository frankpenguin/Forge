import { useState } from 'preact/hooks';
import type { AthleteProfile, EquipmentId, EquipmentProfile, PlateSpec, SessionRecord, SetRecord } from '../../engine/types';
import { trackKeyOf, TEMPLATE_BY_ID, getExercise } from '../../engine/library';
import { coreCompleted } from '../../engine/cycle';
import * as repo from '../../data/repo';
import { db } from '../../data/db';
import { reloadData, uid } from '../store';

const ITEMS: [EquipmentId, string][] = [
  ['barbell', 'Langhantel'],
  ['plates', 'Hantelscheiben'],
  ['bench', 'Flachbank'],
  ['rack', 'Rack / Ständer'],
  ['dip_station', 'Dipstation / Barren'],
  ['pullup_bar', 'Klimmzugstange'],
  ['dip_belt', 'Dipgürtel'],
  ['dumbbells', 'Kurzhanteln'],
  ['kettlebell', 'Kettlebell'],
  ['low_bar', 'Tiefe Stange (Australian Pull-ups)'],
  ['rings', 'Turnringe'],
  ['bands', 'Widerstandsbänder'],
  ['pushup_handles', 'Liegestützgriffe'],
  ['jump_rope', 'Springseil'],
  ['cable', 'Kabelzug'],
];

const LIFTS = [
  { ex: 'bench_press', range: [3, 5] as [number, number], recent: 75, hist: 80, goal: 85, verified: true },
  { ex: 'dips', range: [4, 6] as [number, number], recent: 25, hist: 30, goal: 35, verified: false },
  { ex: 'pullup', range: [3, 5] as [number, number], recent: 7.5, hist: 12.5, goal: 15, verified: false },
  { ex: 'zercher_squat', range: [3, 5] as [number, number], recent: 80, hist: 90, goal: 100, verified: false },
  { ex: 'deadlift', range: [3, 5] as [number, number], recent: 105, hist: 120, goal: 130, verified: false },
];

const parseList = (s: string): number[] =>
  s
    .split(/[;\s]+|,(?!\d)/)
    .map((x) => Number(x.replace(',', '.')))
    .filter((x) => Number.isFinite(x) && x > 0);

export function Onboarding() {
  const [bw, setBw] = useState('');
  const [items, setItems] = useState<Set<EquipmentId>>(new Set(['barbell', 'plates', 'bench', 'rack', 'dip_station', 'pullup_bar', 'dip_belt', 'dumbbells', 'low_bar', 'pushup_handles', 'jump_rope']));
  const [bar, setBar] = useState('20');
  const [plates, setPlates] = useState('1,25×2; 2,5×4; 5×4; 10×4; 20×4');
  const [dbs, setDbs] = useState('2 4 6 8 10 12 14 16 18 20 22 24 26 28 30');
  const [kbs, setKbs] = useState('');
  const [goals, setGoals] = useState({ strength: 40, hypertrophy: 40, athletic: 20 });
  const [choice, setChoice] = useState<Record<string, string>>(Object.fromEntries(LIFTS.map((l) => [l.ex, 'recent'])));
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [importLog, setImportLog] = useState(true);
  const [time, setTime] = useState('06:30');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggle = (id: EquipmentId) => {
    const n = new Set(items);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setItems(n);
  };
  const sum = goals.strength + goals.hypertrophy + goals.athletic;

  async function save() {
    setErr(null);
    const bwN = bw ? Number(bw.replace(',', '.')) : null;
    if (bwN != null && (!Number.isFinite(bwN) || bwN < 35 || bwN > 250)) return setErr('Körpergewicht bitte in kg (35–250) oder leer lassen.');
    if (sum !== 100) return setErr(`Zielgewichtung muss 100 % ergeben (aktuell ${sum} %).`);
    const plateSpecs: PlateSpec[] = [];
    for (const part of plates.split(';').map((p) => p.trim()).filter(Boolean)) {
      const m = /^(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+)$/.exec(part);
      if (!m) return setErr(`Scheiben nicht lesbar: «${part}». Format: 2,5×4; 5×4`);
      plateSpecs.push({ kg: Number(m[1]!.replace(',', '.')), count: Number(m[2]) });
    }
    setBusy(true);
    try {
      const now = Date.now();
      const eq: EquipmentProfile = { id: 'home', name: 'Home Gym', items: [...items], barbellKg: items.has('barbell') ? Number(bar.replace(',', '.')) || 20 : null, plates: items.has('plates') ? plateSpecs : [], dumbbellsKg: items.has('dumbbells') ? parseList(dbs) : [], kettlebellsKg: items.has('kettlebell') ? parseList(kbs) : [], confirmed: true };
      const profile: AthleteProfile = { id: 'me', bodyweightKg: bwN, goals, goalsConfirmed: true, experience: 'advanced', preferredExerciseIds: ['australian_pullup'], protectedExerciseIds: ['australian_pullup', 'australian_pullup_fe'], excludedExerciseIds: [], limitations: [], preferredTrainingTime: time || null, defaultMinutes: 45, activeEquipmentProfileId: 'home', structure: 'ppl' };
      await repo.saveEquipment(eq);
      await repo.saveEquipment({ id: 'vacation', name: 'Urlaub (bitte anpassen)', items: ['pullup_bar', 'jump_rope'], barbellKg: null, plates: [], dumbbellsKg: [], kettlebellsKg: [], confirmed: false });
      if (bwN) await repo.addBodyweight(bwN, now);
      // Startlasten: nur Gewichte (keine erfundenen Wiederholungen) → manuelle Ziellast
      for (const l of LIFTS) {
        if (l.verified && importLog) continue; // kommt aus dem bestätigten Log
        const c = choice[l.ex];
        const v = c === 'hist' ? l.hist : c === 'custom' ? Number((custom[l.ex] ?? '').replace(',', '.')) : l.recent;
        if (Number.isFinite(v)) await repo.addOverride({ trackKey: trackKeyOf(l.ex, l.range[0], l.range[1]), load: v, at: now - 1, note: 'Onboarding' });
      }
      if (importLog) await importVerifiedLog(bwN);
      await repo.saveProfile(profile);
      await reloadData();
    } catch (e) {
      setErr(`Speichern fehlgeschlagen: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>FORGE einrichten</h1>
      <p class="muted">Einmalig, etwa zwei Minuten. Alles bleibt auf diesem Gerät.</p>

      <div class="card stack">
        <h3>Körper</h3>
        <label>
          Körpergewicht (kg)
          <input inputMode="decimal" placeholder="z. B. 82" value={bw} onInput={(e) => setBw(e.currentTarget.value)} />
        </label>
        <p class="small muted">Nötig, um Dips und Klimmzüge mit Zusatzgewicht fair zu vergleichen. Kann leer bleiben.</p>
        <label>
          Bevorzugte Trainingszeit
          <input type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
        </label>
      </div>

      <div class="card">
        <h3>Equipment zu Hause</h3>
        {ITEMS.map(([id, name]) => (
          <label class="check" key={id}>
            <input type="checkbox" checked={items.has(id)} onChange={() => toggle(id)} /> {name}
          </label>
        ))}
        {items.has('barbell') && (
          <label>
            Langhantelstange (kg)
            <input inputMode="decimal" value={bar} onInput={(e) => setBar(e.currentTarget.value)} />
          </label>
        )}
        {items.has('plates') && (
          <label>
            Scheiben (kg × Anzahl Stück)
            <input value={plates} onInput={(e) => setPlates(e.currentTarget.value)} />
          </label>
        )}
        {items.has('dumbbells') && (
          <label>
            Kurzhanteln pro Hand (kg)
            <input value={dbs} onInput={(e) => setDbs(e.currentTarget.value)} />
          </label>
        )}
        {items.has('kettlebell') && (
          <label>
            Kettlebells (kg)
            <input value={kbs} placeholder="16 24" onInput={(e) => setKbs(e.currentTarget.value)} />
          </label>
        )}
        <p class="small muted">Gewichtssteigerungen richten sich exakt nach diesen Scheiben und Hanteln.</p>
      </div>

      <div class="card">
        <h3>Zielgewichtung</h3>
        {(
          [
            ['strength', 'Maximalkraft'],
            ['hypertrophy', 'Muskelaufbau'],
            ['athletic', 'Athletik & Kraftausdauer'],
          ] as const
        ).map(([k, name]) => (
          <label key={k}>
            {name}: <b>{goals[k]} %</b>
            <input type="range" min={0} max={100} step={5} value={goals[k]} onInput={(e) => setGoals({ ...goals, [k]: Number(e.currentTarget.value) })} />
          </label>
        ))}
        <p class={sum === 100 ? 'small muted' : 'small'} style={sum === 100 ? '' : 'color:var(--danger)'}>
          Summe {sum} %
        </p>
      </div>

      <div class="card">
        <h3>Startwerte (Arbeitsgewicht, 3–5 Wdh.)</h3>
        <label class="check">
          <input type="checkbox" checked={importLog} onChange={() => setImportLog(!importLog)} />
          <span>
            Einheit vom 28.11.2026 übernehmen: Bankdrücken 75 kg × 3/4/3/4, Dips +20 kg × 8/8/8/6, Dropsatz Körpergewicht × 8
          </span>
        </label>
        <table>
          <thead>
            <tr>
              <th>Übung</th>
              <th>Neuer</th>
              <th>Historisch</th>
              <th>Eigener</th>
            </tr>
          </thead>
          <tbody>
            {LIFTS.map((l) => {
              const ex = getExercise(l.ex);
              const plus = ex.loadType === 'added' ? '+' : '';
              const locked = l.verified && importLog;
              return (
                <tr key={l.ex}>
                  <td>
                    {ex.name}
                    {l.ex === 'dips' ? ' (4–6)' : ''}
                  </td>
                  <td>
                    <label class="check">
                      <input type="radio" name={l.ex} disabled={locked} checked={locked || choice[l.ex] === 'recent'} onChange={() => setChoice({ ...choice, [l.ex]: 'recent' })} />
                      {plus}
                      {String(l.recent).replace('.', ',')}
                    </label>
                  </td>
                  <td>
                    <label class="check">
                      <input type="radio" name={l.ex} disabled={locked} checked={!locked && choice[l.ex] === 'hist'} onChange={() => setChoice({ ...choice, [l.ex]: 'hist' })} />
                      {plus}
                      {String(l.hist).replace('.', ',')}
                    </label>
                  </td>
                  <td>
                    <input
                      inputMode="decimal"
                      disabled={locked}
                      style="min-height:40px;width:70px"
                      value={custom[l.ex] ?? ''}
                      onFocus={() => setChoice({ ...choice, [l.ex]: 'custom' })}
                      onInput={(e) => setCustom({ ...custom, [l.ex]: e.currentTarget.value })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p class="small muted">Nur das Gewicht wird übernommen. Die erste Einheit startet unten im Wiederholungsbereich mit 2–3 Wiederholungen Reserve und kalibriert sich dann selbst.</p>
      </div>

      {err && <div class="banner err">{err}</div>}
      <button class="primary big" disabled={busy} onClick={save}>
        {busy ? 'Speichere …' : 'Bestätigen und starten'}
      </button>
    </main>
  );
}

/** Bestätigte Einheit vom 28.11.2026 als echte Historie importieren. */
async function importVerifiedLog(bw: number | null): Promise<void> {
  const at = new Date(2026, 10, 28, 7, 0, 0).getTime();
  const sessionId = 'log-2026-11-28';
  if (await db().sessions.get(sessionId)) return;
  const tpl = TEMPLATE_BY_ID.get('push_a')!;
  const mk = (ex: string, range: [number, number], load: number, reps: number, i: number, ei: number, type: SetRecord['type'] = 'work', parent: string | null = null): SetRecord => ({
    id: uid(), sessionId, exerciseId: ex, trackKey: trackKeyOf(ex, range[0], range[1]), exerciseIndex: ei, setNumber: i + 1, type, loadType: getExercise(ex).loadType, targetLoad: load, load, bodyweightKg: bw,
    targetReps: null, reps, seconds: null, rir: null, restBeforeSec: null, parentSetId: parent, emomRound: null, emomWorkSec: null, timestamp: at + (ei * 20 + i * 4) * 60_000, source: 'import', quality: 'imported_verified', flags: [],
  });
  const sets: SetRecord[] = [...[3, 4, 3, 4].map((r, i) => mk('bench_press', [3, 5], 75, r, i, 0)), ...[8, 8, 8, 6].map((r, i) => mk('dips', [8, 10], 20, r, i, 1))];
  sets.push(mk('dips', [8, 10], 0, 8, 3, 1, 'drop', sets[sets.length - 1]!.id));
  sets[sets.length - 1]!.timestamp += 30_000;
  const session: SessionRecord = {
    id: sessionId, startedAt: at, endedAt: at + 40 * 60_000, templateId: 'push_a', mode: 'regular', equipmentProfileId: 'home', plannedMinutes: 45, dayGoal: 'Import aus Trainingslog', status: 'partial', readiness: null, coreCompleted: false,
    planned: tpl.exercises.map((p) => ({ exerciseId: p.exerciseId, trackKey: trackKeyOf(p.exerciseId, p.repMin, p.repMax), role: p.role, sets: p.sets, targets: Array(p.sets).fill(p.repMin), load: p.load ?? null })),
    note: 'Bestätigter handschriftlicher Log',
  };
  session.coreCompleted = coreCompleted(session, sets);
  await db().transaction('rw', db().sessions, db().sets, async () => {
    await db().sessions.put(session);
    await db().sets.bulkPut(sets);
  });
}
