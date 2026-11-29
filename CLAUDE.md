# FORGE – Arbeitsregeln für Claude Code (und Menschen)

Persönlicher, offline-first Trainingscoach (PWA, iPhone). Vor jeder Änderung lesen: `README.md`, `docs/PRD.md` (Spezifikation, Entscheidungstabellen), `docs/Feedback.md` (offene Punkte aus dem Praxistest).

## Zusammenarbeit
- **Nie direkt auf `main` pushen.** Pro Thema ein Branch (`feat/…`, `fix/…`), dann Pull Request. `main` wird automatisch getestet und veröffentlicht.
- Ein Thema = ein PR, klein halten. Bezug auf Feedback-Nummer (z. B. «F3») oder Issue im Titel.
- Vor dem PR: `npm test` (alle grün) und `npm run e2e` (alle ✓). Ergebnis im PR nennen.
- PRs der anderen Instanz reviewen: auf Regeln unten prüfen, nicht nur auf Stil.
- Zuständigkeiten absprechen, bevor zwei Instanzen dieselben Dateien ändern (siehe «Bereiche»).

## Bereiche (Dateien)
| Bereich | Dateien | Hinweis |
|---|---|---|
| Training Engine | `src/engine/*` | reine Funktionen, keine Browser-APIs, Zeit nur als Parameter; jede Entscheidung mit `ReasonCode` |
| Sprache | `src/voice/*` | lokal, deterministisch; bei Unsicherheit Rückfrage statt Speichern |
| Ablauf/Daten | `src/workout/*`, `src/data/*` | Event Sourcing; Datenbank ist Wahrheitsquelle; nie bestätigte Sätze verlieren oder doppeln |
| Oberfläche | `src/ui/*` | Preact; grosse Tippflächen; keine Logik, die in die Engine gehört |

## Unverhandelbare Regeln
1. Offline-first: kein Netzwerkzugriff in Engine, Daten, Training.
2. Keine erfundenen Daten: fehlender RIR bleibt `null`, abgeleitete Werte als `inferred` markieren.
3. Sicherheit: Schmerz stoppt die Übung, danach keine Steigerung; max. eine Steigerung pro Übung und Einheit.
4. Regeländerung in der Engine → Test in `tests/engine.cases.test.ts`, Simulation muss grün bleiben, `ENGINE_VERSION` erhöhen, PRD §8 nachführen.
5. Jeder behobene Fehler bekommt einen Regressionstest.
6. Deutsch, Schweizer Rechtschreibung (ss statt ß), knappe Coach-Texte ohne Floskeln.
7. Keine Trainingsdaten, Schlüssel oder Tokens ins Repo.

## Befehle
```
npm install
npm run dev     # lokal entwickeln
npm test        # Unit, Simulation, Sprache, Daten
npm run e2e     # Build + Browser-Test inkl. Flugmodus
npm run build   # dist/
```
