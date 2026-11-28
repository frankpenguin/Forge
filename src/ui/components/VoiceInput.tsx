import { useRef, useState } from 'preact/hooks';
import { parse } from '../../voice/parser';
import { applyCommand, voiceContextFor } from '../../workout/voiceBridge';
import { actionCtx, commit, getState, setState, announce } from '../store';

type SR = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
const SRCtor = (): (new () => SR) | null => (globalThis as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (globalThis as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition ?? null;

/**
 * Spracheingabe: primär über das iOS-Tastatur-Diktat (Mikrofon-Taste der Tastatur, offline für Deutsch),
 * optional über die Web Speech API, falls das Gerät sie in der installierten App anbietet.
 * Der Text wird lokal geparst; unsichere Eingaben werden zuerst bestätigt.
 */
export function VoiceInput({ onReplace }: { onReplace?: () => void }) {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const recRef = useRef<SR | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const Ctor = SRCtor();

  async function submit(raw: string) {
    const st = getState();
    if (!st.workout || !raw.trim()) return;
    const ctx = voiceContextFor(st.workout, st.pendingVoice != null, st.history.bodyweightKg);
    const r = parse(raw, ctx);
    const res = applyCommand(st.workout, r, actionCtx(), st.pendingVoice);
    setState({ pendingVoice: res.pending, pendingQuestion: res.pending ? res.speak : null });
    setText('');
    if (res.showReplace) onReplace?.();
    if (res.events.length) await commit(res.events, res.speak);
    else announce(res.speak);
  }

  function listen() {
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = 'de-CH';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.continuous = false;
      rec.onresult = (e) => {
        const t = e.results[0]?.[0]?.transcript ?? '';
        setText(t);
        void submit(t);
      };
      rec.onerror = (e) => {
        setListening(false);
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') announce('Spracherkennung nicht erlaubt. Bitte Tastatur-Diktat verwenden.');
        else if (e.error === 'network') announce('Spracherkennung braucht hier Internet. Tastatur-Diktat funktioniert offline.');
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      inputRef.current?.focus();
    }
  }

  const pending = getState().pendingVoice;
  const question = getState().pendingQuestion;
  return (
    <>
    {pending && question && (
      <div class="banner" role="alertdialog" aria-live="assertive">
        <p style="font-size:18px;margin:0 0 8px">{question}</p>
        <div class="grid2">
          <button class="big" onClick={() => void submit('nein')}>
            Nein
          </button>
          <button class="primary big" onClick={() => void submit('ja')}>
            Ja, erfassen
          </button>
        </div>
      </div>
    )}
    <form
      class="voice"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(text);
      }}
    >
      <input
        ref={inputRef}
        enterKeyHint="send"
        autoComplete="off"
        autoCorrect="off"
        spellcheck={false}
        lang="de-CH"
        placeholder={pending ? 'Ja / Nein' : 'Sprechen oder tippen: «acht mit zwanzig»'}
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
        aria-label="Satz per Sprache oder Text erfassen"
      />
      {Ctor && (
        <button type="button" class={listening ? 'primary' : ''} onClick={() => (listening ? recRef.current?.stop() : listen())} aria-label="Spracherkennung">
          {listening ? '■' : '🎙'}
        </button>
      )}
      <button type="submit" class="primary" aria-label="Senden">
        ↵
      </button>
    </form>
    </>
  );
}
