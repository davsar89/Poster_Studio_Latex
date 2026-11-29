# AGENTS.md

Guidance for AI coding agents working on Poster Studio, a local web app that edits LaTeX
(beamer + beamerposter) posters visually and builds them with the installed `pdflatex`.

User documentation is in `README.md`. **Read `DEVELOPING.md` before changing the app.** It covers the
architecture, the model → LaTeX → PDF pipeline, the editor state, the templates and the gotchas.

## Commands

```bash
npm run dev                                   # API :5174 + Vite UI :5173
npm test                                      # vitest; one file: npx vitest run server/test/latex.test.ts
npm run typecheck                             # required: Vite does not type-check
npx tsx server/scripts/compile-cli.ts <slug> draft   # compile a project from the CLI
npx tsx server/scripts/build-templates.ts [id...]    # regenerate the built-in templates
cd desktop && npm start                       # the Electron app; npm run dist:linux builds the .deb (desktop/README.md)
```

Set `POSTER_PROJECTS_DIR` (and `POSTER_USER_TEMPLATES_DIR`) to temporary folders for experiments, so
the user's posters and saved templates are left alone. `npm run build` rewrites `web/dist`, which a
running editor serves: build elsewhere (`npx vite build --outDir <dir>` in `web/`, served with
`POSTER_WEB_DIST=<dir>`) while one is in use.

## Git

Work only on `main`: commit and push directly to it. Never create another branch, local or remote.

## Rules that are easy to break

- **Model changes** touch `shared/src/schema.ts` (type + zod), `server/src/latex/serialize.ts`,
  `web/src/components/canvas/` (+ `extensions.tsx`), `web/src/components/inspector/` and
  `server/src/import/body.ts`.
- **All document edits** in the web app go through `useDoc.getState().apply(label, fn, { group })`,
  the single undo history. TipTap's own history is disabled.
- **`theme.ts`** is a `String.raw` template: `\${…}` is not interpolated; use `sz()`.
- **Page layout numbers** (header lines, column start, bottom skip, block title bar, logo rows) live in
  `shared/src/header.ts`, used by both `theme.ts` and the canvas: change them there, never on one side.
- **UI sizes** use rem, never fixed px (`web/src/lib/uiScale.ts`). Px overlays use `remPx()`.
- **`data-el-id`, `data-container-id`, `data-block-id` and `data-column-id`** on canvas components are
  required by drag & drop (`canvas/dnd.ts`).
- **Zustand selectors** must not return new objects or arrays (`?? []`). Use module-level constants.
- **LaTeX safety:** keep `-no-shell-escape`, and keep raw LaTeX gated by `latex.trusted`.
- **Verify layout changes** with a real compile: the `PS-COL` natural height must be ≤ available.
- **Templates** are generated: edit `server/scripts/build-templates.ts`, not `templates/*/poster.json`.
