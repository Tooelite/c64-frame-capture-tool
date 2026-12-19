# Changelog

## 1.3.3-rc.1 - 2026-12-19

- Preserve the previous output when a capture fails or is cancelled.
- On a shorter overwrite, remove only surplus frames identified by the previous manifest.
- Respect the worker's final result when cancellation arrives after commit begins.
- Retain the original RC1 Windows interface and capture timing.
- Include the MIT license and third-party runtime notices.

## Repository preparation - 2026-07-26

- Prepared the v1.3.2 source tree for `https://github.com/Tooelite/c64-frame-capture-tool`.
- Reworked the GitHub landing-page README with setup, usage, capture timing, output safety and development guidance.
- Added repository, homepage, issue tracker and discovery metadata to `package.json`.
- Tightened Git exclusions for local runtime state, captures, release archives and editor artifacts.
- No application, runtime or capture behavior was changed.

## 1.3.2 - 2026-07-26

- Terminal worker statuses are acknowledged only after successful GUI processing.
- Added worker heartbeat and GUI watchdog for missing terminal status.
- Corrected completion counters to use the worker's terminal record.
- Capture output is staged and committed transactionally; failed or cancelled runs cannot mix with existing final frames.
- Runtime-ready state now validates the exact package versions and the stored successful core preflight.
- Added central UI theme, DPI scaling, scrolling and minimization during capture.
- Added repository privacy controls: `.gitignore`, `.gitattributes`, privacy scan and path-sanitized generated metadata.
- Removed personal absolute paths from persisted manifests and incomplete-run metadata.

## 1.3.1 - 2026-07-26

- Statusdatei-Polling korrigiert: Die Dateiexistenzpruefung liegt jetzt innerhalb des toleranten Fehlerblocks.
- Kurzzeitige Windows-Zugriffsfehler beim atomaren Austausch der Statusdatei brechen den Capture nicht mehr ab.
- Keine Aenderung an Capture-Semantik, Runtime-Setup, Lokalisierung oder UI-Layout.

## 1.3.0

- English is now the default application language.
- Added an English / Deutsch language switch in the header.
- The selected language is stored locally in `settings.json`.
- Added central locale resources under `app/locales/`.
- Added a consistent header, spacing, button hierarchy and C64-inspired application icon.
- Retained every existing capture parameter and the complete v1.2.10 capture/runtime behavior.
- Added localization, field-preservation and icon/theme regression tests.

## 1.2.10

- Benutzertexte in Erfolgs-, Fehler- und Abbruchdialogen bereinigt.
- Meta-Hinweise zum Fensterlebenszyklus entfernt.
- Schaltflaeche im Abschlussdialog von `Weiter` in `Schliessen` umbenannt.
- Keine Aenderung an Runtime-Setup, Capture-Semantik oder Worker-Lebenszyklus.

## 1.2.9

- LeanSpec-Projektstruktur auf `.lean-spec/`, `specs/` und `AGENTS.md` im Projektroot korrigiert; keine Runtime- oder Capture-Codeaenderung.

- Den weiterhin im GUI-Zustand gehaltenen `System.Diagnostics.Process`-Handle vollstaendig entfernt.
- Der WinForms-Timer liest nur noch die Worker-Statusdatei und greift auf kein Windows-Prozessobjekt zu.
- Abbruch und Fensterschliessen werden ueber eine temporaere Cancel-Datei an den Worker gemeldet.
- Der Worker bestaetigt Abbruch mit dem terminalen Status `cancelled` und hinterlaesst Manifest sowie `CAPTURE_INCOMPLETE.json` mit Status `aborted`.
- Capture-Semantik, Runtime-Setup und Emulatorpaketversionen unveraendert.

## 1.2.8

- Prozessueberwachung waehrend des Captures von `HasExited`, `WaitForExit` und `ExitCode` entkoppelt.
- Abschluss und Fehler werden ausschliesslich ueber den terminalen Workerstatus `complete` beziehungsweise `error` erkannt.
- Ein Fokuswechsel, Minimieren oder Arbeiten in einem anderen Fenster beeinflusst den Capture nicht.
- Abbruch und Fensterschliessen verwenden keinen vorgelagerten `HasExited`-Zugriff mehr.

Capture-Semantik, Runtime-Setup und Paketversionen wurden nicht geaendert.

## 1.2.7

- Kritischen GUI-Lebenszyklusfehler beim Start des Capture-Workers behoben.
- `OutputDataReceived` und `ErrorDataReceived` aus PowerShell entfernt.
- Worker schreibt Fortschritt, Erfolg und Fehler in eine JSON-Statusdatei.
- WinForms-Timer verarbeitet Status ausschliesslich auf dem GUI-Thread.
