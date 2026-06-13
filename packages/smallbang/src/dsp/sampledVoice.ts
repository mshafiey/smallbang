import type { SampledInstrument, DecodedZone } from "../ir/types";
import { freqToMidi, midiToFreq } from "../engine/notes";
import { ParamCurve } from "./param";
import type { Voice } from "./voices";

function add(buf: Float32Array, at: number, value: number): void {
  if (at >= 0 && at < buf.length) buf[at] += value;
}

// Equal-power pan: pan in [-1, +1]; returns [gainL, gainR]. (Mirrors voices.ts.)
function panGains(pan: number): [number, number] {
  const angle = ((pan + 1) / 2) * (Math.PI / 2);
  return [Math.cos(angle), Math.sin(angle)];
}

// Pick the first zone covering this note (MIDI) and velocity (0..127).
function selectZone(zones: DecodedZone[], note: number, vel127: number): DecodedZone | undefined {
  return zones.find(
    (z) => note >= z.noteLow && note <= z.noteHigh && vel127 >= z.velLow && vel127 <= z.velHigh,
  );
}

// A minimal one-shot release tail: play `buf` once through at the note's pitch ratio (read with
// the same fractional linear-interp as the body voice), with a short linear fade-out over the last
// few ms so the tail can't click when it ends. Used by render to play a sampled instrument's
// `release` buffer at note-off. `freq`/`rootNote` give the pitch ratio; `velocity` (0..1) scales.
export function makeReleaseVoice(
  buf: Float32Array,
  sampleRate: number,
  freq: number,
  rootNote: number,
  velocity = 1,
  opts?: { pan?: number; delaySend?: number; reverbSend?: number },
): Voice | null {
  if (!buf || buf.length === 0) return null;
  const len = buf.length;
  const [panL, panR] = panGains(opts?.pan ?? 0);
  const send = opts?.delaySend ?? 0;
  const rvb = opts?.reverbSend ?? 0;
  const ratio = freq / midiToFreq(rootNote);

  const sampleAt = (p: number): number => {
    if (p <= 0) return buf[0];
    if (p >= len - 1) return buf[len - 1];
    const i0 = Math.floor(p);
    const frac = p - i0;
    return buf[i0] + (buf[i0 + 1] - buf[i0]) * frac;
  };

  // Quick fade-out over the final ~5ms (in source frames, so the read advances by `ratio`).
  const fadeFrames = Math.min(len, Math.max(1, Math.round(0.005 * sampleRate)));
  const fadeStart = len - fadeFrames;

  let pos = 0;
  return {
    render(outL, outR, delaySend, reverbSend, offset, count) {
      for (let k = 0; k < count; k++) {
        if (pos > len - 1) return false;
        const fade = pos >= fadeStart ? Math.max(0, (len - 1 - pos) / fadeFrames) : 1;
        const v = sampleAt(pos) * fade * velocity;
        add(outL, offset + k, v * panL);
        add(outR, offset + k, v * panR);
        if (send) add(delaySend, offset + k, v * send);
        if (rvb) add(reverbSend, offset + k, v * rvb);
        pos += ratio;
      }
      return pos <= len - 1;
    },
  };
}

