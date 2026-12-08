import { fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { HSK_UNITS, HSK_WORDS, getWordsForUnit, sentencesById } from '../src/services/hskCatalog';
import { createEmptyProfileState } from '../src/services/progressionEngine';
import { generateQuizSession } from '../src/services/quizGenerator';
import { ExercisesView } from '../src/views/ExercisesView';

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

  it('génère uniquement Audio vers Pinyin sur les mots d’un palier précis', () => {
    const progress = createEmptyProfileState('matthieu');
    const unit = HSK_UNITS[0];
    const unitWordIds = new Set(getWordsForUnit(unit.id).map((w) => w.id));

    const questions = generateQuizSession({
      source: { type: 'unit', unitId: unit.id },
      enabledKinds: ['audio-to-pinyin'],
      count: unitWordIds.size,
      allWords: HSK_WORDS,
      sentencesById,
      progress,
    });

    expect(questions).toHaveLength(unitWordIds.size);
    for (const q of questions) {
      expect(q.kind).toBe('audio-to-pinyin');
      expect(unitWordIds.has(q.word.id)).toBe(true);
      expect(q.audioPath).toBeTruthy();
      expect(q.options).toHaveLength(4);
      const optionLabels = new Set(q.options!.map((o) => o.label));
      expect(optionLabels.size).toBe(4);
    }
  });

  it('génère uniquement des phrases à trous sur un palier quand sentence-cloze est sélectionné', () => {
    const progress = createEmptyProfileState('matthieu');
    const unit = HSK_UNITS[0];
    const unitWordIds = new Set(getWordsForUnit(unit.id).map((w) => w.id));

    const questions = generateQuizSession({
      source: { type: 'unit', unitId: unit.id },
      enabledKinds: ['sentence-cloze'],
      count: unitWordIds.size,
      allWords: HSK_WORDS,
      sentencesById,
      progress,
    });

    expect(questions.length).toBeGreaterThan(0);
    for (const q of questions) {
      expect(q.kind).toBe('sentence-cloze');
      expect(unitWordIds.has(q.word.id)).toBe(true);
      expect(q.promptMain).toContain('____');
    }
  });

  it('filtre un niveau HSK par sélection multiple de thèmes', () => {
    const progress = createEmptyProfileState('agathe');
    const questions = generateQuizSession({
      source: { type: 'level', level: 1, categoryIds: ['greetings', 'food'] },
      count: 20,
      allWords: HSK_WORDS,
      sentencesById,
      progress,
    });

    expect(questions).toHaveLength(20);
    for (const q of questions) {
      expect(q.word.level).toBe(1);
      expect(['greetings', 'food']).toContain(q.word.categoryId);
    }
  });

  it('ouvre le configurateur pré-rempli sur le palier demandé et lance uniquement les exercices cochés', () => {
    const unit = HSK_UNITS[0];
    const unitWordIds = new Set(getWordsForUnit(unit.id).map((w) => w.id));
    const onAnswerWord = vi.fn((_wordId: number, _isCorrect: boolean) => ({
      prevStatus: 0 as const,
      nextStatus: 1 as const,
    }));

    render(
      createElement(ExercisesView, {
        progress: createEmptyProfileState('matthieu'),
        pendingRequest: { source: { type: 'unit', unitId: unit.id }, format: 'mix' },
        onConsumePendingRequest: vi.fn(),
        onAnswerWord,
        onCompleteSession: vi.fn(),
        onOpenNotes: vi.fn(),
        onSaveNote: vi.fn(),
      })
    );

    // Le palier 1 est pré-sélectionné dans le configurateur
    expect(screen.getByText(/Palier sélectionné/i)).toBeDefined();
    expect(screen.getByText(new RegExp(unit.title))).toBeDefined();

    // L'utilisateur choisit "Audio uniquement", puis décoche Audio vers Symbole et Audio vers Français -> reste Audio vers Pinyin
    fireEvent.click(screen.getByRole('button', { name: /Audio uniquement/i }));
    fireEvent.click(screen.getByRole('button', { name: /Audio vers Symbole/i }));
    fireEvent.click(screen.getByRole('button', { name: /Audio vers Français/i }));

    fireEvent.click(screen.getByRole('button', { name: /Démarrer le quiz/i }));

    expect(screen.getByText(/Écoute la piste MP3 et choisis le bon pinyin/i)).toBeDefined();
    const firstOption = document.querySelector('.quiz-option-btn') as HTMLButtonElement;
    expect(firstOption).not.toBeNull();
    fireEvent.click(firstOption);
    expect(onAnswerWord).toHaveBeenCalledTimes(1);
    expect(unitWordIds.has(onAnswerWord.mock.calls[0][0])).toBe(true);
  });
});
