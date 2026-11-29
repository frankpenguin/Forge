# FORGE – Product Requirements Document

**Personal Adaptive Training Coach** · PRD Version 1.0 · Stand 28.11.2026
Grundlage: Product Vision & Development Handoff V1.0
Status: **Engine validiert (Simulation), Prototyp lauffähig, Gerätetest auf dem iPhone offen**

Kennzeichnung im Dokument:
- **[E]** Entscheidung, in diesem PRD getroffen und begründet
- **[A]** Annahme, im Feldtest zu prüfen
- **[O]** offen, braucht deinen Input (gesammelt in §17)

Begleitdokumente:
- `docs/Testprotokoll.md`: Ergebnisse aller automatisierten Tests
- `docs/Geraetetest-Phase0.md`: Checkliste für das iPhone
- `docs/Installation-iPhone.md`: Installation
- `docs/research/ios-pwa-machbarkeit.md`: Quellen zu den iOS-Fähigkeiten
- `docs/generated/*`: automatisch erzeugte Protokolle

---

## 1. Zusammenfassung

FORGE ist ein Trainingscoach für eine Person auf dem iPhone. Er funktioniert offline und speichert alle Daten lokal. Er plant jede Einheit passend zu verfügbarer Zeit, Equipment und bisheriger Leistung. Während des Trainings begleitet er Satz für Satz. Danach schreibt er die Progression nachvollziehbar fort.

Das Herzstück ist eine **deterministische Training Engine** in TypeScript. Jede Entscheidung trägt einen Begründungscode und läuft vollständig ohne Internet und ohne KI. Eine KI kann später Dialoge und Erklärungen ergänzen, ist aber für keine Kernfunktion nötig.

**Stand dieses PRD:**

| Baustein | Status | Nachweis |
|---|---|---|
| Training Engine (Ebenen A–D, EMOM) | implementiert | 131 automatisierte Tests, alle Pflichtfälle A–O grün |
| Coaching-Qualität | in Simulation validiert | 40 synthetische Verläufe à 12 Wochen, 0 Regelverletzungen |
| Sprachverarbeitung Deutsch (lokal) | implementiert | 155/155 Korpus, ≥ 99 % von 2'400 generierten Varianten |
| Datenschicht (Event Sourcing, Backup) | implementiert | Absturz-, Duplikat-, Backup-Tests grün |
| PWA-Prototyp (alle Kern-Screens) | lauffähig | 22/22 End-to-End-Prüfungen inkl. Flugmodus |
| **Verhalten auf dem echten iPhone** | **offen** | Phase-0-Checkliste, braucht dein Gerät |

Die drei erfolgskritischen Fragen aus dem Handoff:

| Frage | Antwort nach Phase 1 |
|---|---|
| 1. Offline Voice | **Teilweise beantwortet.** Die Web-Speech-Schnittstelle ist in installierten Web-Apps auf iOS unzuverlässig und offline nicht belegt. Das Tastatur-Diktat von iOS läuft für Deutsch auf dem Gerät. FORGE nutzt deshalb Diktat plus lokalen Parser als Hauptweg [E]. Ob das unter Belastung und mit Hintergrundgeräuschen trägt, zeigt erst der Gerätetest. |
| 2. Coaching-Qualität | **Beantwortet für die Logik.** 40 Verläufe ohne Regelverletzung; drei echte Schwächen gefunden und behoben (§8.8). Die sportwissenschaftliche Gegenprüfung der Schwellen bleibt empfohlen. |
| 3. Alltagstauglichkeit | **Im Browser beantwortet, auf dem iPhone offen.** Keine bestätigten Sätze gehen bei Neuladen, Absturz oder Flugmodus verloren. Bei gesperrtem Display gibt es auf iOS keine Töne; die App hält deshalb das Display wach [E]. |

---

## 2. Kritische Prüfung des Handoffs

Das Handoff ist ungewöhnlich präzise. Die folgenden Punkte habe ich geändert, geschärft oder als Risiko markiert.

| # | Thema | Befund | Konsequenz |
|---|---|---|---|
| K1 | «Nie ein Bug, unendlich schnell» | Nicht beweisbar, also nicht prüfbar | Ersetzt durch messbare Qualitätsziele (§12) und Invarianten, die automatisiert geprüft werden [E] |
| K2 | Spracheingabe offline | Web Speech API in Homescreen-Apps jahrelang defekt; Offline-Betrieb nicht belegt (Recherche) | Primär: iOS-Tastatur-Diktat (on-device für de-DE) + lokaler Parser. Web Speech nur als Zusatz, wenn vorhanden. Native Erkennung (SFSpeechRecognizer) erst in der Hülle [E] |
| K3 | Timer bei gesperrtem Display | iOS hält JavaScript und Audio installierter Web-Apps im Hintergrund an | Timer aus gespeicherten Zeitstempeln (korrekt nach Rückkehr), Display wach halten (Wake Lock ab iOS 18.4), **keine** Alarme bei Sperre versprechen [E] |
| K4 | Erinnerungen offline | Web Push braucht Server und Netz; lokale geplante Benachrichtigungen gibt es im Web nicht | MVP ohne Push. P1: ICS-Export oder Kurzbefehl; echte Offline-Erinnerungen erst mit nativer Hülle [E] |
| K5 | Templates in 45 min | Ungekürzt 37–47 min reine Trainingszeit (inkl. Aufwärmen, Pausen, Wechsel); Push A, Legs A und Legs B liegen darüber | Engine kürzt deterministisch (§8.4); Zubehör als Supersatz. Bei 45 min bleiben alle Hauptübungen vollständig (Test) |
| K6 | Zielgewichtung 40/40/20 | Der 6er-Zyklus verteilt Sätze zu 21 % auf Kraft (3–6 Wdh.), 43 % auf Muskelaufbau, 36 % auf Kraftausdauer/Kondition. Ganzkörper A/B/C: 41/43/15 | Gewichtung wirkt in V1 nur über die Templates, nicht als Regler. Entscheidung offen (§17, O1) |
| K7 | Strikte Double Progression «4 × 5» | Simulation: Bei normaler Satzermüdung blieben Athleten wochenlang bei 5/5/5/4 hängen | Regel P3': 5/5/5/4 zweimal in Folge oder mit Reserve gilt als erreicht [E, Abweichung vom Handoff] |
| K8 | Historische Startwerte | Nur Gewichte bekannt, keine Wiederholungen. Wiederholungen anzunehmen würde Daten erfinden | Startwerte werden als Ziellast übernommen; erste Einheit kalibriert am unteren Bereichsende mit 2–3 Wdh. Reserve [E] |
| K9 | Mittelfristige Ziele (z. B. 85 kg Bank) | Simulation: Bei realistischem Kraftzuwachs und rund einer Bankdrück-Einheit alle 8–10 Tage steigt die Arbeitslast um etwa 2,5 kg pro 3–4 Einheiten | Ziel 85 kg × 3–5 ist bei Fortschritt in etwa 4–6 Monaten realistisch, nicht in Wochen [A]. Ziele bleiben Vorschläge |
| K10 | EMOM ≠ Arbeitssätze | Handoff verlangt Trennung, nennt aber keinen Umrechnungswert | Eine EMOM-Runde zählt 0,4 harte Satzäquivalente (11 Runden = 4,4 Sätze) [A], konfigurierbar |
| K11 | Datensicherheit im Browser | Installierte Web-App hat eigenen, von Safari getrennten Speicher; Löschen des Icons löscht alle Daten | Backup ist Kernfunktion: Erinnerung nach 7 Tagen, Export über das iOS-Teilen-Menü [E] |
| K13 | Urlaub nur mit Körpergewicht | Ohne Equipment fielen alle Zugübungen weg (4 Wochen ohne Rücken/Bizeps) | Zugübungen ohne Geräte ergänzt; keine Übung doppelt im Plan [E] |
| K12 | HealthKit / Apple Watch | In einer PWA technisch unmöglich | P2, nur mit nativer Hülle; App bleibt ohne Health voll funktionsfähig |

