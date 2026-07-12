// src/project/starters.ts — "New Song" templates. Bodies must parse clean (guarded by tests);
// LF here is fine: they become brand-new files, not edits into an existing document.
export interface SongStarter { id: string; label: string; detail: string; body: string }

export const SONG_STARTERS: SongStarter[] = [
  {
    id: "minimal", label: "Minimal", detail: "One synth, one empty bar — a blank canvas",
    body: [
      "bpm 120", "beats 4", "steps 16", "scale A minor", "",
      "inst lead = preset supersaw", "",
      "[main]",
      "lead . . . . . . . . . . . . . . . .",
      "", "arrange main", "",
    ].join("\n"),
  },
  {
    id: "beat", label: "Beat", detail: "Kick, snare and hats",
    body: [
      "bpm 120", "beats 4", "steps 16", "scale A minor", "",
      "inst kick = preset kick808", "inst snare = preset snare808", "inst hat = preset hat808", "",
      "[main x2]",
      "kick x . . . x . . . x . . . x . . .",
      "snare . . . . x . . . . . . . x . . .",
      "hat . x . x . x . x . x . x . x . x",
      "", "arrange main", "",
    ].join("\n"),
  },
  {
    id: "beatbass", label: "Beat + bass", detail: "The beat plus an A-minor bassline",
    body: [
      "bpm 120", "beats 4", "steps 16", "scale A minor", "",
      "inst kick = preset kick808", "inst snare = preset snare808", "inst hat = preset hat808",
      "inst bass = preset reese", "",
      "[main x2]",
      "kick x . . . x . . . x . . . x . . .",
      "snare . . . . x . . . . . . . x . . .",
      "hat . x . x . x . x . x . x . x . x",
      "bass A2 . . A2 . . A2 . C3 . . C3 . . E2 .",
      "", "arrange main", "",
    ].join("\n"),
  },
];
