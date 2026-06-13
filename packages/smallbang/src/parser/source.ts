// One contiguous run of source text. `line` is 1-based (matches ParseError.line);
// columns are 0-based, half-open [startCol, endCol) into that line's raw text.
export interface SourceSpan { line: number; startCol: number; endCol: number }

// Threaded through the parser when provenance is requested. Carries the raw lines so any
// construction site can compute a span against the original text.
export interface SourceCtx { lines: string[] }
