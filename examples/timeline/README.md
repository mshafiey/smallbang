# Timeline demo — multi-placement project

Shows the `.sb` placement model: one layer placed at several points on the
timeline, with per-placement `trim` / `loop` / `fade` / `gain`, plus note
(`.track`) layers as full timeline citizens.

Open `timeline.sb` in VS Code and run **smallBANG: Open Studio** to edit the
blocks visually (drag = move, edges = trim, right edge past the body = loop,
corner dots = fade, Ctrl/Cmd+D = duplicate) and press Play.

## The clip is engine-synthesized

`vox.wav` is rendered from `vox.track` — there is no third-party audio. To
regenerate it (from the repo root):

    npm run build:lib -w smallbang
    node examples/timeline/build-clip.mjs
