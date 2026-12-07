import { describe, expect, it } from 'vitest';
import { HSK_WORDS, sentencesById } from '../src/services/hskCatalog';
import { createEmptyProfileState } from '../src/services/progressionEngine';
import { generateQuizSession } from '../src/services/quizGenerator';

describe('Générateur d’exercices HSK', () => {
  it('génère des QCM d’images sans aucun SVG ou label en doublon', () => {
    const progress = createEmptyProfileState('matthieu');
    const questions = generateQuizSession({
      source: { type: 'level', level: 1 },
      format: 'images',
      count: 20,
      allWords: HSK_WORDS,
      sentencesById,
      progress,
    });

    expect(questions.length).toBeGreaterThan(0);
    for (const q of questions) {
      if (q.options) {
        const labels = new Set(q.options.map((o) => o.label));
        expect(labels.size).toBe(q.options.length);
        const svgs = q.options.map((o) => o.illustration).filter(Boolean);
        expect(new Set(svgs).size).toBe(svgs.length);
        expect(q.options.filter((o) => o.isCorrect)).toHaveLength(1);
      }
    }
  });

  it('génère un mix complet couvrant audio, vocabulaire et phrases', () => {
    const progress = createEmptyProfileState('agathe');
    const questions = generateQuizSession({
      source: { type: 'level', level: 'all' },
      format: 'mix',
      count: 30,
      allWords: HSK_WORDS,
      sentencesById,
      progress,
    });

    expect(questions).toHaveLength(30);
    const kinds = new Set(questions.map((q) => q.kind));
    expect(kinds.size).toBeGreaterThanOrEqual(4);
  });
});