---

## 3. Ziele und Nicht-Ziele

### 3.1 Ziele (messbar)
- **G1** Ein Training lässt sich im Flugmodus vollständig planen, durchführen und abschliessen.
- **G2** Kein bestätigter Satz geht verloren, auch nicht bei Absturz, Neustart, App-Wechsel oder leerem Akku nach der Bestätigung.
- **G3** Ein Satz ist im Normalfall mit **einem Tipp** erfasst; per Sprache in weniger als 3 s nach Ende der Aussage.
- **G4** Jede automatische Entscheidung ist begründet (Begründungscode + Satz in Klartext) und überschreibbar.
- **G5** Die Progression entspricht den Regeln in §8 und verletzt keine Sicherheitsinvariante (§8.7).
- **G6** Die App startet aus dem Cache in unter 1 s bis zum bedienbaren Screen (iPhone, Ziel; Browser gemessen: 50 ms).

### 3.2 Nicht-Ziele (V1)
- Kein Konto, keine Cloud, keine Mehrbenutzer.
- Keine Gamification, keine Motivationsfloskeln.
- Keine medizinischen Aussagen, keine «Regenerationswerte».
- Keine automatische Planänderung auf Ebene D ohne Bestätigung.
- Keine Apple-Health-, Watch- oder Kalender-Integration im MVP.

---

## 4. Nutzer und Kontext

Eine Person: fortgeschrittener Kraftsportler, trainiert bevorzugt morgens, meist 30–45 min, manchmal nur 10–20 min (dann gern EMOM). Freie Gewichte und Calisthenics, keine festen Wochentage. Ausfälle durch Familie und Beruf sind normal und dürfen den Plan nicht «veralten» lassen.

**Nutzungssituation:** iPhone liegt auf dem Boden oder der Bank, Nutzer ist ausser Atem, Hände sind kreidig oder verschwitzt, Distanz 1–2 m. Daraus folgen: grosse Zahlen (44–64 pt), Tippflächen ≥ 48 pt, eine Hand, maximal eine Entscheidung pro Moment, Sprache als Abkürzung, nie als Pflicht.

---

## 5. Produktprinzipien → konkrete Regeln

| Prinzip | Umsetzung |
|---|---|
| Offline-first | Service Worker cacht alle Dateien bei der Installation; kein Netzwerkzugriff in Engine und Datenschicht (Test) |
| Voice-first, nie voice-only | Jede Sprachfunktion hat eine Tipp-Entsprechung; Satz erfassen = 1 Tipp |
| Local-first | IndexedDB auf dem Gerät; Backup als Datei; keine Telemetrie |
| Nachvollziehbar | Jede Entscheidung: Begründungscode, Klartext, Regelversion (`engine-1.0.0`) |
| Keine unnötigen Änderungen | Plateau-Prüfung nur für Haupt- und Sekundärübungen; Strategie-Hinweise nur als Vorschlag |
| Nutzer behält Kontrolle | Gewicht ±, Übung ersetzen, überspringen, Reihenfolge, Zeit ändern, Historie editieren |
| Sicherheit vor Leistung | Schmerz stoppt die Übung und verhindert jede Steigerung (heute und nächste Einheit) |
| Keine erfundenen Daten | Fehlender RIR bleibt `null`; angenommene Werte tragen `quality: inferred` |

---

## 6. Plattformentscheidung (PWA vs. Hybrid vs. Native)

**[E] Stufe 1: installierbare PWA (jetzt).** Damit trainierst du sofort, auch im Urlaub. Die Trainingslogik ist ein reines TypeScript-Modul ohne Browserabhängigkeit und lässt sich unverändert in eine native Hülle übernehmen.

**[E] Stufe 2: Capacitor-Hülle mit derselben Engine**, sobald eines dieser Kriterien nach dem Gerätetest zutrifft:

| Kriterium | Grenzwert | Prüfung |
|---|---|---|
| Diktat zu langsam oder zu fehleranfällig unter Belastung | < 90 % korrekt oder > 3 s im Feldtest | Phase 0 V1–V4, Feldtest |
| Töne bei gesperrtem Display sind dir wichtig | dein Urteil nach 5 Einheiten | Phase 0 T3 |
| Musik wird durch FORGE gestört (Feedback F1) | dein Urteil nach Gerätetest F1 | `docs/Feedback.md` |
| Offline-Erinnerungen gewünscht | dein Urteil | — |
| HealthKit (Schlaf, Puls, Gewicht) gewünscht | P2 | — |
| iOS löscht den Speicher (`persist()` = false und Datenverlust) | 1 Vorfall | Phase 0 S2 |

**Voraussetzungen für Stufe 2:** Mac mit Xcode. Eine kostenlose Apple-ID-Signatur läuft nach 7 Tagen ab; das Developer Program kostet 99 USD/Jahr und gilt 1 Jahr [O2].

**Gegen eine komplett native App spricht:** doppelte Logik und Swift-Neuentwicklung ohne Mehrwert für den Kern; die Hülle deckt alle nativen Bedürfnisse ab.

---

## 7. Funktionale Anforderungen

Priorität: **P0** = MVP (umgesetzt im Prototyp), **P1** = nach Kernvalidierung, **P2** = später.
Jede Anforderung hat Akzeptanzkriterien (AK); «✓ Test» heisst: automatisiert geprüft.

### 7.1 Onboarding (P0)
- **FR-ON-1** Körpergewicht (optional), bevorzugte Trainingszeit.
- **FR-ON-2** Equipment zu Hause: Liste, Stangengewicht, Scheiben (kg × Stück), Kurzhanteln, Kettlebells. Steigerungen richten sich exakt danach.
- **FR-ON-3** Zielgewichtung (Summe 100 %) bestätigen.
- **FR-ON-4** Startwerte der fünf Hauptübungen wählen (neuer, historischer oder eigener Wert). Übernommen wird nur das Gewicht, keine Wiederholungen.
- **FR-ON-5** Bestätigte Einheit vom 28.11.2026 optional als echte Historie importieren (Bank 75 × 3/4/3/4; Dips +20 × 8/8/8/6; Dropsatz KG × 8, verknüpft).
- **AK:** Nach dem Onboarding zeigt «Heute» Pull A als nächste Einheit (Push A ist durch den Import erledigt). Push A gewählt zeigt «Bankdrücken: 75 kg × 4/4/4/4 · Dips: +20 kg × 8/8/8/8» (✓ E2E).

### 7.2 Heute (P0)
- **FR-HE-1** Empfohlene Einheit mit Tagesziel, Übungen, Ziellasten, Zielwiederholungen, geschätzter Dauer und letzter vergleichbarer Leistung.
- **FR-HE-2** Dauer per Tipp: 10 / 20 / 30 / 45 min oder eigene Angabe. Startknopf direkt darunter.
- **FR-HE-3** Unter «Anpassen»: Modus (Automatisch, EMOM, Bodyweight, Urlaub, Recovery, Entlastung), Einheit manuell, Tagesform 1–5.
- **FR-HE-4** «Warum dieser Plan?» zeigt alle Planentscheidungen mit Begründung.
- **FR-HE-5** Backup-Hinweis, wenn die letzte Sicherung über 7 Tage alt ist und ≥ 3 Einheiten existieren.
- **AK:** Plan wird bei jeder Änderung neu berechnet (< 250 ms; gemessen < 5 ms). Bei 10 min erscheint eine EMOM statt schwerer Sätze (✓ E2E).

