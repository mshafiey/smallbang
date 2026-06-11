// AudioParam-like automation curve. Mirrors Web Audio's setValueAtTime /
// linearRampToValueAtTime / exponentialRampToValueAtTime so voices render with the
// same gain/frequency shapes as the live engine. Evaluate at any time with valueAt().
type RampType = "set" | "linear" | "exp";
interface ParamEvent {
  type: RampType;
  value: number;
  time: number;
}

export class ParamCurve {
  private events: ParamEvent[] = [];
  constructor(private initial = 0) {}

  setValueAtTime(value: number, time: number): this {
    this.events.push({ type: "set", value, time });
    return this;
  }
  linearRampToValueAtTime(value: number, time: number): this {
    this.events.push({ type: "linear", value, time });
    return this;
  }
  exponentialRampToValueAtTime(value: number, time: number): this {
    this.events.push({ type: "exp", value, time });
    return this;
  }

  valueAt(time: number): number {
    const ev = this.events;
    if (ev.length === 0) return this.initial;
    if (time <= ev[0].time) return ev[0].value;

    // Find the segment [prev, next] containing `time`.
    let prevIdx = 0;
    for (let i = 0; i < ev.length; i++) {
      if (ev[i].time <= time) prevIdx = i;
      else break;
    }
    const prev = ev[prevIdx];
    const next = ev[prevIdx + 1];
    if (!next) return prev.value; // past the last event -> hold

    if (next.type === "set") return prev.value; // step: hold prev until next.time
    const span = next.time - prev.time;
    if (span <= 0) return next.value;
    const frac = (time - prev.time) / span;

    if (next.type === "linear") {
      return prev.value + (next.value - prev.value) * frac;
    }
    // exponential: requires strictly positive endpoints (as in Web Audio)
    const from = prev.value <= 0 ? 1e-6 : prev.value;
    const to = next.value <= 0 ? 1e-6 : next.value;
    return from * Math.pow(to / from, frac);
  }
}
