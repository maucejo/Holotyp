/** A note whose declaration has the given additional or replaced arguments. */
export function note(body: string, args: Record<string, string> = {}): string {
  const all = {
    "schema-version": "1",
    id: '"3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c"',
    title: '"Title"',
    type: '"concept"',
    status: '"draft"',
    created: "datetime(year: 2026, month: 12, day: 18)",
    ...args,
  };
  const list = Object.entries(all).map(([name, value]) => `  ${name}: ${value},\n`);
  return `#import "/pkm.typ": *\n\n#note(\n${list.join("")})\n\n${body}\n`;
}