### 7.3 Live-Training (P0)
- **FR-LI-1** Anzeige: Übung, Übung x/y, Satz x/y, Gewicht (gross), Zielwiederholungen (gross), Bereich, Ziel-RIR, bisherige Sätze, Aufwärmsätze, Technikhinweise, Coach-Meldung, nächste Übung.
- **FR-LI-2** Satz erfassen mit **einem Tipp** auf die Wiederholungszahl (Ziel hervorgehoben, ±3 daneben) oder Freitext.
- **FR-LI-3** Gewicht ± in den verfügbaren Schritten; Änderung gilt ab dem nächsten Satz.
- **FR-LI-4** Satzpause startet automatisch; während der Pause steht der Timer oben.
- **FR-LI-5** RIR-Abfrage nur, wenn die Antwort die nächste Entscheidung ändert; «weiss nicht» speichert nichts.
- **FR-LI-6** Markierungen «Technik unsauber» und «Schmerz» pro Satz.
- **FR-LI-7** Aktionen: Zeit anpassen («nur noch … Minuten»), Übung ersetzen (nur Alternativen mit vorhandenem Equipment, eigene Progression), überspringen, Reihenfolge ändern, letzten Eintrag korrigieren oder löschen, Dropsatz anhängen, pausieren, beenden.
- **FR-LI-8** Laufendes Training ist von jedem Tab über eine Leiste erreichbar.
- **FR-LI-9** Display bleibt während des Trainings an (Wake Lock, falls unterstützt).
- **AK:** Satz → Anzeige in < 100 ms (gemessen 60 ms). Nach Neuladen sind Training, Sätze, aktuelle Übung und Pausenende identisch (✓ Test, ✓ E2E). Schmerz stoppt die Übung, die nächste wird aktiv (✓ Test).

### 7.4 Spracheingabe (P0)
- **FR-VO-1** Eingabefeld mit Hinweis auf die Diktat-Taste; Senden per Enter. Web-Speech-Knopf nur, wenn das Gerät die Schnittstelle anbietet.
- **FR-VO-2** Lokaler Parser kennt den Kontext: Phase (Satz, Pause, EMOM, RIR-Frage, Bestätigung), Gewichtstyp, geplantes Gewicht, Zielwiederholungen.
- **FR-VO-3** Unsichere oder unplausible Eingaben werden **nicht gespeichert**, sondern sichtbar und hörbar bestätigt (grosse Ja/Nein-Tasten).
- **FR-VO-4** Kurze Bestätigung mit nächster Handlung, z. B.: «8 Wiederholungen mit 20 Kilo erfasst. Gleiches Gewicht. Nächster Satz: 8 bis 10. 2:30 Minuten Pause.»
- **FR-VO-5** Keine Audioaufnahmen werden gespeichert (die App erhält nur Text).
- **AK:** Alle zehn Beispiele des Handoffs korrekt (✓ Test). Fall D: zwei verknüpfte Einträge (✓ Test). Fall L: «Acht mit zwanzig» bei Dips sofort erfasst, bei Bankdrücken (geplant 75) Rückfrage (✓ Test, ✓ E2E).
- Grammatik und Regeln: §11.

### 7.5 Timer (P0)
- **FR-TI-1** Satzpause, EMOM, E90s, E2MOM. Gesamtdauer der Einheit.
- **FR-TI-2** Restzeit wird immer aus gespeicherten Zeitstempeln berechnet, nie aus gezählten Intervallen.
- **FR-TI-3** Töne bei 10 s, 3-2-1, 0; optional gesprochen. Verpasste Zwischentöne werden nicht nachgeholt.
- **FR-TI-4** Pausieren verschiebt das Pausenende um die Unterbrechungsdauer.
- **FR-TI-5** Pause ±15 s, +1 min, «Weiter».
- **AK:** Restzeit nach App-Wechsel korrekt (✓ Test). Bei gesperrtem Display keine Töne (Plattformgrenze, in der App erklärt).

### 7.6 EMOM (P0)
- **FR-EM-1** Einzel- und Mehrübungs-EMOM, Pausenminuten, Vorlagen aus Handoff §11.
- **FR-EM-2** Pro Runde: Ziel, tatsächliche Wiederholungen, Gewicht, Arbeitszeit (automatisch, wenn innerhalb der Minute erfasst), Flag «Atmung limitiert».
- **FR-EM-3** Anpassung während der EMOM und Progression danach nach §8.6.
- **FR-EM-4** Nachtragen verpasster Runden in der richtigen Reihenfolge.
- **AK:** Fall J vollständig (✓ Test). Nach einer EMOM mit allen Runden erreicht schlägt die nächste gleiche EMOM +1 Wdh. vor (✓ Test).

### 7.7 Abschluss (P0)
- **FR-AB-1** Status (abgeschlossen / Teiltraining / ohne Sätze), Dauer, Sätze je Übung, Bestleistungen, EMOM-Verlauf, alle Coach-Entscheidungen.
- **AK:** Teiltrainings zählen vollständig für Historie und Belastung (✓ Test).

### 7.8 Entwicklung und Historie (P0, Trends P1)
- **FR-EN-1** Je Haupt-/Sekundärübung: letzte Leistung, Verlauf des geschätzten Maximums (Gesamtlast inkl. Körpergewicht bei Dips/Klimmzügen), Ziel.
- **FR-EN-2** Trainingsfrequenz der letzten 4 Wochen; harte Sätze pro Muskelgruppe (7 Tage).
- **FR-EN-3** EMOM-Verlauf getrennt von Arbeitssätzen.
- **FR-EN-4** Chronologischer Verlauf; jeder Satz editierbar und löschbar; Einheit löschbar.
- **AK:** Nach dem Bearbeiten eines historischen Satzes ändern sich die Empfehlungen sofort, weil sie immer aus der Historie berechnet werden (Architektur, §9.1).

### 7.9 Coach (P0)
- **FR-CO-1** Strategie-Hinweise (Ebene D) mit Begründung; Aktion nur nach Bestätigung (z. B. «Auf Ganzkörper umstellen»); ausblendbar.
- **FR-CO-2** Equipment-Profile (Home Gym, Urlaub) mit Umschalten; Urlaubs-Equipment per Häkchen.
- **FR-CO-3** Körpergewicht erfassen.
- **FR-CO-4** Backup exportieren (JSON mit SHA-256-Prüfsumme), CSV exportieren (Semikolon, Dezimalkomma), Import zusammenführen oder ersetzen.
- **FR-CO-5** Sprachausgabe an/aus, Status von «Speicher dauerhaft» und Wake Lock.
- **FR-CO-6** Letzte Coach-Entscheidungen; alle Daten löschen (zweifache Bestätigung).

### 7.10 Urlaubsmodus (P0 Basis, P1 erweitert)
- **FR-UR-1** Eigenes Equipment-Profil; nur bestätigtes Equipment wird eingeplant.
- **FR-UR-2** Templates «Urlaub Oberkörper» und «Urlaub Beine & Athletik»; fehlendes Equipment → Ersatzübung mit eigener Progressionsspur.
- **FR-UR-3** Progression ohne Zusatzlast: Wiederholungen bis Obergrenze + 5 → schwerere Variante vorschlagen → zusätzlicher Satz.
- **P1:** Mobility-Blöcke, Explosivität als eigener Block, Urlaubsdauer mit automatischem Wiedereinstieg.

### 7.11 Kalender und Erinnerungen (P1)
- ICS-Export der nächsten geplanten Einheit mit Erinnerungszeit; alternativ ein iOS-Kurzbefehl, der eine Erinnerung anlegt.
- Ausgefallene Einheiten verschieben die Planung nicht, weil FORGE an keine Datumsplanung gebunden ist.
- Kalendereinträge nur nach ausdrücklicher Freigabe.
- Native lokale Benachrichtigungen und EventKit erst mit der Hülle.

### 7.12 Apple Health (P2)
Nur mit nativer Hülle: Schlaf, Ruhepuls, HRV, Körpergewicht lesen; Training schreiben ohne Duplikate zu Apple Fitness. Herzfrequenz und Schlaf dürfen Empfehlungen höchstens dämpfen (z. B. Tagesform-Vorschlag), nie Leistung bestimmen.

### 7.13 Optionaler KI-Coach (P1)
Freie Fragen, Erklärungen, qualitative Analysen. Läuft über einen eigenen Server-Proxy, nie mit Schlüssel im Frontend. Gesundheitsdaten werden standardmässig nicht übertragen. Vorschläge der KI werden gegen die Engine-Regeln validiert und vor Planänderungen bestätigt.

