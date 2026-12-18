const notEntries = ["comment", "string", "preamble"];

/** Keys of the entries of a BibTeX file, in order. Malformed entries are skipped. */
export function bibtexKeys(source: string): string[] {
  const keys: string[] = [];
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
    const start = entry.lastIndex;
    if (!notEntries.includes(match[1]!.toLowerCase())) {
      const key = /^\s*([^\s,{}()"#%~\\]+)\s*[,})]/.exec(source.slice(start, start + 1000))?.[1];
      if (key) keys.push(key);
    }
    position = endOfEntry(source, start, match[2] === "{" ? "}" : ")");
  }
  return keys;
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
