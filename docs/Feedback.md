# Feedback aus dem Praxistest

Laufende Liste. Status: offen · in Arbeit · behoben (Gerätetest ausstehend) · bestätigt.

| # | Datum | Feedback | Ursache | Massnahme | Status |
|---|---|---|---|---|---|
| F1 | 29.11.2026 | Musik (Spotify o. Ä.) geht aus, wenn FORGE im Vordergrund ist, vor allem bei Sprachausgabe, manchmal auch ohne. | a) Beim ersten Tippen wurde eine stumme Sprachausgabe zum «Aufwärmen» abgespielt, die iOS-Musik stoppt. b) Safari-Sprachausgabe dämpft oder pausiert andere Musik (WebKit-Bugs 278598, 218815). c) Audio-Session war nicht als «mischbar» deklariert. | Stumme Sprachausgabe entfernt. Audio-Session auf `ambient` (Töne mischen sich mit Musik, ab iOS 16.4). Sprachausgabe standardmässig **aus**, Signaltöne einzeln abschaltbar. Endgültige Lösung nur nativ: `AVAudioSession` mit `.mixWithOthers` bzw. `.duckOthers` (Musik kurz leiser statt Stopp). | behoben (Gerätetest ausstehend) |
| F2 | 29.11.2026 | Interface noch zu komplex. | Prototyp zeigt viele Informationen und Optionen gleichzeitig. | Eigener Überarbeitungsschritt (später): weniger pro Screen, Fokus auf Gewicht/Ziel/Timer, Optionen ausblenden. | offen (bewusst später) |
| F3 | 29.11.2026 | Klarere Trennung: **Trainieren** (App sagt nur, was jetzt zu tun ist und wie viel) vs. **Planen/Einstellungen** (aktuelles Training prüfen, Übungen und Gewichte anpassen, Plan der nächsten Wochen sehen und ändern, Ziele und Soll-Progression vor Augen). | Prototyp mischt Ausführung und Konfiguration auf denselben Screens. | Konzept vor Umsetzung (siehe unten). Zusammen mit F2 angehen. | offen (Konzept) |

## Gerätetest zu F1
1. Spotify/Apple Music starten, FORGE öffnen, Training starten, einen Satz antippen. **Musik muss weiterlaufen.**
2. Pausenende abwarten: Signalton hörbar, **Musik läuft weiter.**
3. Coach › «Gesprochene Coaching-Hinweise» einschalten, Satz erfassen: Musik wird leiser oder pausiert kurz (bekannte iOS-Grenze). Läuft sie danach von selbst weiter?
Ergebnis von 3 entscheidet mit, ob die native App (Stufe 2) vorgezogen wird.

## Konzeptskizze zu F2/F3 (noch nicht entschieden)

**Zwei klar getrennte Bereiche:**

1. **Trainieren** (Standard beim Öffnen): ein grosser Knopf «Start». Während des Trainings nur das Nötigste: Übung, Gewicht, Ziel, Timer, Satz antippen. Keine Einstellungen; Ausnahmen (Zeit knapp, Schmerz, Übung tauschen) hinter einem einzigen Knopf.
2. **Plan** (bewusst aufgesucht):
   - **Heute:** die nächste Einheit ansehen und vorab anpassen (Übung tauschen, Gewicht ändern).
   - **Vorschau:** die nächsten 2–4 Wochen bzw. 6–12 Einheiten als Liste mit voraussichtlichen Lasten.
   - **Ziele:** pro Hauptübung Ziel, aktueller Stand und Soll-Kurve («wo ich stehen sollte»).
   - **Einstellungen:** Übungen, Equipment, Zyklus, Zielgewichtung, Töne/Sprache, Backup.

**Fachlicher Hinweis zur Vorschau:** FORGE plant nicht an Wochentage gebunden und passt jede Einheit an die tatsächliche Leistung an. Eine Vorschau ist deshalb eine **Prognose**, keine feste Vorgabe: «bei planmässigem Fortschritt». Abweichungen davon sind normal und kein Fehler. Manuelle Änderungen im Plan werden als Override gespeichert und haben Vorrang.

**Technisch** ist das gut machbar: Die Engine kann die nächsten Einheiten simulieren (gleiche Regeln, angenommene Zielerreichung), und Overrides gibt es bereits.
