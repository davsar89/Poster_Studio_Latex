# Poster Studio: a visual editor for LaTeX posters

Design scientific conference posters by clicking, typing and dragging, and still get a real
LaTeX-typeset PDF. Poster Studio is a small web app that runs on your own computer. You edit a live
preview of the poster, and your own LaTeX installation (`pdflatex`) builds the final PDF from a
generated beamerposter document. You never have to write LaTeX, but you can whenever you want to.

![Poster Studio editor: outline on the left, editable poster preview in the middle, properties on the right](docs/editor.png)

## Contents

- [Quick start](#quick-start)
- [Features](#features)
- [Templates and poster sizes](#templates-and-poster-sizes)
- [Requirements](#requirements)
- [Using the editor](#using-the-editor)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Where your files are](#where-your-files-are)
- [Troubleshooting](#troubleshooting)
- [Desktop app](#desktop-app)
- [Contributing](#contributing)
- [Credits](#credits)

## Quick start

1. **Get the files.** Clone this repository, or download it as a zip and extract it. (Or build the
   [desktop app](#desktop-app), which needs no terminal, browser or Node.js once installed.)
2. **Install** [Node.js](https://nodejs.org/) (version 22 or newer) and a TeX distribution with
   `pdflatex` ([MiKTeX](https://miktex.org/) on Windows, TeX Live on Linux, MacTeX on macOS). See
   [Requirements](#requirements).
3. **Start the editor.**
   - **Windows:** double-click `start-editor.bat`. The first run installs the app's dependencies,
     which takes a few minutes. Every run then builds the editor and opens
     **http://127.0.0.1:5174** in your browser.
   - **macOS / Linux:** in a terminal, run `sh start-editor.sh` (or `npm install && npm start`) and
     open http://127.0.0.1:5174.
4. **Make a poster.** Click **New poster** and choose a template (see below), or *Blank* for empty
   sections. Every template is a complete example poster: replace its text, figures and logos with
   your own.

Keep the terminal window open while you work. Closing it (or pressing **Ctrl+C** in it) stops the
editor; your work is saved automatically.

## Features

- **Edit on the poster itself.** You get rich text, bullet lists, colours and sizes. Equations are
  built visually with no LaTeX needed, and citations come from your `.bib` file: type `@` to cite.
- **Layouts that stay tidy.** Content flows in columns, so nothing overlaps and no holes appear.
  Drop an image on the left or right edge of an item to place the two side by side with equal
  heights. Column bottoms line up automatically.
- **Logos in the header.** Add any number of institution, project or sponsor logos on the left and
  right of the title (**Poster info › Header logos**); the title area narrows to make room.
- **Layout and error checks.** A panel shows how full each column is and warns about overflow, empty
  space and low-resolution images, with one-click fixes. LaTeX errors are explained in plain
  language and linked to the item that caused them.
- **Instant preview, exact PDF.** The preview updates as you type. **Build PDF** runs LaTeX, and
  *Edit + PDF* shows the editable preview next to the PDF.
- **Safe to experiment.** Undo and redo everything (Ctrl+Z / Ctrl+Shift+Z), save named versions, and
  recover deleted posters from the trash.
- **Made for LaTeX users too.** Use raw LaTeX blocks, your own macros and preamble, and import of
  existing beamerposter `.tex` files. Export a standalone LaTeX project that compiles in TeXstudio
  or Overleaf.

## Templates and poster sizes

| Template | Page | Suited for |
|---|---|---|
| A0 landscape (default) | 118.9 × 84.1 cm, 3 columns | Most print shops. Fits an EGU board. |
| A0 portrait | 84.1 × 118.9 cm, 2 columns | The classic upright poster. |
| EGU print service | 160 × 91 cm, 3 columns | The largest poster the [EGU General Assembly print service](https://xest.info/egu/) makes; about 16:9. |
| EGU board | 190 × 110 cm, 3 columns | Nearly fills an [EGU board](https://www.egu26.eu/authors/presenters/poster_presenter_guidelines.html) (197.8 × 118.3 cm, landscape). Print it yourself on a 44 in (112 cm) or wider roll. |
| Square 44 × 44 in | 108.56 cm square, 3 columns | [AGU](https://www.agu.org/annual-meeting/Present?tab=posters): 44 × 44 in at most once printed with the 1.6 cm margin. Text sizes meet AGU's minimums (24 pt text and captions, 36 pt headers). |
| AGU26 style | 108.56 cm square, 3 columns | The same, in the colours of the AGU26 meeting slides, with a header band that holds the contact line. |

Every template contains an abstract, introduction, methods with an equation and a figure, results with
side-by-side figures, discussion, outlook, highlighted conclusions, references with two example
BibTeX entries, and placeholder logos.

Any poster can be resized later in the **Theme** tab (*Poster size*, with presets for A0, A1, the EGU
formats, 44 × 44 in and several landscape sizes in feet), and **File › Save as template** turns your
own poster into a template for the next one.

Conference rules change from year to year: check the size, orientation and font sizes your meeting
asks for before you print.

## Requirements

| Software | Why | Notes |
|---|---|---|
| [Node.js](https://nodejs.org/) 22 or newer | Runs the editor | 24 LTS recommended. Check with `node --version`. |
| A TeX distribution with `pdflatex` and `bibtex` | Builds the PDF | [MiKTeX](https://miktex.org/) on Windows, TeX Live on Linux. See below for packages. |
| Ghostscript (optional) | Previews of PDF and EPS figures inside the editor, PNG export | MiKTeX includes it (`mgs`). An installed Ghostscript (`gswin64c` or `gs`) is used first when present: MiKTeX's copy is older. |

The poster uses `beamer`, `beamerposter`, `natbib`, `eso-pic` and standard packages such as
`pxfonts`, `eulervm`, `amsmath`, `capt-of` and `ulem`. MiKTeX downloads missing packages
automatically. With TeX Live, the full scheme includes everything; on Debian or Ubuntu these packages
are enough:

```bash
sudo apt install texlive-latex-recommended texlive-latex-extra texlive-fonts-recommended \
  texlive-fonts-extra texlive-plain-generic ghostscript
```

EPS figures are converted with `epstopdf`, which both distributions include. **Help › Check LaTeX
setup** shows what was found.

Developed on Windows 11 with MiKTeX and on Ubuntu with TeX Live. macOS should work but has not been
tested.

## Using the editor

![Layout preview and compiled PDF side by side](docs/editor-pdf.png)

The window has four parts:

- **Top bar:** menus, Undo/Redo, find and replace, the view switch (*Edit* · *Edit + PDF* · *PDF*), save status, PDF status, **Build PDF** and downloads.
- **Left sidebar:**
  - *Outline:* every column, section and item. Click to select, drag to reorder.
  - *Insert:* new items.
  - *Images:* upload pictures and drag them onto the poster; replace or delete a file.
  - *References:* your bibliography.
  - *Layout & errors:* checks and fixes.
- **Poster:** the live, editable preview. It is a close approximation; the PDF is the exact result.
- **Inspector (right):** settings for whatever is selected, plus the *Poster info*, *Theme* and
  *Advanced* tabs.

Changes are saved automatically a moment after you make them (see *Saved* in the top bar). Click
**Save** beside that status to save immediately. If the poster's file is changed outside the editor
(another window, a sync tool), a banner offers to reload it.

### Common tasks

| To… | Do this |
|---|---|
| Change the title, authors or affiliations | Click the poster header, or open the **Poster info** tab. The star marks the presenting author; click an author's affiliation numbers to toggle them. |
| Add or replace logos | **Poster info › Header logos**: *Add logo* on the left or right, then set each logo's height, its order in the row, and the distance from the top and sides. Remove the placeholder logos of a template with the bin icon. |
| Edit text | Double-click it. The view zooms in so the text is readable, and a formatting toolbar appears at the top. Press **Esc** when done. |
| Find or replace text | **Ctrl+F** (find) or **Ctrl+H** (replace) searches section titles, text, captions, equations and raw LaTeX (not the header). |
| Add something | Select an item and click a blue **+** above or below it, or use the **Insert** menu or tab. New items go after the selection. |
| Add a section | **Insert › Section**, or the **+** next to a column in the Outline. Double-click a section title to rename it. |
| Add or format a figure caption | Select the image and click **Add caption** in the inspector, or double-click an existing caption. Type on the poster: **Ctrl+B**, **Ctrl+I**, **Ctrl+M** and the toolbar work as in text. **Enter** or **Esc** finishes. |
| Add an image | Drag a file from your computer onto the poster, paste it (**Ctrl+V**), or use the **Images** tab. Supported: PNG, JPG, PDF, EPS and SVG (also GIF, WebP and TIFF). |
| Replace a template's placeholder figure | Select it and click **Update image file in place…** in the inspector (or hover the file in the **Images** tab and click its replace icon). Every use of the file updates. |
| Put an image next to text | Drag the image onto the **left or right edge** of the text; a blue bar labelled *Side by side* shows where it goes. **Ungroup** in the inspector stacks them again. |
| Move an item | Drag the **⋮⋮** handle on the selection toolbar, or drag it in the Outline. **Alt+↑/↓** moves it one step. |
| Resize an image | Drag the blue square at its bottom-right corner, or set **Width** in the inspector. |
| Change column widths | Drag the thin divider between two columns, or select a column in the Outline. |
| Write an equation | While editing text: **Ctrl+M** for inline math, or the *Display equation* button. As a separate item: **Insert › Equation**. |
| Cite a reference | While editing text, type **@** and pick one or more entries. Add entries in the **References** tab with **Add**, by pasting BibTeX from Zotero, Google Scholar and so on. |
| Change colours, fonts or size | **Theme** tab: colour presets or individual colours, *Text scale* for all text, and *Poster size* with presets. |
| Fix overflowing columns | **Layout & errors** tab: use a suggested fix, or *Auto-fit images in all columns*. This resizes images marked *Flexible* by up to ±15 %; text is never resized automatically. |
| See the real PDF | **Build PDF** (Ctrl+Enter), then switch to *Edit + PDF* or *PDF*. *PDF outdated* means the poster, its references or one of its image files changed since the last build. To rebuild automatically while you edit, turn on **View › Auto-update PDF while editing**. |
| Get the file for printing | Download button (top right) › **Print PDF**. It is built with the full-resolution images. **Print PDF with white margin** adds 1.6 cm around it; *Choose any print border size or PNG resolution* sets another margin or exports a PNG. |
| Give the poster to a LaTeX user | Download › **LaTeX project (.zip)**. It compiles on its own with `pdflatex` and `bibtex`. |
| Continue editing on another computer | Click **Export ZIP** in the top bar (or **File › Export full standalone ZIP**). Where Poster Studio is installed, open the ZIP with **File › Import poster** as it is. Elsewhere, extract it, read `START-HERE.txt`, and run `start-editor.bat` on Windows or `sh start-editor.sh` on Linux/macOS (requires Node.js 22+ and internet on first launch). It includes the editor, current poster, all its assets and saved versions; install LaTeX to build PDFs. |
| Keep a version | **Ctrl+S** saves a named version, and **File › Versions…** restores one. Restoring can be undone. |
| Reuse a design | **File › Save as template**. It appears in the New poster dialog. |
| Import another poster | **File › Import poster**, or *Import poster* on the start page. **A LaTeX poster:** select its folder or a `.zip`. Settings the `.tex` does not make (colours, sizes, page size) come from the default template. **A Poster Studio poster:** select the ZIP made by **Export ZIP**, or a copy of the poster's folder. It opens as it was, with its images, references and saved versions. For both, review the **Advanced** tab and click **I trust this LaTeX, compile it** so any custom LaTeX is included in the PDF. |
| Use LaTeX directly | **Insert › Raw LaTeX** for any code. The **Advanced** tab holds macros and extra preamble, and **File › View generated LaTeX** shows the full document. |
| Make more room for the poster | **Ctrl+\\** hides or shows both side panels. |
| Make the menus bigger or smaller | They scale with your screen resolution automatically. Adjust with **View › Interface size** (also on the start page). This doesn't affect the poster. |

### Draft and print PDFs

**Build PDF** makes a *draft*: the same layout with downscaled photos, so it builds in a few seconds.
The **Print PDF** uses the original images and takes longer. The first build after installing LaTeX
packages takes longer still.

### What the importer converts

These become editable items:
- title, authors and affiliations
- poster size and colours
- blocks (`block`, `exampleblock`, `alertblock`)
- text and lists with bold, italic, colour and size
- inline and display math
- `\includegraphics` figures
- nested `columns` (become side-by-side groups) and `multicols` (become column flows)
- citations and the bibliography

Everything else (tables, TikZ, unknown environments or macros) is kept as raw LaTeX, so nothing is
lost. Custom macros are kept, and the original files are copied to the project's `source/` folder.
Manual spacing tweaks such as negative `\vspace` are replaced by the theme's spacing, so an imported
poster can come out a little longer; the Layout panel shows where and offers fixes.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| **Ctrl+Z** | Undo |
| **Ctrl+Shift+Z** or **Ctrl+Y** | Redo |
| **Enter** or double-click | Edit the selected text, equation or image |
| **Esc** | Stop editing; then select the surrounding section; then deselect |
| **Delete** / **Backspace** | Delete the selected item (Ctrl+Z brings it back) |
| **Ctrl+D** | Duplicate |
| **Alt+↑** / **Alt+↓** | Move the selected item up or down |
| **F** | Zoom to the selected item |
| **Ctrl+0** | Fit the poster to the window |
| **Ctrl+=** / **Ctrl+−**, or Ctrl + mouse wheel | Zoom the poster |
| **Ctrl+F** / **Ctrl+H** | Find / replace |
| **Ctrl+\\** | Hide or show the side panels |
| **Ctrl+Enter** | Build the PDF |
| **Ctrl+S** | Save a named version |
| **Ctrl+B** / **Ctrl+I** / **Ctrl+U** | Bold / italic / underline (while editing text) |
| **Ctrl+M** | Inline math (while editing text) |
| **@** | Cite a reference (while editing text) |
| **Tab** / **Shift+Tab** | Indent / outdent a bullet point |
| **?** | Show all shortcuts |

On macOS, use Cmd instead of Ctrl.

## Where your files are

Each poster is a folder in `projects/<name>/` (in the desktop app: see [Desktop app](#desktop-app)):

| Path | Contents |
|---|---|
| `poster.json` | The poster: text, layout and theme. Saved automatically. |
| `assets/` | Images and logos you added, plus converted copies of EPS and SVG files. |
| `refs.bib` | The bibliography. |
| `history/` | Versions saved with Ctrl+S. |
| `source/` | The original files of an imported poster, unchanged. |
| `build/` | Generated files: `poster-draft.pdf`, `poster-final.pdf` and LaTeX logs. Safe to delete. |

Deleting a poster on the start page moves its folder to `.trash/` next to `projects/`; **Trash** on
the start page restores it or deletes it for good. Templates you save go to
`~/.poster-studio/templates` (on Windows `C:\Users\<you>\.poster-studio\templates`).

## Troubleshooting

| Problem | Solution |
|---|---|
| Yellow bar *LaTeX (pdflatex) was not found* | Install MiKTeX or TeX Live, check that `pdflatex --version` works in a new terminal, and restart the editor. **Help › Check LaTeX setup** shows which tools were found. |
| The first PDF build is slow or stops | MiKTeX is downloading packages. In *MiKTeX Console › Settings*, set *Install missing packages on-the-fly* to *Always*, then build again. |
| A PDF or EPS figure shows no preview in the editor | Ghostscript is missing. The PDF still contains the figure. |
| A message says LaTeX found a problem | Open **Layout & errors**. Each error says what went wrong, *Show in poster* selects the item, and *LaTeX log* shows the original message. |
| Custom parts of an imported poster are missing from the PDF | Raw LaTeX from imported posters is off until you click **I trust this LaTeX, compile it** in the **Advanced** tab. |
| Content is cut off at the bottom of the PDF | **Layout & errors** shows how much each column overflows, with fixes. |
| The editor window shows `EADDRINUSE` (port already in use) | Another copy is already running: close its window. Or use another port: in a Command Prompt run `set PORT=5180` and then `start-editor.bat` (macOS/Linux: `PORT=5180 sh start-editor.sh`). |
| The menus look too small or too large | **View › Interface size**. |

## Desktop app

`desktop/` wraps the editor in an [Electron](https://www.electronjs.org/) window, so it starts like
any other program, without a terminal or browser. It still uses your own LaTeX installation.
Posters are kept in `Documents/Poster Studio/projects`. See [`desktop/README.md`](desktop/README.md)
to build the Linux `.deb` (tested) or the Windows installer (configured, not yet tested).

## Contributing

Development setup, architecture, tests and code conventions are in [`DEVELOPING.md`](DEVELOPING.md).

## Credits

- The poster theme is based on `beamerthemeLankton.sty` by Philippe Dreuw, Thomas Deselaers,
  James Malcolm and Shawn Lankton.
- Built with [beamerposter](https://ctan.org/pkg/beamerposter), [React](https://react.dev/),
  [TipTap](https://tiptap.dev/), [MathLive](https://mathlive.io/), [KaTeX](https://katex.org/),
  [pdf.js](https://mozilla.github.io/pdf.js/), [unified-latex](https://github.com/siefkenj/unified-latex)
  and [Radix UI](https://www.radix-ui.com/).
