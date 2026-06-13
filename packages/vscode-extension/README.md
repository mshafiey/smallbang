# smallBANG track — VS Code extension

Makes `.track` a first-class language in VS Code: syntax highlighting (a TextMate
grammar) plus live language intelligence — diagnostics, completions, hover, and an
outline — powered by the smallBANG language server.

The extension bundles the language server (and the `smallbang` engine it depends on)
into a single standalone `dist/server.js` with esbuild, then launches it over Node IPC
via `vscode-languageclient`. No Docker, no separate install step.

## Run it (F5)

1. Open the monorepo (`smallbang/`) in VS Code.
2. Build this package: `npm run build -w @track/vscode-extension`
   (esbuild bundles the server into `dist/server.js`, `tsc` compiles the extension
   into `dist/extension.js`).
3. Press **F5** to launch an Extension Development Host window.
4. In that window, open a `.track` file. You should see:
   - syntax highlighting from the TextMate grammar, and
   - completions / hover / diagnostics / outline served by the LSP.

## Package as a `.vsix`

```bash
npx vsce package        # produces @track-vscode-extension-<version>.vsix
```

Then in VS Code: **Extensions** view → **…** menu → **Install from VSIX…** and pick the
generated file.

## Notes

- This pass ships the language extension only. There is **no designer webview**
  (embedding the visual editor panels is deferred to a later pass).
- The live, in-editor behavior (highlighting, completions, hover, diagnostics,
  outline) is verified interactively via the F5 / `.vsix` steps above — it is not
  covered by the package's automated tests, which assert the bundle builds, the
  manifest/grammar are valid, and the extension typechecks.
