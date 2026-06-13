// packages/language-server/src/server.ts
import { createConnection, TextDocuments, ProposedFeatures, TextDocumentSyncKind, type CompletionItem, CompletionItemKind } from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { diagnostics } from "./analyze/diagnostics";
import { completions } from "./analyze/completions";
import { hover } from "./analyze/hover";
import { outline } from "./analyze/outline";

export function startServer(): void {
  const connection = createConnection(ProposedFeatures.all);
  const docs = new TextDocuments(TextDocument);

  connection.onInitialize(() => ({
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      completionProvider: { triggerCharacters: [" "] },
      hoverProvider: true,
      documentSymbolProvider: true,
    },
  }));

  const publish = (doc: TextDocument): void => {
    const ds = diagnostics(doc.getText()).map((d) => ({
      message: d.message, severity: 1 as const, // Error (DiagnosticSeverity.Error)
      range: { start: { line: d.range.startLine, character: d.range.startCol }, end: { line: d.range.endLine, character: d.range.endCol } },
    }));
    connection.sendDiagnostics({ uri: doc.uri, diagnostics: ds });
  };
  docs.onDidChangeContent((e) => publish(e.document));

  connection.onCompletion((p): CompletionItem[] => {
    const doc = docs.get(p.textDocument.uri); if (!doc) return [];
    return completions(doc.getText(), p.position.line, p.position.character).map((c) => ({ label: c.label, kind: CompletionItemKind.Text, detail: c.detail }));
  });
  connection.onHover((p) => {
    const doc = docs.get(p.textDocument.uri); if (!doc) return null;
    const h = hover(doc.getText(), p.position.line, p.position.character);
    return h ? {
      contents: h.contents,
      range: h.range ? { start: { line: h.range.startLine, character: h.range.startCol }, end: { line: h.range.endLine, character: h.range.endCol } } : undefined,
    } : null;
  });
  connection.onDocumentSymbol((p) => {
    const doc = docs.get(p.textDocument.uri); if (!doc) return [];
    // LSP SymbolKind has no "track" concept, so these are pragmatic closest-fits:
    // section -> Module(2), instrument -> Class(5), track -> Variable(13).
    return outline(doc.getText()).map((s) => ({
      name: s.name, kind: s.kind === "section" ? 2 /*Module*/ : s.kind === "instrument" ? 5 /*Class*/ : 13 /*Variable*/,
      range: { start: { line: s.line, character: 0 }, end: { line: s.line, character: 0 } },
      selectionRange: { start: { line: s.line, character: 0 }, end: { line: s.line, character: 0 } },
    }));
  });

  docs.listen(connection);
  connection.listen();
}
