import { resolveSong, renderSongToWav, type SongIR } from "smallbang";
import { WorkletEngine } from "smallbang/web";
import { makeResolver, type Workspace } from "./workspace";
import { fetchModule } from "./modules";
import { getBridge } from "./desktop";

export interface Transport { reparse(text: string): Promise<void>; play(): Promise<void>; stop(): void; exportWav(): Promise<void>; onStep(cb: (s: { section: string; posInSection: number; step: number }) => void): void; }

export async function createTransport(getWs: () => Workspace): Promise<Transport> {
  const engine = await WorkletEngine.create(`${import.meta.env.BASE_URL}track-synth.js`);
  const bridge = getBridge();
  const resolve = bridge ? (name: string) => bridge.resolveImport(name) : makeResolver(getWs, fetchModule);
  let last: SongIR | undefined;
  let reparseToken = 0;
  let stepCb: (s: { section: string; posInSection: number; step: number }) => void = () => {};
  engine.setOnStep((i) => stepCb({ section: i.section, posInSection: i.posInSection, step: i.step }));
  return {
    async reparse(text) {
      const token = ++reparseToken;
      const { ir, errors } = await resolveSong(text, resolve);
      if (token !== reparseToken) return; // a newer reparse superseded this one
      if (ir && errors.length === 0) { last = ir; engine.update(ir); }
    },
    async play() { if (last) { engine.load(last); await engine.play(); } },
    stop() { engine.stop(); },
    async exportWav() {
      if (!last) return;
      const wav = renderSongToWav(last);
      const url = URL.createObjectURL(new Blob([wav as BlobPart], { type: "audio/wav" }));
      const a = document.createElement("a"); a.href = url; a.download = "song.wav"; a.click();
      URL.revokeObjectURL(url);
    },
    onStep(cb) { stepCb = cb; },
  };
}
