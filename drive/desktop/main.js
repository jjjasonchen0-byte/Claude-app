// The PC game: the same pages as the web version in a full-screen window, on the fast graphics card.
import { app, BrowserWindow, Menu, dialog, net, protocol, session, shell } from 'electron';
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, 'game'), home = app.getPath('userData'), log = join(home, 'log.txt'), begun = join(home, 'starting');
// Whatever goes wrong is written down here, and shown: a game that does not open must say why
const note = (...t) => { try { appendFileSync(log, `${new Date().toISOString()} ${t.join(' ')}\n`); } catch { /* a full or read-only disk */ } };
const fail = (title, text) => { note(title, text); dialog.showErrorBox(title, `${text}\n\nDetails are in ${log}`); app.exit(1); };
process.on('uncaughtException', (e) => fail('Sydney Drive could not start', e.stack || String(e)));

protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const first = app.requestSingleInstanceLock();
if (!first) { dialog.showErrorBox('Sydney Drive is already open', 'Look for its window in the task bar.\n\nIf there is none, open the Task Manager (Ctrl + Shift + Esc), end every “Sydney Drive”, and start the game again.'); app.exit(0); }

app.whenReady().then(async () => {
  if (!first) return; mkdirSync(home, { recursive: true }); try { writeFileSync(log, ''); } catch { /* as above */ } note(app.getVersion(), process.platform, process.getSystemVersion(), root);
  if (!existsSync(join(root, 'index.html'))) return fail('The game files are missing', 'If you downloaded the zip: unpack all of it first (right-click it, “Extract all”), then start “Sydney Drive.exe” in the new folder.\n\nIf you use the terminal: run “npm start” in drive/desktop.');
  protocol.handle('game', (req) => {
    const file = normalize(join(root, decodeURIComponent(new URL(req.url).pathname)));
    return file.startsWith(root + sep) ? net.fetch(pathToFileURL(file).href) : new Response('', { status: 404 });
  });
  session.defaultSession.setSpellCheckerLanguages([]); session.defaultSession.setSpellCheckerEnabled(false);   // or Chromium downloads a dictionary
  Menu.setApplicationMenu(null);
  // the last start never got as far as the city: offer less to draw
  let simple = process.argv.includes('--simple'); if (existsSync(begun) && !simple) simple = dialog.showMessageBoxSync({ type: 'question', title: 'Sydney Drive', message: 'The game did not finish starting last time.', detail: 'Simple graphics need far less from the graphics card. You can change this later under Settings, Graphics.', buttons: ['Start with simple graphics', 'Start as usual'], defaultId: 0, cancelId: 1 }) === 0;
  const w = new BrowserWindow({ width: 1600, height: 900, fullscreen: !process.argv.includes('--windowed'), backgroundColor: '#0d1a21', autoHideMenuBar: true, icon: join(import.meta.dirname, 'icon.png'), webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: true } }), page = w.webContents;
  const open = () => { try { writeFileSync(begun, ''); } catch { /* as above */ } note(simple ? 'open, simple graphics' : 'open'); return w.loadURL('game://sydney/index.html' + (simple ? '?quality=0' : '')); };
  let asking = false; const stopped = async (why) => {
    note('stopped:', why); if (asking || w.isDestroyed()) return; asking = true;
    const { response } = await dialog.showMessageBox(w, { type: 'error', title: 'Sydney Drive', message: 'The game stopped.', detail: `${why}\n\nA newer graphics driver often helps. Details are in ${log}`, buttons: ['Try again with simple graphics', 'Try again', 'Close'], defaultId: 0, cancelId: 2 });
    asking = false; if (response === 2) app.quit(); else { simple = response === 0; open().catch(() => { /* did-fail-load says it */ }); }
  };
  page.on('console-message', (e) => { if (e.message === 'ready') { rmSync(begun, { force: true }); note('ready'); } else if (e.level === 'error' || e.level === 'warning') note(e.level, String(e.message).slice(0, 600)); });
  page.on('did-fail-load', (e, code, text, url, main) => { if (main && code !== -3) stopped(`A page did not load: ${text} (${code})`); });
  page.on('render-process-gone', (e, d) => { if (d.reason !== 'clean-exit') stopped(`The city ran into a problem: ${d.reason} (${d.exitCode})`); });
  app.on('child-process-gone', (e, d) => { if (d.type === 'GPU' && d.reason !== 'clean-exit') stopped(`The graphics card's driver gave up: ${d.reason} (${d.exitCode})`); });
  page.on('before-input-event', (e, k) => {
    if (k.type === 'keyDown' && (k.key === 'F11' || (k.key === 'Enter' && k.alt))) { w.setFullScreen(!w.isFullScreen()); e.preventDefault(); }
  });
  // links in the credits open in the normal browser; the game window never leaves the game
  page.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  page.on('will-navigate', (e) => { if (!e.url.startsWith('game://')) { e.preventDefault(); if (e.url.startsWith('https://')) shell.openExternal(e.url); } });
  app.on('second-instance', () => { if (w.isMinimized()) w.restore(); w.show(); w.focus(); });
  w.on('close', () => rmSync(begun, { force: true }));      // closed on purpose while it was loading
  open().catch(() => { /* did-fail-load says it */ });
  app.getGPUInfo('basic').then((g) => note('graphics', JSON.stringify(g.gpuDevice))).catch(() => {});
});
app.on('window-all-closed', () => app.quit());
