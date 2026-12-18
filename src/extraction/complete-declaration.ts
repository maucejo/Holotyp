import type { CalendarDate } from "../domain/environment.ts";
import type { NoteParser } from "../domain/parsed-file.ts";
import { quote } from "./values.ts";

export interface NewNote {
  id: string;
  title: string;
  created: CalendarDate;
  /** Replaces the type of the template. */
  type?: string;
}

const order = ["schema-version", "id", "title", "type", "status", "created"];

/** Completes the `note(...)` declaration of a template. The rest is left unchanged. */
export function completeDeclaration(parser: NoteParser, template: string, note: NewNote): string {
  const { declaration, diagnostics } = parser.parse(template);
  const blocking = diagnostics.find(({ code }) => ["PKM001", "PKM102", "PKM103"].includes(code));
  if (!declaration || blocking) {
    throw new Error(
      `Invalid template: ${blocking?.message ?? "it does not declare a note."}`,
    );
  }

  const { year, month, day } = note.created;
  const literals: Record<string, string> = {
    id: quote(note.id),
    title: quote(note.title),
    created: `datetime(year: ${year}, month: ${month}, day: ${day})`,
    ...(note.type !== undefined && { type: quote(note.type) }),
  };

  const edits: { start: number; end: number; text: string }[] = [];
  for (const name of order) {
    const literal = literals[name];
    if (literal === undefined) continue;
    const existing = declaration.args.find((arg) => arg.name === name);
    if (existing) {
      edits.push({ ...existing.value, text: literal });
      continue;
    }
    // Insert after the closest preceding argument, with the same layout.
    const previous = order
      .slice(0, order.indexOf(name))
      .flatMap((other) => declaration.args.find((arg) => arg.name === other) ?? [])
      .at(-1);
    if (previous) {
      const { start, end } = previous.range;
      const indent = /\n[^\S\n]*$/.exec(template.slice(0, start))?.[0] ?? " ";
      edits.push({ start: end, end, text: `,${indent}${name}: ${literal}` });
    } else {
      const { start } = declaration.body;
      const indent = /^\s*/.exec(template.slice(start, declaration.body.end))![0];
      const separator = declaration.args.length > 0 ? indent || " " : "";
      edits.push({
        start: start + indent.length,
        end: start + indent.length,
        text: `${name}: ${literal},${separator || " "}`,
      });
    }
  }

  let result = "";
  let position = 0;
  // The sort is stable: insertions at the same place keep their order.
  for (const { start, end, text } of edits.sort((a, b) => a.start - b.start)) {
    result += template.slice(position, start) + text;
    position = end;
  }
  return result + template.slice(position);
}
