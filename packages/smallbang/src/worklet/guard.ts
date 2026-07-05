// One PREEMPTIVE decision per audio block. A swap/seek renders the OLD state with a fade-OUT and
// arms a fade-IN for the next block. If that fade-in is still owed when NEW work (swap/seek) is
// queued, the new work must wait one block or the owed fade-in is lost and the device clicks —
// that is the "fadein" action: pay the owed fade-in now, defer the queued work. When a fade-in is
// owed but NOTHING is queued, this returns "none": the caller's normal render path applies that
// fade-in, so we don't special-case it here.
export function nextGuard(state: { owesFadeIn: boolean; pendingSwap: boolean; pendingSeek: boolean }): "fadein" | "swap" | "seek" | "none" {
  if (state.owesFadeIn && (state.pendingSwap || state.pendingSeek)) return "fadein";
  if (state.pendingSwap) return "swap";
  if (state.pendingSeek) return "seek";
  return "none";
}
