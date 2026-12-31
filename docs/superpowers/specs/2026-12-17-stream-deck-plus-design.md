# VibeTribe – Stream Deck + als zweites Gerät (Design)

- **Stand:** 2026-12-31, Revision 3. Umgesetzt sind Schritte 1–4 aus §9, auf VibeTribe 2.0 übertragen; Regler 1 (Sessions) folgt §13 und ist am Gerät noch nicht geprüft. Regler 2 blättert seit 2026-12-31 durch drei Ansichten ([Limit-Vorschau](2026-12-31-limit-forecast-design.md), englisch); die Zeile „Limits“ in §4 beschreibt nur die erste. Dateinamen in §5 stammen aus Version 1.3.
- **Bezug:** [Design-Spezifikation v1](2026-10-10-vibetribe-design.md), vor allem §5 (Aufmerksamkeit, Bildbudget), §6 (Aktionen, Belegung, Slots), §7 (Limits), §12 (Kachel-Vertrag); [macOS](2026-12-06-macos-design.md); ADR 0001, 0005, 0025
- **Kennzeichnung:** **[Nutzer]** hat der Nutzer entschieden. **[Claude]** hat Claude entschieden; der Builder darf es nur mit Begründung ändern. **[Gerät]** wird am echten Stream Deck + geprüft (§10). Was in §12 steht, ist dem Builder überlassen.

## 1. Warum

Der Nutzer hat ein Stream Deck + (8 Tasten 4 × 2, 4 Drehregler, Touch-Streifen 800 × 100 px) und will VibeTribe darauf nutzen. Das MK.2 bleibt unterstützt. **[Nutzer]** Der Fork wird nur für den Nutzer gebaut, nicht für das Original-Repo oder den Marketplace. **[Nutzer]**

Der Nutzer kann nur am Stream Deck + prüfen, nicht am MK.2 oder an anderen Geräten. Für das MK.2 sichern deshalb allein die Tests, dass sich nichts ändert. **[Nutzer]**

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**

1. Ein mitgeliefertes Profil für das Stream Deck + (`DeviceType` 7): Sessions auf den Tasten, Limits, Extra Usage und Status im Touch-Streifen. **[Nutzer: Vorschlag angenommen]**
2. Ein Drehregler blättert durch alle Sessions; der Streifen darüber zeigt die gewählte Session, Drücken öffnet sie. **[Nutzer: Vorschlag angenommen]**
3. Die Live-Taste `VibeTribe` wechselt auch auf dem Stream Deck + ins mitgelieferte Profil (heute Alert, weil `device.type` ≠ 0).

**Nicht-Ziele (diese Version)**

- Pipelines-Profil für das Stream Deck +. Die Pipeline-Aktionen bleiben Tasten und lassen sich frei platzieren.
- Seitenwechsel der Tasten per Regler (`switchToProfile(gerät, profil, seite)`). Die Slot-Zuordnung kann Seiten schon (§6.3 v1); Kandidat für später, wenn sechs Slots plus Regler nicht reichen.
- Andere Geräte mit Reglern oder Streifen (Stream Deck Neo, Studio).
- Marketplace-Medien, Store-Text, README-Bilder für das Stream Deck +.

**Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)**

1. Das MK.2 ändert sich: anderes Verhalten, andere Bilder, anderes mitgeliefertes Profil (Datei byte-gleich), neue Fehler.
2. Gerätweichen (`deviceType === 7`) verstreut über `deck`, `render` und `core`.
3. Der Streifen überschreitet das Bildbudget (§5 v1) oder bewegt sich, ohne dass jemand wartet.
4. Text im Streifen ist am Gerät nicht lesbar.

## 3. Ansätze

