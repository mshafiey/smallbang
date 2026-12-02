# smallBANG track — VS Code extension

Makes `.track` a first-class language in VS Code: syntax highlighting (a TextMate
grammar) plus live language intelligence — diagnostics, completions, hover, and an
outline — powered by the smallBANG language server.

The extension bundles the language server (and the `smallbang-sound-engine` engine it depends on)
into a single standalone `dist/server.js` with esbuild, then launches it over Node IPC
via `vscode-languageclient`. No Docker, no separate install step.

## Studio panel

Open a `.track` or `.sb` and run **smallBANG: Open Studio** (editor title ▶ icon or command palette).
The panel shows the five sync'd panels (step grid, piano roll, inspector, mixer, arrangement) for a
song, or the layer/asset view for a project. Editing in the panel rewrites the document; editing the
document updates the panel. Press **Play** in the panel for live single-song audio, or use the WAV
buttons to export. The panel follows the active editor.

## Run it (F5)

1. Open the monorepo (`smallbang/`) in VS Code.
2. Build this package: `npm run build -w smallbang-track`
   (esbuild bundles the server into `dist/server.js` and the extension into
   `dist/extension.js` — both self-contained).
3. Press **F5** to launch an Extension Development Host window.
4. In that window, open a `.track` file. You should see:
   - syntax highlighting from the TextMate grammar, and
   - completions / hover / diagnostics / outline served by the LSP.

## Package as a `.vsix`

```bash
npm run package -w smallbang-track   # build + vsce package -> smallbang-track-<version>.vsix
```

Then in VS Code: **Extensions** view → **…** menu → **Install from VSIX…** and pick the
generated file.

## Release on GitHub (CI)

`.github/workflows/vscode-extension-release.yml` builds and publishes the `.vsix`:

- **Release:** push a tag matching `vscode-v*` (e.g. `git tag vscode-v1.0.0 && git push origin vscode-v1.0.0`).
  The workflow builds the bundles, runs `vsce package`, and attaches the `.vsix` to a GitHub
  Release for that tag (with auto-generated release notes).
- **Dry run:** trigger the workflow manually (**Actions → Release VS Code Extension → Run workflow**)
  to build + upload the `.vsix` as a run artifact without creating a release.

## Notes

- This pass ships the language extension only. There is **no designer webview**
  (embedding the visual editor panels is deferred to a later pass).
- The live, in-editor behavior (highlighting, completions, hover, diagnostics,
  outline) is verified interactively via the F5 / `.vsix` steps above — it is not
  covered by the package's automated tests, which assert the bundle builds, the
  manifest/grammar are valid, and the extension typechecks.
