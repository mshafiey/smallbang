// Pure recent-files list logic (no fs). Most-recent first, deduped, capped.
const MAX = 10;
export function addRecent(list: string[], path: string): string[] {
  return [path, ...list.filter((p) => p !== path)].slice(0, MAX);
}
