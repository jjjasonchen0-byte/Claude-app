// The PC game: the same pages as the web version in a full-screen window, on the fast graphics card.
import { app, BrowserWindow, Menu, net, protocol, session, shell } from 'electron';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, 'game');
protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(() => {
  protocol.handle('game', (req) => {
    const file = normalize(join(root, decodeURIComponent(new URL(req.url).pathname)));
    return file.startsWith(root + sep) ? net.fetch(pathToFileURL(file).href) : new Response('', { status: 404 });
  });
  session.defaultSession.setSpellCheckerLanguages([]); session.defaultSession.setSpellCheckerEnabled(false);   // or Chromium downloads a dictionary
  Menu.setApplicationMenu(null);
  const w = new BrowserWindow({ width: 1600, height: 900, fullscreen: !process.argv.includes('--windowed'), backgroundColor: '#0d1a21', autoHideMenuBar: true, icon: join(import.meta.dirname, 'icon.png'), webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: true } });
  w.webContents.on('before-input-event', (e, k) => {
    if (k.type === 'keyDown' && (k.key === 'F11' || (k.key === 'Enter' && k.alt))) { w.setFullScreen(!w.isFullScreen()); e.preventDefault(); }
  });
  // links in the credits open in the normal browser; the game window never leaves the game
  w.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e) => { if (!e.url.startsWith('game://')) { e.preventDefault(); if (e.url.startsWith('https://')) shell.openExternal(e.url); } });
  app.on('second-instance', () => { if (w.isMinimized()) w.restore(); w.focus(); });
  w.loadURL('game://sydney/index.html');
});
app.on('window-all-closed', () => app.quit());
