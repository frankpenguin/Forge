import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { getExercise } from '../../engine/library';
import { label, type PlannedExercise } from '../../engine/planner';
import { fallbackStep, formatLoad } from '../../engine/units';
import { summarizeEmom } from '../../engine/emom';
import { elapsedMs, restRemainingMs, workSetsOf, type WorkoutState } from '../../workout/machine';
import * as A from '../../workout/actions';
import { actionCtx, commit, setState, useStore, announce, getState } from '../store';
import { beep, keepAwake, speak, unlockAudio } from '../audio';
import { useNow, useThresholds } from '../hooks';
import { fmtClock, fmtNum, reasonText } from '../format';
import { VoiceInput } from '../components/VoiceInput';
import { Summary } from './Summary';

export function Live() {
  const s = useStore();
  const w = s.workout;
  useEffect(() => {
    void keepAwake(!!w);
    const vis = () => {
      if (document.visibilityState === 'visible' && getState().workout) void keepAwake(true);
    };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, [!!w]);

  if (!w) {
    if (s.finished) return <Summary w={s.finished} />;
    return (
      <main>
        <h1>Training</h1>
        <p class="muted">Kein Training aktiv.</p>
        <button class="primary big" onClick={() => setState({ tab: 'today' })}>
          Training planen
        </button>
      </main>
    );
  }
  return w.emom ? <EmomView w={w} /> : <SetView w={w} />;
}

function Header({ w, onMenu }: { w: WorkoutState; onMenu: () => void }) {
  const now = useNow(1000);
  return (
    <div class="row between">
      <div>
        <div class="label">{w.plan.name}</div>
        <div class="small muted">
          {fmtClock(elapsedMs(w, now))} von {w.plan.minutesAvailable} min{w.status === 'paused' ? ' · pausiert' : ''}
        </div>
      </div>
      <button onClick={onMenu} aria-label="Aktionen">
        ⋯ Aktionen
      </button>
    </div>
  );
}

function RestTimer({ w }: { w: WorkoutState }) {
  const now = useNow(200, !!w.rest);
  const rem = restRemainingMs(w, now);
  const key = w.rest ? `${w.rest.startedAt}-${w.rest.seconds}` : 'none';
  useThresholds(rem, key, [10_000, 3_000, 2_000, 1_000, 0], (t) => {
    if (t === 0) {
      beep(1320, 350, 0.35);
      if (getState().voiceOutput) speak('Pause vorbei.');
    } else beep(t === 10_000 ? 660 : 880, 120);
  });
  if (!w.rest || rem == null) return null;
  const c = actionCtx;
  return (
    <div class={`card timer ${rem <= 0 ? 'over' : ''}`}>
      <div class="label">{rem > 0 ? 'Satzpause' : 'Pause vorbei seit'}</div>
      <div class="huge">{fmtClock(rem > 0 ? rem : -rem).replace('+', '')}</div>
      <div class="row" style="justify-content:center;margin-top:8px">
        <button onClick={() => commit(A.adjustRest(w, Math.max(0, w.rest!.seconds - 15), c()))}>−15 s</button>
        <button onClick={() => commit(A.adjustRest(w, w.rest!.seconds + 15, c()))}>+15 s</button>
        <button onClick={() => commit(A.adjustRest(w, w.rest!.seconds + 60, c()))}>+1 min</button>
        <button class="primary" onClick={() => commit(A.endRest(w, c()))}>
          Weiter
        </button>
      </div>
    </div>
  );
}

function SetView({ w }: { w: WorkoutState }) {
  const [menu, setMenu] = useState(false);
  const [replace, setReplace] = useState(false);
  const [other, setOther] = useState('');
  const [flagPain, setFlagPain] = useState(false);
  const [flagTech, setFlagTech] = useState(false);
  const [showWarm, setShowWarm] = useState(true);
  const [rirDismissed, setRirDismissed] = useState<string | null>(null);
  const idx = w.current;
  const ex = idx >= 0 ? w.exercises[idx] : undefined;

  if (!ex) {
    return (
      <main>
        <Header w={w} onMenu={() => setMenu(true)} />
        <div class="card">
          <h2>Alle Übungen erledigt</h2>
          {w.lastMessage && <p class="coach">{w.lastMessage}</p>}
          <button class="primary big" onClick={() => commit(A.finish(w, actionCtx()), 'Training abgeschlossen. Alles gespeichert.')}>
            Training abschliessen
          </button>
        </div>
        {menu && <ActionSheet w={w} onClose={() => setMenu(false)} onReplace={() => setReplace(true)} />}
      </main>
    );
  }
  const exercise = getExercise(ex.plan.exerciseId);
  const done = workSetsOf(w, idx);
  const setNo = done.length + 1;
  const target = ex.targets[done.length] ?? ex.plan.repMin;
  const step = exercise.incrementKg || fallbackStep(exercise.loadType);
  const unit = exercise.measure === 'seconds' ? 's' : exercise.measure === 'repsPerSide' ? 'je Seite' : 'Wdh.';
  const chipVals = exercise.measure === 'seconds' ? [target - 15, target - 5, target, target + 10, target + 20].filter((x) => x > 0) : Array.from({ length: 6 }, (_, i) => target - 3 + i).filter((x) => x >= 0);
  const nextEx = w.exercises.find((x, i) => i > idx && x.status === 'pending');
  const drops = w.sets.filter((x) => x.type === 'drop' && x.exerciseIndex === idx);
  // Coach-Meldung nur zeigen, wenn sie zur aktuellen Übung gehört (nicht die des letzten Satzes der Vorübung)
  const lastAny = [...w.sets].sort((a2, b2) => b2.timestamp - a2.timestamp)[0];
  const lastBelongsHere = !lastAny || lastAny.exerciseIndex === idx || (w.lastReasonCodes.includes('TIME_CUT_SETS') && done.length === 0);

  const log = (reps: number) => {
    unlockAudio();
    const flags = [...(flagPain ? (['pain'] as const) : []), ...(flagTech ? (['technique'] as const) : [])];
    const ev = A.logSet(w, { reps, seconds: exercise.measure === 'seconds' ? reps : null, flags: [...flags], source: 'manual' }, actionCtx());
    setFlagPain(false);
    setFlagTech(false);
    setOther('');
    const msg = ev[0]?.type === 'SET_LOGGED' ? ev[0].decision?.message : '';
    void commit(ev, msg ?? '');
  };

  return (
    <main>
      <Header w={w} onMenu={() => setMenu(true)} />
      {w.status === 'paused' && (
        <div class="banner">
          Training pausiert.{' '}
          <button class="primary" onClick={() => commit(A.resume(w, actionCtx()), 'Weiter geht es.')}>
            Fortsetzen
          </button>
        </div>
      )}
      {w.rest && <RestTimer w={w} />}
      <div class="card">
        <div class="label">
          Übung {idx + 1}/{w.exercises.length} · Satz {Math.min(setNo, ex.targets.length)}/{ex.targets.length}
          {ex.plan.superset ? ' · Supersatz' : ''}
        </div>
        <h2 style="margin:4px 0 12px">{label(exercise)}</h2>
        <div class="target">
          <div>
            <div class="label">Gewicht</div>
            <button
              class="ghost big-num"
              style="border:0;padding:0;min-height:0;width:100%"
              aria-label="Gewicht direkt eingeben"
              disabled={exercise.loadType === 'bodyweight'}
              onClick={() => {
                const v = prompt(`Gewicht in kg${exercise.loadType === 'perHand' ? ' (pro Hand)' : exercise.loadType === 'added' ? ' (Zusatzgewicht)' : ''}`, ex.load == null ? '' : String(ex.load).replace('.', ','));
                if (v == null) return;
                const n = Number(v.replace(',', '.'));
                if (Number.isFinite(n) && n >= 0 && n <= 500) void commit(A.changeLoad(w, { absolute: n }, actionCtx()));
              }}
            >
              {exercise.loadType === 'bodyweight' ? 'KG' : ex.load == null ? '?' : formatLoad(exercise.loadType, ex.load).replace(' kg', '')}
            </button>
            {exercise.loadType !== 'bodyweight' && (
              <div class="row" style="justify-content:center;margin-top:6px">
                <button aria-label="Gewicht verringern" onClick={() => commit(A.changeLoad(w, { delta: -step }, actionCtx()))}>
                  −{fmtNum(step)}
                </button>
                <button aria-label="Gewicht erhöhen" onClick={() => commit(A.changeLoad(w, { delta: step }, actionCtx()))}>
                  +{fmtNum(step)}
                </button>
              </div>
            )}
          </div>
          <div>
            <div class="label">Ziel</div>
            <div class="big-num">{target}</div>
            <div class="small muted">
              <span style="white-space:nowrap">{unit}</span> · <span style="white-space:nowrap">Bereich {ex.plan.repMin}–{ex.plan.repMax}</span> · <span style="white-space:nowrap">RIR {ex.plan.target.targetRir.join('–')}</span>
            </div>
          </div>
        </div>
        {done.length > 0 && (
          <div class="sets">
            {done.map((d) => (
              <span key={d.id} class={`pill ${(d.reps ?? d.seconds ?? 0) >= ex.plan.repMin ? 'ok' : 'low'}`}>
                {exercise.loadType === 'bodyweight' ? '' : `${fmtNum(d.load)}×`}
                {d.reps ?? d.seconds}
                {d.rir != null ? ` @${d.rir}` : ''}
              </span>
            ))}
            {drops.map((d) => (
              <span key={d.id} class="pill drop">
                ↘ {fmtNum(d.load)}×{d.reps}
              </span>
            ))}
          </div>
        )}
        {done.length === 0 && ex.plan.warmup.length > 0 && (
          <div style="margin-top:10px">
            <button class="ghost small" onClick={() => setShowWarm(!showWarm)}>
              Aufwärmen ({ex.plan.warmup.length} Sätze) {showWarm ? '▲' : '▼'}
            </button>
            {showWarm && (
              <div class="sets">
                {ex.plan.warmup.map((wu, i) => (
                  <span class="pill" key={i}>
                    {formatLoad(exercise.loadType, wu.load)} × {wu.reps}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
        {exercise.cues.length > 0 && <p class="small muted">{exercise.cues.join(' · ')}</p>}
      </div>

      {w.lastMessage && lastBelongsHere && (
        <div class="coach">
          {w.lastMessage}
          {w.lastReasonCodes.length > 0 && <div class="small muted">{[...new Set(w.lastReasonCodes.map(reasonText))].slice(0, 2).join(' · ')}</div>}
        </div>
      )}

      {w.awaitRirFor && w.awaitRirFor !== rirDismissed ? (
        <div class="card">
          <div class="label">Wie viele wären noch gegangen?</div>
          <div class="seg" style="margin-top:8px">
            {[0, 1, 2, 3, 4].map((r) => (
              <button key={r} class="chip" onClick={() => commit(A.addRir(w, r, actionCtx()), `Reserve ${r} notiert.`)}>
                {r === 4 ? '4+' : r}
              </button>
            ))}
            <button class="chip ghost" onClick={() => setRirDismissed(w.awaitRirFor)}>
              weiss nicht
            </button>
          </div>
        </div>
      ) : null}

      <div class="card">
        <div class="label">Satz {setNo} erfassen – antippen</div>
        <div class="seg" style="margin-top:8px">
          {chipVals.map((v) => (
            <button key={v} class={`chip ${v === target ? 'on' : ''}`} onClick={() => log(v)} disabled={w.status !== 'active'}>
              {v}
            </button>
          ))}
        </div>
        <div class="row" style="margin-top:8px">
          <input inputMode="numeric" placeholder={`andere ${unit}`} value={other} onInput={(e) => setOther(e.currentTarget.value)} />
          <button
            class="primary"
            disabled={!other || w.status !== 'active'}
            onClick={() => {
              const n = Number(other.replace(',', '.'));
              if (Number.isFinite(n) && n >= 0 && n <= 600) log(n);
            }}
          >
            Erfassen
          </button>
        </div>
        <div class="row" style="margin-top:8px">
          <button class={flagTech ? 'primary' : ''} onClick={() => setFlagTech(!flagTech)}>
            Technik unsauber
          </button>
          <button class={flagPain ? 'danger primary' : 'danger'} onClick={() => setFlagPain(!flagPain)}>
            Schmerz
          </button>
        </div>
      </div>

      <VoiceInput onReplace={() => setReplace(true)} />
      <p class="small muted">Tipp: ins Feld tippen und die Mikrofon-Taste der iPhone-Tastatur nutzen. Diktat funktioniert offline.</p>

      {nextEx && (
        <p class="muted">
          Danach: <b>{label(getExercise(nextEx.plan.exerciseId))}</b> · {nextEx.load != null && getExercise(nextEx.plan.exerciseId).loadType !== 'bodyweight' ? formatLoad(getExercise(nextEx.plan.exerciseId).loadType, nextEx.load) + ' · ' : ''}
          {nextEx.targets.join('/')}
        </p>
      )}
      {menu && <ActionSheet w={w} onClose={() => setMenu(false)} onReplace={() => setReplace(true)} />}
      {replace && <ReplaceSheet w={w} onClose={() => setReplace(false)} />}
    </main>
  );
}

function ActionSheet({ w, onClose, onReplace }: { w: WorkoutState; onClose: () => void; onReplace: () => void }) {
  const [minutes, setMinutes] = useState('');
  const [corrReps, setCorrReps] = useState('');
  const [corrLoad, setCorrLoad] = useState('');
  const [dropReps, setDropReps] = useState('');
  const [dropLoad, setDropLoad] = useState('0');
  const c = actionCtx;
  const last = A.lastSet(w);
  const run = async (p: Promise<void>) => {
    await p;
    onClose();
  };
  return (
    <div class="sheet-bg" onClick={onClose}>
      <div class="sheet stack" onClick={(e) => e.stopPropagation()}>
        <div class="row between">
          <h2 style="margin:0">Aktionen</h2>
          <button onClick={onClose}>Schliessen</button>
        </div>
        <h3>Zeit</h3>
        <div class="row">
          <input inputMode="numeric" placeholder="Nur noch … Minuten" value={minutes} onInput={(e) => setMinutes(e.currentTarget.value)} />
          <button
            class="primary"
            disabled={!Number(minutes)}
            onClick={() => {
              const ev = A.timeLeft(w, Number(minutes), c());
              void run(commit(ev, ev[0]?.type === 'PLAN_REPLANNED' ? ev[0].message : ''));
            }}
          >
            Anpassen
          </button>
        </div>
        <h3>Übung</h3>
        <div class="grid2">
          <button onClick={() => (onClose(), onReplace())} disabled={w.current < 0}>
            Ersetzen
          </button>
          <button onClick={() => run(commit(A.skipExercise(w, c()), 'Übung übersprungen.'))} disabled={w.current < 0}>
            Überspringen
          </button>
        </div>
        {w.exercises.some((x, i) => i !== w.current && x.status === 'pending') && (
          <>
            <h3>Reihenfolge ändern</h3>
            {w.exercises.map((x, i) =>
              x.status === 'pending' && i !== w.current ? (
                <button key={i} onClick={() => run(commit(A.selectExercise(w, i, c())))}>
                  Jetzt: {label(getExercise(x.plan.exerciseId))}
                </button>
              ) : null,
            )}
          </>
        )}
        {last && (
          <>
            <h3>Letzten Eintrag korrigieren</h3>
            <p class="small muted">
              {label(getExercise(last.exerciseId))}: {last.type === 'drop' ? 'Dropsatz ' : ''}
              {fmtNum(last.load)} × {last.reps ?? last.seconds}
            </p>
            <div class="row">
              <input inputMode="numeric" placeholder="Wdh." value={corrReps} onInput={(e) => setCorrReps(e.currentTarget.value)} />
              <input inputMode="decimal" placeholder="kg" value={corrLoad} onInput={(e) => setCorrLoad(e.currentTarget.value)} />
              <button
                class="primary"
                disabled={!corrReps && !corrLoad}
                onClick={() => run(commit(A.correctLast(w, { reps: corrReps ? Number(corrReps) : null, load: corrLoad ? Number(corrLoad.replace(',', '.')) : null }, c()), 'Korrigiert.'))}
              >
                OK
              </button>
            </div>
            <button class="danger" onClick={() => run(commit(A.undoLast(w, c()), 'Letzter Eintrag gelöscht.'))}>
              Letzten Eintrag löschen
            </button>
            <h3>Dropsatz anhängen</h3>
            <div class="row">
              <input inputMode="numeric" placeholder="Wdh." value={dropReps} onInput={(e) => setDropReps(e.currentTarget.value)} />
              <input inputMode="decimal" placeholder="kg (0 = ohne)" value={dropLoad} onInput={(e) => setDropLoad(e.currentTarget.value)} />
              <button class="primary" disabled={!dropReps} onClick={() => run(commit(A.logDrop(w, { reps: Number(dropReps), load: Number(dropLoad.replace(',', '.')) || 0, source: 'manual' }, c()), 'Dropsatz erfasst.'))}>
                OK
              </button>
            </div>
          </>
        )}
        <h3>Training</h3>
        <div class="grid2">
          {w.status === 'active' ? <button onClick={() => run(commit(A.pause(w, c()), 'Training pausiert.'))}>Pausieren</button> : <button onClick={() => run(commit(A.resume(w, c()), 'Weiter geht es.'))}>Fortsetzen</button>}
          <button
            class="primary"
            onClick={() => {
              if (confirm('Training jetzt beenden? Alle erfassten Sätze bleiben gespeichert.')) void run(commit(A.finish(w, c()), 'Training beendet. Alles gespeichert.'));
            }}
          >
            Beenden
          </button>
        </div>
      </div>
    </div>
  );
}

function ReplaceSheet({ w, onClose }: { w: WorkoutState; onClose: () => void }) {
  const opts: PlannedExercise[] = A.replacementOptions(w, actionCtx(), w.current, { anyEquipment: true });
  return (
    <div class="sheet-bg" onClick={onClose}>
      <div class="sheet stack" onClick={(e) => e.stopPropagation()}>
        <div class="row between">
          <h2 style="margin:0">Übung ersetzen</h2>
          <button onClick={onClose}>Abbrechen</button>
        </div>
        {opts.length === 0 && <p class="muted">Keine passende Alternative gefunden.</p>}
        {opts.map((o, i) => {
          const e = getExercise(o.exerciseId);
          const off = o.notes.includes('Equipment nicht im Profil');
          const firstOff = off && !opts[i - 1]?.notes.includes('Equipment nicht im Profil');
          return (
            <Fragment key={o.exerciseId}>
            {firstOff && <h3>Weitere – Equipment nicht erfasst (z. B. behelfsmässig)</h3>}
            <button
              key={o.exerciseId}
              style="text-align:left"
              onClick={async () => {
                await commit(A.replaceExercise(w, o, actionCtx()), `Ersetzt durch ${label(e)}.`);
                onClose();
              }}
            >
              <b>{label(e)}</b>
              <div class="small muted">
                {e.loadType !== 'bodyweight' && o.load != null ? `${formatLoad(e.loadType, o.load)} · ` : ''}
                {o.targets.join('/')} · {o.target.message}
              </div>
            </button>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ EMOM
function EmomView({ w }: { w: WorkoutState }) {
  const [menu, setMenu] = useState(false);
  const [breath, setBreath] = useState(false);
  const em = w.emom!;
  const now = useNow(200, em.startedAt != null && !em.finished);
  const interval = em.plan.intervalSec * 1000;
  const totalIntervals = em.plan.rounds * em.plan.slots.length;
  const elapsed = em.startedAt == null ? 0 : (w.pausedAt ?? now) - em.startedAt - (w.pausedMs ?? 0);
  const curInterval = Math.min(totalIntervals, Math.floor(elapsed / interval));
  const remInMinute = interval - (elapsed % interval);
  const nx = A.nextEmomInterval(w);
  const slot = nx ? em.plan.slots[nx.slotIndex]! : null;
  const target = nx ? (em.slotTargets[nx.slotIndex] ?? slot?.targetReps ?? 0) : 0;
  const sum = summarizeEmom(em.results);
  const timeOver = em.startedAt != null && curInterval >= totalIntervals;
  const curSlot = em.plan.slots[curInterval % em.plan.slots.length];

  useThresholds(em.startedAt == null || em.finished || timeOver ? null : remInMinute, `emom-${curInterval}`, [3000, 2000, 1000, 50], (t) => {
    if (t === 50) {
      beep(1320, 300, 0.35);
      const next = em.plan.slots[(curInterval + 1) % em.plan.slots.length];
      if (getState().voiceOutput && next && curInterval + 1 < totalIntervals) speak(next.rest ? 'Pause' : `${getExercise(next.exerciseId).name}, ${em.slotTargets[(curInterval + 1) % em.plan.slots.length]}`);
    } else beep(880, 100);
  });

  if (em.startedAt == null) {
    return (
      <main>
        <Header w={w} onMenu={() => setMenu(true)} />
        <div class="card">
          <h2>{em.plan.name}</h2>
          <p>
            {em.plan.rounds} Runden · alle {em.plan.intervalSec} s
          </p>
          <ul class="list">
            {em.plan.slots.map((sl, i) => (
              <li key={i}>
                Minute {i + 1}: {sl.rest ? 'Pause' : `${label(getExercise(sl.exerciseId))} – ${em.slotTargets[i]} Wdh.${sl.load ? ` mit ${formatLoad(getExercise(sl.exerciseId).loadType, sl.load)}` : ''}`}
              </li>
            ))}
          </ul>
          <p class="small muted">{em.plan.message}</p>
          <p class="small muted">2 Minuten locker aufwärmen, dann starten. Display bleibt an.</p>
          <button
            class="primary big"
            onClick={() => {
              unlockAudio();
              void commit(A.startEmom(w, actionCtx()), 'Los.');
            }}
          >
            EMOM starten
          </button>
        </div>
        {menu && <ActionSheet w={w} onClose={() => setMenu(false)} onReplace={() => undefined} />}
      </main>
    );
  }

  const logRound = (reps: number) => {
    unlockAudio();
    const workSec = nx && nx.interval === curInterval ? Math.round((interval - remInMinute) / 1000) : null;
    const ev = A.logEmomRound(w, { reps, workSec, flags: breath ? ['breathing_limited'] : [], source: 'manual' }, actionCtx());
    setBreath(false);
    const msg = ev[0]?.type === 'EMOM_ROUND_LOGGED' ? ev[0].message : '';
    void commit(ev, msg);
  };

  return (
    <main>
      <Header w={w} onMenu={() => setMenu(true)} />
      <div class="card timer">
        <div class="label">{timeOver || em.finished ? 'EMOM beendet' : `Intervall ${curInterval + 1}/${totalIntervals}`}</div>
        {!timeOver && !em.finished && (
          <>
            <div class="huge">{fmtClock(remInMinute)}</div>
            <p style="font-size:20px;margin-top:8px">
              <b>{curSlot?.rest ? 'Pause' : curSlot ? label(getExercise(curSlot.exerciseId)) : ''}</b>
              {curSlot && !curSlot.rest ? ` · ${em.slotTargets[curInterval % em.plan.slots.length]} Wdh.` : ''}
            </p>
          </>
        )}
        <div class="row" style="justify-content:center;gap:24px;margin-top:8px">
          <div>
            <div class="label">Total</div>
            <div class="big-num">{sum.totalReps}</div>
          </div>
          <div>
            <div class="label">Runden</div>
            <div class="big-num">{em.results.length}</div>
          </div>
        </div>
      </div>
      {w.lastMessage && <div class="coach">{w.lastMessage}</div>}
      {nx && !em.finished ? (
        <div class="card">
          <div class="label">
            {nx.interval < curInterval ? 'Nachtragen: ' : ''}Intervall {nx.interval + 1} – {slot ? label(getExercise(slot.exerciseId)) : ''} (Ziel {target})
          </div>
          <div class="seg" style="margin-top:8px">
            {Array.from({ length: 6 }, (_, i) => target - 3 + i)
              .filter((x) => x >= 0)
              .map((v) => (
                <button key={v} class={`chip ${v === target ? 'on' : ''}`} onClick={() => logRound(v)}>
                  {v}
                </button>
              ))}
          </div>
          <div class="row" style="margin-top:8px">
            <button class={breath ? 'primary' : ''} onClick={() => setBreath(!breath)}>
              Atmung limitiert
            </button>
          </div>
        </div>
      ) : (
        <button class="primary big" onClick={() => commit(A.finish(w, actionCtx()), `EMOM abgeschlossen: ${sum.totalReps} Wiederholungen.`)}>
          Training abschliessen
        </button>
      )}
      <VoiceInput />
      {menu && <ActionSheet w={w} onClose={() => setMenu(false)} onReplace={() => announce('Im EMOM nicht verfügbar.')} />}
    </main>
  );
}
