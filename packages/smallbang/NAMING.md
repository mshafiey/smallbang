# Publish name

`smallbang` is already taken on the npm registry by an unrelated package. When this
package is ready to publish (still deferred — see project memory), rename this
`package.json`'s `"name"` field to `smallbang-sound-engine` (confirmed available) and
update the ~60 internal `from "smallbang"` / `from "smallbang/web"` import sites and the
4 workspace `package.json` dependency declarations that reference it (`apps/playground`,
`apps/studio-harness`, `packages/language-server`, `packages/studio`).
