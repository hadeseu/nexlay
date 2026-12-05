const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');
const { start } = require('./server');
const { createUpdater } = require('./updater');

let win = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(async () => {
    let port;
    try {
      const updater = createUpdater({ userData: app.getPath('userData'), appDir: __dirname });
      ({ port } = await start({
        dataFile: path.join(app.getPath('userData'), 'projekt.json'),
        updater,
        onUpdated: () => setTimeout(() => { app.relaunch(); app.exit(0); }, 600)
      }));
    } catch (e) {
      dialog.showErrorBox('Overlay Studio', 'Der lokale Server konnte nicht starten:\n' + e.message);
      app.quit();
      return;
    }
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({
      width: 1440, height: 900, minWidth: 1100, minHeight: 680,
      backgroundColor: '#0d0e13', title: 'Overlay Studio', autoHideMenuBar: true,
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
