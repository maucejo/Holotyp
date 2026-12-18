export interface Position {
  line: number;
  character: number;
}

/** Converts offsets to positions, with the same line breaks as VSCode. */
export function positionsIn(source: string): (offset: number) => Position {
  const lines = [0];
  for (const { index, 0: lineBreak } of source.matchAll(/\r\n|\n|\r/g)) {
    lines.push(index + lineBreak.length);
  }
  return (offset) => {
    const target = Math.max(0, Math.min(offset, source.length));
    let low = 0;
    let high = lines.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (lines[middle]! <= target) low = middle;
      else high = middle - 1;
    }
    return { line: low, character: target - lines[low]! };
  };
}
