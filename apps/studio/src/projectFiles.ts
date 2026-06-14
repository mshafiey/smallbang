import { parsePack } from "smallbang";

export type FileKind = "project" | "note" | "clip" | "pack-manifest" | "pack-sample";
export interface ProjectFileNode { rel: string; label: string; kind: FileKind; editable: boolean }
export interface PackGroup { id: string; manifest: ProjectFileNode; samples: ProjectFileNode[] }
export interface ProjectFileTree { project: ProjectFileNode; layers: ProjectFileNode[]; packs: PackGroup[] }

export type EditorMode = "project" | "song" | "text" | "none";
export function modeForKind(kind: FileKind): EditorMode {
  if (kind === "project") return "project";
  if (kind === "note") return "song";
  if (kind === "pack-manifest") return "text";
  return "none"; // clip, pack-sample
}

interface TreeInput {
  sbRel: string;
  layers: { name: string; kind: "note" | "clip"; file: string }[];
  packManifests: Record<string, string | null>; // pack id -> manifest text (null = missing)
}

// Pure: assemble the structured project tree. Pack sample files come from parsing each manifest's
// zone/release "file" refs (deduped); a missing manifest lists no samples.
export function buildProjectTree(input: TreeInput): ProjectFileTree {
  const project: ProjectFileNode = { rel: input.sbRel, label: input.sbRel, kind: "project", editable: true };
  const layers = input.layers.map((l): ProjectFileNode => ({
    rel: l.file, label: l.file, kind: l.kind, editable: l.kind === "note",
  }));
  const packs = Object.entries(input.packManifests).map(([id, manifest]): PackGroup => {
    const manifestNode: ProjectFileNode = {
      rel: `packs/${id}/pack.track`, label: `${id}/pack.track`, kind: "pack-manifest", editable: true,
    };
    const files = new Set<string>();
    if (manifest) {
      const { spec } = parsePack(manifest);
      if (spec) {
        for (const art of spec.articulations) for (const z of art.zones) files.add(z.file);
        if (spec.releaseFile) files.add(spec.releaseFile);
      }
    }
    const samples = [...files].sort().map((f): ProjectFileNode => ({
      rel: `packs/${id}/${f}`, label: f, kind: "pack-sample", editable: false,
    }));
    return { id, manifest: manifestNode, samples };
  });
  return { project, layers, packs };
}
