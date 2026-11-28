# FORGE – Personal Adaptive Training Coach

Persönlicher Trainingscoach für das iPhone: offline, lokal, ohne Konto. Er plant jede Einheit passend zu Zeit, Equipment und Leistung, begleitet Satz für Satz und schreibt die Progression nachvollziehbar fort.

## Dokumente
| Dokument | Inhalt |
|---|---|
| [docs/PRD.md](docs/PRD.md) | Vollständiges PRD: Prüfung des Handoffs, Anforderungen, Engine-Spezifikation mit Entscheidungstabellen, Datenmodell, State Machine, Tests, Roadmap, offene Entscheidungen |
| [docs/Testprotokoll.md](docs/Testprotokoll.md) | Ergebnisse: Pflichtfälle A–O, Simulation, Sprache, Daten, End-to-End |
| [docs/Geraetetest-Phase0.md](docs/Geraetetest-Phase0.md) | Checkliste für den Test auf dem iPhone |
| [docs/Installation-iPhone.md](docs/Installation-iPhone.md) | Bereitstellen und Installieren |
| [docs/research/ios-pwa-machbarkeit.md](docs/research/ios-pwa-machbarkeit.md) | Quellen zu den iOS-Fähigkeiten |

## Aufbau
```
src/engine/    Training Engine (framework-unabhängig, deterministisch, Begründungscodes)
src/voice/     Lokaler deutscher Sprach-Parser
src/workout/   Workout State Machine (Event Sourcing), Aktionen, Sprachbrücke
src/data/      IndexedDB (Dexie), Repository, Backup/CSV
src/ui/        Preact-Oberfläche
src/sw/        Service Worker (Offline)
tests/         Unit, Simulation, Sprache, Daten, End-to-End
```

## Befehle
```
npm install
npm run dev      # Entwicklung
npm test         # 131 Tests
npm run build    # Produktions-Build → dist/
npm run e2e      # Build + Browser-Test inkl. Flugmodus
```
