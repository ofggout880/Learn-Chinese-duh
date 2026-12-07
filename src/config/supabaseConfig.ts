/**
 * Configuration Supabase pour la synchronisation multi-appareils.
 *
 * Option 1 (Interface) : Laissez ces constantes vides et configurez URL + Clé Anon + Mot de passe
 * directement depuis le bouton « Sync Cloud » dans l'application.
 *
 * Option 2 (En dur dans le code après création du projet Supabase) :
 * Renseignez HARDCODED_SUPABASE_URL et HARDCODED_SUPABASE_ANON_KEY ci-dessous, puis re-pushez sur main.
 * C'est sans danger sur un dépôt GitHub public car vos tables Supabase sont verrouillées par RLS
 * et seules les fonctions RPC vérifiant votre mot de passe commun peuvent lire/écrire vos progrès.
 */
export const HARDCODED_SUPABASE_URL = 'https://jbcjomhajlafhmgkykyh.supabase.co';
export const HARDCODED_SUPABASE_ANON_KEY = 'sb_publishable_suU2UmrvJPWKy4_xPAT8Ww_vkP3R0m1';

export interface SupabaseCredentials {
  url: string;
  anonKey: string;
  secret: string;
}

const STORAGE_KEY = 'learn_chinese_supabase_creds_v1';

export function getStoredSupabaseCredentials(): SupabaseCredentials {
  let stored: Partial<SupabaseCredentials> = {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      stored = JSON.parse(raw) as Partial<SupabaseCredentials>;
    }
  } catch {
    stored = {};
  }

  const envUrl = (import.meta.env?.VITE_SUPABASE_URL as string | undefined) || '';
  const envKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) || '';

  return {
    url: (HARDCODED_SUPABASE_URL || envUrl || stored.url || '').trim(),
    anonKey: (HARDCODED_SUPABASE_ANON_KEY || envKey || stored.anonKey || '').trim(),
    secret: (stored.secret || '').trim(),
  };
}

export function saveSupabaseCredentials(creds: SupabaseCredentials): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        url: creds.url.trim(),
        anonKey: creds.anonKey.trim(),
        secret: creds.secret.trim(),
      })
    );
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function clearSupabaseCredentials(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function isSupabaseConfigured(creds: SupabaseCredentials): boolean {
  return Boolean(creds.url && creds.anonKey && creds.secret);
}

export function hasPreconfiguredSupabaseEndpoint(): boolean {
  const envUrl = (import.meta.env?.VITE_SUPABASE_URL as string | undefined) || '';
  const envKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) || '';
  return Boolean((HARDCODED_SUPABASE_URL || envUrl) && (HARDCODED_SUPABASE_ANON_KEY || envKey));
}
