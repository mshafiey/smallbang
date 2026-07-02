// jsdom/happy-dom ship no real 2D canvas. The timeline guards a null 2D context (drawing is a
// no-op headless), but jsdom's getContext logs a noisy "Not implemented" on every call. Stub it to
// null in DOM environments so view-test output stays clean; the guard path is still exercised.
// (Node-env logic tests have no HTMLCanvasElement — skip there.)
//
// Non-destructive: null by default, but a test that needs to record draw calls can install a mock
// 2D context by setting `globalThis.__canvasMockFactory = (canvas) => ctx` (and clearing it after).
if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = (function (this: HTMLCanvasElement, kind: string) {
    const factory = (globalThis as { __canvasMockFactory?: (c: HTMLCanvasElement) => unknown }).__canvasMockFactory;
    return kind === "2d" && factory ? factory(this) : null;
  }) as typeof HTMLCanvasElement.prototype.getContext;
}
