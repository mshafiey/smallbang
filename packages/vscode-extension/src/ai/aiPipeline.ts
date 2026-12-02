// Whole-song LLM edit: prompt + full file in, validated full file out. Vocabulary is pulled
// from LANGUAGE_CATALOG at module load so the prompt cannot drift from the engine.
import { LANGUAGE_CATALOG } from "smallbang-sound-engine";

export const SYSTEM_PROMPT = [
  "You edit smallBANG .track music files.",
  "Grammar:",
  "- Header lines: bpm N, beats N, steps N (grid cells per row; rows must be a multiple of steps), scale ROOT FLAVOUR.",
  `- Scale flavours: ${LANGUAGE_CATALOG.scaleFlavours.join(", ")}.`,
  `- Instruments: 'inst NAME = preset P' or 'inst NAME = WAVE'. Waves: ${LANGUAGE_CATALOG.waves.join(", ")}. Presets: ${LANGUAGE_CATALOG.presets.join(", ")}.`,
  `- Optional params append after the source, e.g. 'inst bass = preset reese cutoff 800 decay 0.2'. Params: ${LANGUAGE_CATALOG.instrumentParams.map((p) => p.name).join(", ")}.`,
  "- Sections: '[name]' or '[name xN]' (plays N times), optional 'fade in|out'. Row lines follow the header: NAME then step tokens separated by spaces.",
  "- Drum tokens: x hit, X accent, o ghost, . rest. Note tokens: C4, F#3, Eb2 (single-digit octave), . rest, _ hold, A4+C5+E5 chord, A4->C5 glide.",
  "- 'arrange name1 name2 ...' sets the play order; a section may appear multiple times.",
  "Rules: Return ONLY the complete edited .track file — every line, including parts you did not change.",
  "No prose. No markdown fences. Keep everything the user did not ask to change. Row lengths MUST be a multiple of the steps header.",
].join("\n");

function stripFence(s: string): string {
  const t = s.trim();
  const m = t.match(/^```[\w-]*\r?\n([\s\S]*?)\r?\n?```$/);
  return (m ? m[1] : t).replace(/\s*$/, "") + "\n";
}

export async function runAiEdit(text: string, prompt: string,
  call: (system: string, user: string) => Promise<string>,
  parse: (t: string) => { ok: boolean; errors: string[] }): Promise<string> {
  const toDocEol = (s: string): string => (text.includes("\r\n") ? s.replace(/\r?\n/g, "\r\n") : s);
  const user = `${prompt}\n\nCurrent file:\n\`\`\`\n${text}\n\`\`\``;
  let out = stripFence(await call(SYSTEM_PROMPT, user));
  let r = parse(out);
  if (r.ok) return toDocEol(out);
  const retryUser = `${user}\n\nYour previous attempt:\n\`\`\`\n${out}\`\`\`\nIt failed to parse with these errors:\n${r.errors.join("\n")}\nReturn the corrected complete file.`;
  out = stripFence(await call(SYSTEM_PROMPT, retryUser));
  r = parse(out);
  if (r.ok) return toDocEol(out);
  throw new Error(`AI result did not parse: ${r.errors.join("; ").slice(0, 300)}`);
}
