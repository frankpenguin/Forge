import { useEffect, useRef, useState } from 'preact/hooks';

/** Aktuelle Zeit, aktualisiert alle `ms` und sofort bei Rückkehr in die App (Timer aus Zeitstempeln). */
export function useNow(ms = 250, active = true): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), ms);
    const vis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('focus', vis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('focus', vis);
    };
  }, [ms, active]);
  return now;
}

/** Löst einen Callback beim Unterschreiten von Schwellen aus (nur im Vordergrund, einmal pro Schwelle). */
export function useThresholds(remainingMs: number | null, key: string, thresholds: number[], cb: (t: number) => void): void {
  const fired = useRef<{ key: string; set: Set<number> }>({ key: '', set: new Set() });
  useEffect(() => {
    if (fired.current.key !== key) fired.current = { key, set: new Set() };
    if (remainingMs == null) return;
    for (const t of thresholds) {
      if (remainingMs <= t && !fired.current.set.has(t)) {
        fired.current.set.add(t);
        // Schwellen, die während Hintergrund verpasst wurden, nicht nachholen (ausser 0)
        if (remainingMs > t - 1500 || t === 0) cb(t);
      }
    }
  }, [remainingMs, key]);
}
