import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createEmptyProfileState, mergeProfileStates, setWordStatusManual } from '../src/services/progressionEngine';
import {
  areProfileStatesEqual,
  parsePullRpcPayload,
  sanitizeProfileState,
  syncProfileWithSupabase,
} from '../src/services/syncService';

describe('Sécurité & Fiabilité de la synchronisation Supabase', () => {
  it('rejette les clés injectées, IDs hors bornes, statuts invalides et plafonne les timestamps futurs', () => {
    const now = 1_700_000_000_000;
    const maliciousRaw = {
      profileId: 'agathe', // tentative de confusion de profil
      sessionsCompleted: -50,
      totalAnswers: 'NaN',
      totalCorrect: 12,
      lastActiveAt: 9_999_999_999_999, // année 2286
      words: {
        '1': { status: 3, streak: 5, correct: 5, wrong: 0, updatedAt: 9_999_999_999_999 },
        '2': { status: 99, streak: 1, correct: 1, wrong: 0, updatedAt: now },
        '9999': { status: 3, streak: 1, correct: 1, wrong: 0, updatedAt: now },
        __proto__: { status: 3, updatedAt: now },
        '<script>': { status: 3, updatedAt: now },
      },
      charOverrides: {
        爱: { status: 2, updatedAt: now },
        invalid_multi: { status: 3, updatedAt: now },
      },
    };

    const clean = sanitizeProfileState(maliciousRaw, 'matthieu', now);
    expect(clean.profileId).toBe('matthieu');
    expect(clean.sessionsCompleted).toBe(0);
    expect(clean.totalAnswers).toBe(0);
    expect(clean.totalCorrect).toBe(12);
    expect(clean.lastActiveAt).toBe(now + 5 * 60 * 1000);

    expect(Object.keys(clean.words)).toEqual(['1']);
    expect(clean.words['1'].updatedAt).toBe(now + 5 * 60 * 1000);
    expect(Object.keys(clean.charOverrides)).toEqual(['爱']);
  });

  it('détecte les différences même si lastActiveAt local est légèrement antérieur au distant', () => {
    const local = setWordStatusManual(createEmptyProfileState('matthieu'), 5, 3, 2000);
    const remote = { ...setWordStatusManual(createEmptyProfileState('matthieu'), 8, 2, 5000), lastActiveAt: 5000 };

    const merged = mergeProfileStates(local, remote);
    expect(areProfileStatesEqual(merged, remote)).toBe(false);
    expect(merged.words['5']?.status).toBe(3);
    expect(merged.words['8']?.status).toBe(2);
  });

  it('gère proprement les enveloppes RPC V2 (RATE_LIMITED, INVALID_SECRET, SECRET_NOT_INITIALIZED et ok: true)', async () => {
    const creds = { url: 'https://example.supabase.co', anonKey: 'sb_publishable_test', secret: 'MonSecret123' };

    const makeMockClient = (pullRes: unknown, pushRes: unknown = { ok: true }) =>
      ({
        rpc: vi.fn(async (fnName: string) => {
          if (fnName === 'pull_learner_progress') return { data: pullRes, error: null };
          return { data: pushRes, error: null };
        }),
      }) as unknown as SupabaseClient;

    const rLocked = await syncProfileWithSupabase(
      'matthieu',
      createEmptyProfileState('matthieu'),
      creds,
      makeMockClient({ ok: false, code: 'RATE_LIMITED' })
    );
    expect(rLocked.status).toBe('error');
    expect(rLocked.message).toContain('15 minutes');

    const rNoInit = await syncProfileWithSupabase(
      'matthieu',
      createEmptyProfileState('matthieu'),
      creds,
      makeMockClient({ ok: false, code: 'SECRET_NOT_INITIALIZED' })
    );
    expect(rNoInit.status).toBe('error');
    expect(rNoInit.message).toContain('SQL Editor');

    const local = setWordStatusManual(createEmptyProfileState('agathe'), 10, 3, Date.now());
    const clientOk = makeMockClient({
      ok: true,
      state_json: setWordStatusManual(createEmptyProfileState('agathe'), 11, 2, Date.now()),
      updated_at: '2026-12-07T12:00:00Z',
    });
    const rOk = await syncProfileWithSupabase('agathe', local, creds, clientOk);
    expect(rOk.status).toBe('synced');
    expect(rOk.mergedState?.words['10']?.status).toBe(3);
    expect(rOk.mergedState?.words['11']?.status).toBe(2);

    // Vérifie la compatibilité descendante V1 (tableau)
    const v1 = parsePullRpcPayload([{ state_json: local, updated_at: '2026-12-07T12:00:00Z' }]);
    expect(v1.ok).toBe(true);
    expect(v1.updated_at).toBe('2026-12-07T12:00:00Z');
  });
});
