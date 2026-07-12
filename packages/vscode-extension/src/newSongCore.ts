// Pure helpers for the "smallBANG: New Song" command (kept vscode-free for tests).
export function validateSongName(name: string, exists: (fileName: string) => boolean): string | null {
  if (!/^[a-z0-9][a-z0-9\-_]*$/i.test(name)) return "Use letters, digits, - and _ (no extension)";
  if (exists(`${name}.track`)) return `${name}.track already exists`;
  return null;
}
