# Zuhause: Scrollen und überlappende Leisten · 8. November 2026

Die gemeldeten Verschiebungen wurden nachvollzogen und korrigiert. Geändert wurden das Layout der Zuhause-Hülle und die gemeinsame Einbettungs-/Navigationslogik. Garten und Rezepte erhalten neue Versionsadressen dieser gemeinsamen Dateien. Es gab keine Änderungen an Benutzerdaten, Fotos, Zugriffsrechten oder Datenbankregeln.

## Gefundene Ursachen und Korrekturen

| Befund | Vorher | Jetzt |
| --- | --- | --- |
| Verschiedene Bezugshöhen der beiden unteren Leisten | Bei 844 px Layout-Höhe und 744 px sichtbarer Höhe lag die Bereichsleiste bei y=671–744, die schwebende Navigation bei y=712–766: Überlappung. | Beide Leisten und der Inhalt folgen derselben sichtbaren Höhe und demselben vertikalen Versatz. |
| Automatisches Scrollen bei jeder Größenänderung eines eingebetteten Fensters | Ein früher fokussiertes Feld zog den Inhalt zurück. Im Vergleichstest sprang der Scrollstand von 533 auf 322 px. | Normales Vergrößern/Verkleinern erhält die gewählte Scrollposition. Nur beim Öffnen der Bildschirmtastatur darf ein verdecktes Eingabefeld einmal sichtbar gemacht werden. |
| „Start“ setzte den falschen Scrollcontainer zurück | `window.scrollTo` änderte den eigentlichen Inhaltsbereich nicht; im Test blieben 693 px Scrollstand erhalten. | `#main` wird auf den Seitenanfang gesetzt. |
| Querformat mit niedriger Fensterhöhe | Die 54 px hohe Navigation ragte um 6 px in den Inhalt. | Die vollständige Navigation passt in die vorhandene untere Zeile. |
| Äußere Seite konnte zusätzlich zu inneren Bereichen bewegt werden | Mehrere Positionierungs-/Scrollbezüge waren möglich. | Die Zuhause-Hülle ist fest; der Inhalt scrollt in seinem vorgesehenen Bereich. |

Beim Vergrößern per Pinch-Zoom wird die App nicht auf die verkleinerte sichtbare Teilfläche zusammengeschoben. Die Sicherheitsprüfung für Nachrichten zwischen Zuhause und eingebetteter App bleibt erhalten: gleicher Ursprung, tatsächliches Elternfenster und aktive App.

## Prüfung

- **15/15 Scroll-/Größenkombinationen bestanden:** Chromium 156, Firefox 157 und WebKit 27.2; jeweils 320×740, 390×844, 430×932, 844×390 und 1280×900.
- Geprüft: Scrollen bis zum Footer, feste obere/untere Leisten, erreichbare letzte Schaltfläche, Hilfedialog ohne bewegten Hintergrund, alle drei eingebetteten Apps, „Start“, Browserleisten-Verkleinerung, vertikaler Viewport-Versatz, Pinch-Zoom, simulierte Tastatur und Drehung zwischen Hoch-/Querformat.
- Zusätzlich **12/12 Kombinationen** mit synthetisch angemeldetem Tagebuch in vier Größen und drei Browser-Engines: Scrollen innerhalb des Rahmens, Menüseitenwechsel sowie Erhalt eines ungespeicherten Entwurfs beim Wechsel zu Zuhause und zurück. Dafür wurde die bestehende künstliche Daten-/Sitzungsfixture aus `diary-flow.mjs` verwendet.
- Vorhandener allgemeiner öffentlicher Browsercheck in Chromium: **20/20 Kombinationen** für Zuhause, Garten, Rezepte und Tagebuch. Dazu gehören Designs, Hilfethemen, Installation, App-Wechsel, Verlauf und gesperrte Privatfunktionen.
- Bestehende Unit-Testdateien bestanden; zusätzlich prüft der Frame-Policy-Test, dass fremde, inaktive oder unnötige Keyboard-Nachrichten keine Scrollbewegung auslösen.
- Unabhängige Prüfung des Layout-/JavaScript-Diffs durch einen zweiten Agenten.

Der dauerhaft gespeicherte Regressionstest heißt `test/browser/hub-scroll-regression.mjs` (`npm run test:hub-scroll` im Browser-Testordner). Echte Backendzugriffe sind dabei abgefangen. Es wurden keine echten Konten angemeldet, Einträge gespeichert oder Anbieteranfragen ausgelöst.

## Einordnung der Browserdiagnostik und Grenzen

WebKit 27.2 meldet selbst bei einem ansonsten leeren Dokument mit strenger CSP ein natives `<select>` als `style-src-attr`. Auch das bloße `document.createElement('select')` ohne Einfügen in die Seite reicht aus. Das wurde unabhängig von den Apps nachgewiesen; Chromium zeigt diese Meldung im gleichen Minimalfall nicht. Pro Tagebuch-Testlauf wurden 15 solche Meldungen gesondert protokolliert. Die Produktions-CSP wurde **nicht gelockert**. Der Minimalnachweis ist `test/browser/webkit-csp-probe.mjs`.

Screenshots werden nach der CSP-Prüfung aufgenommen, weil Playwright in WebKit durch seine eigene temporäre Formatierung eine zusätzliche `style-src-elem`-Meldung erzeugt. Firefox kann außerdem einen vom Supabase-SDK abgefangenen LockManager-Konflikt im Browserprotokoll melden; tatsächliche JavaScriptfehler und nicht abgefangene Promise-Fehler bleiben Testfehler.

Browserleisten, Tastatur und Zoom wurden über kontrollierte VisualViewport-Änderungen geprüft. Das ersetzt keinen Test auf jedem physischen Smartphone und keiner bestimmten iOS-/Android-Version. Eine Drehung während bereits aktivem Pinch-Zoom wurde nicht geprüft; die App-Höhe wird beim Ende des Zooms neu abgeglichen. Normale Drehung und normales Zoomen wurden getrennt getestet.