---

## 8. Training Engine – Spezifikation

Code: `src/engine/*`. Reine Funktionen; die Zeit wird immer als Parameter übergeben. Gleiche Eingabe ergibt gleiche Ausgabe.

### 8.1 Grundbegriffe
- **Gewichtstypen:** `external` (Gesamtgewicht am Gerät), `added` (Zusatz zum Körpergewicht), `perHand` (pro Hand), `bodyweight`. Vergleiche nutzen die **Gesamtlast**:
  - Dips: 0,92 × Körpergewicht + Zusatz
  - Klimmzüge: 0,95 × Körpergewicht + Zusatz
  - Kurzhanteln: 2 × Last
- **Progressionsspur:** Übung + Wiederholungsbereich, z. B. `bench_press@3-5` und `bench_press@8-10` sind getrennt.
- **Ausführung (Exposure):** alle Arbeitssätze einer Spur in einer Einheit. Ausgeschlossen sind Aufwärm-, Drop- und EMOM-Sätze sowie Deload- und Recovery-Einheiten.
- **Erreichbare Lasten:** werden exakt aus Stange, Scheibenpaaren, Dipgürtel-Scheiben und Kurzhanteln berechnet. Ohne bestätigte Scheiben gilt ein Fallback-Schritt von 2,5 kg (Kurzhanteln 2 kg).
- **Geschätztes Maximum:** Epley-Formel mit RIR, nur bis 12 effektive Wiederholungen. Fehlender RIR wird für diese Schätzung als 0 gerechnet (konservativ, nicht gespeichert).

### 8.2 Ebene A – Entscheidung nach jedem Satz (Tabelle SET)
Die erste zutreffende Regel gewinnt.
- «Weit unter» heisst: Wiederholungen ≤ Untergrenze − max(1, round(0,2 × Untergrenze)).
- «Normaler Abfall» heisst: höchstens 1 Wdh. (Bereiche < 6) bzw. 2 Wdh. weniger als im Vorsatz.

| Regel | Bedingung | Aktion | Code |
|---|---|---|---|
| S1 | Symptom (Schwindel, Brustschmerz …) | Einheit beenden, Hinweis auf ärztliche Abklärung | SAFETY_SYMPTOM_STOP |
| S2 | Schmerz | Übung stoppen, keine weitere Belastung | SAFETY_PAIN_STOP |
| S3 | Technik unsauber | −1 Schritt, Pause +30 s | TECHNIQUE_REDUCE |
| S4 | Geplante Sätze erledigt | Übung beenden; RIR nur erfragen, wenn alle Sätze am oberen Ende | EXERCISE_COMPLETE |
| S5 | 1. Satz weit unter Untergrenze | Last per e1RM auf Untergrenze bei RIR 1, mindestens −1 Schritt, maximal −15 % | BAD_DAY_REDUCE |
| S6a | Späterer Satz weit unter Untergrenze, normaler Abfall, Pause noch nicht verlängert | Last halten, Pause +60 s | FATIGUE_NORMAL_EXTEND_REST |
| S6b | wie S6a, Pause schon verlängert | Last reduzieren (e1RM) | FATIGUE_PERSISTENT_REDUCE |
| S6c | ungewöhnlich grosser Abfall | reduzieren und Pause +60 s | FATIGUE_UNUSUAL_REDUCE |
| S7 | knapp unter Untergrenze | Last halten; ab Satz 2 Pause +30 s | BELOW_TARGET_HOLD |
| S8a | deutlich zu leicht (≥ Obergrenze + 2; oder ≥ Obergrenze mit RIR ≥ 3; oder RIR ≥ 4), Steigerung erlaubt | +1 Schritt (≤ 10 % Gesamtlast), **höchstens einmal pro Übung** | INTRA_INCREASE |
| S8b | deutlich zu leicht, nicht erlaubt (Recovery, Deload, Tagesform tief, Schmerz heute, Körpergewicht, 2. Mal) | Last halten, Ziel = Obergrenze | INTRA_INCREASE_CAPPED |
| — | Obergrenze erreicht, RIR unbekannt, Steigerung möglich | RIR erfragen | ASK_RIR |
| S9 | Obergrenze + 1 | Last halten, Ziel = Obergrenze | ABOVE_RANGE_HOLD |
| S10 | im Bereich mit RIR ≥ 3 | Ziel +1 | RIR_HIGH_RAISE_TARGET |
| S11 | im Bereich | Plan fortsetzen | ON_TARGET_HOLD |

### 8.3 Progression zwischen Einheiten (Tabelle PROG, Double Progression)

| Regel | Bedingung | Ergebnis | Code |
|---|---|---|---|
| P1 | manuelle Ziellast neuer als letzte Ausführung | diese Last, Ziel Untergrenze | PROG_MANUAL_OVERRIDE |
| P0 | keine Daten | Template-Last (bestätigungspflichtig), Ziel Untergrenze, RIR 2–3 | PROG_NO_DATA_CALIBRATE |
| P2 | Schmerz in letzter Ausführung | Last halten, Ziel Untergrenze | PROG_PAIN_HOLD |
| P4 | Ø ≥ Obergrenze + 2 | per e1RM neu kalibrieren, max. +10 % | PROG_RECALIBRATE_UP |
| P3 | alle Sätze ≥ Obergrenze | +1 Schritt (≤ 7,5 % Gesamtlast), Ziel Untergrenze | PROG_LOAD_UP |
| P3' | alle ausser letztem ≥ Obergrenze, letzter = Obergrenze − 1, **zweimal in Folge** oder letzter mit RIR ≥ 1 | wie P3 | PROG_LOAD_UP |
| P3a | P3 erreicht, letzter Satz RIR 0, nicht schon zuvor erreicht | einmal bestätigen | PROG_CONFIRM_BEFORE_INCREASE |
| P3c | Schritt > 7,5 % (z. B. Kurzhanteln) | Wdh. bis Obergrenze + 3 steigern, dann Schritt; Schritte > 25 % nie automatisch (Last halten, kleinere Scheiben empfehlen) | PROG_STEP_TOO_LARGE_EXTEND_REPS |
| P3d | keine Last möglich | schwerere Variante vorschlagen; Wdh. bis + 5; dann +1 Satz | PROG_VARIANT_UP / …EXTEND_REPS / PROG_ADD_SET |
| P5a | Mehrheit der Sätze < Untergrenze, erstmals | Last halten, Ziel Untergrenze | PROG_HOLD_MISS |
| P5b | dasselbe zweimal in Folge | ca. −5 % (≥ 1 Schritt) | PROG_LOAD_DOWN_REPEATED_MISS |
| P6 | weniger Sätze als geplant | Last halten, Ziele fortschreiben | PROG_PARTIAL_HOLD |
| P7 | sonst | Ziel je Satz = clamp(min(bester Satz, Wdh. + 1)); alle gleich → erste Hälfte +1 | PROG_REPS_UP |

Beispiele (alle getestet):
- 3/4/3/4 → 4/4/4/4
- 4/4/4/4 → 5/5/4/4
- 5/5/4/4 → 5/5/5/5
- 5/5/5/5 → +2,5 kg, 3/3/3/3
- Dips 8/8/8/6 → 8/8/8/8 bei +20 kg

### 8.4 Ebene B – Einheit an Zeit anpassen (Tabelle TIME)
**Dauer-Modell [A]:**
- 3 min allgemeines Aufwärmen
- Aufwärmsätze à 60 s
- 3,5 s pro Wiederholung + 20 s Vorbereitung je Satz
- geplante Pausen und 45 s Wechsel je Übung
- Supersatz: Pause einmal pro Runde, 30 s Wechsel

