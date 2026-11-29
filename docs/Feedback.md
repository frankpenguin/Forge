# Feedback aus dem Praxistest

Laufende Liste. Status: offen · in Arbeit · behoben (Gerätetest ausstehend) · bestätigt.

| # | Datum | Feedback | Ursache | Massnahme | Status |
|---|---|---|---|---|---|
| F1 | 29.11.2026 | Musik (Spotify o. Ä.) geht aus, wenn FORGE im Vordergrund ist, vor allem bei Sprachausgabe, manchmal auch ohne. | a) Beim ersten Tippen wurde eine stumme Sprachausgabe zum «Aufwärmen» abgespielt, die iOS-Musik stoppt. b) Safari-Sprachausgabe dämpft oder pausiert andere Musik (WebKit-Bugs 278598, 218815). c) Audio-Session war nicht als «mischbar» deklariert. | Stumme Sprachausgabe entfernt. Audio-Session auf `ambient` (Töne mischen sich mit Musik, ab iOS 16.4). Sprachausgabe standardmässig **aus**, Signaltöne einzeln abschaltbar. Endgültige Lösung nur nativ: `AVAudioSession` mit `.mixWithOthers` bzw. `.duckOthers` (Musik kurz leiser statt Stopp). | behoben (Gerätetest ausstehend) |
| F2 | 29.11.2026 | Interface noch zu komplex. | Prototyp zeigt viele Informationen und Optionen gleichzeitig. | Eigener Überarbeitungsschritt (später): weniger pro Screen, Fokus auf Gewicht/Ziel/Timer, Optionen ausblenden. | offen (bewusst später) |
| F3 | 29.11.2026 | Klarere Trennung: **Trainieren** (App sagt nur, was jetzt zu tun ist und wie viel) vs. **Planen/Einstellungen** (aktuelles Training prüfen, Übungen und Gewichte anpassen, Plan der nächsten Wochen sehen und ändern, Ziele und Soll-Progression vor Augen). | Prototyp mischt Ausführung und Konfiguration auf denselben Screens. | Konzept vor Umsetzung (siehe unten). Zusammen mit F2 angehen. | offen (Konzept) |
| F4 | 29.11.2026 | Training als **Sequenz** denken: jeweils nur der aktuelle Satz im Fokus (z. B. «Übung 3/5 · Satz 1/3 · Australian Pull-ups», Gewicht und Ziel gross), statt alles auf einem Screen. Bug: Beim Wechsel zur neuen Übung stand noch die Meldung zum letzten Satz der Vorübung («… mit 55 Kilo erfasst»). | Ein Screen für alles; Coach-Meldung war nicht an die Übung gebunden. | Bug behoben: Meldung erscheint nur noch bei ihrer Übung. Sequenz-Ansicht (Satz → Pause → nächster Satz → Übungswechsel als eigene Schritte) ins Konzept F2/F3 aufgenommen. | Bug behoben (Gerätetest ausstehend) · Konzept offen |
| F5 | 29.11.2026 | Band-Curls liessen sich nicht durch Curls mit Gewicht ersetzen, weil keine Kurzhanteln erfasst sind, obwohl behelfsmässige Gewichte möglich sind. | Ersatz bot nur Übungen mit erfasstem Equipment an. | «Übung ersetzen» zeigt zusätzlich «Weitere – Equipment nicht erfasst» (gleiche Muskelgruppe). Gewicht lässt sich durch Antippen der Zahl direkt eingeben (z. B. 7 kg Wasserkanister). | behoben (Gerätetest ausstehend) |
| F6 | 29.11.2026 | Spracheingabe für Wiederholungen wird kaum gebraucht. Sinnvoll wäre sie erst, wenn sich die **ganze App per Sprache** bedienen liesse. | 1 Tipp ist schneller als Diktat (Feld antippen, Mikrofon, sprechen, senden). | **Erst besprechen, nicht bauen.** Optionen siehe unten. | offen (Diskussion) |
| F7 | 29.11.2026 | Nach dem Training Ergänzungen machen können (z. B. 3 Sätze Curls mit Gewicht statt wie geplant ohne). | Historie war nur editier-/löschbar, nicht ergänzbar. | «+ Satz nachtragen» im Abschluss-Screen und bei jeder Einheit im Verlauf: Übung (auch ausserhalb des Plans), Wdh., Gewicht, Anzahl gleicher Sätze, optional RIR. Fliesst sofort in Progression und Recap. | behoben (Gerätetest ausstehend) |
| F8 | 29.11.2026 | Coach-Recap: Was bedeutet das Training für dieses und das nächste Training? Vermutung: braucht LLM. | Die Engine berechnet das bereits regelbasiert, es wurde nur nicht angezeigt. | «Coach-Recap: nächstes Mal» im Abschluss und im Verlauf: pro Übung heute → nächstes Ziel mit Begründung, plus nächste Einheit im Zyklus. Offline, ohne KI. Optional später (P1): KI formuliert einen Fliesstext-Rückblick und beantwortet Fragen, auf Basis dieser Fakten. | behoben (Gerätetest ausstehend); KI-Teil offen |

