# AGENTS.md

## Verbindlicher Arbeitsbeginn

1. Diese Datei lesen.
2. `specs/001-c64-frame-capture-portable/README.md` lesen.
3. Bei Architektur-, Laufzeit-, Capture- oder GUI-Aenderungen zusaetzlich `DESIGN.md` und `TESTING.md` lesen.
4. Vor einer Aenderung den reproduzierbaren Fehler und den betroffenen Akzeptanzpunkt benennen.

## Projektvertraege

- Das Projekt verwendet die LeanSpec-Struktur im Projektroot: `.lean-spec/`, `specs/`, `AGENTS.md`.
- Keine zusaetzliche Root-Datei `LEAN_SPEC.md` und kein Wrapper-Ordner `LeanSpecs/`.
- Runtime-Setup, stiller Runtime-Statuscheck und normaler App-Betrieb bleiben getrennte Pfade.
- `Setup Runtime.cmd` beziehungsweise der GUI-Setup-Button fuehren das einmalige Setup und den vollstaendigen Preflight aus.
- `C64 Frame Capture.cmd` startet nur die GUI und fuehrt kein sichtbares Setup aus.
- Fremde Runtime-Binaries werden nicht im Release mitgeliefert.
- Verbindliche Versionen: Node.js 24.18.0, `romdevtools@0.87.1`, `romdev-core-vice@0.10.0`.
- Capture-Semantik, SYS-Einstieg, BASIC-Warteframes und Post-SYS-Offset duerfen nicht stillschweigend geaendert werden.
- Die GUI darf beim Start, waehrend oder nach einem Capture nicht automatisch beendet werden.
- Fortschritt, Erfolg, Fehler und Abbruch muessen dauerhaft in der GUI sichtbar sein.
- Der GUI-Thread darf keine asynchronen PowerShell-Prozesscallbacks verwenden.
- Laufende Capture-Ueberwachung darf nicht von Fensterfokus, Minimierung oder Prozesshandle-Polling abhaengen.

## Aenderungsregeln

- Nur die kleinste Aenderung umsetzen, die den reproduzierten Fehler behebt.
- Keine Architekturueberarbeitung fuer einen lokalen Bugfix ohne bestaetigte Anforderung.
- Materielle Entscheidungen zuerst in der Spec dokumentieren.
- Tests muessen den realen Fehlerpfad abdecken; reine Quelltextmuster oder Stub-Tests ersetzen keinen End-to-End-Test.
- PowerShell-Skripte muessen mit Windows PowerShell 5.1 parsebar sein und ASCII/CRLF verwenden, solange dieser Vertrag nicht bewusst geaendert wird.
- Alte Ausgabeframes duerfen nicht mit einem neuen unvollstaendigen Lauf vermischt werden.
- Capture-Ausgaben muessen zuerst in einem laufbezogenen Stagingordner entstehen und erst nach vollstaendiger Validierung final installiert werden.
- Persistierte Projekt- und Releaseartefakte duerfen keine persoenlichen absoluten Pfade, E-Mail-Adressen oder Build-Workspace-Pfade enthalten.
- Lokale Runtime, Einstellungen, Logs, Capture-Ausgaben und Arbeitsverzeichnisse duerfen nicht versioniert werden.
- Vor jedem Release muessen `npm test`, `npm run verify-release` und `node scripts/privacy-scan.mjs` bestehen.

## Release-Gate

Ein Release darf nur als Windows-validiert bezeichnet werden, wenn auf einem echten Windows-System mindestens diese Pfade bestanden wurden:

1. frisches Runtime-Setup,
2. wiederholtes idempotentes Setup,
3. GUI-Start mit vorhandener Runtime ohne Setup-Terminal,
4. Ein-Frame-Capture,
5. Capture von 2400 Frames bei Fokuswechsel und Minimierung,
6. erfolgreicher Abschluss ohne automatisches Schliessen,
7. kontrollierter Workerfehler mit dauerhaft sichtbarer Diagnose,
8. Abbruch eines laufenden Captures.

Fehlt diese Pruefung, muss das im Build-Bericht als ungeprueft stehen. PASS darf nicht behauptet werden.

## Pflege der Specs

- Status, Prioritaet, Beziehungen und Zeitstempel nach Moeglichkeit mit der LeanSpec-CLI pflegen.
- Jede funktionale oder architektonische Aenderung aktualisiert mindestens `README.md` der Spec und bei Bedarf `DESIGN.md` oder `TESTING.md`.
- Erfolgsbedingungen erst abhaken, wenn objektive Evidenz vorliegt.
