# Nexlay

Desktop-App für Windows, mit der man Stream-Overlays per Drag-and-drop baut und als Browser-Quelle in OBS nutzt.

## Herunterladen

Die neueste Version liegt unter **Releases** als `Nexlay-Setup.exe`. Doppelklicken, fertig: Die App landet ohne Admin-Rechte in `%LOCALAPPDATA%\Programs\Nexlay`, mit Symbol auf Desktop und im Startmenü. `Nexlay-Windows.zip` ist dieselbe App zum Entpacken ohne Installation.
Danach aktualisiert sich die App selbst: Bei einer neuen Version erscheint oben ein grüner Knopf „Update installieren“.

## Wie Updates funktionieren

1. Code in `app/` ändern, in `app/package.json` die `version` erhöhen und einen Eintrag in `CHANGELOG.md` schreiben.
2. Auf `main` pushen.
3. Die GitHub Action `.github/workflows/release.yml` baut `app-bundle.json` und die Windows-ZIP und veröffentlicht ein Release `vX.Y.Z`.
4. Die App fragt beim Start und alle 30 Minuten `api.github.com/repos/<repo>/releases/latest` ab und bietet das Update an.
   Ein Klick lädt `app-bundle.json`, entpackt es nach `%APPDATA%\Nexlay\updates\<version>` und startet neu.
   `app/boot.js` startet dann diese Version; schlägt sie fehl, fällt es auf die mitgelieferte zurück.

Das Repository muss **öffentlich** sein, damit die App ohne Zugangsdaten nach Updates suchen kann.
Updates tauschen nur den App-Code aus. Eine neue Electron-Version braucht einen neuen Download der ZIP.

## Lokal entwickeln

```bash
node app/server.js          # Editor unter http://127.0.0.1:7373/, Overlay unter /overlay
bash scripts/build.sh       # baut dist/app-bundle.json und dist/Nexlay-Setup.exe und dist/Nexlay-Windows.zip
```

## Aufbau

- `app/main.js` – Electron-Fenster, startet den lokalen Server
- `app/server.js` – liefert Editor und Overlay aus, speichert Projekt und eigene Dateien (`assets/`), schickt Änderungen live per Server-Sent Events
- `app/updater.js`, `app/boot.js` – Update-Suche, Installation und Start der neuesten Version
- `app/web/widgets.js` – alle Bausteine, Effekte, Sounds und Designs, gemeinsam für Editor und Overlay
- `app/web/editor.*` – der Editor
- `app/web/overlay.*` – die Seite, die OBS anzeigt (Twitch-Chat, Alerts, Countdown)