| | Ansatz | Abwägung |
|---|---|---|
| A | Streifen mit eingebauten Layouts (`$B1`, `$C1`: Text, Balken) | wenig Code, aber Elgatos Schrift und Farben; Zustandsfarbe, Symbol und Abzeichen passen nicht hinein; Aussehen weicht vom Rest ab |
| **B** | **Eigenes Layout mit einer Pixmap über die ganze Fläche (200 × 100), Bild als SVG aus `render`** | **gleiche Bildsprache und gleicher Weg wie die Tasten (SVG-Data-URL, Scheduler, Snapshots); `tiles:measure` gilt auch hier** |
| C | Tasten-Kacheln unverändert in den Streifen skalieren | 144 × 144 passt nicht in 200 × 100 |

Gewählt: **B**. **[Claude]** **[Gerät, 2026-12-17]** Eine Pixmap im eigenen Layout zeigt SVG-Data-URLs (base64 und URL-kodiert) und PNG am Stream Deck + an (Probe `probes/streamdeck-plus-strip`).

## 4. Was der Nutzer sieht

```
┌──────────┬──────────┬──────────┬──────────┐
│  Back    │  Inbox   │  Slot 1  │  Slot 2  │
├──────────┼──────────┼──────────┼──────────┤
│  Slot 3  │  Slot 4  │  Slot 5  │  Slot 6  │
├──────────┴──┬───────┴──┬───────┴──┬───────┤
│ Sessions    │ Limits   │ Extra    │ Status │   Touch-Streifen, je 200 × 100
│ 3/7 ⚠ Input │ 5h ▓▓░ 42│ €12/€50  │ ok     │
└─────(1)─────┴───(2)────┴───(3)────┴──(4)───┘   Drehregler
```

**Tasten [Claude]:** Back, Inbox und sechs Slots, Kacheln wie auf dem MK.2 (144 × 144; die App skaliert auf die Tastengröße des Stream Deck +). Status, 5h, Woche und Extra wandern in den Streifen, damit sechs Slots bleiben.

**Regler und Streifen [Claude]:**

| Regler | Streifen | Drehen | Drücken / Tippen | Lang tippen |
|---|---|---|---|---|
| 1 **Sessions** | gewählte Session: Position `3/7`, Titel (1 Zeile), Zustandssymbol und -wort, Uhr, Herkunfts-Abzeichen; dicker Rahmen in der Zustandsfarbe, solange sie Aufmerksamkeit braucht; ohne Sessions `No sessions` | eine Session weiter bzw. zurück, ohne Umlauf (am Ende bleibt es stehen) | Sprung zur Session und „gesehen“ (wie Slot) | quittieren ohne Springen (wie Slot lang) |
| 2 **Limits** | 5h und Woche als zwei Balken mit %, Tempo-Markierung und Reset-Zeit; Farbstufen §7.3 v1; `As of 14:32`, `Sign in`, `No window` wie auf den Tasten | — | sofort neu laden (wie 5h-Taste) | — |
| 3 **Extra** | Betrag / Limit, Balken, `As of`, `Disabled` | — | Usage-Seite öffnen (wie Extra-Taste) | — |
| 4 **Status** | WIN/WSL/MAC, REM, LIM mit `ok`/`stale`/`down`/`off`, Hinweise (`Setup`, `Port in use`) | — | alle Quellen 5 s zeigen (wie Status kurz) | Debug-Seite öffnen (wie Status lang) |

**Sessions-Regler im Detail [Claude]:**

- Liste: alle Sessions in der Reihenfolge der Inbox (`compareSeverity`), also wer wartet zuerst.
- Die Auswahl hängt an der Session-Id, nicht an der Position: Ändert sich die Liste, bleibt die gewählte Session gewählt. Verschwindet sie, rückt die nächste in der Liste nach.
- 15 s nach der letzten Bedienung springt die Auswahl zurück auf die dringendste Session. Ohne Bedienung zeigt der Regler also immer, wer am längsten wartet.
- Die Auswahl ist Zustand des Plugins, nicht von `core`; die Reihenfolge kommt aus `core`.

**Bewegung [Claude]:** Der Streifen atmet nie. Er zeigt Aufmerksamkeit nur ruhig (Rahmen, Tönung, Uhr). Bewegung bleibt bei den Tasten (§5 v1).

## 5. Architektur

