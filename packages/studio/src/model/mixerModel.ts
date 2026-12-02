// src/model/mixerModel.ts
import type { SongIR, SourceSpan } from "smallbang-sound-engine";

export interface FxControl { bus: "delay" | "reverb" | "master"; key: string; value: number; loc?: SourceSpan }
export interface MixerStrip { name: string; pan: number; panLoc?: SourceSpan; duck: number; duckLoc?: SourceSpan; instLoc?: SourceSpan }
export interface MixerModel { strips: MixerStrip[]; fx: FxControl[] }

export function deriveMixerModel(ir: SongIR): MixerModel {
  const strips = Object.entries(ir.instruments).map(([name, spec]): MixerStrip => ({
    name, pan: spec.pan ?? 0, panLoc: spec.paramLocs?.pan, duck: spec.duck ?? 0, duckLoc: spec.paramLocs?.duck, instLoc: spec.loc,
  }));
  const fx: FxControl[] = [];
  const cfg = ir.fx ?? {};
  for (const bus of ["delay", "reverb", "master"] as const) {
    const busCfg = (cfg as Record<string, Record<string, number> | undefined>)[bus];
    if (!busCfg) continue;
    for (const [key, value] of Object.entries(busCfg)) {
      fx.push({ bus, key, value, loc: ir.fxLocs?.[`${bus}.${key}`] });
    }
  }
  return { strips, fx };
}
