# FORGE auf dem iPhone installieren

FORGE ist eine installierbare Web-App. Der App-Code muss einmal über **HTTPS** erreichbar sein. Danach läuft alles offline auf dem iPhone, und deine Trainingsdaten verlassen das Gerät nie.

## 1. Bereitstellen (einmalig, empfohlen: GitHub Pages)
1. Privates GitHub-Repository anlegen und diesen Ordner pushen.
2. Bauen: `npm install && npm run build` → Ordner `dist/`.
3. `dist/` auf GitHub Pages veröffentlichen (Settings › Pages, Quelle: GitHub Actions oder ein Branch `gh-pages` mit dem Inhalt von `dist/`).
4. Die Adresse lautet dann `https://<benutzer>.github.io/<repo>/`.

Alternativen: Netlify, Cloudflare Pages oder ein beliebiger statischer Webserver mit HTTPS. Die App nutzt relative Pfade und funktioniert in jedem Unterordner.

## 2. Installieren
1. Adresse in **Safari** öffnen (nicht in Chrome oder in einer In-App-Ansicht).
2. Warten, bis die Seite vollständig geladen ist (der Service Worker speichert alle Dateien).
3. Teilen-Symbol › **Zum Home-Bildschirm** › Hinzufügen.
4. FORGE über das neue Icon öffnen und das Onboarding durchlaufen.
5. Test: Flugmodus an, App schliessen und wieder öffnen. FORGE muss starten.

## 3. Spracheingabe einrichten
- Einstellungen › Allgemein › Tastatur › **Diktieren** einschalten.
- Sprache **Deutsch (Deutschland)** oder **Deutsch (Schweiz)** zur Tastatur hinzufügen. Offline-Diktat funktioniert ab iPhone XS / XR, sobald das Sprachmodell geladen ist. Der Hinweis «Spracheingabe wird auf dem iPhone verarbeitet» bestätigt das.
- In FORGE ins Eingabefeld tippen, Mikrofon-Taste der Tastatur drücken, sprechen, Enter.

## 4. Updates
- Neue Versionen werden beim nächsten Öffnen mit Netz geladen. FORGE zeigt dann «Neue Version bereit».
- Während eines Trainings wird nie aktualisiert.

## 5. Daten sichern
- Coach › **Sicherung exportieren** › «In Dateien sichern» (z. B. iCloud Drive).
- Mindestens wöchentlich. FORGE erinnert nach 7 Tagen.
- **Wichtig:** Wird das FORGE-Icon gelöscht, löscht iOS auch alle Daten. Vorher sichern.

## 6. Entwicklung lokal
```
npm install
npm run dev        # Entwicklungsserver
npm test           # alle Tests
npm run e2e        # Build + Browser-Test inkl. Flugmodus
```
