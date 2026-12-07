import { describe, expect, it } from 'vitest';
import {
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
});
