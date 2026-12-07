import type { HskLevel, HskSentence, HskWord, ProfileProgressState } from '../types/learning';
import { getActiveErrorWordIds, getWordStatus } from './progressionEngine';

export type QuizSource =
  | { type: 'unit'; unitId: string }
  | { type: 'category'; categoryId: string; level: HskLevel | 'all' }
  | { type: 'level'; level: HskLevel | 'all' }
  | { type: 'errors' }
  | { type: 'review' };

export type QuizFormatFilter = 'mix' | 'images' | 'audio' | 'vocab' | 'sentences';

export type QuestionKind =
  | 'image-to-hanzi'
  | 'hanzi-to-image'
  | 'audio-to-hanzi'
  | 'audio-to-fr'
  | 'hanzi-to-fr'
  | 'fr-to-hanzi'
  | 'hanzi-to-pinyin'
  | 'sentence-cloze'
  | 'sentence-order';

export interface QuizOption {
  id: string;
  label: string;
  sublabel?: string;
  illustration?: string;
  isCorrect: boolean;
}

export interface QuizQuestion {
  uid: string;
  kind: QuestionKind;
  word: HskWord;
  promptTitle: string;
  promptMain: string;
  promptSub?: string;
  audioPath?: string;
  illustrationPath?: string;
  options?: QuizOption[];
  // For sentence-order
  sentence?: HskSentence;
  orderedTokens?: string[];
  shuffledTokens?: string[];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickDistractors(
  target: HskWord,
  pool: HskWord[],
  allWords: HskWord[],
  count: number,
  options: { requireIllustration?: boolean; uniqueSvg?: boolean; distinctField?: 'fr' | 'hanzi' | 'pinyin' }
): HskWord[] {
  const candidates = shuffle([...pool.filter((w) => w.id !== target.id), ...allWords.filter((w) => w.id !== target.id)]);
  const chosen: HskWord[] = [];
  const usedIds = new Set<number>([target.id]);
  const usedHanzi = new Set<string>([target.hanzi]);
  const usedFr = new Set<string>([target.fr.toLowerCase()]);
  const usedPy = new Set<string>([target.pinyin.toLowerCase()]);
  const usedSvg = new Set<string>(target.illustration ? [target.illustration] : []);

  for (const cand of candidates) {
    if (chosen.length >= count) break;
    if (usedIds.has(cand.id) || usedHanzi.has(cand.hanzi)) continue;
    if (options.requireIllustration && !cand.illustration) continue;
    if (options.uniqueSvg && cand.illustration && usedSvg.has(cand.illustration)) continue;
    if (options.distinctField === 'fr' && usedFr.has(cand.fr.toLowerCase())) continue;
    if (options.distinctField === 'pinyin' && usedPy.has(cand.pinyin.toLowerCase())) continue;
    if (usedFr.has(cand.fr.toLowerCase())) continue;

    usedIds.add(cand.id);
    usedHanzi.add(cand.hanzi);
    usedFr.add(cand.fr.toLowerCase());
    usedPy.add(cand.pinyin.toLowerCase());
    if (cand.illustration) usedSvg.add(cand.illustration);
    chosen.push(cand);
  }

  return chosen;
}

function buildClozeQuestion(
  uid: string,
  word: HskWord,
  sentence: HskSentence,
  pool: HskWord[],
  allWords: HskWord[]
): QuizQuestion | null {
  if (!sentence.hanzi.includes(word.hanzi)) return null;
  const masked = sentence.hanzi.replace(word.hanzi, '____');
  const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'fr' });
  if (distractors.length < 3) return null;

  const options = shuffle([
    { id: String(word.id), label: word.hanzi, sublabel: word.pinyin, isCorrect: true },
    ...distractors.map((d) => ({ id: String(d.id), label: d.hanzi, sublabel: d.pinyin, isCorrect: false })),
  ]);

  return {
    uid,
    kind: 'sentence-cloze',
    word,
    promptTitle: 'Compléter la phrase avec le bon mot',
    promptMain: masked,
    promptSub: sentence.fr,
    audioPath: sentence.audio,
    sentence,
    options,
  };
}

function buildSentenceOrderQuestion(
  uid: string,
  word: HskWord,
  sentence: HskSentence
): QuizQuestion | null {
  const cleanTokens = sentence.tokens.map((t) => t.word).filter((t) => t.trim().length > 0);
  if (cleanTokens.length < 3 || cleanTokens.length > 7) return null;
  let shuffled = shuffle(cleanTokens);
  if (shuffled.join('') === cleanTokens.join('') && cleanTokens.length >= 2) {
    shuffled = [cleanTokens[cleanTokens.length - 1], ...cleanTokens.slice(0, -1)];
  }
  return {
    uid,
    kind: 'sentence-order',
    word,
    promptTitle: 'Remettre les mots dans l’ordre',
    promptMain: sentence.fr,
    promptSub: sentence.pinyin,
    audioPath: sentence.audio,
    sentence,
    orderedTokens: cleanTokens,
    shuffledTokens: shuffled,
  };
}

