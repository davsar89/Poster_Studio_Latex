// Poster Studio as a desktop app: it starts the editor's server (bundled by bundle.mjs into editor/) with Electron's own
// Node and shows its page in a window. The page is the browser version's, without Node or any other way to the
// system: the server stays the one gate to the files.
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const here = path.join(__dirname, 'editor'); // the editor's source tree, server.mjs and web/dist (bundle.mjs)
// POSTER_STUDIO_HOME (for tests) holds the posters and the app's own data (settings, logs, single-instance lock)
// instead of Documents\Poster Studio and %APPDATA%: a test copy then runs next to the installed app without
// touching its posters.
const home = process.env.POSTER_STUDIO_HOME ? path.resolve(process.env.POSTER_STUDIO_HOME) : null;
if (home) {
  app.setPath('userData', path.join(home, 'app-data'));
  app.setAppLogsPath(path.join(home, 'app-data', 'logs'));
}
const posters = home ? path.join(home, 'Poster Studio') : path.join(app.getPath('documents'), 'Poster Studio');
// The page's settings (zoom, panels, auto-compile) are stored per origin, so the server asks for the same port at
// every launch; it takes a free one when another program holds it.
const PREFERRED_PORT = '47380';

let backend = null;
let alive = false; // the server process is running
let win = null;
let origin = null; // the server's http://127.0.0.1:port, once it has printed it
let quitting = false;
let tail = ''; // the server's last output, for an error message

function openWindow(url) {
  win = new BrowserWindow({
    width: 1600, height: 1000, title: 'Poster Studio',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // Only the server's pages show in the window; a link elsewhere opens in the system's browser.
  const outside = (u) => { if (/^https?:\/\//.test(u)) shell.openExternal(u); };
  win.webContents.on('will-navigate', (e) => {
    if (URL.parse(e.url)?.origin !== origin) { e.preventDefault(); outside(e.url); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  // Closing (and quitting, which closes the window) first saves what the page holds, text still in a field included.
  let flushed = false;
  let flushing = false;
  win.on('close', (e) => {
    if (flushed || !alive) return;
    e.preventDefault();
    if (flushing) return;
    flushing = true;
    flushPage().finally(() => {
      flushing = false;
      flushed = true;
      win?.close();
    });
  });
  // The page still holds changes it could not save (its beforeunload said so). Electron would silently cancel the
  // close or reload: ask instead.
  win.webContents.on('will-prevent-unload', (e) => {
    flushed = false; // a next close tries to save again
    if (!alive) { e.preventDefault(); return; } // the server is gone: nothing can be saved any more
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      title: 'Poster Studio',
      message: 'Some changes could not be saved.',
      detail: 'The last edits are not on disk yet (see the message next to Save). Leave anyway and lose them?',
      buttons: ['Stay', 'Leave without saving'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (choice === 1) e.preventDefault();
  });
  win.on('closed', () => { win = null; });
  win.loadURL(url);
}

/** Ask the page to commit typed text and save (window.__posterStudioFlush, set by the editor); at most 10 s. */
function flushPage() {
  if (!win || win.isDestroyed()) return Promise.resolve();
  const save = win.webContents
    .executeJavaScript('window.__posterStudioFlush ? window.__posterStudioFlush().then(() => true) : null', true)
    .catch(() => null);
  return Promise.race([save, new Promise((resolve) => setTimeout(resolve, 10000))]);
}

function setMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [
      { label: 'Show Posters Folder', click: () => shell.openPath(posters) },
      { type: 'separator' },
      { role: 'quit' },
    ] },
    // No Edit menu: the page's own Ctrl+Z, Ctrl+Y and Ctrl+F would be taken by its roles.
    { label: 'View', submenu: [
      // Not role 'reload': saving first, as on close.
      { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => flushPage().then(() => win?.webContents.reload()) },
      { role: 'toggleDevTools' }, { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' },
    ] },
    { label: 'Help', submenu: [
      { label: 'Poster Studio on GitHub', click: () => shell.openExternal('https://github.com/davsar89/Poster_Studio_Latex') },
      { label: 'Server Log', click: () => shell.openPath(path.join(app.getPath('logs'), 'server.log')) },
    ] },
  ]));
}

function fail(reason) {
  if (quitting) return;
  quitting = true;
  dialog.showErrorBox('Poster Studio', `The editor's server stopped (${reason}).\n\n${tail}`);
  app.quit();
}

// The server ends when its standard input closes (--exit-with-stdin): when the app quits, and when the app dies,
// since the system closes the pipe then. It prints the port it took (PREFERRED_PORT, or a free one).
function startServer() {
  fs.mkdirSync(app.getPath('logs'), { recursive: true });
  const log = fs.createWriteStream(path.join(app.getPath('logs'), 'server.log'));
  const write = (chunk) => {
    tail = (tail + String(chunk)).slice(-2000);
    log.write(chunk);
  };
  backend = spawn(process.execPath, [path.join(here, 'server.mjs'), '--exit-with-stdin'], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: PREFERRED_PORT,
      POSTER_PORT_FALLBACK: '1',
      POSTER_EDITOR_ROOT: here,
      POSTER_PROJECTS_DIR: path.join(posters, 'projects'),
    },
  });
  let out = '';
  backend.stdout.on('data', (chunk) => {
    write(chunk);
    if (origin) return;
    out += chunk;
    const m = /Poster Studio server on (http:\/\/127\.0\.0\.1:\d+)/.exec(out);
    if (m) { origin = m[1]; openWindow(origin); }
  });
  backend.stderr.on('data', write);
  backend.stdin.on('error', () => {}); // the pipe of a server that has exited: 'exit' says why
  backend.on('spawn', () => { alive = true; });
  backend.on('error', (e) => fail(e.message));
  backend.on('exit', (code, signal) => { alive = false; fail(signal || `exit code ${code}`); });
}

if (!app.requestSingleInstanceLock()) {
  app.quit(); // the app is running: the second-instance handler shows its window
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  // Quitting waits for the server to stop (after 5 s it is killed).
  app.on('will-quit', (e) => {
    quitting = true;
    if (!alive) return;
    e.preventDefault();
    backend.once('exit', () => app.quit());
    setTimeout(() => backend.kill(), 5000).unref();
    backend.stdin.end();
  });
  app.whenReady().then(() => {
    fs.mkdirSync(path.join(posters, 'projects'), { recursive: true });
    setMenu();
    startServer();
  });
}