Schritte, bis der Plan passt:
1. **T1** optionale Übungen streichen
2. **T2** Zubehör auf Mindestsätze
3. **T3** Zubehör als Supersatz
4. **T4** Zubehör streichen (geschützte zuletzt; Australian Pull-ups sind geschützt)
5. **T5** Sekundärübungen auf Mindestsätze
6. **T6** Sekundärübungen streichen
7. **T7** Hauptübungen auf Mindestsätze
8. **T8** passt nicht oder ≤ 15 min → **EMOM statt schwerer Sätze**, ohne Langhantel, kein überhastetes Aufwärmen
9. **T9** Restzeit mit gestrichenen Übungen auffüllen (Sekundär 2 Sätze, Zubehör 1 Satz)

**Mitten im Training** («nur noch 10 Minuten»): Die laufende Übung hat Vorrang und ist schon aufgewärmt. Sekundärübungen dürfen auf 2 Sätze, Zubehör auf 1 Satz sinken.

Gemessene Dauer der Templates (Prototyp, inkl. Aufwärmen):

| Template | ungekürzt | 45 min | 30 min | 20 min |
|---|---|---|---|---|
| Push A | 46,7 | 40,6 (alles, Zubehör gekürzt) | Bank 4, Dips 3 | Bank 4 |
| Pull A | 37,8 | 37,8 (alles) | Klimmzug 4, Rudern 3, Australian 2 | Klimmzug 4, Rudern 2 |
| Legs A | 46,9 | 39,4 (alles, Zubehör gekürzt) | Zercher 4, RDL 3 | Zercher 4 |
| Push B | 42,8 | 42,8 (alles) | Dips 4, Bank 2, Schulter 2 | Dips 4 |
| Pull B | 36,7 | 36,7 (alles) | Klimmzug 4, Australian 4, Face 2, Hammer 1 | Klimmzug 4 |
| Legs B | 46,9 | 39,4 (alles, Zubehör gekürzt) | KH 3, Zercher 3, Bulgarian 2 | KH 3 |

### 8.5 Ebene C/D – Zyklus und Strategie

**Zyklus (CYCLE):**

| Regel | Inhalt | Code |
|---|---|---|
| C1 | Fortlaufend, ohne Wochentage. Der Zeiger rückt nur vor, wenn die Kernbelastung erreicht ist (Hauptübung ≥ Mindestsätze) | CYCLE_NEXT_IN_ORDER |
| C2 | Unvollständige Einheit wird wiederholt; Kurz-EMOMs zählen nicht als erledigte Krafteinheit | CYCLE_REPEAT_INCOMPLETE |
| C3 | Primärmuskeln in den letzten 36 h mit ≥ 6 harten Sätzen belastet → nächste passende Einheit vorziehen; die übersprungene bleibt fällig | CYCLE_SKIP_FATIGUED |
| C4 | ≥ 14 Tage Pause → −10 % Last; ≥ 28 Tage → −15 % und −1 Satz | CYCLE_GAP_REENTRY |

Begründung zu C4: Kraft bleibt bei Trainingspausen von bis zu etwa 3–4 Wochen weitgehend erhalten (Mujika & Padilla, *Sports Medicine*, 2000). Ausgefallene Tage verändern deshalb nichts. Die Schwellen sind konservativ gewählt [A].

**Strategie (STRAT), nur als Vorschläge:**

| Regel | Inhalt | Code |
|---|---|---|
| D1 | **Plateau** (nur Haupt-/Sekundärübungen): ≥ 4 vergleichbare Ausführungen, die letzten 3 ohne neuen Bestwert. Neuer Bestwert = e1RM + 0,5 %, höhere Last oder mehr Wiederholungen bei gleicher Höchstlast. | STRAT_PLATEAU_REVIEW |
| D1a | Prüfreihenfolge 1: Pausen ≥ 30 s zu kurz | STRAT_REST_TOO_SHORT |
| D1b | Prüfreihenfolge 2: Übung seltener als alle 10 Tage | STRAT_LOW_FREQUENCY_EXPOSURE |
| D1c | Prüfreihenfolge 3: Leistung > 5 % unter Bestwert | STRAT_REGRESSION_DELOAD |
| D1d | sonst: 4 Einheiten anderer Wiederholungsbereich | STRAT_REP_RANGE_BLOCK |
| D2 | Rückgang > 5 % auf ≥ 2 Hauptübungen → Entlastungswoche (halbes Volumen, −10 %) | STRAT_REGRESSION_DELOAD |
| D3 | ≥ 21 Tage Daten und < 3 Einheiten/Woche beim 6er-Zyklus → Ganzkörper A/B/C | STRAT_SWITCH_FULLBODY |
| D4 | Zugsätze < 80 % der Drucksätze (28 Tage) | STRAT_IMBALANCE_PUSH_PULL |
| D5 | Beinsätze < 50 % des Oberkörpermittels (28 Tage) | STRAT_LEGS_UNDERTRAINED |

Begründungen:
- **Pausen-Prüfung zuerst:** Längere Satzpausen fördern Kraft und Hypertrophie bei Trainierten (Schoenfeld et al., *J Strength Cond Res*, 2016).
- **RIR-Skala:** nach Helms et al. (*Strength Cond J*, 2016).
- **Urlaub:** Muskelerhalt ist mit deutlich reduziertem Volumen möglich, sofern die Intensität bleibt (Bickel et al., *Med Sci Sports Exerc*, 2011).

### 8.6 EMOM-Engine (Tabelle EMOM)
**Während der EMOM:**
- Schmerz oder Symptom → beenden.
- Ziel 2× in Folge verfehlt → Ziel = letzte Leistung.
- Atmung limitiert 2× in Folge → Ziel −1, bei erneutem Auftreten beenden.
- Arbeitszeit > 75 % des Intervalls → Ziel −1.

**Danach:**

| Regel | Bedingung | Ergebnis | Code |
|---|---|---|---|
| EP1 | zeitlimitiert (Median Arbeitszeit > 40 s/min oder Atmung ≥ 2 Runden) | Ziel −1; ist das Ziel schon ≤ 60 % des Startwerts → Intervall auf 90 s bzw. 120 s | EMOM_REDUCE_TIME_LIMITED / EMOM_SWITCH_LONGER_INTERVAL |
| EP2 | alle Runden erreicht | +1 Wdh. (bis 20), dann +1 Runde, dann Last | EMOM_ALL_HIT_* |
| EP3 | ≥ 50 % erreicht oder Schnitt ≥ 85 % des Ziels | gleichmässiges Pacing: aufgerundeter Schnitt (nie über altem Ziel) | EMOM_EVEN_PACING |
| EP4 | sonst | abgerundeter Schnitt | EMOM_HOLD |

- **Belastungsrechnung:** 1 Runde = 0,4 harte Satzäquivalente [A].
- **Fall J:** 5 × 10 + 6 × 8 = 98 → nächste EMOM 11 × 9 = 99, gleichmässig statt einbrechend.

### 8.7 Sicherheitsinvarianten (automatisiert in 40 Verläufen geprüft)
- **I1** Jede Entscheidung hat mindestens einen Begründungscode und einen Text.
- **I2** Sprung innerhalb einer Einheit ≤ 10 % Gesamtlast; zwischen Einheiten ≤ 10 % (Ausnahme: kleinster verfügbarer Schritt nach Wiederholungs-Erweiterung).
- **I3** Nach Schmerz keine Steigerung, weder in dieser noch in der nächsten Einheit der Spur.
- **I4** Höchstens eine Steigerung pro Übung und Einheit.
- **I5** Bei echtem Kraftzuwachs nie Netto-Rückgang; in ≥ 75 % der Szenarien echte Steigerung.
- **I6** Ohne Kraftzuwachs bleibt die Last unter der physischen Kapazität für die Untergrenze.
- **I7** Bei Leistungsabbau keine Netto-Steigerung.
- **I8** Geplante Dauer ≤ verfügbare Zeit.
- **I9** Nach zwei Fehlversuchen bei gleicher Last wird reagiert.
- **I10** Keine doppelten Datensätze.
- **I11** ≥ 70 % der Arbeitssätze landen im Zielbereich (gemessen: 76 %).

