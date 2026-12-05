// Nexlay – Electron-Fenster, startet den lokalen Server für Editor und OBS.
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { start } = require('./server');
const { createUpdater } = require('./updater');

let win = null;

// Projekt und eigene Dateien aus der alten "Overlay Studio"-Version übernehmen
function migrate(userData) {
  const old = path.join(app.getPath('appData'), 'Overlay Studio');
  try {
    if (fs.existsSync(path.join(userData, 'projekt.json')) || !fs.existsSync(path.join(old, 'projekt.json'))) return;
    fs.mkdirSync(userData, { recursive: true });
    fs.copyFileSync(path.join(old, 'projekt.json'), path.join(userData, 'projekt.json'));
    if (fs.existsSync(path.join(old, 'assets'))) fs.cpSync(path.join(old, 'assets'), path.join(userData, 'assets'), { recursive: true });
  } catch (e) { console.error('Übernahme des alten Projekts fehlgeschlagen:', e); }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(async () => {
    const userData = app.getPath('userData');
    migrate(userData);
    let port;
    try {
      const updater = createUpdater({ userData, appDir: __dirname });
      ({ port } = await start({
        dataFile: path.join(userData, 'projekt.json'),
        updater,
        onUpdated: () => setTimeout(() => { app.relaunch(); app.exit(0); }, 600)
      }));
    } catch (e) {
      dialog.showErrorBox('Nexlay', 'Der lokale Server konnte nicht starten:\n' + e.message);
      app.quit();
      return;
    }
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({
      width: 1440, height: 900, minWidth: 1100, minHeight: 680,
      backgroundColor: '#050505', title: 'Nexlay', autoHideMenuBar: true,
      icon: path.join(__dirname, 'icon.ico'),
      webPreferences: { contextIsolation: true, sandbox: true }
    });
    win.loadURL(`http://127.0.0.1:${port}/`);
    // Links öffnen im normalen Browser
    win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => {
      if (!url.startsWith(`http://127.0.0.1:${port}/`)) { e.preventDefault(); shell.openExternal(url); }
    });
  });

  app.on('window-all-closed', () => app.quit());
}
