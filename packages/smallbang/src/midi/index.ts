// MIDI converter entry points (a TOOL on top of the `.track` library, not language syntax).
//
//   midiToTrack(bytes) → `.track` source text   (SMF → parse → assemble → emit)
//   trackToMidi(text)  → SMF bytes               (the reverse; see ./trackToMidi)
//
// Both are pure (bytes/text in, text/bytes out — no I/O). The round-trip
// MIDI → track → MIDI preserves notes/time/velocity/pitch-bend/CC/tempo within tolerance
// (see ./roundTrip.accept.test.ts).

import { parseSmf } from "./parseSmf";
import { assembleSong } from "./assemble";
import { emitTrack } from "./emit";

/** Convert Standard MIDI File bytes into `.track` source text. */
export function midiToTrack(bytes: ArrayBuffer | Uint8Array): string {
  return emitTrack(assembleSong(parseSmf(bytes)));
}

export { trackToMidi } from "./trackToMidi";