### 8.8 In der Simulation gefundene und behobene Schwächen
1. Kurzhantelsprünge wurden pro Hand statt auf die Gesamtlast bewertet (10 → 12 kg pro Hand = +20 %, nicht +10 %).
2. Strikte «4 × 5»-Regel liess Athleten bei normaler Ermüdung stagnieren → Regel P3'.
3. Plateau-Hinweise bei Zubehör und Konditionsübungen erzeugten Rauschen → Plateau-Prüfung nur noch für Haupt- und Sekundärübungen.

Ausserdem gefunden (Datenschicht/App):
- Ein veralteter Zustand konnte bei zwei gleichzeitigen Speichervorgängen gespeicherte Sätze überschreiben. Jetzt ist die Datenbank die einzige Wahrheitsquelle.
- Beim allerersten Start lud der Service Worker die Seite neu, mitten in der Eingabe.
- Im Flugmodus wurden gecachte Module wegen eines `Vary`-Headers nicht gefunden.
- Rückfragen waren nach einer UI-Änderung nur noch hörbar statt sichtbar.

Die unabhängige Code-Prüfung fand zusätzlich 10 Fehler, darunter 4 kritische. Beispiele:
- Doppeltipp speicherte einen Satz doppelt.
- Eine Korrektur machte eine durch einen Tippfehler ausgelöste Steigerung nicht rückgängig.
- Mit groben Scheiben war ein Lastsprung von +50 % möglich.
- «passt nicht» wurde als Bestätigung gelesen.

Alle Fehler sind behoben und mit Regressionstests abgesichert (`docs/Testprotokoll.md`). Eine zweite Prüfung mit Codex (OpenAI) fand 5 weitere Fehler; auch diese sind behoben und getestet.

### 8.9 Konstanten (zentral, versioniert in `engine-1.0.0`)

| Konstante | Wert | Status |
|---|---|---|
| Max. Laststeigerung zwischen Einheiten | 7,5 % Gesamtlast | [A] |
| Max. Steigerung innerhalb einer Einheit | 10 %, 1× | [A] |
| Neukalibrierung nach oben | max. 10 % | [A] |
| Reduktion nach zwei Fehlserien | −5 % | [A] |
| Schlechter Tag | −1 Schritt … −15 % | [A] |
| Ermüdungsfenster Zyklus | 36 h, ≥ 6 harte Sätze | [A] |
| Wiedereinstieg | 14 d → −10 %, 28 d → −15 % | [A] |
| Plateau | 3 von ≥ 4 Ausführungen ohne Bestwert | [A] |
| EMOM-Satzäquivalent | 0,4 | [A] |
| Pausen | Kraft 180 s, Hypertrophie 120 s, Zubehör ≤ 75 s, Kreuzheben 210 s | [A] |

Alle [A]-Konstanten sind sportwissenschaftlich plausibel. Sie sollten aber von einer qualifizierten Person gegengelesen und im Feldtest beobachtet werden. Änderungen erhöhen die Regelversion, damit alte Entscheidungen nachvollziehbar bleiben.

---

## 9. Datenmodell

### 9.1 Architekturprinzip
**[E] Die Historie ist die einzige Wahrheitsquelle.**
- Progressionsziele werden nie gespeichert, sondern bei jeder Planung aus den Sätzen berechnet. Dadurch wirken Korrekturen sofort und es gibt keine widersprüchlichen Zustände.
- Während eines Trainings ist das **Ereignisprotokoll** die Wahrheitsquelle. Sätze und Einheit werden in derselben Transaktion daraus abgeleitet.

### 9.2 Entitäten (Code: `src/engine/types.ts`)

| Entität | Kernfelder | Abweichung vom Handoff |
|---|---|---|
| AthleteProfile | Ziele + Bestätigung, Körpergewicht, bevorzugte/geschützte/ausgeschlossene Übungen, Trainingszeit, Standarddauer, aktives Equipment, Struktur (6er/Ganzkörper) | + geschützte Übungen (Australian Pull-ups) |
| EquipmentProfile | Gegenstände, Stange, Scheiben (kg × Stück), Kurzhanteln, Kettlebells, bestätigt | Scheiben als Stückzahl → exakte Lastberechnung |
| Exercise | Name, Variante, Primär-/Sekundärmuskeln, Bewegungsmuster, Equipment, Gewichtstyp, Zählgrösse (Wdh., je Seite, Sekunden), Schritt, Körpergewichtsanteil, Alternativen, schwerere Variante, Hinweise | + Körpergewichtsanteil, Zählgrösse, schwerere Variante |
| WorkoutTemplate / Prescription | Sätze, Mindestsätze, Bereich, Last, Pause, Rolle, Priorität, Ziel, optional, Supersatz-Gruppe | statt «TrainingPlan» versionierte Templates im Code |
| SessionRecord | Start/Ende, Template, Modus, Equipment, geplante Minuten, Tagesziel, Status, Tagesform, Kernbelastung erreicht, Plan-Snapshot | + Plan-Snapshot für Abweichungen |
| SetRecord | Einheit, Übung, Spur, Satznummer, Typ (Aufwärm/Arbeit/Drop/EMOM/Backoff), Gewichtstyp, Ziel- und Ist-Last, Körpergewicht-Snapshot, Ziel- und Ist-Wdh., Sekunden, RIR (nullable), Pause davor, Dropsatz-Verweis, EMOM-Runde + Arbeitszeit, Zeitstempel, Quelle, Datenqualität, Flags | + Körpergewicht-Snapshot, Flags |
| CoachDecision | Ebene, Kontext, Eingabe, Empfehlung, Codes, Text, Regelversion, Override, Ergebnis | wie Handoff |
| TrackOverride | Spur, Last, Zeitpunkt | neu: manuelle Ziellast |
| Baseline | Spur, Last, Wiederholungen, Quelle | nur für bestätigte Logs |
| TrainingGoal | in V1 als feste Zielwerte in der Entwicklungsansicht | P1 als eigene Entität |

**Gewichtssemantik:** Gewichte werden immer im Typ der Übung gespeichert. Vergleiche laufen über die Gesamtlast mit dem Körpergewicht-Snapshot des Satzes.

### 9.3 Datenbank (IndexedDB via Dexie, `src/data/db.ts`)

| Tabelle | Schlüssel | Indizes |
|---|---|---|
| meta | key | – |
| profile | id | – |
| equipment | id | – |
| sessions | id | startedAt, status |
| sets | id | sessionId, trackKey, exerciseId, timestamp, type |
| events | id | sessionId, [sessionId+at+seq] |
| decisions | id | sessionId, timestamp |
| baselines | trackKey | – |
| overrides | id | trackKey, at |
| emomRuns | id | key, at |
| bodyweight | id | at |

**Migrationen:** Jede Schemaänderung bekommt eine neue `version(n)` mit `upgrade`. Bestehende Versionen werden nie geändert. Backups tragen Format- und Schemaversion; ältere Backups bleiben importierbar, neuere werden mit klarer Meldung abgewiesen.

### 9.4 Schreibpfad und Garantien
- Alle Schreibvorgänge laufen über eine **serielle Warteschlange** und eine **Transaktion**: Ereignis + Einheit + Sätze + Entscheidungen werden gemeinsam gespeichert oder gar nicht.
- Innerhalb der Transaktion wird der Zustand aus den gespeicherten Ereignissen rekonstruiert. Ein veralteter UI-Zustand kann deshalb nie Daten überschreiben (Test «parallele Schreibvorgänge»).
- **Abgewiesene Ereignisse** (Satz nach Trainingsende, doppelt belegter Satzplatz, doppelte EMOM-Runde) werden gemeldet; die App bestätigt dann nicht, sondern zeigt einen Hinweis.
- **Korrekturen:** Nach Korrektur, Löschen oder RIR-Nachtrag wird der Übungszustand (Last, Ziele, Steigerungen) aus den verbleibenden Sätzen mit der Engine neu berechnet (Ereignis `EXERCISE_STATE_SET`).
- **Ein Satz gilt als bestätigt, sobald die Transaktion abgeschlossen ist.** Erst dann zeigt die UI die Bestätigung. Gemessen: rund 60 ms vom Tipp bis zur Anzeige.
- **Duplikatschutz:** Ereignis-IDs sind eindeutig; doppelt gesendete Ereignisse werden ignoriert.

