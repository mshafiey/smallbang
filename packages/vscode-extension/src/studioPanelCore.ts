import * as path from "path";
import { applyEdit, type Edit } from "@track/studio";

// Compute the next full document text after applying one studio edit. Pure.
export function applyEditToText(text: string, edit: Edit): string { return applyEdit(text, edit); }

// Normalise + reject any project-relative path that escapes the project folder or is absolute.
export function safeRel(rel: string): string | null {
  if (path.isAbsolute(rel)) return null;
  const norm = rel.split(/[\\/]/).join("/");
  if (norm.split("/").some((seg) => seg === "..")) return null;
  return norm;
}