- **`core`:** keine Änderung an der Domäne. Neu höchstens eine reine Funktion für die Regler-Auswahl (Liste, gewählte Id, Drehschritte, Zeit der letzten Bedienung → neue Id), getestet mit Uhrsprüngen, leeren Listen, verschwundener Auswahl.
- **`render`:** neue Renderer für 200 × 100 (`stripSessions`, `stripLimits`, `stripExtra`, `stripStatus`), Variante comfortable. Gemeinsame Bausteine (Symbole, Abzeichen, Farben, `format.ts`) werden wiederverwendet, nicht kopiert. Kein Wissen über Regler oder SDK.
- **`plugin`:**
  - Eine Art „Fläche“ mehr neben der Taste: Ein Regler bekommt sein Bild über `setFeedback({ canvas: <data-url> })` statt `setImage`. Die Naht liegt in `sdk/surface.ts` und `DeckSurface` (eine Methode `setStrip` o. ä.); `deck` entscheidet nach Rolle, nicht nach Gerät.
  - Der Scheduler zählt Streifenbilder wie Tastenbilder (Bildbudget 10/s gesamt, §5 v1).
  - Gerätewissen steht an einer Stelle: eine Tabelle Gerätetyp → mitgeliefertes Profil (0 → `profiles/VibeTribe`, 7 → `profiles/VibeTribe Plus`). `tiles.ts` und `actions.ts` fragen diese Tabelle statt `BUNDLED_PROFILE_DEVICE_TYPE`.
- **Manifest:**
  - neue Aktionen `dev.h2k.vibetribe.sessions-dial` und `dev.h2k.vibetribe.limits-dial` mit `Controllers: ["Encoder"]`, eigenem Layout (`layouts/strip.json`: eine Pixmap `canvas` 0, 0, 200, 100) und `TriggerDescription`;
  - `extra` und `status` bekommen zusätzlich `Encoder` (dieselbe Aktion, auf einem Regler mit Streifenbild);
  - neuer Profil-Eintrag `profiles/VibeTribe Plus`, `DeviceType` 7, sonst wie §6.1 v1 (`DontAutoSwitchWhenInstalled`, `AutoInstall: false`, `Readonly: false`).
- **`scripts/bundled-profile.ts`:** erzeugt das Stream-Deck-+-Profil zusätzlich (Tasten und Regler, `Controllers` mit `Keypad` und `Encoder`). Das MK.2-Profil bleibt byte-gleich (Test vergleicht den Hash).

## 6. Kachel-Vertrag für den Streifen

- Format 200 × 100 px je Regler, 1 : 1 auf dem Gerät (keine Verkleinerung wie bei den Tasten).
- **Mindestschrift 12 px [Nutzer, am Gerät geprüft 2026-12-17]:** 12 px sind am Stream Deck + aus normaler Sitzentfernung gut lesbar. Titel 18 px, Zustandswort 16 px, Detailzeilen 14 px; 12 px nur für Nebensachen (Position `3/7`, `As of`).
- Sonst wie §12 v1: keine Filter, keine Webfonts, keine externen Ressourcen, aller Text escaped, jeder Zustand dreifach codiert (Farbe, Symbol, Wort).
- Der Rand: der Streifen hat keine Gehäusekante zwischen den Reglern; ein Rahmen sitzt 2 px innen, damit benachbarte Rahmen nicht verschmelzen.
- `pnpm tiles:measure` misst die Streifenbilder mit (alle Zustände, lange Titel, große Beträge).

## 7. Fehler

- Eine Regler-Aktion auf einem Gerät ohne Streifen kann es nicht geben (`Controllers: ["Encoder"]`).
- `setFeedback` scheitert: Logzeile, kein Wurf (wie `setImage`).
- Live-Taste auf einem Gerät ohne Profil-Eintrag (weder 0 noch 7): Alert und Logzeile wie bisher.

## 8. Tests

