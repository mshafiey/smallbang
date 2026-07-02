// jsdom/happy-dom ship no real 2D canvas. The timeline guards a null 2D context (drawing is a
// no-op headless), but jsdom's getContext logs a noisy "Not implemented" on every call. Stub it to
// null in DOM environments so view-test output stays clean; the guard path is still exercised.
// (Node-env logic tests have no HTMLCanvasElement — skip there.)
if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
}
