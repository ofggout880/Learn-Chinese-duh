import { render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  HSK_WORDS,
  getWordsForUnit,
  sentencesById,
  sentencesByWordId,
  wordsById,
} from '../src/services/hskCatalog';
import { createEmptyProfileState, setWordStatusManual } from '../src/services/progressionEngine';
import { generateQuizSession, generateToneVariants } from '../src/services/quizGenerator';
import { sanitizeProfileState } from '../src/services/syncService';
import { DashboardView } from '../src/views/DashboardView';

describe('Lot 1 anti-boucle des quiz & compétences', () => {
  it('varie les formats sur Salutations P2 (12 mots) et change le type de la question 1 entre générations', () => {
    const progress = createEmptyProfileState('matthieu');
    const questions = generateQuizSession({
      source: { type: 'unit', unitId: 'hsk1-greetings-2' },
      format: 'mix',
      count: 12,
      allWords: HSK_WORDS,
      sentencesById,
      sentencesByWordId,
      progress,
    });

    expect(questions).toHaveLength(12);
    const wordIds = new Set(questions.map((q) => q.word.id));
    expect(wordIds.size).toBe(12);
    const kinds = new Set(questions.map((q) => q.kind));
    expect(kinds.size).toBeGreaterThanOrEqual(5);

    const firstKinds = new Set<string>();
    for (let run = 0; run < 15; run += 1) {
      const qRun = generateQuizSession({
        source: { type: 'unit', unitId: 'hsk1-greetings-2' },
        format: 'mix',
        count: 12,
        allWords: HSK_WORDS,
        sentencesById,
        sentencesByWordId,
        progress,
      });
      if (qRun[0]) firstKinds.add(qRun[0].kind);
    }
    expect(firstKinds.size).toBeGreaterThanOrEqual(3);
  });

  it('évite les recentKinds récemment posés sur un mot', () => {
    let progress = createEmptyProfileState('matthieu');
    for (const w of getWordsForUnit('hsk1-greetings-2')) {
      progress = {
        ...progress,
        words: {
          ...progress.words,
          [String(w.id)]: {
            status: 1,
            streak: 1,
            correct: 1,
            wrong: 0,
            updatedAt: 1000,
            recentKinds: ['hanzi-to-fr'],
          },
        },
      };
    }

    const questions = generateQuizSession({
      source: { type: 'unit', unitId: 'hsk1-greetings-2' },
      enabledKinds: ['hanzi-to-fr', 'fr-to-hanzi'],
      count: 12,
      allWords: HSK_WORDS,
      sentencesById,
      sentencesByWordId,
      progress,
    });

    expect(questions).toHaveLength(12);
    for (const q of questions) {
      expect(q.kind).toBe('fr-to-hanzi');
    }
  });

  it('ne répète jamais le même mot deux fois de suite ni la même paire (mot, format) sur un palier de 2 mots', () => {
    const progress = createEmptyProfileState('agathe');
    const questions = generateQuizSession({
      source: { type: 'unit', unitId: 'hsk2-greetings-1' },
      format: 'mix',
      count: 10,
      allWords: HSK_WORDS,
      sentencesById,
      sentencesByWordId,
      progress,
    });

    expect(questions).toHaveLength(10);
    const pairs = new Set<string>();
    for (let i = 0; i < questions.length; i += 1) {
      const q = questions[i];
      if (i > 0) {
        expect(q.word.id).not.toBe(questions[i - 1].word.id);
      }
      const pair = `${q.word.id}|${q.kind}`;
      expect(pairs.has(pair)).toBe(false);
      pairs.add(pair);
    }
  });

  it('masque proprement le mot cible dans les phrases à trous et exploite d’autres phrases du corpus', () => {
    const progress = createEmptyProfileState('matthieu');
    let sawAlternativeSentence = false;

    for (let run = 0; run < 10; run += 1) {
      const questions = generateQuizSession({
        source: { type: 'level', level: 1 },
        enabledKinds: ['sentence-cloze'],
        count: 60,
        allWords: HSK_WORDS,
        sentencesById,
        sentencesByWordId,
        progress,
      });

      expect(questions).toHaveLength(60);
      for (const q of questions) {
        expect(q.sentence).toBeDefined();
        expect(q.promptMain.replace('____', q.word.hanzi)).toBe(q.sentence!.hanzi);
        if (q.sentence!.id !== q.word.sentenceId) {
          sawAlternativeSentence = true;
        }
      }
      if (sawAlternativeSentence) break;
    }

    expect(sawAlternativeSentence).toBe(true);
  });

  it('génère des variantes de tons uniques sans l’original et ignore les pinyins à barre oblique', () => {
    const variants = generateToneVariants('qǐngwèn');
    expect(variants).toContain('qíngwèn');
    expect(variants).toContain('qǐngwen');
    expect(variants).not.toContain('qǐngwèn');
    expect(new Set(variants).size).toBe(variants.length);

    expect(generateToneVariants('shéi/shuí')).toEqual([]);
  });

  it('masque le pinyin en indice sur hanzi-to-fr pour les mots Orange/Vert mais l’affiche pour Blanc', () => {
    const targetWord = wordsById.get(147)!; // 你好
    const progressOrange = setWordStatusManual(createEmptyProfileState('matthieu'), 147, 2, 1000);
    const qOrange = generateQuizSession({
      source: { type: 'unit', unitId: 'hsk1-greetings-2' },
      enabledKinds: ['hanzi-to-fr'],
      count: 12,
      allWords: HSK_WORDS,
      sentencesById,
      sentencesByWordId,
      progress: progressOrange,
    }).find((q) => q.word.id === 147);

    expect(qOrange).toBeDefined();
    expect(qOrange!.promptSub).toBeUndefined();
    expect(qOrange!.hintPinyin).toBe(targetWord.pinyin);

    const progressWhite = createEmptyProfileState('matthieu');
    const qWhite = generateQuizSession({
      source: { type: 'unit', unitId: 'hsk1-greetings-2' },
      enabledKinds: ['hanzi-to-fr'],
      count: 12,
      allWords: HSK_WORDS,
      sentencesById,
      sentencesByWordId,
      progress: progressWhite,
    }).find((q) => q.word.id === 147);

    expect(qWhite).toBeDefined();
    expect(qWhite!.promptSub).toBe(targetWord.pinyin);
    expect(qWhite!.hintPinyin).toBeUndefined();
  });

  it('nettoie strictement skills et recentKinds dans sanitizeProfileState', () => {
    const clean = sanitizeProfileState(
      {
        profileId: 'matthieu',
        words: {
          '147': {
            status: 2,
            streak: 2,
            correct: 2,
            wrong: 0,
            updatedAt: 1_700_000_000_000,
            skills: {
              comp: { ok: 1, ko: 0, streak: 1 },
              evil: { ok: 99, ko: 0, streak: 99 },
            },
            recentKinds: ['hanzi-to-fr', 'bogus'],
          },
        },
      },
      'matthieu',
      1_700_000_000_000
    );

    expect(clean.words['147']?.skills).toEqual({ comp: { ok: 1, ko: 0, streak: 1 } });
    expect(clean.words['147']?.recentKinds).toEqual(['hanzi-to-fr']);
  });

  it('affiche le panneau Compétences par niveau HSK avec les 4 axes sur le Dashboard', () => {
    render(
      createElement(DashboardView, {
        profileId: 'matthieu',
        progress: createEmptyProfileState('matthieu'),
        onNavigateTab: vi.fn(),
        onLaunchQuiz: vi.fn(),
        onOpenDetail: vi.fn(),
      })
    );

    expect(screen.getByText('Compétences par niveau HSK')).toBeDefined();
    expect(screen.getAllByText('Compréhension').length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText('Écoute').length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText('Production / Écriture').length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText('Contexte').length).toBeGreaterThanOrEqual(3);
  });

  it('exclut les homophones exacts (ex. 他 vs 她) des options sur audio-to-hanzi, audio-to-fr et sentence-cloze', () => {
    const taWords = HSK_WORDS.filter((w) => w.pinyin.toLowerCase() === 'tā');
    expect(taWords.length).toBeGreaterThanOrEqual(2);
    const taHanziSet = new Set(taWords.map((w) => w.hanzi));
    const taFrSet = new Set(taWords.map((w) => w.fr));

    for (const kind of ['audio-to-hanzi', 'audio-to-fr', 'sentence-cloze'] as const) {
      for (let run = 0; run < 15; run += 1) {
        const questions = generateQuizSession({
          source: { type: 'level', level: 1 },
          enabledKinds: [kind],
          count: 40,
          allWords: HSK_WORDS,
          sentencesById,
          sentencesByWordId,
          progress: createEmptyProfileState('matthieu'),
        });

        for (const q of questions) {
          if (q.word.pinyin.toLowerCase() !== 'tā') continue;
          const wrongOpts = (q.options || []).filter((o) => !o.isCorrect);
          for (const opt of wrongOpts) {
            if (kind === 'audio-to-fr') {
              expect(taFrSet.has(opt.label)).toBe(false);
            } else {
              expect(taHanziSet.has(opt.label)).toBe(false);
            }
          }
        }
      }
    }
  });
});