- `core`: Regler-Auswahl (Drehen über die Enden, Liste ändert sich, Auswahl verschwindet, 15-s-Rücksprung, Uhr läuft rückwärts).
- `render`: Datei-Snapshots aller Streifenbilder (Zustände, `Sign in`, `As of`, `No sessions`, Status-Zustände); bestehende Snapshots bleiben unverändert.
- `plugin`: Regler-Ereignisse (Drehen, Drücken, Tippen, lang Tippen) mit gefälschtem SDK; Profil-Tabelle (0, 7, unbekannt); Budget mit Tasten und Streifen gemischt.
- Profil: Stream-Deck-+-Profil hat 8 Tasten und 4 Regler mit den Aktionen aus §4; MK.2-Profil byte-gleich zum bisherigen Hash.
- Keine Tests berühren Ports, echte Ordner oder Geräte (Regeln aus AGENTS.md).

## 9. Reihenfolge der Umsetzung

Jeder Schritt mit eigenen Tests, `pnpm check` grün, ein PR pro Schritt.

1. **Prüfung am Gerät (§10, Punkte 1–2)** mit einer Wegwerf-Version: Pixmap mit SVG, Modellkennung und Aufbau eines exportierten Stream-Deck-+-Profils. Ergebnis entscheidet über Ansatz B und den Profil-Generator.
2. **Profil und Tasten:** Profil-Tabelle, Live-Taste auf dem Stream Deck +, Profil `VibeTribe Plus` mit Tasten (Regler zunächst leer).
3. **Streifen:** `setStrip`-Naht, Layout, Renderer und Aktionen für Limits, Extra, Status. Umgesetzt 2026-12-17; Drücken und Tippen gelten wie ein Tastendruck (Regler 600 ms halten oder lang tippen = lang), Regler 1 bleibt bis Schritt 4 leer.
4. **Sessions-Regler:** Auswahl in `core`, Renderer, Drehen/Drücken/Tippen.
5. **Am Gerät prüfen** (§10 Rest), nachschärfen, Doku (`development.md`, README-Abschnitt).

## 10. Prüfungen am Gerät (Stream Deck +)

Der Nutzer prüft am eigenen Gerät; Claude baut und paketiert, installiert wird nur mit Zustimmung (AGENTS.md).

1. ~~Eine Pixmap im eigenen Layout zeigt eine SVG-Data-URL 200 × 100 an.~~ Erledigt 2026-12-17: SVG und PNG werden angezeigt. Nebenbei: Ohne `CategoryIcon` im Manifest lehnt die App ein Plugin ab („category icon not defined“), obwohl `streamdeck validate` es durchlässt.
2. Ein in der App angelegtes und exportiertes Stream-Deck-+-Profil: Modellkennung, `Controllers`-Aufbau für Regler. Nur Struktur, keine Inhalte.
3. Lesbarkeit: ~~Mindestschrift im Streifen~~ (erledigt, 12 px), Kacheln auf den Tasten (Abschneiden, Konturtext).
4. Live-Taste wechselt ins Profil, `Back` zurück.
5. Drehen ist flüssig (ein Bild pro Schritt, Budget hält), Drücken springt zur richtigen Session.

## 11. Erfolgskriterien

1. Am Stream Deck +: Live-Taste drücken, Profil erscheint, Sessions auf den Tasten, Limits, Extra und Status im Streifen.
2. Regler 1 drehen zeigt jede Session; Drücken öffnet die gezeigte in Claude Desktop.
3. MK.2: alle bestehenden Tests und Snapshots unverändert grün, mitgeliefertes MK.2-Profil byte-gleich.

## 12. Dem Builder überlassen

- Namen und Schnitt neuer Dateien und Funktionen, solange §5 gilt.
- Genaue Anordnung im Streifen, solange §4 und §6 gelten.
- `TriggerDescription`-Texte.
- Ob Drehen beschleunigt (mehrere Schritte bei schnellem Drehen) oder je Raste genau eine Session weitergeht.

## 13. Sessions-Regler: Festlegungen vor dem Bau (2026-12-31)

