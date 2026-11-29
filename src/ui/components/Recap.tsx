import { getExercise } from '../../engine/library';
import { label } from '../../engine/planner';
import { formatLoad } from '../../engine/units';
import { sessionRecap } from '../../engine/recap';
import { activeEquipment, useStore } from '../store';
import { reasonText } from '../format';

/** Coach-Recap: was bedeutet diese Einheit für das nächste Mal? (regelbasiert, offline) */
export function Recap({ sessionId }: { sessionId: string }) {
  const s = useStore();
  const r = sessionRecap(s.history, sessionId, activeEquipment(), Date.now(), s.profile?.structure ?? 'ppl');
  if (r.items.length === 0) return null;
  return (
    <div class="card">
      <h3>Coach-Recap: nächstes Mal</h3>
      <ul class="list">
        {r.items.map((it) => {
          const ex = getExercise(it.exerciseId);
          const t = it.next;
          const l = ex.loadType === 'bodyweight' || t.load == null ? '' : `${formatLoad(ex.loadType, t.load)} × `;
          return (
            <li key={it.trackKey}>
              <b>{label(ex)}</b>
              <div class="small">
                Heute: {it.done} → <b>nächstes Mal: {l}{t.targets.join('/')}</b>
              </div>
              <div class="small muted">
                {t.message} {t.reasonCodes.length ? `(${t.reasonCodes.map(reasonText).join(' · ')})` : ''}
              </div>
            </li>
          );
        })}
      </ul>
      {r.nextTemplateName && (
        <p class="small">
          Nächste Einheit im Zyklus: <b>{r.nextTemplateName}</b>
        </p>
      )}
    </div>
  );
}
