/**
 * Words typed by the user, with their spelling variants. Those without any letter or digit
 * cannot be searched.
 */
export function searchTerms(text: string): string[][] {
  return text
    .split(/[\s\p{Cc}]+/u)
    .filter((term) => /[\p{L}\p{N}]/u.test(term))
    .map(variants);
}

/** Unlike diacritics, ligatures are not handled by the index. */
function variants(term: string): string[] {
  const split = term.replace(/œ/gi, "oe").replace(/æ/gi, "ae");
  return [...new Set([term, split, split.replace(/oe/gi, "œ").replace(/ae/gi, "æ")])];
}
