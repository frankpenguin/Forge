/**
 * Deutsche Zahlwörter → Zahlen. Deckt 0–299, "einhalb", "komma fünf", Ziffern mit Komma/Punkt ab.
 * Beispiele: "fünfundsiebzig" → 75, "zweieinhalb" → 2.5, "zweiundzwanzigeinhalb" → 22.5,
 * "hundertfünf" → 105, "siebenundsiebzig komma fünf" → 77.5, "77,5" → 77.5
 */

const UNITS: Record<string, number> = {
  null: 0,
  ein: 1,
  eins: 1,
  eine: 1,
  einer: 1,
  einen: 1,
  einem: 1,
  zwei: 2,
  zwo: 2,
  drei: 3,
  vier: 4,
  fuenf: 5,
  fünf: 5,
  sechs: 6,
  sieben: 7,
  acht: 8,
  neun: 9,
};
const TEENS: Record<string, number> = {
  zehn: 10,
  elf: 11,
  zwoelf: 12,
  zwölf: 12,
  dreizehn: 13,
  vierzehn: 14,
  fuenfzehn: 15,
  fünfzehn: 15,
  sechzehn: 16,
  siebzehn: 17,
  achtzehn: 18,
  neunzehn: 19,
};
const TENS: Record<string, number> = {
  zwanzig: 20,
  dreissig: 30,
  dreißig: 30,
  vierzig: 40,
  fuenfzig: 50,
  fünfzig: 50,
  sechzig: 60,
  siebzig: 70,
  achtzig: 80,
  neunzig: 90,
};
/** Mundart-/Diktatvarianten, die gelegentlich vorkommen */
const DIALECT: Record<string, number> = {
  zwänzg: 20,
  zwänzig: 20,
  drü: 3,
  füf: 5,
  sächs: 6,
  sibe: 7,
  nüün: 9,
  nün: 9,
  zäh: 10,
  zwölfi: 12,
  anderthalb: 1.5,
  eineinhalb: 1.5,
  halb: 0.5,
};

function below100(w: string): number | null {
  if (w in UNITS) return UNITS[w]!;
  if (w in TEENS) return TEENS[w]!;
  if (w in TENS) return TENS[w]!;
  if (w in DIALECT) return DIALECT[w]!;
  const i = w.indexOf('und');
  if (i > 0) {
    const u = w.slice(0, i);
    const t = w.slice(i + 3);
    if (u in UNITS && t in TENS) return UNITS[u]! + TENS[t]!;
  }
  return null;
}

/** Einzelnes Wort als Zahl; null wenn kein Zahlwort. */
export function wordToNumber(raw: string): number | null {
  let w = raw.toLowerCase().replace(/ß/g, 'ss');
  if (/^\d+([.,]\d+)?$/.test(w)) return Number(w.replace(',', '.'));
  if (w in DIALECT) return DIALECT[w]!;
  let half = 0;
  if (w.endsWith('einhalb') && w.length > 7) {
    half = 0.5;
    w = w.slice(0, -7);
  }
  let hundreds = 0;
  const hm = /^(ein|zwei)?hundert(und)?/.exec(w);
  if (hm) {
    hundreds = hm[1] === 'zwei' ? 200 : 100;
    w = w.slice(hm[0].length);
    if (w === '') return hundreds + half;
  }
  const v = below100(w);
  if (v == null) return null;
  return hundreds + v + half;
}

/**
 * Ersetzt Zahlwörter im Text durch Ziffern und fasst "X komma Y" zusammen.
 * Erwartet bereits normalisierten Text (klein, ohne Satzzeichen ausser Dezimal-Komma).
 */
export function replaceNumberWords(text: string): string {
  const tokens = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    // "ein" / "eine" nur als Zahl, wenn kein Artikel-Kontext ("eine wäre noch gegangen" bleibt Zahl)
    const n = wordToNumber(t);
    if (n != null && !(t === 'ein' && /^(bisschen|wenig|paar)$/.test(tokens[i + 1] ?? ''))) {
      // "komma fünf"
      if ((tokens[i + 1] === 'komma' || tokens[i + 1] === 'punkt') && tokens[i + 2]) {
        const d = wordToNumber(tokens[i + 2]!);
        if (d != null && d < 10 && Number.isInteger(n)) {
          out.push(String(n + d / 10));
          i += 2;
          continue;
        }
      }
      // "zwei einhalb" (getrennt geschrieben)
      if (tokens[i + 1] === 'einhalb') {
        out.push(String(n + 0.5));
        i += 1;
        continue;
      }
      out.push(String(n));
      continue;
    }
    out.push(t);
  }
  return out.join(' ');
}
