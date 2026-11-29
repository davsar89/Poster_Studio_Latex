# Poster Studio desktop app

An [Electron](https://www.electronjs.org/) wrapper that runs the editor as an ordinary program: no
terminal, no browser and no Node.js installation for the user. It still uses the computer's own LaTeX
(MiKTeX or TeX Live) to build the PDF.

| | Linux (`.deb`) | Windows (NSIS installer) |
|---|---|---|
| Status | Built and tested on Ubuntu 22.04 | Built and tested on Windows 11 (MiKTeX 24.4): app, install, update, uninstall |
| Posters | `~/Documents/Poster Studio/projects` | `Documents\Poster Studio\projects` |
| Deleted posters | `~/Documents/Poster Studio/.trash` | `Documents\Poster Studio\.trash` |
| Saved templates | `~/.poster-studio/templates` | `C:\Users\<you>\.poster-studio\templates` |
| Server log (**Help › Server Log**) | `~/.config/Poster Studio/logs/server.log` | `%APPDATA%\Poster Studio\logs\server.log` |

## Building

Both builds need Node.js 22 or newer and the editor's own dependencies:

```bash
cd poster-editor
npm ci                 # the editor (the bundle step uses its Vite, esbuild and server packages)
cd desktop
npm ci                 # Electron, electron-builder, and sharp for the bundled server
npm start              # bundle and run the app without packaging, for a quick check
```

### Linux

```bash
npm run dist:linux     # → ../dist/poster-studio_<version>_amd64.deb (about 110 MB)
sudo apt install ../dist/poster-studio_*_amd64.deb
```

`apt` also offers the TeX Live packages the posters need (`Recommends` in `package.json`). Every
template uses `eulervm`, which Debian and Ubuntu ship in `texlive-fonts-extra`.

### Windows

Build on Windows: `npm ci` installs sharp's native binaries for the system it runs on, so a `desktop/`
installed on Linux cannot produce a working Windows app.

```bat
npm run dist:win       :: → ..\dist\Poster Studio Setup <version>.exe
```

The installer is per user (no administrator rights; `resources/installer.nsh` removes the "for all
users" choice, so there is only ever one installation) and lets the user choose the folder.

Running the installer over an existing installation updates it in place: it closes Poster Studio if it
is running (the server included), removes the old program files, installs into the same folder and
keeps the shortcuts, `%APPDATA%\Poster Studio`, the posters and the saved templates. An older installer
asks before replacing a newer version; the same version reinstalls (repairs). Silent install for
scripts: `"Poster Studio Setup <version>.exe" /S`, optionally followed by `/D=<folder>` (last, no
quotes). All of this relies on `appId` in `package.json`: never change it, or Windows sees a different
program and keeps both.

Things to check on the first Windows build:

1. The app starts and finds MiKTeX (**Help › Check LaTeX setup** in the editor). The server looks
   for `pdflatex` on the `PATH` the app was started with, so restart the app after installing MiKTeX.
2. Building a poster, an SVG or PDF logo (Ghostscript, which MiKTeX ships as `mgs`), and
   **Export ZIP** work.
3. Quitting the app also ends `Poster Studio.exe` running `server.mjs` (Task Manager).
4. The installer is unsigned, so SmartScreen warns on first launch (*More info › Run anyway*). A code
   signing certificate removes the warning: see electron-builder's
   [Windows signing](https://www.electron.build/code-signing-win) page.

If `dist:win` stops while extracting `winCodeSign` with *Cannot create symbolic link* (seen with
earlier electron-builder versions), turn on Windows *Developer Mode*, or run the build once from an
administrator terminal, and build again.

## How it works

`npm run bundle` (`bundle.mjs`) builds `editor/`:

- a copy of the editor's source tree without dependencies, tests or posters. The server reads its
  templates and LaTeX resources from it, and **Export ZIP** (the standalone editor) packs it;
- `server.mjs`: the server bundled by esbuild into one file, except sharp, which is native and stays
  a package in `desktop/node_modules`;
- `web/dist`: the UI built by Vite.

`main.js` starts `editor/server.mjs` with Electron's own Node (`ELECTRON_RUN_AS_NODE`), with
`PORT=47380`, `POSTER_PORT_FALLBACK=1`, `POSTER_EDITOR_ROOT=editor/` and `POSTER_PROJECTS_DIR` in the
user's documents. The page keeps its settings (zoom, panels, auto-update) per origin, so the app asks
for the same port at every launch. If another program holds it, the server takes a free one. The
server answers only requests addressed to `127.0.0.1` or `localhost`. It opens the window when the
server prints its address. The server exits when its standard input closes (`--exit-with-stdin`),
which happens when the app quits or dies. The window shows only the server's pages, with no Node
access, and opens other links in the system's browser. If the server stops, the app shows the end of
its log and quits.

Closing the window, quitting and **View › Reload** first ask the page to save
(`window.__posterStudioFlush`), including text still in a field. Electron silently cancels a close or
reload that the page's `beforeunload` blocks, so when changes could not be saved the app asks
instead (*Stay* / *Leave without saving*).

For tests, `POSTER_STUDIO_HOME=<folder>` keeps the posters (`<folder>/Poster Studio`) and the app's
data (settings, logs, single-instance lock) in that folder. A test copy started with
`POSTER_STUDIO_HOME=<folder> npm start` then runs next to the installed app without touching its
posters.

electron-builder leaves lock files out of the app, but the standalone export's start scripts run
`npm ci`, so `package.json` adds `editor/package-lock.json` back as an `extraResources` entry.

The version is `version` in `package.json`. The icon is `resources/icon.png` (1024 px) and
`resources/icon.ico`. The Windows installer uses `resources/installerIcon.ico`: the same logo with a
green download-arrow badge (`nsis.installerIcon`); the uninstaller keeps the app icon.
