export interface ParseError {
  line: number;
  message: string;
}

export interface ParseResult {
  ir: import("../ir/types").SongIR | null;
  errors: ParseError[];
  imports: { name: string; line: number }[];
  arrangeLine: number;
}
