import type { HskLevel, HskSentence, HskWord, ProfileProgressState } from '../types/learning';
import { getActiveErrorWordIds, getWordStatus } from './progressionEngine';

export type QuizSource =
  | { type: 'unit'; unitId: string }
  | { type: 'series'; level: HskLevel; categoryId: string }
  | { type: 'category'; categoryId: string; level: HskLevel | 'all' }
  | { type: 'level'; level: HskLevel | 'all'; categoryIds?: string[] }
  | { type: 'errors' }
  | { type: 'review' };

export type QuizFormatFilter = 'mix' | 'images' | 'audio' | 'vocab' | 'sentences';

export type QuestionKind =
  | 'image-to-hanzi'
  | 'hanzi-to-image'
  | 'audio-to-hanzi'
  | 'audio-to-pinyin'
  | 'audio-to-fr'
  | 'hanzi-to-fr'
  | 'fr-to-hanzi'
  | 'hanzi-to-pinyin'
  | 'sentence-cloze'
  | 'sentence-order';

export type SelectableExerciseId =
  | 'audio-to-pinyin'
  | 'audio-to-hanzi'
  | 'audio-to-fr'
  | 'sentence-cloze'
  | 'sentence-order'
  | 'hanzi-to-pinyin'
  | 'hanzi-to-fr'
  | 'fr-to-hanzi'
  | 'images';

export interface SelectableExerciseMeta {
  id: SelectableExerciseId;
  label: string;
  desc: string;
  kinds: QuestionKind[];
}

export const EXERCISE_TYPE_CATALOG: SelectableExerciseMeta[] = [
  {
    id: 'audio-to-pinyin',
    label: 'Audio vers Pinyin',
    desc: 'Écouter le MP3 et retrouver le pinyin',
    kinds: ['audio-to-pinyin'],
  },
  {
    id: 'audio-to-hanzi',
    label: 'Audio vers Symbole',
    desc: 'Écouter le MP3 et retrouver le caractère',
    kinds: ['audio-to-hanzi'],
  },
  {
    id: 'audio-to-fr',
    label: 'Audio vers Français',
    desc: 'Écouter le MP3 et retrouver le sens',
    kinds: ['audio-to-fr'],
  },
  {
    id: 'sentence-cloze',
    label: 'Phrases à trous',
    desc: 'Compléter la phrase avec le mot manquant',
    kinds: ['sentence-cloze'],
  },
  {
    id: 'sentence-order',
    label: 'Ordre de la phrase',
    desc: 'Remettre les mots de la phrase dans l’ordre',
    kinds: ['sentence-order'],
  },
  {
    id: 'hanzi-to-pinyin',
    label: 'Symbole vers Pinyin',
    desc: 'Lire le caractère et trouver le pinyin',
    kinds: ['hanzi-to-pinyin'],
  },
  {
    id: 'hanzi-to-fr',
    label: 'Symbole vers Français',
    desc: 'Lire le caractère et trouver la traduction',
    kinds: ['hanzi-to-fr'],
  },
  {
    id: 'fr-to-hanzi',
    label: 'Français vers Symbole',
    desc: 'Trouver l’écriture chinoise depuis le français',
    kinds: ['fr-to-hanzi'],
  },
  {
    id: 'images',
    label: 'Images & Symboles',
    desc: 'Associer l’illustration et le mot chinois',
    kinds: ['image-to-hanzi', 'hanzi-to-image'],
  },
];

export const ALL_SELECTABLE_EXERCISES: SelectableExerciseId[] = EXERCISE_TYPE_CATALOG.map((item) => item.id);

export function expandSelectableExercises(ids: SelectableExerciseId[]): QuestionKind[] {
  const catalogById = new Map(EXERCISE_TYPE_CATALOG.map((item) => [item.id, item]));
  const result: QuestionKind[] = [];
  for (const id of ids) {
    const entry = catalogById.get(id);
    if (!entry) continue;
    for (const k of entry.kinds) {
      if (!result.includes(k)) result.push(k);
    }
  }
  return result;
}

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
  if (cleanTokens.length < 2 || cleanTokens.length > 14) return null;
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
  if (source.type === 'series') {
    return allWords.filter((w) => w.level === source.level && w.categoryId === source.categoryId);
  }
  if (source.type === 'category') {
    return allWords.filter(
      (w) => w.categoryId === source.categoryId && (source.level === 'all' || w.level === source.level)
    );
  }
  if (source.type === 'level') {
    const byLevel = source.level === 'all' ? allWords : allWords.filter((w) => w.level === source.level);
    if (source.categoryIds && source.categoryIds.length > 0) {
      const catSet = new Set(source.categoryIds);
      return byLevel.filter((w) => catSet.has(w.categoryId));
    }
    return byLevel;
  }
  if (source.type === 'errors') {
    const errIds = new Set(getActiveErrorWordIds(progress));
    return allWords.filter((w) => errIds.has(w.id));
  }
  // review: words in Orange (2) or Green (3) or Red (1)
  const active = allWords.filter((w) => getWordStatus(progress, w.id) >= 1);
  return active.length > 0 ? active : allWords.filter((w) => w.level === 1);
}

