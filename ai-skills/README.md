# AI Skills

Skill definitions that teach AI coding assistants how to author `.track` files and work
with the `smallbang-sound-engine` engine API.

## Claude / Claude Code

**`claude/track-authoring.md`** — a Claude Code skill covering:
- Full `.track` grammar cheat sheet
- `smallbang-sound-engine` API (`parseTrack`, `resolveSong`, `renderSongToWav`, `LANGUAGE_CATALOG`, …)
- Validation workflow (parse → fix errors → retry)
- Common mistakes and pitfalls
- Pointers to key source files

To use in Claude Code, add it as a project skill or paste the contents into your
CLAUDE.md when working in this repo.

## Cursor

**`cursor/track.mdc`** — a Cursor rule file covering the same ground in a compact format.

To activate, copy `cursor/track.mdc` into your project's `.cursor/rules/` directory
(create it if it doesn't exist). Cursor will apply the rule automatically when you open
`.track` files.

## What they cover

Both skills teach:
- `.track` syntax (headers, drum rows, note rows, sections, `arrange`, `inst`, `use`)
- Built-in presets, kits, and samples — plus quoted **sampled-instrument packs** (`sample "violin"`)
- The full instrument-parameter set (filter/envelope/routing + synth-shaping + sample-only)
- Glide and inline pitch slides (`A->B`)
- **Multi-layer projects** (`parseProject`/`renderProject`) and **MIDI import/export** (`midiToTrack`/`trackToMidi`)
- The `smallbang-sound-engine` TypeScript API
- Row-length rules (must be a multiple of `steps`)
- Note format (`C4`, `F#3`, `Eb2` — one-digit octave)
- Validation via `parseTrack().errors`
