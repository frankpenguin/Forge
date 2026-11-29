import { useState } from 'preact/hooks';
import type { EquipmentId, EquipmentProfile } from '../../engine/types';
import { exportBackup, exportCsv, importBackup } from '../../data/backup';
import * as repo from '../../data/repo';
import { db } from '../../data/db';
import { activeEquipment, dismissFinding, reloadData, setSounds, setState, setVoiceOutput, toast, useStore, getState } from '../store';
import { fmtDate, reasonText } from '../format';
import { wakeLockSupported } from '../audio';

async function shareOrDownload(name: string, content: string, type: string): Promise<void> {
  const blob = new Blob([content], { type });
  const file = new File([blob], name, { type });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const VAC_ITEMS: [EquipmentId, string][] = [
  ['pullup_bar', 'Klimmzugstange'],
  ['rings', 'Turnringe'],
  ['bands', 'Widerstandsbänder'],
  ['jump_rope', 'Springseil'],
  ['pushup_handles', 'Liegestützgriffe'],
  ['low_bar', 'Tiefe Stange / Tisch'],
  ['dip_station', 'Barren / Dipstation'],
  ['dumbbells', 'Kurzhanteln (Hotelgym)'],
  ['bench', 'Bank'],
];

export function Coach() {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const [bw, setBw] = useState('');
  const today = new Date().toISOString().slice(0, 10);
  const findings = s.findings.filter((f) => !s.dismissedFindings.includes(`${f.title}|${today.slice(0, 7)}`));
  const eq = activeEquipment();
  const vac = s.equipment.find((e) => e.id === 'vacation');

  async function doExport() {
    setBusy(true);
    try {
      const b = await exportBackup();
      const name = `forge-backup-${today}.json`;
      await shareOrDownload(name, JSON.stringify(b), 'application/json');
      await repo.setMeta('lastBackupAt', Date.now());
      setState({ lastBackupAt: Date.now() });
      toast(`Sicherung erstellt: ${b.counts.sets} Sätze, ${b.counts.sessions} Einheiten.`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast(`Export fehlgeschlagen: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function doImport(file: File, mode: 'merge' | 'replace') {
    if (mode === 'replace' && !confirm('Alle Daten auf diesem Gerät durch die Sicherung ersetzen?')) return;
    setBusy(true);
    try {
      const r = await importBackup(await file.text(), mode);
      if (!r.ok) toast(r.error ?? 'Import fehlgeschlagen.', 6000);
      else {
        await reloadData();
        toast(`Import: ${r.added} neu, ${r.skipped} unverändert${r.conflicts ? `, ${r.conflicts} Konflikte (Gerätedaten behalten)` : ''}.`, 6000);
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveVacation(items: EquipmentId[]) {
    const v: EquipmentProfile = { id: 'vacation', name: 'Urlaub', items, barbellKg: null, plates: [], dumbbellsKg: items.includes('dumbbells') ? (vac?.dumbbellsKg.length ? vac.dumbbellsKg : [5, 7.5, 10, 12.5, 15, 17.5, 20]) : [], kettlebellsKg: [], confirmed: true };
    await repo.saveEquipment(v);
    await reloadData();
  }

  async function switchEquipment(id: string) {
    const p = getState().profile;
    if (!p) return;
    await repo.saveProfile({ ...p, activeEquipmentProfileId: id });
    await reloadData();
    toast(id === 'vacation' ? 'Urlaubs-Equipment aktiv. Modus «Urlaub» wählen.' : 'Home-Gym-Equipment aktiv.');
  }

  return (
    <main>
      <h1>Coach</h1>

      <h2>Hinweise</h2>
      {findings.length === 0 && <p class="muted">Keine offenen Hinweise. Der Plan läuft wie vorgesehen.</p>}
      {findings.map((f) => (
        <div class="card" key={f.title + f.trackKey}>
          <b>{f.title}</b>
          <p>{f.message}</p>
          <p class="small muted">{f.reasonCodes.map(reasonText).join(' · ')}</p>
          <div class="row">
            {f.reasonCodes.includes('STRAT_SWITCH_FULLBODY') && s.profile && (
              <button
                class="primary"
                onClick={async () => {
                  await repo.saveProfile({ ...s.profile!, structure: 'fullbody' });
                  await reloadData();
                  toast('Ganzkörper-Zyklus aktiv. Zurück jederzeit hier möglich.');
                }}
              >
                Auf Ganzkörper umstellen
              </button>
            )}
            <button onClick={() => dismissFinding(`${f.title}|${today.slice(0, 7)}`)}>Ausblenden</button>
          </div>
        </div>
      ))}
      {s.profile?.structure === 'fullbody' && (
        <button
          onClick={async () => {
            await repo.saveProfile({ ...s.profile!, structure: 'ppl' });
            await reloadData();
          }}
        >
          Zurück zum 6er-Zyklus (Push/Pull/Legs)
        </button>
      )}

      <h2>Equipment</h2>
      <div class="card">
        <p>
          Aktiv: <b>{eq?.name}</b>
        </p>
        <div class="row wrap">
          {s.equipment.map((e) => (
            <button key={e.id} class={e.id === eq?.id ? 'primary' : ''} onClick={() => switchEquipment(e.id)}>
              {e.name}
            </button>
          ))}
        </div>
        <h3>Urlaubs-Equipment</h3>
        {VAC_ITEMS.map(([id, name]) => (
          <label class="check" key={id}>
            <input
              type="checkbox"
              checked={!!vac?.items.includes(id)}
              onChange={() => {
                const cur = new Set(vac?.items ?? []);
                if (cur.has(id)) cur.delete(id);
                else cur.add(id);
                void saveVacation([...cur]);
              }}
            />{' '}
            {name}
          </label>
        ))}
        <p class="small muted">Nur bestätigtes Equipment wird eingeplant. Fehlt etwas, wählt FORGE Ersatzübungen mit eigener Progression.</p>
      </div>

      <h2>Körpergewicht</h2>
      <div class="card row">
        <input inputMode="decimal" placeholder={s.history.bodyweightKg ? `${s.history.bodyweightKg} kg` : 'kg'} value={bw} onInput={(e) => setBw(e.currentTarget.value)} />
        <button
          class="primary"
          onClick={async () => {
            const v = Number(bw.replace(',', '.'));
            if (!(v >= 35 && v <= 250)) return toast('Bitte 35–250 kg.');
            await repo.addBodyweight(v, Date.now());
            setBw('');
            await reloadData();
            toast('Körpergewicht gespeichert.');
          }}
        >
          Speichern
        </button>
      </div>

      <h2>Daten & Sicherung</h2>
      <div class="card stack">
        <p class="small">
          Letzte Sicherung: <b>{s.lastBackupAt ? fmtDate(s.lastBackupAt) : 'noch nie'}</b> · Speicher dauerhaft: <b>{s.persisted == null ? 'unbekannt' : s.persisted ? 'ja' : 'nein'}</b>
        </p>
        <p class="small muted">Daten liegen nur auf diesem iPhone. Wird die App vom Homescreen gelöscht, sind sie weg. Regelmässig sichern (z. B. in «Dateien» oder iCloud Drive).</p>
        <button class="primary" disabled={busy} onClick={doExport}>
          Sicherung exportieren (JSON)
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            try {
              await shareOrDownload(`forge-saetze-${today}.csv`, await exportCsv(), 'text/csv');
            } catch {
              /* abgebrochen */
            }
          }}
        >
          Sätze als CSV exportieren
        </button>
        <label class="btn" style="display:block;text-align:center">
          Sicherung importieren (zusammenführen)
          <input type="file" accept="application/json,.json" style="display:none" onChange={(e) => e.currentTarget.files?.[0] && doImport(e.currentTarget.files[0], 'merge')} />
        </label>
        <label class="btn" style="display:block;text-align:center">
          Sicherung wiederherstellen (ersetzen)
          <input type="file" accept="application/json,.json" style="display:none" onChange={(e) => e.currentTarget.files?.[0] && doImport(e.currentTarget.files[0], 'replace')} />
        </label>
      </div>

      <h2>Einstellungen</h2>
      <div class="card">
        <label class="check">
          <input type="checkbox" checked={s.soundsOn} onChange={() => setSounds(!s.soundsOn)} /> Signaltöne (Pausenende, EMOM)
        </label>
        <p class="small muted">Töne mischen sich mit deiner Musik, statt sie zu stoppen.</p>
        <label class="check">
          <input type="checkbox" checked={s.voiceOutput} onChange={() => setVoiceOutput(!s.voiceOutput)} /> Gesprochene Coaching-Hinweise
        </label>
        <p class="small muted">Standardmässig aus: iOS senkt oder pausiert Musik, solange gesprochen wird (Safari-Einschränkung). Mit einer nativen App lässt sich das lösen.</p>
        <p class="small muted">
          Display bleibt während des Trainings an: {wakeLockSupported() ? 'unterstützt' : 'nicht unterstützt (iOS ≥ 18.4 nötig)'}. Töne und Sprache funktionieren nur bei offener App; bei gesperrtem Display gibt es keine Signale.
        </p>
      </div>

      <h2>Letzte Entscheidungen</h2>
      <div class="card">
        <DecisionLog />
      </div>

      <details class="card">
        <summary class="danger">Alle Daten löschen</summary>
        <p class="small">Löscht Profil, Historie und Einstellungen unwiderruflich von diesem Gerät.</p>
        <button
          class="danger"
          onClick={async () => {
            if (!confirm('Wirklich alle Daten löschen? Vorher eine Sicherung exportieren.')) return;
            if (!confirm('Letzte Bestätigung: unwiderruflich löschen?')) return;
            await repo.wipeAll();
            location.reload();
          }}
        >
          Endgültig löschen
        </button>
      </details>
      <p class="small muted">FORGE · Daten lokal · Engine {(globalThis as { __ENGINE__?: string }).__ENGINE__ ?? ''}</p>
    </main>
  );
}

function DecisionLog() {
  const [items, setItems] = useState<{ id: string; message: string; codes: string[]; at: number }[] | null>(null);
  if (items == null) {
    void db()
      .decisions.orderBy('timestamp')
      .reverse()
      .limit(15)
      .toArray()
      .then((d) => setItems(d.map((x) => ({ id: x.id, message: x.message, codes: x.reasonCodes.map(reasonText), at: x.timestamp }))));
    return <p class="muted small">Lade …</p>;
  }
  return (
    <ul class="list small">
      {items.map((d) => (
        <li key={d.id}>
          {d.message}
          <div class="muted">
            {fmtDate(d.at)} · {d.codes.join(' · ')}
          </div>
        </li>
      ))}
    </ul>
  );
}