export function selectSourceWords(
  source: QuizSource,
  allWords: HskWord[],
  progress: ProfileProgressState
): HskWord[] {
  if (source.type === 'unit') {
    return allWords.filter((w) => w.unitId === source.unitId);
  }
  if (source.type === 'category') {
    return allWords.filter(
      (w) => w.categoryId === source.categoryId && (source.level === 'all' || w.level === source.level)
    );
  }
  if (source.type === 'level') {
    return source.level === 'all' ? allWords : allWords.filter((w) => w.level === source.level);
  }
  if (source.type === 'errors') {
    const errIds = new Set(getActiveErrorWordIds(progress));
    return allWords.filter((w) => errIds.has(w.id));
  }
  // review: words in Orange (2) or Green (3) or Red (1)
  const active = allWords.filter((w) => getWordStatus(progress, w.id) >= 1);
  return active.length > 0 ? active : allWords.filter((w) => w.level === 1);
}

export function generateQuizSession(params: {
  source: QuizSource;
  format: QuizFormatFilter;
  count: number;
  allWords: HskWord[];
  sentencesById: Map<string, HskSentence>;
  progress: ProfileProgressState;
}): QuizQuestion[] {
  const { source, format, count, allWords, sentencesById, progress } = params;
  let pool = selectSourceWords(source, allWords, progress);
  if (pool.length === 0) return [];

  if (format === 'images') {
    const imgPool = pool.filter((w) => Boolean(w.illustration));
    if (imgPool.length > 0) pool = imgPool;
  }

  // Prioritize words that are not yet Green (3), or recent errors, while keeping variety
  const sortedPool = shuffle(pool).sort((a, b) => {
    const sa = getWordStatus(progress, a.id);
    const sb = getWordStatus(progress, b.id);
    const weightA = sa === 1 || sa === 2 ? 0 : sa === 0 ? 1 : 2;
    const weightB = sb === 1 || sb === 2 ? 0 : sb === 0 ? 1 : 2;
    return weightA - weightB;
  });

  const chosenWords: HskWord[] = [];
  for (let i = 0; i < count; i += 1) {
    if (i < sortedPool.length) {
      chosenWords.push(sortedPool[i]);
    } else if (pool.length > 0 && sortedPool.length < count) {
      // Only repeat if source pool is smaller than requested count
      chosenWords.push(pool[i % pool.length]);
    }
  }

  const questions: QuizQuestion[] = [];

  for (let i = 0; i < chosenWords.length; i += 1) {
    const word = chosenWords[i];
    const uid = `q-${i}-${word.id}-${Math.random().toString(36).slice(2, 7)}`;
    const sent = word.sentenceId ? sentencesById.get(word.sentenceId) : undefined;

    const allowedKinds: QuestionKind[] = [];
    if (format === 'images') {
      if (word.illustration) allowedKinds.push('image-to-hanzi', 'hanzi-to-image');
      else allowedKinds.push('hanzi-to-fr', 'fr-to-hanzi');
    } else if (format === 'audio') {
      allowedKinds.push('audio-to-hanzi', 'audio-to-fr');
    } else if (format === 'vocab') {
      allowedKinds.push('hanzi-to-fr', 'fr-to-hanzi', 'hanzi-to-pinyin');
    } else if (format === 'sentences') {
      if (sent) {
        if (sent.hanzi.includes(word.hanzi)) allowedKinds.push('sentence-cloze');
        if (sent.tokens.length >= 3 && sent.tokens.length <= 7) allowedKinds.push('sentence-order');
      }
      if (allowedKinds.length === 0) allowedKinds.push('hanzi-to-fr');
    } else {
      // Mix intelligent
      if (word.illustration) allowedKinds.push('image-to-hanzi', 'hanzi-to-image');
      allowedKinds.push('audio-to-hanzi', 'audio-to-fr', 'hanzi-to-fr', 'fr-to-hanzi', 'hanzi-to-pinyin');
      if (sent) {
        if (sent.hanzi.includes(word.hanzi)) allowedKinds.push('sentence-cloze');
        if (sent.tokens.length >= 3 && sent.tokens.length <= 7) allowedKinds.push('sentence-order');
      }
    }

    const kind = allowedKinds[i % allowedKinds.length];
    let q: QuizQuestion | null = null;

    if (kind === 'sentence-cloze' && sent) {
      q = buildClozeQuestion(uid, word, sent, pool, allWords);
    } else if (kind === 'sentence-order' && sent) {
      q = buildSentenceOrderQuestion(uid, word, sent);
    } else if (kind === 'image-to-hanzi' && word.illustration) {
      const distractors = pickDistractors(word, pool, allWords, 3, {
        requireIllustration: true,
        uniqueSvg: true,
      });
      if (distractors.length === 3) {
        q = {
          uid,
          kind,
          word,
          promptTitle: 'Quel mot chinois correspond à cette image ?',
          promptMain: word.fr,
          illustrationPath: word.illustration,
          options: shuffle([
            { id: String(word.id), label: word.hanzi, sublabel: word.pinyin, isCorrect: true },
            ...distractors.map((d) => ({
              id: String(d.id),
              label: d.hanzi,
              sublabel: d.pinyin,
              isCorrect: false,
            })),
          ]),
        };
      }
    } else if (kind === 'hanzi-to-image' && word.illustration) {
      const distractors = pickDistractors(word, pool, allWords, 3, {
        requireIllustration: true,
        uniqueSvg: true,
      });
      if (distractors.length === 3) {
        q = {
          uid,
          kind,
          word,
          promptTitle: 'Choisis l’illustration qui correspond à ce mot',
          promptMain: word.hanzi,
          promptSub: word.pinyin,
          audioPath: word.audio,
          options: shuffle([
            {
              id: String(word.id),
              label: word.fr,
              illustration: word.illustration,
              isCorrect: true,
            },
            ...distractors.map((d) => ({
              id: String(d.id),
              label: d.fr,
              illustration: d.illustration || undefined,
              isCorrect: false,
            })),
          ]),
        };
      }
    } else if (kind === 'audio-to-hanzi') {
      const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'hanzi' });
      q = {
        uid,
        kind,
        word,
        promptTitle: 'Écoute la piste MP3 et choisis le bon caractère',
        promptMain: 'Écoute audio',
        audioPath: word.audio,
        options: shuffle([
          { id: String(word.id), label: word.hanzi, sublabel: word.pinyin, isCorrect: true },
          ...distractors.map((d) => ({
            id: String(d.id),
            label: d.hanzi,
            sublabel: d.pinyin,
            isCorrect: false,
          })),
        ]),
      };
    } else if (kind === 'audio-to-fr') {
      const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'fr' });
      q = {
        uid,
        kind,
        word,
        promptTitle: 'Écoute la piste MP3 et trouve la traduction en français',
        promptMain: 'Écoute audio',
        audioPath: word.audio,
        options: shuffle([
          { id: String(word.id), label: word.fr, isCorrect: true },
          ...distractors.map((d) => ({ id: String(d.id), label: d.fr, isCorrect: false })),
        ]),
      };
    } else if (kind === 'hanzi-to-pinyin') {
      const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'pinyin' });
      q = {
        uid,
        kind,
        word,
        promptTitle: 'Quel est le pinyin exact de ce mot ?',
        promptMain: word.hanzi,
        promptSub: word.fr,
        audioPath: word.audio,
        options: shuffle([
          { id: String(word.id), label: word.pinyin, isCorrect: true },
          ...distractors.map((d) => ({ id: String(d.id), label: d.pinyin, isCorrect: false })),
        ]),
      };
    } else if (kind === 'fr-to-hanzi') {
      const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'hanzi' });
      q = {
        uid,
        kind,
        word,
        promptTitle: 'Comment écrit-on ce mot en chinois ?',
        promptMain: word.fr,
        options: shuffle([
          { id: String(word.id), label: word.hanzi, sublabel: word.pinyin, isCorrect: true },
          ...distractors.map((d) => ({
            id: String(d.id),
            label: d.hanzi,
            sublabel: d.pinyin,
            isCorrect: false,
          })),
        ]),
      };
    }

    if (!q) {
      // Safe universal fallback: hanzi-to-fr
      const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'fr' });
      q = {
        uid,
        kind: 'hanzi-to-fr',
        word,
        promptTitle: 'Que signifie ce mot chinois ?',
        promptMain: word.hanzi,
        promptSub: word.pinyin,
        audioPath: word.audio,
        options: shuffle([
          { id: String(word.id), label: word.fr, isCorrect: true },
          ...distractors.map((d) => ({ id: String(d.id), label: d.fr, isCorrect: false })),
        ]),
      };
    }

    questions.push(q);
  }

  return questions;
}
