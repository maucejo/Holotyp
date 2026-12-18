const notEntries = ["comment", "string", "preamble"];

export interface BibtexEntry {
  key: string;
  /** Such as `article`, in lowercase. */
  type: string;
  title?: string;
  /** Family names. */
  authors: string[];
  year?: string;
  start: number;
  end: number;
}

/** Entries of a BibTeX file, in order. Malformed entries are skipped. */
export function bibtexEntries(source: string): BibtexEntry[] {
  const entries: BibtexEntry[] = [];
  // Matches only at the current position, so that `@` inside a field is never an entry.
  const entry = /@\s*([a-zA-Z]+)\s*([{(])/y;
  let position = 0;
  while ((position = source.indexOf("@", position)) >= 0) {
    entry.lastIndex = position;
    const match = entry.exec(source);
    if (!match) {
      position++;
      continue;
    }
    const body = entry.lastIndex;
    const type = match[1]!.toLowerCase();
    const end = endOfEntry(source, body, match[2] === "{" ? "}" : ")");
    if (!notEntries.includes(type)) {
      const key = /^\s*([^\s,{}()"#%~\\]+)\s*[,})]/.exec(source.slice(body, body + 1000));
      if (key) {
        // An unclosed entry ends where it starts: only its key is known.
        const fields = end > body ? readFields(source.slice(body + key[0].length, end - 1)) : new Map();
        entries.push({ key: key[1]!, type, ...describe(fields), start: position, end: Math.max(end, body) });
      }
    }
    position = end;
  }
  return entries;
}

/** Fields of an entry, by lowercase name. Abbreviations defined by `@string` are ignored. */
function readFields(source: string): Map<string, string> {
  const fields = new Map<string, string>();
  const name = /\s*,?\s*([a-zA-Z][\w-]*)\s*=/y;
  let position = 0;
  while (position < source.length) {
    name.lastIndex = position;
    const match = name.exec(source);
    if (!match) {
      // Continues after the next comma, as a malformed field must not hide the others.
      const comma = source.indexOf(",", position);
      if (comma < 0) break;
      position = comma + 1;
      continue;
    }
    const start = name.lastIndex;
    const end = endOfValue(source, start);
    fields.set(match[1]!.toLowerCase(), readValue(source.slice(start, end)));
    position = end;
  }
  return fields;
}

/** Position of the comma that follows a value, or the end. */
function endOfValue(source: string, start: number): number {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < source.length; i++) {
    const char = source[i];
    if (char === "\\") i++;
    else if (char === "{") depth++;
    else if (char === "}") depth--;
    else if (char === '"' && depth === 0) quoted = !quoted;
    else if (char === "," && depth === 0 && !quoted) return i;
  }
  return source.length;
}

/** Content of a value between braces or quotes, or number. */
function readValue(source: string): string {
  const value = source.trim();
  return /^(?:\{[^]*\}|"[^]*")$/.test(value) ? value.slice(1, -1) : value;
}

function describe(fields: Map<string, string>): Pick<BibtexEntry, "title" | "authors" | "year"> {
  const title = plain(fields.get("title") ?? "");
  const year = /\d{4}/.exec(fields.get("year") ?? fields.get("date") ?? "")?.[0];
  return {
    ...(title !== "" && { title }),
    authors: splitNames(fields.get("author") ?? fields.get("editor") ?? "").map(familyName).filter((name) => name !== ""),
    ...(year !== undefined && { year }),
  };
}

/** Names separated by `and`, except inside braces. */
function splitNames(source: string): string[] {
  const names: string[] = [];
  let depth = 0;
  let start = 0;
  const separator = /\s+and\s+/iy;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") depth--;
    if (depth !== 0) continue;
    separator.lastIndex = i;
    const match = separator.exec(source);
    if (!match) continue;
    names.push(source.slice(start, i));
    start = i + match[0].length;
    i = start - 1;
  }
  return [...names, source.slice(start)].map((name) => name.trim());
}

/** `Family, First`, `First von Family` or `{Name of a group}`. */
function familyName(name: string): string {
  if (/^\{[^{}]*\}$/.test(name)) return plain(name);
  const comma = name.indexOf(",");
  if (comma >= 0) return plain(name.slice(0, comma));
  const words = plain(name).split(" ");
  const particle = words.findIndex((word, index) => index > 0 && /^\p{Ll}/u.test(word));
  return words.slice(particle > 0 && particle < words.length - 1 ? particle : -1).join(" ");
}

const accents: Record<string, string> = {
  "`": "\u0300", "'": "\u0301", "^": "\u0302", "~": "\u0303", "=": "\u0304", u: "\u0306", ".": "\u0307",
  '"': "\u0308", r: "\u030A", H: "\u030B", v: "\u030C", c: "\u0327", k: "\u0328",
};
const letters: Record<string, string> = {
  ss: "ß", o: "ø", O: "Ø", l: "ł", L: "Ł", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å", i: "i", j: "j",
};

/** Text of a LaTeX value: accents and usual letters are converted, other commands are removed. */
function plain(source: string): string {
  return source
    .replace(/\\(?:([`'^~=."])\s*|([uHvckr])(?:\s+|(?=\{)))\{?\\?([a-zA-Z])\}?/g, (_, mark, command, letter: string) =>
      `${letter}${accents[mark ?? command]}`)
    .replace(/\\([a-zA-Z]+)\s*/g, (_, command: string) => letters[command] ?? "")
    .replace(/\\(.)/g, "$1")
    .replace(/[{}]/g, "")
    .replace(/---?/g, (dashes) => (dashes.length === 3 ? "—" : "–"))
    .replace(/[\s~]+/g, " ")
    .normalize("NFC")
    .trim();
}

function endOfEntry(source: string, start: number, close: string): number {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    const char = source[i];
    if (char === "\\") i++;
    else if (depth === 0 && char === close) return i + 1;
    else if (char === "{") depth++;
    else if (char === "}") depth--;
  }
  // An unclosed entry must not hide the following ones.
  return start;
}