## Gerätetest zu F1
1. Spotify/Apple Music starten, FORGE öffnen, Training starten, einen Satz antippen. **Musik muss weiterlaufen.**
2. Pausenende abwarten: Signalton hörbar, **Musik läuft weiter.**
3. Coach › «Gesprochene Coaching-Hinweise» einschalten, Satz erfassen: Musik wird leiser oder pausiert kurz (bekannte iOS-Grenze). Läuft sie danach von selbst weiter?
Ergebnis von 3 entscheidet mit, ob die native App (Stufe 2) vorgezogen wird.

## Konzeptskizze zu F2/F3 (noch nicht entschieden)

**Training als Sequenz (F4):** Jeder Schritt ist ein eigener, ruhiger Screen:
1. **Satz:** Übung, Satz x/y, Gewicht, Ziel – Wiederholungen antippen.
2. **Pause:** grosser Timer, darunter nur «nächster Satz: Gewicht × Ziel».
3. **Übungswechsel:** kurze Zwischenkarte «Als Nächstes: Australian Pull-ups, 3 × 10–15», ggf. Aufwärmsätze.
4. **Abschluss.**
Rückmeldungen des Coachs erscheinen kurz im Übergang und verschwinden dann.

**Zwei klar getrennte Bereiche:**

1. **Trainieren** (Standard beim Öffnen): ein grosser Knopf «Start». Während des Trainings nur das Nötigste: Übung, Gewicht, Ziel, Timer, Satz antippen. Keine Einstellungen; Ausnahmen (Zeit knapp, Schmerz, Übung tauschen) hinter einem einzigen Knopf.
2. **Plan** (bewusst aufgesucht):
   - **Heute:** die nächste Einheit ansehen und vorab anpassen (Übung tauschen, Gewicht ändern).
   - **Vorschau:** die nächsten 2–4 Wochen bzw. 6–12 Einheiten als Liste mit voraussichtlichen Lasten.
   - **Ziele:** pro Hauptübung Ziel, aktueller Stand und Soll-Kurve («wo ich stehen sollte»).
   - **Einstellungen:** Übungen, Equipment, Zyklus, Zielgewichtung, Töne/Sprache, Backup.

**Fachlicher Hinweis zur Vorschau:** FORGE plant nicht an Wochentage gebunden und passt jede Einheit an die tatsächliche Leistung an. Eine Vorschau ist deshalb eine **Prognose**, keine feste Vorgabe: «bei planmässigem Fortschritt». Abweichungen davon sind normal und kein Fehler. Manuelle Änderungen im Plan werden als Override gespeichert und haben Vorrang.

**Technisch** ist das gut machbar: Die Engine kann die nächsten Einheiten simulieren (gleiche Regeln, angenommene Zielerreichung), und Overrides gibt es bereits.

## Diskussionsgrundlage zu F6: Sprachbedienung

**Warum Diktat pro Satz wenig bringt:** Feld antippen, Mikrofon, sprechen, senden – das sind mehr Schritte als ein Tipp auf die Wiederholungszahl.

**Was «ganze App per Sprache» bräuchte:**
- **Freihändiges Zuhören** («Hey FORGE …» oder dauerhaft offenes Mikrofon während des Trainings). In einer Web-App auf iOS praktisch nicht möglich: kein Dauer-Mikrofon, kein Weckwort, Web-Speech in Homescreen-Apps unzuverlässig.
- **Native App** (Mac vorhanden): Apple-Spracherkennung auf dem Gerät, offline, Deutsch. Dauerhaft zuhören ist möglich, kostet aber Akku und ist mit Musik/Kopfhörern heikel.
- **Siri/Kurzbefehle (App Intents, nativ):** «Siri, FORGE: acht Wiederholungen» – funktioniert auch bei gesperrtem Display und mit AirPods. Wahrscheinlich der realistischste Weg zu echter Freihand-Bedienung.

**Fragen an dich:**
1. In welchen Momenten willst du nicht aufs Handy schauen oder tippen? (zwischen Sätzen, mit Kreide an den Händen, Handy weit weg …)
2. Trägst du beim Training AirPods? Dann wäre Siri über die AirPods sehr naheliegend.
3. Reicht dir «Sprache nur zum Erfassen und für Ausnahmen» (Satz, «nur noch 10 Minuten», «Schulter tut weh»), oder soll auch Navigation per Sprache gehen?

Bis zur Entscheidung bleibt die Spracheingabe als optionales Feld bestehen; sie kann im UI-Umbau (F2) auch ganz ausgeblendet werden.
