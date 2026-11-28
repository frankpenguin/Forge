/**
 * Verbindet Sprachbefehle mit Workout-Aktionen und erzeugt die gesprochene Antwort.
 * Unsichere Eingaben werden nicht gespeichert, sondern als `pending` zur Bestätigung zurückgegeben.
 */
import type { Command, ParseResult, VoiceContext } from '../voice/parser';
import { getExercise } from '../engine/library';
import * as A from './actions';
import { workSetsOf, type WorkoutEvent, type WorkoutState } from './machine';

export interface BridgeResult {
  events: WorkoutEvent[];
  speak: string;
  /** Wartet auf Bestätigung (ja/nein) */
  pending: Command | null;
  /** UI soll Ersatzübungen anbieten */
  showReplace?: boolean;
  finished?: boolean;
}

export function voiceContextFor(s: WorkoutState | null, pending: boolean, bodyweightKg: number | null): VoiceContext {
  if (!s) return { phase: 'idle', loadType: null, measure: null, plannedLoad: null, targetReps: null, bodyweightKg };
  if (pending) return { ...voiceContextFor(s, false, bodyweightKg), phase: 'await_confirm' };
  if (s.emom && !s.emom.finished) {
    const nx = A.nextEmomInterval(s);
    const slot = nx ? s.emom.plan.slots[nx.slotIndex] : undefined;
    const ex = slot ? getExercise(slot.exerciseId) : null;
    return { phase: 'emom', loadType: ex?.loadType ?? null, measure: ex?.measure ?? null, plannedLoad: slot?.load ?? null, targetReps: nx ? (s.emom.slotTargets[nx.slotIndex] ?? null) : null, bodyweightKg };
  }
  const ex = s.exercises[s.current];
  if (!ex) return { phase: 'idle', loadType: null, measure: null, plannedLoad: null, targetReps: null, bodyweightKg };
  const e = getExercise(ex.plan.exerciseId);
  const done = workSetsOf(s, s.current).length;
  return { phase: s.awaitRirFor ? 'await_rir' : s.rest ? 'rest' : 'set', loadType: e.loadType, measure: e.measure, plannedLoad: ex.load, targetReps: ex.targets[done] ?? ex.plan.repMin, bodyweightKg };
}

export function applyCommand(s: WorkoutState, r: ParseResult, c: A.ActionCtx, pending: Command | null): BridgeResult {
  let cmd = r.command;
  if (cmd.kind === 'confirm') {
    if (!pending) return { events: [], speak: '', pending: null };
    cmd = pending;
  } else if (cmd.kind === 'deny') {
    return { events: [], speak: 'Verworfen. Bitte nochmals sagen oder antippen.', pending: null };
  } else if (r.needsConfirmation) {
    // Ohne Wiederholungen gibt es nichts zu bestätigen: nachfragen, aber nicht "Ja" anbieten
    if (cmd.kind === 'log_set' && cmd.reps == null && cmd.seconds == null) return { events: [], speak: r.question ?? 'Wie viele Wiederholungen?', pending: null };
    return { events: [], speak: r.question ?? 'Richtig?', pending: cmd };
  }
  return execute(s, cmd, c);
}