Ergänzt §4 (Zeile 1, „Sessions-Regler im Detail“), §5 und §6; wo beides gilt, gilt dieser Abschnitt. Der Nutzer hat das Verhalten in einer bedienbaren Vorschau gesehen und den Bau freigegeben; der Name in der App ist **Sessions**. **[Nutzer]** Alles Übrige: **[Claude]**.

**Auswahl**

- Liste: alle Sessions des Hub-Zustands, sortiert mit `compareSeverity`; Anpinnen ändert sie nicht.
- Ohne Auswahl zeigt der Regler immer den ersten Eintrag der Liste, auch wenn der wechselt.
- Drehen: ein Schritt je Ereignis nach dem Vorzeichen von `ticks`, gezählt ab der gewählten Session, nicht ab dem letzten Bild. Am Ende bleibt es stehen.
- Verschwindet die gewählte Session, gilt die Session, die jetzt an ihrer Stelle steht, sonst die letzte.
- Drehen (auch am Ende), Drücken, Tippen und Halten sind Bedienung: Sie halten die gezeigte Session 15 s gewählt. Danach, oder wenn die Uhr zurückspringt, gibt es keine Auswahl mehr.
- Die Auswahl gehört zum platzierten Regler und wird nicht gespeichert: Zwei Sessions-Regler wählen unabhängig, nach dem Verschwinden beginnt ein Regler ohne Auswahl.

**Drücken** wirkt auf die Session des zuletzt angenommenen Bilds, wie bei einem Slot: kurz öffnet sie (auch die Webseite einer opencode-Session) und gilt als gesehen, ohne Link nur gesehen; lang (Regler 600 ms halten oder Streifen halten) gilt als gesehen, ohne zu öffnen. Ohne Session geschieht nichts. Weil sich der Streifen von selbst ändern kann, zählt beim Drücken des Reglers die Session, die beim Niederdrücken zu sehen war, auch wenn sich bis zum Loslassen die Liste ändert oder die Auswahl endet; ist sie dann weg, geschieht nichts. Drehen bei gedrücktem Regler tut nichts. Ein Tippen auf den Streifen meldet die App erst als fertiges Ereignis, dort zählt das letzte Bild.

**Bild (200 × 100)**

| Zeile | Inhalt |
|---|---|
| oben | Zustandssymbol, Zustandswort 16 px fett in Zustandsfarbe (`3 jobs` bei Hintergrundarbeit, `Compact` wie auf der Taste); rechts Position `3/7`, 12 px |
| Mitte | Titel, eine Zeile, 18 px, mit `…` gekürzt |
| unten | Uhr wie auf der Taste (Zahl 16 px fett, Einheit 14 px); arbeitet die Session mit Hintergrundarbeit, dahinter Symbol und `3 jobs` (veraltet `? jobs`), 14 px; rechts Herkunft 14 px fett, bei opencode im Kästchen |

- Anders als auf der Taste passen Uhr und Anzahl zusammen; reicht der Platz nicht, entfällt zuerst das Wort `jobs`, dann die Anzahl.
- `Open…` und `No link` stehen nach dem Drücken unten links an der Stelle von Uhr und Anzahl, solange der Regler dieselbe Session zeigt.
- Rahmen und Tönung wie auf der Taste (dick ungesehen, dünn gesehen, gestrichelt offline), aber ohne Atmen; die Arbeitspunkte stehen still.
- Ohne Sessions: `No sessions`, gedämpft, mittig.
- Bildbudget: Ein Schritt ist ein Zustandsbild, die Uhr ein Uhrbild. Uhren unter einer Minute auf dem Streifen zählen im Bedarf mit.

**Aktion:** `dev.h2k.vibetribe.sessions-dial`, Name `Sessions`, nur `Encoder`, Rolle `sessionsDial`. `TriggerDescription`: Rotate `Next or previous session`, Push und Touch `Open session`, LongTouch `Mark as seen`. Das mitgelieferte Profil `VibeTribe Plus` bekommt sie auf Regler 1; ein schon installiertes Profil ändert die App nicht. Das MK.2-Profil bleibt byte-gleich.