// Build a stateful sampled voice for one trigger: articulation → zone (by note+velocity) →
// round-robin take (via `opts.rrIndex`, the per-instrument rotation owned by render),
// pitch-shifted from the zone root using the same fractional-read + linear-interp as the registry
// `sample` voice, with a gate-driven ADSR amp envelope built like the synth path. `velocity` is
// 0..1 and scales output. `opts.art` selects the active articulation by name (render owns the
// per-instrument keyswitch state); absent ⇒ the first articulation.
export function makeSampledVoice(
  inst: SampledInstrument,
  sampleRate: number,
  freq: number,
  velocity = 1,
  opts?: { gateSeconds?: number; pan?: number; delaySend?: number; reverbSend?: number; rrIndex?: number; art?: string },
): Voice | null {
  const sr = sampleRate;
  const vel = velocity;
  const [panL, panR] = panGains(opts?.pan ?? 0);
  const send = opts?.delaySend ?? 0;
  const rvb = opts?.reverbSend ?? 0;

  // Articulation: the named active art (from keyswitch state in render), else the first.
  const art = (opts?.art && inst.articulations.find((a) => a.name === opts.art)) || inst.articulations[0];
  if (!art) return null;

  const note = Math.round(freqToMidi(freq));
  const vel127 = Math.round(velocity * 127);
  const zone = selectZone(art.zones, note, vel127);
  if (!zone) return null;

  // Round-robin: render owns a per-instrument rotating counter; pick the take it points at.
  const rrIndex = opts?.rrIndex ?? 0;
  const buf = zone.takes[rrIndex % zone.takes.length];
  if (!buf || buf.length === 0) return null;
  const len = buf.length;

  // Pitch ratio: read the take faster/slower so the zone-root sample plays at the note's pitch.
  const rootFreq = midiToFreq(zone.rootNote);
  const ratio = freq / rootFreq;

  // Linear interpolation of buf at fractional position p (clamped to valid range) — the existing
  // registry `sample` voice's read pattern.
  const sampleAt = (p: number): number => {
    if (p <= 0) return buf[0];
    if (p >= len - 1) return buf[len - 1];
    const i0 = Math.floor(p);
    const frac = p - i0;
    return buf[i0] + (buf[i0 + 1] - buf[i0]) * frac;
  };

  // Gate-driven ADSR built the same way as the synth voice (peak 1.0 here: the sample carries its
  // own loudness, the envelope only shapes onset/release). attack → decay → sustain held until the
  // gate, then released to ~0 over r. Linear ramps with a small floor mirror the synth path.
  const a = inst.amp.attack;
  const d = inst.amp.decay;
  const s = inst.amp.sustain;
  const r = inst.amp.release;
  const peak = 1;
  const gate = Math.max(opts?.gateSeconds ?? a + d + 0.2, 0.005);
  const FLOOR = 0.0001;
  const susLevel = Math.max(peak * s, FLOOR);
  const g = new ParamCurve().setValueAtTime(FLOOR, 0);
  if (gate <= a) {
    const gateLevel = Math.max(peak * (gate / Math.max(a, 1e-9)), FLOOR);
    g.linearRampToValueAtTime(gateLevel, gate).linearRampToValueAtTime(FLOOR, gate + r);
  } else if (gate <= a + d) {
    g.linearRampToValueAtTime(peak, a);
    const gateLevel = Math.max(peak + (susLevel - peak) * ((gate - a) / Math.max(d, 1e-9)), FLOOR);
    g.linearRampToValueAtTime(gateLevel, gate).linearRampToValueAtTime(FLOOR, gate + r);
  } else {
    g.linearRampToValueAtTime(peak, a)
      .linearRampToValueAtTime(susLevel, a + d)
      .linearRampToValueAtTime(susLevel, gate)
      .linearRampToValueAtTime(FLOOR, gate + r);
  }
  const envEnd = gate + r;

  // Sustain loop: if the zone carries valid loop points, wrap the read position back to loopStart
  // when it passes loopEnd, but only while the note is sustaining (t <= gate). Once the gate ends
  // (release begins) we stop wrapping and let the read play out past loopEnd to the buffer end.
  const loopStart = zone.loopStart;
  const loopEnd = zone.loopEnd;
  const hasLoop =
    loopStart !== undefined &&
    loopEnd !== undefined &&
    loopEnd > loopStart &&
    loopEnd <= len - 1;

  let pos = 0; // fractional read position into the take (in source frames)
  let i = 0;   // local output sample index (for the envelope clock)
  return {
    render(outL, outR, delaySend, reverbSend, offset, count) {
      for (let k = 0; k < count; k++) {
        const t = (i + k) / sr;
        // While sustaining, wrap the read position back to loopStart whenever it passes loopEnd,
        // carrying the overshoot (loop points are source frames; pos advances by the pitch ratio).
        if (hasLoop && t <= gate && pos > loopEnd!) {
          pos = loopStart! + (pos - loopEnd!);
        }
        // Stop once we have walked off the end of the take, or the envelope has fully released.
        if (pos > len - 1 || t > envEnd) {
          i += k;
          return false;
        }
        const v = sampleAt(pos) * g.valueAt(t) * vel;
        add(outL, offset + k, v * panL);
        add(outR, offset + k, v * panR);
        if (send) add(delaySend, offset + k, v * send);
        if (rvb) add(reverbSend, offset + k, v * rvb);
        pos += ratio;
      }
      i += count;
      // Keep going if we are still looping (sustaining) or have buffer left and envelope is alive.
      const stillSustaining = hasLoop && i / sr <= gate;
      return (stillSustaining || pos <= len - 1) && i / sr <= envEnd;
    },
  };
}