function execute(s: WorkoutState, cmd: Command, c: A.ActionCtx): BridgeResult {
  const none = (speak: string): BridgeResult => ({ events: [], speak, pending: null });
  switch (cmd.kind) {
    case 'log_set': {
      if (s.emom && !s.emom.finished) {
        const ev = A.logEmomRound(s, { reps: cmd.reps ?? 0, source: 'voice' }, c);
        const msg = ev.find((e) => e.type === 'EMOM_ROUND_LOGGED');
        return { events: ev, speak: msg && msg.type === 'EMOM_ROUND_LOGGED' ? msg.message : '', pending: null };
      }
      const flags = cmd.technique ? (['technique'] as const) : [];
      const ev = A.logSet(s, { reps: cmd.reps, seconds: cmd.seconds, load: cmd.loadExplicit ? cmd.load : undefined, rir: cmd.rir, flags: [...flags], source: 'voice', quality: cmd.loadExplicit ? 'measured' : 'inferred' }, c);
      if (!ev.length) return none('Gerade keine Übung aktiv.');
      let speak = ev[0]!.type === 'SET_LOGGED' ? (ev[0]!.decision?.message ?? '') : '';
      if (cmd.drop) {
        // Dropsatz nach dem Hauptsatz einfügen (Zustand inkl. Hauptsatz simulieren)
        const parentId = ev[0]!.type === 'SET_LOGGED' ? ev[0]!.set.id : null;
        const fake = { ...s, sets: [...s.sets, ...(ev[0]!.type === 'SET_LOGGED' ? [ev[0]!.set] : [])] };
        const d = A.logDrop(fake, { reps: cmd.drop.reps, load: cmd.drop.load, source: 'voice' }, { ...c, now: c.now + 1 });
        if (d[0] && d[0].type === 'SET_LOGGED' && parentId) d[0].set.parentSetId = parentId;
        ev.splice(1, 0, ...d);
        speak = `Dropsatz ${cmd.drop.reps} ${cmd.drop.load === 0 ? 'ohne Zusatzgewicht' : `mit ${cmd.drop.load} Kilo`} verknüpft. ${speak}`;
      }
      return { events: ev, speak, pending: null };
    }
    case 'log_drop': {
      const ev = A.logDrop(s, { reps: cmd.reps, load: cmd.load, source: 'voice' }, c);
      return ev.length ? { events: ev, speak: `Dropsatz ${cmd.reps} ${cmd.load === 0 ? 'ohne Zusatzgewicht' : `mit ${cmd.load} Kilo`} erfasst.`, pending: null } : none('Kein Satz zum Verknüpfen.');
    }
    case 'rir': {
      const ev = A.addRir(s, cmd.rir, c);
      return { events: ev, speak: ev.length ? `Reserve ${cmd.rir} notiert.` : '', pending: null };
    }
    case 'keep_weight':
      return none('Gewicht bleibt.');
    case 'adjust_weight': {
      const ev = A.changeLoad(s, { delta: cmd.delta }, c);
      const nl = ev[0] && ev[0].type === 'LOAD_CHANGED' ? ev[0].load : null;
      return { events: ev, speak: nl != null ? `Neues Gewicht ${String(nl).replace('.', ',')} Kilo.` : '', pending: null };
    }
    case 'set_weight': {
      const ev = A.changeLoad(s, { absolute: cmd.load }, c);
      return { events: ev, speak: `Neues Gewicht ${String(cmd.load).replace('.', ',')} Kilo.`, pending: null };
    }
    case 'time_left': {
      const ev = A.timeLeft(s, cmd.minutes, c);
      return { events: ev, speak: ev[0] && ev[0].type === 'PLAN_REPLANNED' ? ev[0].message : '', pending: null };
    }
    case 'next_exercise': {
      const ev = A.skipExercise(s, c);
      return { events: ev, speak: 'Nächste Übung.', pending: null };
    }
    case 'skip_exercise':
      return { events: A.skipExercise(s, c), speak: 'Übung übersprungen.', pending: null };
    case 'replace_exercise':
      return { events: [], speak: 'Ersatz wählen.', pending: null, showReplace: true };
    case 'end_workout': {
      const ev = A.finish(s, c);
      return { events: ev, speak: 'Training beendet. Alle Sätze sind gespeichert.', pending: null, finished: true };
    }
    case 'pause_workout':
      return { events: A.pause(s, c), speak: 'Training pausiert.', pending: null };
    case 'resume_workout':
      return { events: A.resume(s, c), speak: 'Weiter geht es.', pending: null };
    case 'undo':
      return { events: A.undoLast(s, c), speak: 'Letzter Eintrag gelöscht.', pending: null };
    case 'correct': {
      const ev = A.correctLast(s, { reps: cmd.reps, load: cmd.load }, c);
      return { events: ev, speak: ev.length ? `Korrigiert auf ${cmd.reps}${cmd.load != null ? ` mit ${cmd.load} Kilo` : ''}.` : '', pending: null };
    }
    case 'pain': {
      // Schmerz: aktuelle Übung stoppen; falls ein Satz gerade erfasst wurde, markieren
      const last = A.lastSet(s);
      const ev: WorkoutEvent[] = [];
      if (last && last.exerciseIndex === s.current && c.now - last.timestamp < 5 * 60_000) ev.push({ id: c.uid(), sessionId: s.sessionId, at: c.now, type: 'SET_CORRECTED', setId: last.id, patch: { flags: [...new Set([...last.flags, 'pain' as const])] } });
      if (s.current >= 0) ev.push({ id: c.uid(), sessionId: s.sessionId, at: c.now, type: 'EXERCISE_STOPPED', exerciseIndex: s.current, reason: 'pain' });
      return { events: ev, speak: 'Übung gestoppt. Keine weitere Belastung für diese Stelle. Bei anhaltenden oder starken Schmerzen medizinisch abklären lassen.', pending: null };
    }
    case 'symptom': {
      const ev = A.finish(s, c);
      return { events: ev, speak: 'Training beenden und hinsetzen. Bei Schwindel, Brustschmerz oder Atemnot, die nicht rasch abklingen, medizinische Hilfe holen.', pending: null, finished: true };
    }
    case 'technique':
      return none('Technik notiert. Nächsten Satz leichter wählen, falls nötig.');
    case 'breathing':
      return none('Atmung notiert.');
    case 'rest_set':
      return { events: A.adjustRest(s, cmd.seconds, c), speak: `Pause ${Math.round(cmd.seconds / 60) >= 1 && cmd.seconds % 60 === 0 ? `${cmd.seconds / 60} Minuten` : `${cmd.seconds} Sekunden`}.`, pending: null };
    case 'rest_extend':
      return { events: s.rest ? A.adjustRest(s, s.rest.seconds + cmd.seconds, c) : A.startRest(s, cmd.seconds, c), speak: 'Pause verlängert.', pending: null };
    case 'rest_skip':
      return { events: A.endRest(s, c), speak: '', pending: null };
    case 'confirm':
    case 'deny':
    case 'unknown':
      return none('Nicht verstanden. Bitte wiederholen oder antippen.');
  }
}
