# smallBANG example projects

Each folder is a runnable `.sb` **project** (a stack of `.track` note layers
and/or `.wav` clip layers). Open a `.sb` in VS Code and run **smallBANG: Open
Studio** to play it and edit the timeline. All audio here is
engine-synthesized or engine-owned — no third-party samples.

| Project | What it shows |
|---------|---------------|
| [`dummy/`](dummy/) | Clip-editing playground — four clip lanes (three distinct waveforms; `sweep2` reuses `sweep.wav`); drag / trim / loop / fade blocks. |
| [`timeline/`](timeline/) | Multi-placement model — one clip placed many times (`trim`/`loop`/`fade`/`gain`) + note-layer placements. |
| [`groovebox/`](groovebox/) | Four note layers with sample-pack instruments and a `mix` block. Live **Play** covers drums + bass; the `pad`/`bells` sample-pack layers are audible on **Export Project WAV**. |
| [`techno/`](techno/) | Seven synth `.track` layers mixed live with sidechain ducking. |

Rendered project WAVs are not committed — press **Export Project WAV** in the
Studio to render one.

See the language reference §17 "Projects & the Timeline" and learn lesson 16.