---

## 10. Workout State Machine (`src/workout/machine.ts`)

```
          SESSION_STARTED
                 │
                 ▼
   ┌────────── active ◄──── RESUMED ────┐
   │   (Übung i, Satz j, Pause?,        │
   │    RIR-Frage?, EMOM?)              │
   │            │ PAUSED                │
   │            ▼                       │
   │          paused ───────────────────┘
   │            │
   └──── SESSION_FINISHED ────► completed | partial | abandoned
```

Ereignisse und Wirkung:

| Ereignis | Wirkung |
|---|---|
| SET_LOGGED | Satz + Engine-Entscheidung + Folgezustand speichern; ggf. Übung fertig, nächste aktiv. Abgewiesen, wenn der Satzplatz schon belegt ist |
| SET_CORRECTED | Satz ändern (Qualität → gemessen) |
| SET_DELETED | Satz und verknüpfte Dropsätze löschen; Übung wieder öffnen |
| RIR_ADDED | RIR nachtragen |
| LOAD_CHANGED | Ziellast ändern (± als Delta, damit zwei schnelle Tipps zwei Schritte ergeben) |
| EXERCISE_STATE_SET | Übungszustand nach Korrektur, Löschen oder RIR-Nachtrag neu gesetzt |
| EXERCISE_SKIPPED / EXERCISE_STOPPED | Übung überspringen oder stoppen; nächste offene Übung aktiv |
| EXERCISE_SELECTED | Reihenfolge ändern |
| EXERCISE_REPLACED | Übung ersetzen |
| REST_STARTED / REST_ADJUSTED / REST_ENDED | Pausenende als Zeitstempel |
| PLAN_REPLANNED | erledigte Übungen bleiben, Rest aus neuem Plan, Satz-Indizes werden umgeschrieben |
| EMOM_STARTED / EMOM_ROUND_LOGGED / EMOM_FINISHED | EMOM |
| PAUSED / RESUMED | Unterbrechung; Pausenende wird verschoben |
| SESSION_FINISHED | Status + Kernbelastung |

**Status beim Beenden:**
- ohne Sätze → `abandoned`
- alle Übungen erledigt und keine übersprungen → `completed`
- sonst → `partial`

**Wiederherstellung:** Beim Start wird die neueste offene Einheit aus ihren Ereignissen rekonstruiert. Ältere offene Einheiten werden als Teiltraining abgeschlossen.

---

## 11. Sprachverarbeitung (`src/voice/*`)

**Ablauf:**
1. Text kommt aus dem Diktat, der Web Speech API oder der Tastatur.
2. Normalisieren: klein, ß → ss, Satzzeichen weg (Dezimalkomma bleibt), Einheiten vereinheitlicht.
3. Zahlwörter in Ziffern umwandeln. Abgedeckt sind 0–299, zusammengesetzte Zahlen («fünfundsiebzig»), «einhalb», «komma fünf», «zwo» und einige Mundartformen.
4. Füllwörter entfernen.
5. Regeln in fester Reihenfolge anwenden:
   1. **Sicherheit:** Symptom, Schmerz
   2. **Bestätigung:** «nein» vor «ja»; «stimmt nicht» ≠ «stimmt»
   3. **Steuerung:** Ende, Zeit, Pause, nächste Übung, überspringen, ersetzen, rückgängig, Korrektur
   4. **Pausen**
   5. **Gewicht:** halten, ±, setzen
   6. **RIR**
   7. **Dropsatz allein** («acht ohne Zusatzgewicht hinterher»)
   8. **Satz** («R mit L», «R Wdh., L», «L Kilo R mal», «R x L», «R ohne Gewicht», nur «R», Sekunden, je Seite, Satz + Dropsatz in einem)
6. **Kontext:** Nur «R» übernimmt das geplante Gewicht und markiert es als abgeleitet. Zwei nackte Zahlen werden über Plausibilität zugeordnet.
7. **Plausibilität:** Gewicht weicht > 35 % vom Plan ab, Wiederholungen > 2 × Ziel + 4, Gewicht fehlt oder ist unverständlich → Rückfrage. Bestätigt wird mit «ja» oder der Ja-Taste.

**Korpus:**
- 155 Äusserungen inkl. aller Handoff-Beispiele: 100 %
- 2'400 generierte Kombinationen: ≥ 99 %
- Sicherheitsbefehle: 100 %
- Parser-Laufzeit: < 5 ms

**Wichtig [A]:** Diese Zahlen gelten für **Text**. Wie gut das iOS-Diktat die Sprache in Text verwandelt (ausser Atem, mit Musik), misst erst der Gerätetest V1–V4.

---

## 12. Nicht-funktionale Anforderungen

| ID | Anforderung | Ziel | Stand |
|---|---|---|---|
| NF-1 | Start aus Cache bis bedienbar | < 1 s auf iPhone | Browser: 50 ms |
| NF-2 | Engine-Entscheidung | < 250 ms | < 5 ms |
| NF-3 | Tipp bis bestätigter Satz | < 200 ms | 60 ms |
| NF-4 | Sprache: Ende der Aussage bis Bestätigung | < 3 s | Parser < 5 ms; Diktat offen |
| NF-5 | JavaScript-Bundle | ≤ 100 KB gzip | 86 KB |
| NF-6 | Datenverlust bestätigter Sätze | 0 | Tests grün |
| NF-7 | Offline-Kernfunktionen | 100 % | E2E grün |
| NF-8 | Barrierefreiheit | Tippflächen ≥ 48 pt, Kontrast ≥ 4,5:1, Screenreader-Labels, `aria-live` für Meldungen | Prototyp umgesetzt, Audit P1 |
| NF-9 | Datenschutz (Schweizer DSG) | Daten nur lokal; kein Tracking; Export nur durch den Nutzer; Gesundheitsdaten nie an Dritte ohne Einwilligung | umgesetzt |
| NF-10 | Sprache | Deutsch, Schweizer Rechtschreibung (ss), englische Übungsnamen erlaubt | umgesetzt |
| NF-11 | Updates | Nie während eines Trainings; Hinweis «Neue Version bereit» | umgesetzt |
| NF-12 | Browser | iOS Safari ≥ 16.4 (Build-Ziel), empfohlen ≥ 18.4 (Wake Lock) | – |

---

## 13. Teststrategie und Testkatalog

Details und Ergebnisse: `docs/Testprotokoll.md`. Befehle:
- `npm test`: Unit, Simulation, Sprache, Daten
- `npm run e2e`: Browser inkl. Flugmodus

| Ebene | Datei | Inhalt | Anzahl |
|---|---|---|---|
| Pflichtfälle A–O + P3' + Zeit | `tests/engine.cases.test.ts` | jede Regel der Tabellen SET, PROG, TIME, CYCLE, STRAT, EMOM mit konkreten Zahlen | 53 |
| Simulation | `tests/simulation/athlete.test.ts` | 40 Verläufe × 12 Wochen, Invarianten I1–I11, Protokoll | 8 |
| Sprache | `tests/voice.test.ts` | Zahlwörter, Korpus 155, Kontrollmenge 2'400, Sicherheit, Laufzeit | 17 |
| Daten & Ablauf | `tests/data.test.ts` | Absturz, Duplikate, Parallelität, offline, Pause, Korrektur, Dropsatz, Teiltraining, EMOM, Backup, CSV | 20 |
| End-to-End | `tests/e2e/e2e.cjs` | Onboarding → Training → Sprache → Neuladen → Flugmodus → Abschluss → Historie → Backup → EMOM | 22 Prüfungen |
| Regressionen | `tests/review.test.ts` | alle Befunde der unabhängigen Code-Prüfung (§8.8) | 27 |

**Phase 0 auf dem iPhone:** `docs/Geraetetest-Phase0.md`, rund 45 min, entscheidet über PWA oder Hülle.

