# Phase 0 – Gerätetest auf dem iPhone

Ziel: Klären, was nur dein iPhone beantworten kann. Danach fällt die Entscheidung PWA oder Hülle (PRD §6).
Dauer: rund 45 min. Notiere je Punkt **OK / Problem** und bei Problemen eine Zeile Beschreibung.

Vorher notieren: iPhone-Modell ______ · iOS-Version ______ · Einstellungen › Allgemein › Tastatur › Diktieren aktiv? ______

## I – Installation
| # | Schritt | Erwartung | Ergebnis |
|---|---|---|---|
| I1 | FORGE-Link in Safari öffnen, «Teilen» › «Zum Home-Bildschirm» | Icon erscheint, App öffnet ohne Safari-Leiste | |
| I2 | Onboarding ausfüllen (Körpergewicht, Equipment, Startwerte) | Heute-Screen mit Pull A | |
| I3 | App komplett schliessen (wischen), Flugmodus an, App öffnen | App startet, Daten da | |

## S – Speicher
| # | Schritt | Erwartung | Ergebnis |
|---|---|---|---|
| S1 | Coach › Daten & Sicherung: «Speicher dauerhaft» | ja oder nein notieren (iOS entscheidet selbst) | |
| S2 | Nach 7 Tagen normaler Nutzung prüfen: Daten noch da? | ja | |
| S3 | Sicherung exportieren → «In Dateien sichern» | JSON-Datei in Dateien | |
| S4 | Testweise «Sicherung wiederherstellen (ersetzen)» mit dieser Datei | alle Einheiten wieder da | |

## T – Timer, Ton, Display
| # | Schritt | Erwartung | Ergebnis |
|---|---|---|---|
| T1 | Training starten, Satz antippen | Pause läuft, Display bleibt an (iOS ≥ 18.4) | |
| T2 | Während der Pause 30 s in eine andere App, zurück | Restzeit stimmt sekundengenau | |
| T3 | Während der Pause Display sperren bis nach Pausenende, entsperren | Kein Ton während Sperre (erwartet). Nach Entsperren: «Pause vorbei seit …» korrekt. **Ist das im Alltag ok?** | |
| T4 | Ton bei 3-2-1 mit Stummschalter aus / an | Ton bei aus; bei an notieren | |
| T5 | Sprachausgabe (Coach-Meldung) | deutsche Stimme hörbar | |
| T6 | Mit AirPods / Bluetooth-Box | Töne und Sprache dort hörbar | |

## V – Sprache (die wichtigste Frage)
Im Feld «Sprechen oder tippen» die **Mikrofon-Taste der iPhone-Tastatur** nutzen. Je 10 Versuche, Treffer zählen.

| # | Bedingung | Sätze | Treffer / 10 | ⌀ Sekunden bis Bestätigung |
|---|---|---|---|---|
| V1 | Ruhig, normal atmend, Flugmodus | «acht mit zwanzig Kilo», «vier Wiederholungen fünfundsiebzig», «diesmal nur sechs» | | |
| V2 | Direkt nach einem harten Satz (ausser Atem) | dieselben | | |
| V3 | Mit Musik im Raum | dieselben | | |
| V4 | Steuerbefehle | «nächste Übung», «nur noch zehn Minuten», «eine wäre noch gegangen», «sechs mit zwanzig und acht ohne Gewicht» | | |
| V5 | Falls 🎙-Knopf in FORGE sichtbar: Web-Speech, Flugmodus | «acht mit zwanzig Kilo» | | |
| V6 | Schweizerdeutsch gesprochen (falls üblich) | «acht mit zwänzg Kilo» | | |

**Grenzwerte:** ≥ 9/10 in V1 und ≥ 8/10 in V2–V4, ⌀ ≤ 3 s → PWA reicht. Darunter → Hülle mit nativer Erkennung prüfen (PRD §6), oder akzeptieren, dass die 1-Tipp-Erfassung der Hauptweg ist.

## B – Bedienung im Training
| # | Prüfung | Ergebnis |
|---|---|---|
| B1 | Gewicht und Ziel aus 1,5 m lesbar? | |
| B2 | Satz mit verschwitzter Hand in einem Tipp erfasst? | |
| B3 | Unnötige Rückfragen pro Einheit (Anzahl) | |
| B4 | Einhändig bedienbar? | |
| B5 | Was hat gefehlt oder gestört? | |

## Entscheidung
- [ ] PWA bleibt Hauptlösung (alle Grenzwerte erfüllt oder Abweichungen akzeptiert)
- [ ] Hülle (Capacitor) einplanen wegen: ________________
