import { describe, expect, it } from 'vitest';
import { HSK_WORDS } from '../src/services/hskCatalog';
import {
  computeSkillCoverage,
  createEmptyProfileState,
  getActiveErrorWordIds,
  getWordStatus,
  markWordDiscovered,
  mergeProfileStates,
  recordExerciseAnswer,
  setWordStatusManual,
} from '../src/services/progressionEngine';

describe('Moteur de progression & isolation Matthieu / Agathe', () => {
  it('fait évoluer les statuts Blanc -> Rouge -> Orange -> Vert puis redescend doucement sur erreur', () => {
    let state = createEmptyProfileState('matthieu');
    expect(getWordStatus(state, 1)).toBe(0);

    // Découverte
    state = markWordDiscovered(state, 1, 100);
    expect(getWordStatus(state, 1)).toBe(1);

    // 1 bonne réponse (reste Rouge, streak 1)
    let res = recordExerciseAnswer(state, 1, true, 200);
    state = res.nextState;
    expect(res.nextStatus).toBe(1);

    // 2e bonne réponse -> Orange (streak 2)
    res = recordExerciseAnswer(state, 1, true, 300);
    state = res.nextState;
    expect(res.nextStatus).toBe(2);

    // 3e puis 4e bonne réponse -> Vert (streak 4)
    state = recordExerciseAnswer(state, 1, true, 400).nextState;
    res = recordExerciseAnswer(state, 1, true, 500);
    state = res.nextState;
    expect(res.nextStatus).toBe(3);

    // Erreur sur un mot Vert -> redescend en Orange et alimente Erreurs passées
    res = recordExerciseAnswer(state, 1, false, 600);
    state = res.nextState;
    expect(res.nextStatus).toBe(2);
    expect(getActiveErrorWordIds(state)).toContain(1);

    // 2 bonnes réponses consécutives résolvent l'erreur passée
    state = recordExerciseAnswer(state, 1, true, 700).nextState;
    state = recordExerciseAnswer(state, 1, true, 800).nextState;
    expect(getActiveErrorWordIds(state)).not.toContain(1);
  });

  it('permet le marquage manuel sur la Map et fusionne les états offline/cloud par timestamp', () => {
    const local = setWordStatusManual(createEmptyProfileState('agathe'), 12, 3, 2000);
    const remote = setWordStatusManual(
      setWordStatusManual(createEmptyProfileState('agathe'), 12, 1, 1000),
      45,
      2,
      3000
    );

    const merged = mergeProfileStates(local, remote);
    // Pour mot 12, local (2000) > remote (1000) -> garde Vert (3)
    expect(getWordStatus(merged, 12)).toBe(3);
    // Pour mot 45, remote (3000) présent -> garde Orange (2)
    expect(getWordStatus(merged, 45)).toBe(2);
  });

  it('exige au moins 2 compétences distinctes pour passer Vert quand kind est fourni et met à jour les stats par axe', () => {
    let state = createEmptyProfileState('matthieu');

    state = recordExerciseAnswer(state, 1, true, 100, 'audio-to-fr').nextState;
    state = recordExerciseAnswer(state, 1, true, 200, 'audio-to-fr').nextState;
    state = recordExerciseAnswer(state, 1, true, 300, 'audio-to-fr').nextState;
    const fourth = recordExerciseAnswer(state, 1, true, 400, 'audio-to-fr');
    state = fourth.nextState;

    expect(fourth.nextStatus).toBe(2);
    expect(state.words['1']?.skills?.listen).toEqual({ ok: 4, ko: 0, streak: 4 });
    expect(state.words['1']?.recentKinds).toEqual(['audio-to-fr', 'audio-to-fr', 'audio-to-fr']);

    const fifth = recordExerciseAnswer(state, 1, true, 500, 'hanzi-to-fr');
    state = fifth.nextState;
    expect(fifth.nextStatus).toBe(3);
    expect(state.words['1']?.recentKinds).toHaveLength(3);

    const fail = recordExerciseAnswer(state, 1, false, 600, 'hanzi-to-fr');
    state = fail.nextState;
    expect(state.words['1']?.skills?.comp).toEqual({ ok: 1, ko: 1, streak: 0 });
  });

  it('calcule correctement la couverture par compétence avec computeSkillCoverage', () => {
    const sampleWords = HSK_WORDS.slice(0, 10);
    let state = createEmptyProfileState('agathe');

    state = recordExerciseAnswer(state, sampleWords[0].id, true, 100, 'hanzi-to-fr').nextState;
    state = recordExerciseAnswer(state, sampleWords[0].id, true, 200, 'hanzi-to-fr').nextState;
    state = recordExerciseAnswer(state, sampleWords[1].id, true, 300, 'hanzi-to-fr').nextState;
    state = recordExerciseAnswer(state, sampleWords[1].id, true, 400, 'hanzi-to-fr').nextState;
    state = recordExerciseAnswer(state, sampleWords[2].id, true, 500, 'hanzi-to-fr').nextState;

    const cov = computeSkillCoverage(sampleWords, state);
    expect(cov.comp).toEqual({
      pct: 25,
      validated: 2,
      started: 3,
      total: 10,
    });
  });
});