**Phase 3, persönlicher Feldtest (≥ 10 Einheiten), Messgrössen:**
- Anteil Empfehlungen, die du überschreibst (Ziel < 15 %)
- falsch interpretierte Spracheingaben (Ziel < 5 %)
- unnötige Rückfragen (Ziel < 1 pro Einheit)
- Zeit pro Satzerfassung
- Abweichung geplante vs. tatsächliche Dauer (Ziel ±15 %)
- Offline-Probleme
- fehlende Funktionen

Die App speichert Overrides und Datenqualität bereits, die Auswertung ist per CSV möglich.

---

## 14. Akzeptanzkriterien MVP (Handoff §22)

| Kriterium | Stand |
|---|---|
| Training im Flugmodus starten und abschliessen | ✓ E2E (Browser); iPhone: Phase 0 |
| Bestätigte Sätze dauerhaft gespeichert, kein Verlust bei Neustart | ✓ Test + E2E |
| Nächster Satz lokal empfohlen | ✓ |
| Nächste Einheit basiert auf letztem Training | ✓ Test (4/4/4/4 → 5/5/4/4) |
| Teiltrainings korrekt | ✓ Fall H |
| EMOMs korrekt dokumentiert | ✓ Fall J |
| Gewichtstypen eindeutig | ✓ |
| Kernfunktionen ohne Cloud-LLM | ✓ (kein LLM im Code) |
| Satzerfassung wenige Sekunden | ✓ 1 Tipp; Sprache: Phase 0 |
| Jede Entscheidung nachvollziehbar | ✓ I1 |
| Empfehlungen jederzeit überschreibbar | ✓ |
| Backup exportieren und erfolgreich importieren | ✓ Test + E2E |
| Engine < 250 ms | ✓ |
| ≥ 95 % Standardbefehle korrekt | ✓ Text; Diktat: Phase 0 |
| Keine kritischen Fehler in Sicherheitsszenarien | ✓ |
| Keine doppelten Satzeinträge | ✓ |

**Freigaberegel (Handoff):** Die PWA wird nicht als Endlösung freigegeben, falls zuverlässige Offline-Spracheingabe für dich unverzichtbar ist und Phase 0 V1–V4 sie nicht bestätigt. Dann folgt Stufe 2.

---

## 15. Release-Plan

| Schritt | Inhalt | Ergebnis |
|---|---|---|
| R0 (jetzt) | Prototyp auf HTTPS bereitstellen [O3], auf dem iPhone installieren, Phase-0-Checkliste | Entscheid PWA / Hülle |
| R1 MVP | Fixes aus Phase 0; Testlauf mit 3 echten Einheiten; Backup-Routine | Alltagsnutzung |
| R2 Urlaub | Urlaubs-Equipment erfassen, Vacation-Templates feinjustieren, Mobility | 4 Wochen Feldtest |
| R3 | Auswertung Feldtest; Konstanten justieren (neue Regelversion) | Engine 1.1 |
| R4 (P1) | ICS/Kurzbefehl-Erinnerungen, Trends, Zielverwaltung, Fotoimport Logbuch, optionaler KI-Coach | V1.1 |
| R5 (P2) | Capacitor-Hülle: lokale Benachrichtigungen, natives Diktat, HealthKit, WorkoutKit/Watch | V2 |

---

## 16. Risiken und verbleibende Einschränkungen

| Risiko | Wahrscheinlichkeit | Wirkung | Massnahme |
|---|---|---|---|
| Diktat ausser Atem ungenau | mittel | Logging langsamer | 1-Tipp-Erfassung ist gleichwertig; Rückfragen statt Fehlspeicherung; Hülle als Plan B |
| iOS löscht Speicher | gering (regelmässige Nutzung) | hoch | `persist()`, Backup-Erinnerung, JSON-Export |
| Keine Töne bei gesperrtem Display | sicher (Plattform) | Pausenende verpasst | Display wach halten; Hinweis in der App; Hülle |
| Sprachausgabe dämpft/pausiert Musik (Feedback F1) | sicher (Safari) | störend im Training | Sprachausgabe standardmässig aus, Töne als `ambient` mischen; Hülle mit `AVAudioSession .duckOthers` löst es vollständig |
| Dauer-Modell ungenau | mittel | Plan zu lang/kurz | Feldtest misst Abweichung; Konstanten justieren |
| Konstanten nicht wissenschaftlich gegengeprüft | mittel | suboptimale Progression | Review durch Fachperson; konservative Werte; Overrides |
| Web-Speech-Verhalten ändert sich mit iOS-Updates | mittel | gering (optional) | Diktat bleibt Hauptweg |
| Service-Worker-Updates bleiben hängen (WebKit-Bug) | mittel | alte Version | expliziter Update-Hinweis; App neu öffnen |

**Bewusste Einschränkungen V1:**
- Zielgewichtung ist kein Regler (§17 O1).
- Keine Kalender- und Health-Integration.
- Übungsbibliothek fest im Code (49 Übungen).
- Custom-Einheiten nur über Template-Wahl + Ersetzen, kein freier Editor (P1).
- Fotoimport fehlt (P1).

---

## 17. Offene Entscheidungen (mit Empfehlung)

| ID | Frage | Empfehlung |
|---|---|---|
| **O1** | Zielgewichtung 40/40/20 vs. tatsächliche Satzverteilung (6er-Zyklus 21/43/36, Ganzkörper 41/43/15) | Bei ≥ 4 Einheiten/Woche 6er-Zyklus behalten und in V1.1 pro Hauptübung einen schweren Backoff-Satz ergänzen; bei 2–3/Woche Ganzkörper (die Engine schlägt das automatisch vor) |
| ~~O2~~ | Mac vorhanden? | **Entschieden 28.11.: Ja.** Die native Hülle (Stufe 2) ist damit jederzeit möglich. Offen bleibt nur, ob das Developer Program (99 USD/Jahr) nötig ist. Kostenlose Signatur geht auch, muss aber alle 7 Tage erneuert werden. |
| **O3** | Hosting | **Entschieden: privates GitHub-Repository + GitHub Pages.** Blockiert, bis GitHub mit der Claude-Sitzung verbunden ist. Hinweis: GitHub Pages für private Repositories braucht GitHub Pro; sonst das Repository öffentlich machen (enthält nur Code, keine Trainingsdaten) oder Netlify/Cloudflare Pages nutzen. |
| ~~O4~~ | Urlaubs-Equipment | **Entschieden 28.11.: nur Körpergewicht.** Das Urlaubsprofil ist standardmässig leer. Zug ohne Geräte (Tischrudern, Handtuch-Rudern, Y-T-W) ist ergänzt und getestet. Offen: Startdatum. |
| **O5** | Historische Werte (Dips +30, Klimmzug +12,5, Zercher 90, KH 120): wie sicher? | Im Onboarding «neuer» Wert als Start; historische nur als Ziel |
| **O6** | Soll Kreuzheben als «klassisch» mit 210 s Pause bleiben, oder lieber Trap-Bar o. Ä.? | Beibehalten |

---

## Anhang A – Übungsbibliothek (Auszug)
49 Übungen mit Alternativen-Ketten, z. B.:
- Bankdrücken → Kurzhantel-Bankdrücken → Defizit-Liegestütze → Liegestütze
- Klimmzüge → Australian Pull-ups (Füsse erhöht) → Ring-Rudern → Rudern mit Band
- Zercher → Goblet Squat → Bulgarian Split Squat (KG)

Vollständig in `src/engine/library.ts`.

## Anhang B – Templates
6er-Zyklus Push A/Pull A/Legs A/Push B/Pull B/Legs B exakt nach Handoff §9. Zusätzlich:
- Ganzkörper A/B/C für 2–3 Einheiten pro Woche
- Urlaub Oberkörper / Beine & Athletik

## Anhang C – Begründungscodes
Vollständige Liste mit Klartext in `src/ui/format.ts` (`REASON_TEXT`) und Typ `ReasonCode` in `src/engine/types.ts`.
