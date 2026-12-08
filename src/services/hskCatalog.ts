import wordsRaw from '../data/hskWords.json';
import charsRaw from '../data/hskChars.json';
import sentencesRaw from '../data/hskSentences.json';
import unitsRaw from '../data/hskUnits.json';
import { HSK_CATEGORIES, type HskCategory } from '../data/hskCategories';
import { HSK_DIALOGUES } from '../data/hskDialogues';
import type { HskChar, HskSentence, HskUnit, HskWord } from '../types/learning';
import { buildWordDialogueIndex, buildWordSentenceIndex } from './quizGenerator';

export const HSK_WORDS = wordsRaw as HskWord[];
export const HSK_CHARS = charsRaw as HskChar[];
export const HSK_SENTENCES = sentencesRaw as HskSentence[];
export const HSK_UNITS = unitsRaw as HskUnit[];
export const CATEGORIES = HSK_CATEGORIES;
export { HSK_DIALOGUES };

export const wordsById = new Map<number, HskWord>(HSK_WORDS.map((w) => [w.id, w]));
export const charsByChar = new Map<string, HskChar>(HSK_CHARS.map((c) => [c.char, c]));
export const sentencesById = new Map<string, HskSentence>(HSK_SENTENCES.map((s) => [s.id, s]));
export const sentencesByWordId = buildWordSentenceIndex(HSK_WORDS, HSK_SENTENCES);
export const dialoguesByWordId = buildWordDialogueIndex(HSK_WORDS, HSK_DIALOGUES);
export const unitsById = new Map<string, HskUnit>(HSK_UNITS.map((u) => [u.id, u]));
export const categoriesById = new Map<string, HskCategory>(CATEGORIES.map((c) => [c.id, c]));

export function getWordsForUnit(unitId: string): HskWord[] {
  const unit = unitsById.get(unitId);
  if (!unit) return [];
  return unit.wordIds.map((id) => wordsById.get(id)).filter((w): w is HskWord => Boolean(w));
}

export function getSentenceForWord(word: HskWord): HskSentence | null {
  if (!word.sentenceId) return null;
  return sentencesById.get(word.sentenceId) || null;
}

export function getWordChars(word: HskWord): HskChar[] {
  return word.chars.map((ch) => charsByChar.get(ch)).filter((c): c is HskChar => Boolean(c));
}

export function getRelatedWordsForChar(charEntry: HskChar): HskWord[] {
  return charEntry.wordIds.map((id) => wordsById.get(id)).filter((w): w is HskWord => Boolean(w));
}
