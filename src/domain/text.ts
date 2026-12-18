const ligatures: Record<string, string> = { œ: "oe", æ: "ae", ß: "ss", ø: "o", ł: "l" };

/** Form used to compare texts without case or diacritics. */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[œæßøł]/g, (letter) => ligatures[letter]!);
}

/** File name, without extension, derived from a title. */
export function slug(title: string): string {
  const words = fold(title).match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...words.join("-")].slice(0, 80).join("").replace(/-$/, "") || "note";
}
