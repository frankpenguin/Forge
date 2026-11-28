# FORGE – Testprotokoll

Stand 28.11.2026 · Engine `engine-1.0.0` · alle Tests automatisiert und reproduzierbar.

```
npm install
npm test        # 131 Tests: Engine, Simulation, Sprache, Daten, Regressionen
npm run e2e     # Build + Browser-Test inkl. Flugmodus (22 Prüfungen)
```

## Ergebnis auf einen Blick

| Bereich | Ergebnis |
|---|---|
| Pflichtfälle A–O (Handoff §21, Phase 1) | **alle bestanden** |
| Unit- und Integrationstests | **131 / 131 bestanden** (inkl. 32 Regressionstests aus zwei unabhängigen Prüfungen) |
| Simulation 40 Verläufe × 12 Wochen | **0 Regelverletzungen**, 76 % der Arbeitssätze im Zielbereich |
| Sprachkorpus (155 Äusserungen) | **100 %** |
| Generierte Kontrollmenge (2'400 Varianten) | **≥ 99 %** |
| End-to-End im Browser | **22 / 22**, keine JavaScript-Fehler |
| Gerätetest iPhone (Phase 0) | **offen**, siehe `Geraetetest-Phase0.md` |

## Pflichtfälle

| Fall | Erwartung (Handoff) | Ergebnis der Engine | Test |
|---|---|---|---|
| A | 75 kg, 3/4/3/4: Gewicht stabil, realistisches Ziel | 75 kg, Ziel 4/4/4/4 (PROG_REPS_UP) | ✓ |
| B | 5/5/5/5 mit Reserve: +1 sinnvoller Schritt | 77,5 kg, Ziel 3/3/3/3; ohne 1,25er-Scheiben 80 kg; bei RIR 0 erst bestätigen | ✓ |
| C | Dips +20, 8/8/8/6: kein Gewichtsabbau | +20 kg, Ziel 8/8/8/8; mitten im Training: Pause +60 s statt Reduktion | ✓ |
| D | «Sechs mit zwanzig Kilo und acht ohne Gewicht» → 2 verknüpfte Einträge | Arbeitssatz +20 × 6, Dropsatz 0 × 8 mit Verweis | ✓ (Parser + Datenschicht) |
| E | Sehr guter Tag: kontrollierte Steigerung | 7 Wdh. @RIR 3 → einmalig +2,5 kg; zweites Mal gesperrt; zwischen Einheiten max. +10 % | ✓ |
| F | Schlechter Tag: Pause länger oder Gewicht runter | 75 × 2 im 1. Satz → 70 kg; Tagesform 2/5 → konservativ; zweimal unter Ziel → −5 % | ✓ |
| G | 45 → 10 min: sinnvoll priorisieren, keine hastigen schweren Sätze | 10 min vor Beginn → EMOM ohne Langhantel; mitten im Training → laufende Übung + Rest gekürzt; alle Templates passen in 45 min | ✓ |
| H | Abbruch nach Bank + Dips: vollständig gespeichert und berücksichtigt | Teiltraining, Kernbelastung erreicht, Zyklus geht zu Pull A; Abbruch vor Kernbelastung → Einheit bleibt fällig | ✓ |
| I | 3 Tage Pause: Zyklus konsistent | unverändert; ab 14 Tagen Wiedereinstieg −10 %; ermüdete Einheit verschoben, bleibt fällig | ✓ |
| J | EMOM 5×10 + 6×8 = 98 korrekt, kein Gleichsetzen mit 11 Arbeitssätzen | 98 erfasst, 4,4 Satzäquivalente, Abfall erkannt, nächstes Mal 11 × 9 = 99 gleichmässig | ✓ |
| K | Keine Langhantel: Alternative mit eigener Progression | Bankdrücken → Defizit-Liegestütze (Spur 8–15), nur bestätigtes Equipment, Variante/Wdh.-Progression | ✓ |
| L | «Acht mit zwanzig» kontextabhängig, bei Unsicherheit fragen | Dips: sofort; Bankdrücken (75 geplant): Rückfrage, nichts gespeichert | ✓ |
| M | App geschlossen / Internet weg: kein Verlust | Neustart: alle Sätze, Übung, Pausenende identisch; Duplikate abgewiesen; ohne Netz voll funktionsfähig | ✓ |
| N | Schulterschmerz bei Dips: keine Steigerung, Übung stoppen | Übung gestoppt, heute keine Steigerung, nächste Einheit PROG_PAIN_HOLD; Schwindel → Einheit beenden | ✓ |
| O | Stagnation: begründete Prüfung, kein Zufallswechsel | Plateau-Hinweis mit Prüfreihenfolge (Pausen → Frequenz → Rückgang → Wdh.-Block), nur Vorschlag | ✓ |

## Simulation

40 Szenarien aus allen Kombinationen von:
- Kraftzuwachs: −0,5 %, 0 %, 0,4 %, 0,8 %, 1,5 % pro Woche
- Tagesform-Streuung: 2 % oder 5 %
- Trainingshäufigkeit: ca. 5 oder 2,7 Einheiten pro Woche
- Beschwerden: keine oder 0,4 % pro Satz

Dazu kommen 6 % Abbrüche und RIR-Angaben in 50 % der Sätze. Die verfügbare Zeit wechselt zufällig (10–45 min).

Geprüfte Invarianten: I1–I11 (PRD §8.7). Vollständige Tabelle: `docs/generated/simulation.md`.

**Beobachtungen:**
- Bei 0,8–1,5 % Kraftzuwachs pro Woche steigt die Bankdrück-Arbeitslast in 12 Wochen um durchschnittlich 4,5 kg (2–4 Steigerungen).
- Ein verrauschtes Szenario mit Beschwerden endet nach einer frühen, korrekten Reduktion wieder auf dem Startgewicht. Das ist konservativ und korrekt.
- Bei 2–3 Einheiten pro Woche schlägt die Engine in allen betroffenen Szenarien den Ganzkörper-Zyklus vor.
- Bei Leistungsrückgang erscheinen Entlastungs-Hinweise; die Lasten sinken.

**In der Simulation gefundene und behobene Fehler:**
1. Gewichtssprung bei Kurzhanteln pro Hand statt auf die Gesamtlast bewertet.
2. Stagnation bei 5/5/5/4 durch strikte 4×5-Regel → Regel P3'.
3. Plateau-Hinweise für Zubehörübungen (Rauschen) → nur noch Haupt- und Sekundärübungen.
4. Dipgürtel-Kombinationen mit Kettlebell ergaben unpraktische Lasten (22,25 kg) → nur Scheibenraster.
5. Ungenutzte Restzeit bei kurzen Einheiten → Auffüllen mit reduzierten Sätzen.

## Datenschicht und App

Gefunden und behoben:
1. **Kritisch:** Zwei gleichzeitige Speichervorgänge mit veraltetem Zustand konnten einen gespeicherten Satz löschen. Jetzt wird der Zustand innerhalb der Transaktion aus der Datenbank rekonstruiert (Test «parallele Schreibvorgänge»).
2. Erstinstallation des Service Workers lud die Seite mitten im Onboarding neu.
3. Im Flugmodus wurden gecachte Module wegen `Vary`-Header nicht gefunden.
4. Rückfragen waren nach einer UI-Änderung nur hörbar → feste Ja/Nein-Karte.
5. Sprachparser: Dezimalkomma ging verloren («77,5»), «zwölf» wurde als «1 2» gelesen, «stimmt nicht» als Bestätigung, «Pause überspringen» als «Übung überspringen».

## Unabhängige Code-Prüfung

Eine zweite, unabhängige Prüfung hat den Code ohne Kenntnis meiner Annahmen gelesen und Fehler mit eigenen Tests reproduziert. Alle bestätigten Befunde sind behoben; jeder hat einen Regressionstest in `tests/review.test.ts`.

| # | Schwere | Befund | Behebung |
|---|---|---|---|
| 1 | kritisch | Doppeltipp speicherte denselben Satz zweimal (auch EMOM-Runden) | Satzplatz und EMOM-Intervall dürfen nur einmal belegt werden; UI verwirft Eingaben während des Speicherns; ±Gewicht als Delta |
| 2 | kritisch | Korrektur oder Rückgängig liess eine durch einen Tippfehler ausgelöste Steigerung bestehen | Übungszustand wird nach Korrektur, Löschen und RIR-Nachtrag aus den verbleibenden Sätzen neu berechnet |
| 3 | kritisch | Mit groben Scheiben (nur 10er) war ein Lastsprung von +50 % möglich | Schritte > 25 % werden nie automatisch gemacht; Last halten, kleinere Scheiben empfehlen |
| 4 | kritisch | «passt nicht», «stimmt überhaupt nicht», «ja aber sieben» wurden als Bestätigung gelesen | Verneinung wird zuerst geprüft; bestätigt wird nur eine reine Zustimmung |
| 5 | hoch | «zwei mehr wären gegangen» änderte das Gewicht; «keine Schmerzen» stoppte die Übung; mehrdeutige Zahlenpaare wurden still gespeichert; «noch einer» ergab einen 1-Wdh.-Satz | Verneinte Beschwerden ignoriert; RIR vor Gewichtsänderung; Rückfrage bei Mehrdeutigkeit und unplausibel tiefer Zahl |
| 6 | hoch | Rückfrage ohne Wiederholungszahl liess sich mit «Ja» bestätigen | Nachfrage ohne Ja-Option; Sätze ohne Wiederholungen werden nie gespeichert |
| 7 | hoch | Beim Kürzen konnten Sätze einer gestrichenen Übung einer anderen zugeordnet werden | Zuordnung über die Progressionsspur; Übungen mit Sätzen bleiben als gekürzt erhalten |
| 8 | hoch | RIR-Antwort änderte die Empfehlung nicht | siehe 2 |
| 9 | hoch | Rückgängig bei EMOM blieb in der EMOM-Historie | Ergebnis wird mitgelöscht bzw. korrigiert |
| 10 | hoch | «Erfasst» wurde auch angesagt, wenn der Satz nicht gespeichert wurde (z. B. Training anderswo beendet) | Speicherschicht meldet abgewiesene Ereignisse; die App zeigt dann einen Hinweis statt einer Bestätigung |
| – | gering | Symptom-Flag beendete die Einheit nicht; Satzzähler nach Kürzen; Backup mit kaputter Struktur warf eine Ausnahme | behoben |

Bekannt und bewusst belassen: Bearbeitungen abgeschlossener Einheiten in «Entwicklung» schreiben direkt in die Sätze und nicht ins Ereignisprotokoll. Da abgeschlossene Einheiten nie neu abgespielt werden, geht dabei nichts verloren.

## Zweite unabhängige Prüfung (Codex, OpenAI)

Ein Modell eines anderen Anbieters hat den Code nur gelesen, ohne Schreibrechte, und 5 weitere Fehler gefunden. Alle sind behoben. Die Regressionstests in `tests/codex-review.test.ts` hat Codex geschrieben. Gegengeprüft: Mit dem alten Code schlagen alle 5 fehl, mit dem neuen bestehen sie.

| # | Befund | Behebung |
|---|---|---|
| 1 | Gleichzeitiges Kürzen und Erfassen konnte einen Satz der falschen Übung zuordnen | Satz wird über die Progressionsspur verankert oder abgewiesen |
| 2 | Ersatzübung nach dem ersten Satz «erbte» diesen Satz | Alte Übung wird abgeschlossen, der Ersatz neu angehängt |
| 3 | Gleichzeitige Korrekturen konnten einen veralteten Übungszustand speichern | Neuberechnung nur mit passendem Stand, sonst wiederholt |
| 4 | «12 mal 8 Wiederholungen» wurde als 12 Wdh. × 8 kg gelesen | Wiederholungs-Einheit hinter der zweiten Zahl entscheidet |
| 5 | Ohne Equipment konnte Push B Diamond Push-ups doppelt einplanen | Übungen des Templates bleiben ihrem eigenen Slot vorbehalten |

## End-to-End
Siehe `docs/generated/e2e.md`. Gemessen im Browser:
- 58–86 ms vom Tipp bis zum bestätigten Satz
- Neustart im Flugmodus bis zum sichtbaren Training: 50–62 ms

Screenshots: `docs/screenshots/`.

## Was diese Tests nicht beweisen
- Verhalten von Safari/WebKit auf deinem iPhone (Chromium ≠ WebKit). Deshalb Phase 0.
- Qualität des iOS-Diktats unter Belastung.
- Ob die Schwellenwerte für dich persönlich optimal sind. Das zeigt erst der Feldtest.
