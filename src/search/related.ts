import type { WordOccurrence } from "../domain/stores.ts";
import { stopWords } from "./stop-words.ts";

/** Words of a text by the form under which the index knows them, with a weight. */
export interface TextWord {
  /** Forms searched: the word, and its plural or its singular. */
  forms: string[];
  /** As written the first time. */
  text: string;
  weight: number;
}

/** Number of words of a note that are compared with the others: the most distinctive ones. */
const maxWords = 40;
/** Words that explain a suggestion. */
const maxReasons = 5;

/** Usual parameters of BM25. */
const [k, b] = [1.2, 0.75];

/** Folds a word like the index, which keeps ligatures. */
export const foldWord = (word: string) => word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Words in their order, folded, without punctuation. */
export function foldedWords(text: string): string[] {
  return (text.match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).map(foldWord);
}

/** Meaningful words of texts, the first ones being the most important. */
export function textWords(texts: { text: string; weight: number }[]): TextWord[] {
  const words = new Map<string, TextWord>();
  for (const { text, weight } of texts) {
    for (const written of text.match(/[\p{L}\p{N}\p{M}]+/gu) ?? []) {
      const word = foldWord(written);
      if (word.length < 3 || !/\p{L}/u.test(word) || stopWords.has(word)) continue;
      // Enough for most plurals of English, French, Spanish and Portuguese.
      const singular = /(?:[^s]s|[ae]ux)$/.test(word) && word.length > 4 ? word.slice(0, -1) : word;
      const known = words.get(singular);
      if (known) known.weight += weight;
      else words.set(singular, { forms: [singular, `${singular}${/[ae]u$/.test(singular) ? "x" : "s"}`], text: written, weight });
    }
  }
  return [...words.values()];
}

/** Rarity of a word found in `count` notes. */
const rarity = (count: number, notes: number) => Math.log(1 + (notes - count + 0.5) / (count + 0.5));

/**
 * Most distinctive words: frequent in the text, and rare in the base. Those that no other note
 * contains are absent from the counts, and left out.
 *
 * @param counts Number of notes that contain each form.
 */
export function distinctiveWords(words: TextWord[], counts: Map<string, number>, notes: number): TextWord[] {
  return words
    .flatMap((word) => {
      const count = word.forms.reduce((sum, form) => sum + (counts.get(form) ?? 0), 0);
      // A word of most notes says nothing, unless there are too few of them to tell.
      if (count === 0 || (notes >= 10 && count > notes / 2)) return [];
      return [{ word, score: saturate(word.weight) * rarity(Math.min(count, notes), notes) }];
    })
    .sort((x, y) => y.score - x.score)
    .slice(0, maxWords)
    .map(({ word }) => word);
}

const saturate = (weight: number) => (weight * (k + 1)) / (weight + k);

export interface RelatedNote {
  path: string;
  score: number;
  /** Words in common, the most significant first, as they are written in the text. */
  words: string[];
}

/** Notes that contain the words, scored with BM25. */
export function relatedNotes(
  words: TextWord[],
  occurrences: WordOccurrence[],
  /** Number of words of each note. */
  lengths: Map<string, number>,
): RelatedNote[] {
  const average = [...lengths.values()].reduce((sum, length) => sum + length, 0) / Math.max(1, lengths.size) || 1;
  const byForm = Map.groupBy(occurrences, ({ word }) => word);
  const found = new Map<string, { score: number; text: string }[]>();
  for (const { forms, text, weight } of words) {
    const weights = new Map<string, number>();
    for (const occurrence of forms.flatMap((form) => byForm.get(form) ?? [])) {
      if (!lengths.has(occurrence.path)) continue;
      weights.set(occurrence.path, (weights.get(occurrence.path) ?? 0) + occurrence.weight);
    }
    const factor = saturate(weight) * rarity(weights.size, lengths.size);
    for (const [path, value] of weights) {
      const length = 1 - b + (b * lengths.get(path)!) / average;
      const score = (factor * value * (k + 1)) / (value + k * length);
      const known = found.get(path);
      if (known) known.push({ score, text });
      else found.set(path, [{ score, text }]);
    }
  }
  return [...found].map(([path, items]) => ({
    path,
    score: items.reduce((sum, { score }) => sum + score, 0),
    words: items.sort((x, y) => y.score - x.score).slice(0, maxReasons).map(({ text }) => text),
  }));
}
