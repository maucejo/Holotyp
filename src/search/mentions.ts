import type { Range } from "../domain/diagnostic.ts";
import type { IndexedNote } from "../domain/stores.ts";
import { foldWord } from "./related.ts";
import { stopWords } from "./stop-words.ts";

/** Title or alias of one or several notes. */
interface Name {
  words: string[];
  /** Characters allowed between the words, besides spaces, hyphens and quotes. */
  punctuation: Set<string>;
  notes: IndexedNote[];
}

/** Titles and aliases, by first word, the longest first. */
export type Names = Map<string, Name[]>;

export interface FoundName {
  range: Range;
  notes: IndexedNote[];
}

const wordPattern = /[\p{L}\p{N}\p{M}]+/gu;

/** Whether a title or an alias is precise enough to be looked for in texts. */
export function isMeaningful(words: string[]): boolean {
  return words.some((word) => word.length > 2 && !stopWords.has(word) && /\p{L}/u.test(word));
}

export function namesOf(notes: IndexedNote[]): Names {
  const names = new Map<string, Name>();
  for (const note of notes) {
    for (const text of [note.title, ...note.aliases]) {
      const words = (text?.match(wordPattern) ?? []).map(foldWord);
      if (text === undefined || !isMeaningful(words)) continue;
      const key = words.join(" ");
      const known = names.get(key);
      const punctuation = text.replace(wordPattern, "");
      if (!known) names.set(key, { words, punctuation: new Set(punctuation), notes: [note] });
      else {
        for (const character of punctuation) known.punctuation.add(character);
        if (!known.notes.includes(note)) known.notes.push(note);
      }
    }
  }
  const byWord = Map.groupBy(names.values(), ({ words }) => words[0]!);
  for (const items of byWord.values()) items.sort((a, b) => b.words.length - a.words.length);
  return byWord;
}

/** Names found in some ranges of a source, as whole words. The longest one is chosen at each place. */
export function findNames(source: string, ranges: Range[], names: Names): FoundName[] {
  const found: FoundName[] = [];
  for (const range of ranges) {
    const text = source.slice(range.start, range.end);
    const words = [...text.matchAll(wordPattern)].map(({ 0: word, index }) => ({
      word: foldWord(word), start: index, end: index + word.length,
    }));
    for (let i = 0; i < words.length; i++) {
      const name = names.get(words[i]!.word)?.find((item) => matches(text, words, i, item));
      if (!name) continue;
      const last = i + name.words.length - 1;
      found.push({
        range: { start: range.start + words[i]!.start, end: range.start + words[last]!.end },
        notes: name.notes,
      });
      i = last;
    }
  }
  return found;
}

function matches(
  text: string,
  words: { word: string; start: number; end: number }[],
  first: number,
  { words: expected, punctuation }: Name,
): boolean {
  if (!expected.every((word, index) => words[first + index]?.word === word)) return false;
  const last = first + expected.length - 1;
  // Not a part of a compound word, of a file name or of an address.
  if (/[\p{L}\p{N}][\p{Pd}._@/\\]$/u.test(text.slice(0, words[first]!.start))) return false;
  if (/^[\p{Pd}._@/\\][\p{L}\p{N}]/u.test(text.slice(words[last]!.end))) return false;
  // A name does not go from one sentence to the next.
  return words
    .slice(first, last)
    .every(({ end }, index) =>
      [...text.slice(end, words[first + index + 1]!.start)].every(
        (character) => /[\s\p{Pd}'’"“”«»]/u.test(character) || punctuation.has(character),
      ),
    );
}
