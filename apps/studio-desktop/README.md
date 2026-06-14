# smallBANG Studio — desktop

The Studio as an Electron desktop app: native file handling for `.track` songs and `.sb` projects.

- Open a **`.track`** → **song mode** (CodeMirror + the five sync'd panels, playback, WAV export).
- Open a **`.sb`** → **project mode**: edit/validate the project text and **⤓ Export Project WAV**
  (an offline mix of its layers via the engine). v1: clip layers must be `.wav`; live project
  playback is not yet supported; a note layer using a `sample "pack"` instrument renders it silent
  until sample-pack assets ship. See the language reference's "Project files (`.sb`)" section.
  In project mode a visual **Layers** panel adds/reorders/removes layers and sets gain/pan + master;
  an **Assets** list shows the sample packs the project references. Accepted: note `.track`, clip `.wav`.

Files are native: **New / Open / Save / Save As / Open Recent**; `use "x"` imports resolve to
`x.track` in the opened file's folder.

## Run / build

```bash
npm run dev  -w @track/studio-desktop    # Vite dev server + Electron window
npm run dist -w @track/studio-desktop    # build an installer for the current OS
```

Or push a `studio-v*` tag to build Windows/macOS/Linux installers via CI and attach them to a
GitHub pre-release.
