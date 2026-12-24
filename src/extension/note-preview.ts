import * as vscode from "vscode";
import type { NotePreview, PreviewBlock } from "../domain/preview.ts";

/** Preview of a note, displayed over a reference. It contains nothing but text: no link, image or command. */
export function previewMarkdown({ title, type, status, tags, description, path, blocks }: NotePreview): vscode.MarkdownString {
  const markdown = new vscode.MarkdownString(`**${escape(title)}**\n\n`);
  const properties = [type, status, ...tags.map((tag) => `#${tag}`)].filter((item) => item !== undefined);
  if (properties.length > 0) markdown.appendMarkdown(`${escape(properties.join(" · "))}\n\n`);
  if (description) markdown.appendMarkdown(`*${escape(description)}*\n\n`);
  if (blocks.length > 0) markdown.appendMarkdown("---\n\n");
  blocks.forEach((block, index) => {
    append(markdown, block);
    // Items that follow each other make a single list.
    const isList = block.kind === "item" && blocks[index + 1]?.kind === "item";
    markdown.appendMarkdown(isList ? "\n" : "\n\n");
  });
  return markdown.appendMarkdown(`---\n\n${escape(path)}`);
}

function append(markdown: vscode.MarkdownString, { kind, text }: PreviewBlock): void {
  switch (kind) {
    case "code": markdown.appendCodeblock(text, "text"); return;
    case "heading": markdown.appendMarkdown(`**${escape(text)}**`); return;
    case "item": markdown.appendMarkdown(`- ${escape(text)}`); return;
    case "text": markdown.appendMarkdown(escape(text));
  }
}

/** Every punctuation mark of ASCII can be escaped in Markdown. */
function escape(text: string): string {
  return text.replace(/\s+/g, " ").trim().replace(/[!-/:-@[-`{-~]/g, "\\$&");
}
