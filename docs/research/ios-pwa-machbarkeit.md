# iOS-PWA-Machbarkeit (Stand Recherche 28.11.2026)

Quelle: Websuche (Apple Release Notes, WebKit-Bugs/Blog, MDN, caniuse, Entwicklerberichte).
Einschränkung: webkit.org/bugs.webkit.org waren nicht direkt abrufbar; Aussagen stammen aus Suchergebnissen.
Punkte mit «Gerätetest» sind widersprüchlich oder nicht belegt und werden in Phase 0 auf dem iPhone geprüft.

| Fähigkeit | Status in installierter PWA | Offline | Bemerkung |
|---|---|---|---|
| Web Speech `webkitSpeechRecognition` | Teilweise / unklar | Vermutlich nein | Jahrelang in Homescreen-Apps defekt (WebKit 225298); Berichte über Funktion ab iOS 26.6 unbestätigt. **Gerätetest** |
| Tastatur-Diktat (Mikrofon-Taste) | Funktioniert | Ja für de-DE (ab A12, Sprachmodell geladen) | de-CH on-device unbestätigt. **Gerätetest** |
| SpeechSynthesis (TTS) | Teilweise | Ja (lokale Stimmen) | Erst nach Nutzergeste; seit iOS 18 nur Basisstimmen in Safari |
| Timer/Audio im Hintergrund | Nein | – | JS wird angehalten; Audio stoppt (WebKit 198277). Kein Ton bei Displaysperre |
| Screen Wake Lock | Ja (seit iOS 18.4) | Ja | Display bleibt während Training an |
| Web Push | Ja (seit 16.4) | Nein | Nur serverseitig; keine lokal geplanten Benachrichtigungen |
| IndexedDB / Speicher | Ja | Ja | Bis ~60 % Disk; getrennt von Safari; Löschen des Icons löscht Daten |
| `storage.persist()` | Unterstützt | – | Heuristik; Bug-Bericht «immer false». **Gerätetest** |
| Service Worker | Ja | Ja | Updates können hängen bleiben → expliziter Update-Flow |
| Vibration | Nein | – | Haptik-Workaround über `<input type=checkbox switch>` (fragil) |
| Export | Teilweise | Ja | `navigator.share({files})` zuverlässig; `<a download>` unzuverlässig |
| Import | Ja | Ja | `<input type=file>` |
| ICS in Kalender | Unsicher | – | iOS 18 blockiert teils dynamische .ics. **Gerätetest** |
| Capacitor-Hülle | Ja | Ja | Lokale Benachrichtigungen, Hintergrund-Audio, natives Speech; braucht Mac + Xcode; gratis Signatur läuft nach 7 Tagen ab, 99 USD/Jahr für 1 Jahr |
| SFSpeechRecognizer on-device | de-DE ja; de-CH unbestätigt | Ja | `supportsOnDeviceRecognition` zur Laufzeit prüfen |

## Quellen
- https://firt.dev/ios-14.5/ · https://github.com/Fyrd/caniuse/pull/7609 · https://developer.apple.com/forums/thread/748048
- https://support.apple.com/en-kz/guide/iphone/aside/iphb995ad7d3/12.0/ios · https://www.apple.com/ios/feature-availability/
- https://developer.apple.com/forums/thread/764438
- https://bugs.webkit.org/show_bug.cgi?id=198277 · https://developer.apple.com/forums/thread/762582
- https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes
- https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- https://webkit.org/blog/14403/updates-to-storage-policy/ · https://bugs.webkit.org/show_bug.cgi?id=181849
- https://bugs.webkit.org/show_bug.cgi?id=199110 · https://webkit.org/blog/17333/webkit-features-in-safari-26-0/
- https://github.com/ionic-team/ionic-framework/issues/29942
- https://developer.apple.com/forums/thread/744029 · https://bugs.webkit.org/show_bug.cgi?id=234187
- https://capacitorjs.com/docs/apis/local-notifications · https://github.com/Cap-go/capacitor-speech-recognition
- https://developer.apple.com/forums/thread/731230
