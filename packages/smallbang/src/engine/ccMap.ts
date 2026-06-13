// alias -> { cc, param?, range }. param present => the renderer drives audio; absent => lane is
// stored losslessly but silent (round-trip target only). The MIDI converter extends this table.
export interface CcTarget { cc: number; param?: string; range?: [number, number] }

export const CC_ALIASES: Record<string, CcTarget> = {
  cutoff: { cc: 74, param: "cutoff" },
  pan: { cc: 10, param: "pan", range: [-1, 1] },
  gain: { cc: 7, param: "gain", range: [0, 1] },
  pressure: { cc: -1, param: "pressure", range: [0, 1] }, // channel aftertouch (no cc number)
};

export function resolveCcTarget(target: string): CcTarget | null {
  const alias = CC_ALIASES[target];
  if (alias) return { ...alias };
  const m = /^cc(\d+)$/.exec(target);
  if (m) {
    const cc = Number(m[1]);
    if (cc < 0 || cc > 127) return null;
    // Raw cc carries no audio param (cutoff/pan/gain are only reachable via their aliases here);
    // well-known lane-only CCs such as cc64 (sustain) likewise stay param-less and silent.
    return { cc, param: undefined };
  }
  return null;
}
