/**
 * Töne, Sprachausgabe, Display-Wachhalten. Alles lokal, ohne Netzwerk.
 * iOS: Audio und Sprache funktionieren nur im Vordergrund und erst nach einer Nutzergeste.
 */
let ctx: AudioContext | null = null;

/** Muss in einem Tipp-Handler aufgerufen werden (iOS-Audiofreigabe). */
export function unlockAudio(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    // stummer Puffer schaltet Audio auf iOS frei
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
    if ('speechSynthesis' in window && !spokeOnce) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
      spokeOnce = true;
    }
  } catch {
    /* ohne Ton weiter */
  }
}
let spokeOnce = false;

export function beep(freq = 880, ms = 140, volume = 0.25): void {
  if (!ctx || ctx.state !== 'running') return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = freq;
  o.type = 'sine';
  g.gain.setValueAtTime(volume, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + ms / 1000);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + ms / 1000 + 0.02);
}

let voice: SpeechSynthesisVoice | null = null;
function pickVoice(): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null;
  const vs = speechSynthesis.getVoices();
  return vs.find((v) => v.lang === 'de-CH' && v.localService) ?? vs.find((v) => v.lang.startsWith('de') && v.localService) ?? vs.find((v) => v.lang.startsWith('de')) ?? null;
}

export function speak(text: string): void {
  if (!('speechSynthesis' in window) || !text) return;
  try {
    if (!voice) voice = pickVoice();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/kg\b/g, 'Kilo').replace(/\+(\d)/g, 'plus $1'));
    u.lang = voice?.lang ?? 'de-DE';
    if (voice) u.voice = voice;
    u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch {
    /* Sprache optional */
  }
}

let lock: WakeLockSentinel | null = null;
export async function keepAwake(on: boolean): Promise<void> {
  try {
    if (on && 'wakeLock' in navigator && !lock) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => (lock = null));
    } else if (!on && lock) {
      await lock.release();
      lock = null;
    }
  } catch {
    /* nicht unterstützt oder abgelehnt */
  }
}
export const wakeLockSupported = (): boolean => 'wakeLock' in navigator;