function isKindApplicableToWord(
  kind: QuestionKind,
  word: HskWord,
  sent: HskSentence | undefined
): boolean {
  if (kind === 'image-to-hanzi' || kind === 'hanzi-to-image') {
    return Boolean(word.illustration);
  }
  if (kind === 'sentence-cloze') {
    return Boolean(sent && sent.hanzi.includes(word.hanzi));
  }
  if (kind === 'sentence-order') {
    return Boolean(sent && sent.tokens.filter((t) => t.word.trim().length > 0).length >= 2);
  }
  return true;
}

function buildQuestionByKind(
  kind: QuestionKind,
  uid: string,
  word: HskWord,
  sent: HskSentence | undefined,
  pool: HskWord[],
  allWords: HskWord[]
): QuizQuestion | null {
  if (kind === 'sentence-cloze' && sent) {
    return buildClozeQuestion(uid, word, sent, pool, allWords);
  }
  if (kind === 'sentence-order' && sent) {
    return buildSentenceOrderQuestion(uid, word, sent);
  }
  if (kind === 'image-to-hanzi' && word.illustration) {
    const distractors = pickDistractors(word, pool, allWords, 3, {
      requireIllustration: true,
      uniqueSvg: true,
    });
    if (distractors.length < 3) return null;
    return {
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
  if (kind === 'hanzi-to-image' && word.illustration) {
    const distractors = pickDistractors(word, pool, allWords, 3, {
      requireIllustration: true,
      uniqueSvg: true,
    });
    if (distractors.length < 3) return null;
    return {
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
  if (kind === 'audio-to-hanzi') {
    const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'hanzi' });
    return {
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
  }
  if (kind === 'audio-to-pinyin') {
    const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'pinyin' });
    return {
      uid,
      kind,
      word,
      promptTitle: 'Écoute la piste MP3 et choisis le bon pinyin',
      promptMain: 'Écoute audio',
      audioPath: word.audio,
      options: shuffle([
        { id: String(word.id), label: word.pinyin, sublabel: `${word.hanzi} (${word.fr})`, isCorrect: true },
        ...distractors.map((d) => ({
          id: String(d.id),
          label: d.pinyin,
          sublabel: `${d.hanzi} (${d.fr})`,
          isCorrect: false,
        })),
      ]),
    };
  }
  if (kind === 'audio-to-fr') {
    const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'fr' });
    return {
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
  }
  if (kind === 'hanzi-to-pinyin') {
    const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'pinyin' });
    return {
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
  }
  if (kind === 'fr-to-hanzi') {
    const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'hanzi' });
    return {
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
  if (kind === 'hanzi-to-fr') {
    const distractors = pickDistractors(word, pool, allWords, 3, { distinctField: 'fr' });
    return {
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
  return null;
}

export function generateQuizSession(params: {
  source: QuizSource;
  format?: QuizFormatFilter;
  enabledKinds?: QuestionKind[];
  count: number;
  allWords: HskWord[];
  sentencesById: Map<string, HskSentence>;
  progress: ProfileProgressState;
}): QuizQuestion[] {
  const { source, format = 'mix', enabledKinds, count, allWords, sentencesById, progress } = params;
  let pool = selectSourceWords(source, allWords, progress);
  if (pool.length === 0) return [];

  const hasCustomKinds = Boolean(enabledKinds && enabledKinds.length > 0);
  const customOnlyImages =
    hasCustomKinds &&
    enabledKinds!.every((k) => k === 'image-to-hanzi' || k === 'hanzi-to-image');

  if (format === 'images' || customOnlyImages) {
    const imgPool = pool.filter((w) => Boolean(w.illustration));
    if (imgPool.length > 0) pool = imgPool;
    else if (customOnlyImages) return [];
  }

  // Filter pool to words that can produce at least one requested custom kind
  if (hasCustomKinds) {
    const compatiblePool = pool.filter((w) => {
      const sent = w.sentenceId ? sentencesById.get(w.sentenceId) : undefined;
      return enabledKinds!.some((k) => isKindApplicableToWord(k, w, sent));
    });
    if (compatiblePool.length === 0) return [];
    pool = compatiblePool;
  }

  const sortByPriority = (list: HskWord[]) =>
    shuffle(list).sort((a, b) => {
      const sa = getWordStatus(progress, a.id);
      const sb = getWordStatus(progress, b.id);
      const weightA = sa === 1 || sa === 2 ? 0 : sa === 0 ? 1 : 2;
      const weightB = sb === 1 || sb === 2 ? 0 : sb === 0 ? 1 : 2;
      return weightA - weightB;
    });

  let sortedPool: HskWord[];
  if (source.type === 'series') {
    // Répartition round-robin équilibrée entre tous les paliers P1..Pn de la série
    const byUnit = new Map<string, HskWord[]>();
    for (const w of pool) {
      const bucket = byUnit.get(w.unitId) || [];
      bucket.push(w);
      byUnit.set(w.unitId, bucket);
    }
    const buckets = Array.from(byUnit.keys())
      .sort()
      .map((uidKey) => sortByPriority(byUnit.get(uidKey)!));
    sortedPool = [];
    let idxInBucket = 0;
    while (sortedPool.length < pool.length) {
      let pushed = false;
      for (const b of buckets) {
        if (idxInBucket < b.length) {
          sortedPool.push(b[idxInBucket]);
          pushed = true;
        }
      }
      if (!pushed) break;
      idxInBucket += 1;
    }
  } else {
    // Prioritize words that are not yet Green (3), or recent errors, while keeping variety
    sortedPool = sortByPriority(pool);
  }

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

    let allowedKinds: QuestionKind[] = [];
    if (hasCustomKinds) {
      allowedKinds = enabledKinds!.filter((k) => isKindApplicableToWord(k, word, sent));
    } else if (format === 'images') {
      if (word.illustration) allowedKinds.push('image-to-hanzi', 'hanzi-to-image');
      else allowedKinds.push('hanzi-to-fr', 'fr-to-hanzi');
    } else if (format === 'audio') {
      allowedKinds.push('audio-to-hanzi', 'audio-to-pinyin', 'audio-to-fr');
    } else if (format === 'vocab') {
      allowedKinds.push('hanzi-to-fr', 'fr-to-hanzi', 'hanzi-to-pinyin');
    } else if (format === 'sentences') {
      if (sent) {
        if (sent.hanzi.includes(word.hanzi)) allowedKinds.push('sentence-cloze');
        if (sent.tokens.filter((t) => t.word.trim().length > 0).length >= 2) {
          allowedKinds.push('sentence-order');
        }
      }
      if (allowedKinds.length === 0) allowedKinds.push('hanzi-to-fr');
    } else {
      // Mix intelligent
      if (word.illustration) allowedKinds.push('image-to-hanzi', 'hanzi-to-image');
      allowedKinds.push(
        'audio-to-hanzi',
        'audio-to-pinyin',
        'audio-to-fr',
        'hanzi-to-fr',
        'fr-to-hanzi',
        'hanzi-to-pinyin'
      );
      if (sent) {
        if (sent.hanzi.includes(word.hanzi)) allowedKinds.push('sentence-cloze');
        if (sent.tokens.length >= 2 && sent.tokens.length <= 12) allowedKinds.push('sentence-order');
      }
    }

    let q: QuizQuestion | null = null;
    if (allowedKinds.length > 0) {
      const startOffset = i % allowedKinds.length;
      for (let attempt = 0; attempt < allowedKinds.length && !q; attempt += 1) {
        const candidateKind = allowedKinds[(startOffset + attempt) % allowedKinds.length];
        q = buildQuestionByKind(candidateKind, uid, word, sent, pool, allWords);
      }
    }

    if (!q && !hasCustomKinds) {
      // Safe universal fallback: hanzi-to-fr (only when not strictly pinned to custom kinds)
      q = buildQuestionByKind('hanzi-to-fr', uid, word, sent, pool, allWords);
    }

    if (q) {
      questions.push(q);
    }
  }

  return questions;
}
