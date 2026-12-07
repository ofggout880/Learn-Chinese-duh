import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  getStoredSupabaseCredentials,
  isSupabaseConfigured,
  type SupabaseCredentials,
} from '../config/supabaseConfig';
import type { ProfileId, ProfileProgressState, ProfilesStore } from '../types/learning';
import { createEmptyProfileState, mergeProfileStates } from './progressionEngine';

const STORE_KEY = 'learn_chinese_profiles_v1';
const ACTIVE_PROFILE_KEY = 'learn_chinese_active_profile_v1';
const DIRTY_KEY = 'learn_chinese_sync_dirty_v1';

export type SyncStateStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'error';

export function loadLocalProfilesStore(): ProfilesStore {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ProfilesStore>;
      return {
        matthieu: parsed.matthieu
          ? { ...createEmptyProfileState('matthieu'), ...parsed.matthieu, profileId: 'matthieu' }
          : createEmptyProfileState('matthieu'),
        agathe: parsed.agathe
          ? { ...createEmptyProfileState('agathe'), ...parsed.agathe, profileId: 'agathe' }
          : createEmptyProfileState('agathe'),
      };
    }
  } catch {
    // Fallback below
  }
  return {
    matthieu: createEmptyProfileState('matthieu'),
    agathe: createEmptyProfileState('agathe'),
  };
}

export function saveLocalProfilesStore(store: ProfilesStore): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveProfileId(): ProfileId {
  try {
    const raw = window.localStorage.getItem(ACTIVE_PROFILE_KEY);
    if (raw === 'agathe' || raw === 'matthieu') {
      return raw;
    }
  } catch {
    // Ignore
  }
  return 'matthieu';
}

export function saveActiveProfileId(profileId: ProfileId): void {
  try {
    window.localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
  } catch {
    // Ignore
  }
}

export function getDirtyProfiles(): Record<ProfileId, boolean> {
  try {
    const raw = window.localStorage.getItem(DIRTY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<ProfileId, boolean>>;
      return { matthieu: Boolean(parsed.matthieu), agathe: Boolean(parsed.agathe) };
    }
  } catch {
    // Ignore
  }
  return { matthieu: false, agathe: false };
}

export function setProfileDirty(profileId: ProfileId, dirty: boolean): void {
  const curr = getDirtyProfiles();
  curr[profileId] = dirty;
  try {
    window.localStorage.setItem(DIRTY_KEY, JSON.stringify(curr));
  } catch {
    // Ignore
  }
}

function makeClient(creds: SupabaseCredentials): SupabaseClient {
  return createClient(creds.url, creds.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface SyncResult {
  status: SyncStateStatus;
  mergedState?: ProfileProgressState;
  message?: string;
}

export async function syncProfileWithSupabase(
  profileId: ProfileId,
  localState: ProfileProgressState,
  credsOverride?: SupabaseCredentials
): Promise<SyncResult> {
  const creds = credsOverride || getStoredSupabaseCredentials();
  if (!isSupabaseConfigured(creds)) {
    return { status: 'local' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setProfileDirty(profileId, true);
    return { status: 'offline', message: 'Mode hors-ligne : vos progrès sont enregistrés localement.' };
  }

  try {
    const client = makeClient(creds);

    // 1. Pull distant
    const { data: pullRows, error: pullErr } = await client.rpc('pull_learner_progress', {
      p_secret: creds.secret,
      p_profile_id: profileId,
    });

    if (pullErr) {
      const msg = pullErr.message || '';
      if (msg.includes('INVALID_SECRET')) {
        return { status: 'error', message: 'Mot de passe commun incorrect.' };
      }
      return { status: 'error', message: `Erreur Supabase : ${msg}` };
    }

    const row = Array.isArray(pullRows) && pullRows.length > 0 ? pullRows[0] : null;
    const remoteState = row?.state_json && Object.keys(row.state_json).length > 0
      ? ({ ...createEmptyProfileState(profileId), ...row.state_json, profileId } as ProfileProgressState)
      : createEmptyProfileState(profileId);

    const merged = mergeProfileStates(localState, remoteState);

    // 2. Push si le local avait du neuf ou si distant vide
    const localHasNewer =
      merged.lastActiveAt > remoteState.lastActiveAt ||
      Object.keys(merged.words).length > Object.keys(remoteState.words).length ||
      Object.keys(merged.charOverrides).length > Object.keys(remoteState.charOverrides).length ||
      !row;

    if (localHasNewer) {
      const { error: pushErr } = await client.rpc('push_learner_progress', {
        p_secret: creds.secret,
        p_profile_id: profileId,
        p_state: merged,
      });

      if (pushErr) {
        setProfileDirty(profileId, true);
        return {
          status: 'error',
          mergedState: merged,
          message: `Envoi Cloud impossible : ${pushErr.message}`,
        };
      }
    }

    setProfileDirty(profileId, false);
    return { status: 'synced', mergedState: merged };
  } catch (err) {
    setProfileDirty(profileId, true);
    const msg = err instanceof Error ? err.message : 'Erreur réseau';
    return { status: 'offline', message: `Hors-ligne (${msg})` };
  }
}

export function exportProfileBackup(store: ProfilesStore): string {
  return JSON.stringify(
    {
      app: 'learn-chinese-hsk',
      version: 1,
      exportedAt: new Date().toISOString(),
      profiles: store,
    },
    null,
    2
  );
}

export function parseProfileBackup(jsonText: string): ProfilesStore {
  const parsed = JSON.parse(jsonText) as { profiles?: Partial<ProfilesStore> };
  const src = parsed.profiles || (parsed as unknown as Partial<ProfilesStore>);
  if (!src.matthieu && !src.agathe) {
    throw new Error('Fichier de sauvegarde invalide.');
  }
  return {
    matthieu: src.matthieu
      ? { ...createEmptyProfileState('matthieu'), ...src.matthieu, profileId: 'matthieu' }
      : createEmptyProfileState('matthieu'),
    agathe: src.agathe
      ? { ...createEmptyProfileState('agathe'), ...src.agathe, profileId: 'agathe' }
      : createEmptyProfileState('agathe'),
  };
}
