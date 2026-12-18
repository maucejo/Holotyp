import type { Range } from "../domain/diagnostic.ts";

const context = 60;

/** Line around a reference, where the call is replaced with a readable text. */
export function excerptAround(source: string, { start, end }: Range, replacement: string): string {
  const lineStart = source.lastIndexOf("\n", start - 1) + 1;
  const nextLine = source.indexOf("\n", end);
  const before = clean(source.slice(lineStart, start).replace(/#$/, "")).trimStart();
  const after = clean(source.slice(end, nextLine < 0 ? source.length : nextLine)).trimEnd();
  const left = before.length > context ? `…${before.slice(-context)}` : before;
  const right = after.length > context ? `${after.slice(0, context)}…` : after;
  return `${left}[${replacement}]${right}`;
}

/** Identifiers of other references make a line unreadable. */
function clean(text: string): string {
  return text
    .replace(/"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"/g, '"…"')
    .replace(/\s+/g, " ");
}
