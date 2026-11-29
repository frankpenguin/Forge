# Feedback aus dem Praxistest

Laufende Liste. Status: offen · in Arbeit · behoben (Gerätetest ausstehend) · bestätigt.

| # | Datum | Feedback | Ursache | Massnahme | Status |
|---|---|---|---|---|---|
| F1 | 29.11.2026 | Musik (Spotify o. Ä.) geht aus, wenn FORGE im Vordergrund ist, vor allem bei Sprachausgabe, manchmal auch ohne. | a) Beim ersten Tippen wurde eine stumme Sprachausgabe zum «Aufwärmen» abgespielt, die iOS-Musik stoppt. b) Safari-Sprachausgabe dämpft oder pausiert andere Musik (WebKit-Bugs 278598, 218815). c) Audio-Session war nicht als «mischbar» deklariert. | Stumme Sprachausgabe entfernt. Audio-Session auf `ambient` (Töne mischen sich mit Musik, ab iOS 16.4). Sprachausgabe standardmässig **aus**, Signaltöne einzeln abschaltbar. Endgültige Lösung nur nativ: `AVAudioSession` mit `.mixWithOthers` bzw. `.duckOthers` (Musik kurz leiser statt Stopp). | behoben (Gerätetest ausstehend) |
| F2 | 29.11.2026 | Interface noch zu komplex. | Prototyp zeigt viele Informationen und Optionen gleichzeitig. | Eigener Überarbeitungsschritt (später): weniger pro Screen, Fokus auf Gewicht/Ziel/Timer, Optionen ausblenden. | offen (bewusst später) |

## Gerätetest zu F1
1. Spotify/Apple Music starten, FORGE öffnen, Training starten, einen Satz antippen. **Musik muss weiterlaufen.**
2. Pausenende abwarten: Signalton hörbar, **Musik läuft weiter.**
3. Coach › «Gesprochene Coaching-Hinweise» einschalten, Satz erfassen: Musik wird leiser oder pausiert kurz (bekannte iOS-Grenze). Läuft sie danach von selbst weiter?
Ergebnis von 3 entscheidet mit, ob die native App (Stufe 2) vorgezogen wird.
