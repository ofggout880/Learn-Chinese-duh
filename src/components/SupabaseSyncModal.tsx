import { Check, Copy, Download, Upload, X } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import {
  clearSupabaseCredentials,
  getStoredSupabaseCredentials,
  hasPreconfiguredSupabaseEndpoint,
  saveSupabaseCredentials,
} from '../config/supabaseConfig';
import {
  exportProfileBackup,
  parseProfileBackup,
  type SyncStateStatus,
} from '../services/syncService';
import type { ProfilesStore } from '../types/learning';

interface SupabaseSyncModalProps {
  open: boolean;
  syncStatus: SyncStateStatus;
  syncMessage: string | null;
  store: ProfilesStore;
  onClose: () => void;
  onConnectAndSync: () => Promise<void>;
  onImportStore: (nextStore: ProfilesStore) => void;
}

const SQL_SNIPPET = `create extension if not exists pgcrypto;

create table if not exists public.app_sync_secret (
  id integer primary key default 1 check (id = 1),
  secret_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.learner_progress (
  profile_id text primary key check (profile_id in ('matthieu', 'agathe')),
  state_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_sync_secret enable row level security;
alter table public.learner_progress enable row level security;

create or replace function public._verify_or_init_sync_secret(p_secret text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  if p_secret is null or length(trim(p_secret)) < 4 then raise exception 'INVALID_SECRET'; end if;
  select secret_hash into v_hash from public.app_sync_secret where id = 1;
  if v_hash is null then
    insert into public.app_sync_secret (id, secret_hash) values (1, extensions.crypt(p_secret, extensions.gen_salt('bf')));
  elsif v_hash <> extensions.crypt(p_secret, v_hash) then
    raise exception 'INVALID_SECRET';
  end if;
end; $$;

create or replace function public.pull_learner_progress(p_secret text, p_profile_id text)
returns table (state_json jsonb, updated_at timestamptz)
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._verify_or_init_sync_secret(p_secret);
  if p_profile_id not in ('matthieu', 'agathe') then raise exception 'INVALID_PROFILE'; end if;
  return query select lp.state_json, lp.updated_at from public.learner_progress lp where lp.profile_id = p_profile_id;
end; $$;

create or replace function public.push_learner_progress(p_secret text, p_profile_id text, p_state jsonb)
returns timestamptz language plpgsql security definer set search_path = public, extensions as $$
declare v_now timestamptz := now();
begin
  perform public._verify_or_init_sync_secret(p_secret);
  if p_profile_id not in ('matthieu', 'agathe') then raise exception 'INVALID_PROFILE'; end if;
  insert into public.learner_progress (profile_id, state_json, updated_at)
  values (p_profile_id, coalesce(p_state, '{}'::jsonb), v_now)
  on conflict (profile_id) do update set state_json = excluded.state_json, updated_at = excluded.updated_at;
  return v_now;
end; $$;

revoke all on function public._verify_or_init_sync_secret(text) from public;
grant execute on function public.pull_learner_progress(text, text) to anon, authenticated;
grant execute on function public.push_learner_progress(text, text, jsonb) to anon, authenticated;`;

export function SupabaseSyncModal({
  open,
  syncStatus,
  syncMessage,
  store,
  onClose,
  onConnectAndSync,
  onImportStore,
}: SupabaseSyncModalProps) {
  const initial = getStoredSupabaseCredentials();
  const [url, setUrl] = useState(initial.url);
  const [anonKey, setAnonKey] = useState(initial.anonKey);
  const [secret, setSecret] = useState(initial.secret);
  const [copied, setCopied] = useState(false);
  const [localInfo, setLocalInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const preconfigured = hasPreconfiguredSupabaseEndpoint();

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SQL_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setLocalInfo('Copie manuelle requise dans le bloc SQL ci-dessous.');
    }
  };

  const handleSave = async () => {
    if (!url.trim() || !anonKey.trim() || secret.trim().length < 4) {
      setLocalInfo('Renseigne l’URL Supabase, la clé Anon et un mot de passe (4 caractères minimum).');
      return;
    }
    setBusy(true);
    setLocalInfo(null);
    saveSupabaseCredentials({ url, anonKey, secret });
    await onConnectAndSync();
    setBusy(false);
  };

  const handleDisconnect = () => {
    clearSupabaseCredentials();
    setSecret('');
    const refreshed = getStoredSupabaseCredentials();
    setUrl(refreshed.url);
    setAnonKey(refreshed.anonKey);
    setLocalInfo('Synchronisation Cloud déconnectée sur cet appareil (vos progrès locaux restent conservés).');
  };

  const handleDownloadBackup = () => {
    const blob = new Blob([exportProfileBackup(store)], { type: 'application/json' });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = `carnet-hsk-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(dlUrl);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const imported = parseProfileBackup(txt);
      onImportStore(imported);
      setLocalInfo('Sauvegarde importée avec succès pour Matthieu et Agathe.');
    } catch {
      setLocalInfo('Impossible de lire ce fichier JSON de sauvegarde.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Synchronisation Cloud Supabase" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2 className="page-title">Synchronisation Cloud & Sauvegarde</h2>
            <p className="page-desc">
              Vos progrès Matthieu et Agathe fonctionnent hors-ligne en local et se synchronisent entre téléphone et ordinateur via votre projet Supabase gratuit.
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        {(syncMessage || localInfo) && (
          <div className={`alert-banner ${syncStatus === 'error' ? 'is-error' : syncStatus === 'synced' ? 'is-success' : ''}`}>
            {localInfo || syncMessage}
          </div>
        )}

        {preconfigured ? (
          <>
            <div className="divider-band form-stack">
              <span className="section-heading">Connexion Cloud (Matthieu & Agathe)</span>
              <p className="page-desc">
                Le serveur Supabase est préconfiguré. Saisissez simplement votre mot de passe commun (mémorisé sur cet appareil).
              </p>
              <label className="field-label">
                <span>Mot de passe commun (4 caractères minimum)</span>
                <input
                  type="password"
                  className="input-control"
                  placeholder="Mémorisé sur cet appareil"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                />
              </label>
              <div className="toolbar-row">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={handleSave}>
                  {busy ? 'Synchronisation…' : 'Connecter et synchroniser'}
                </button>
                <button type="button" className="btn" onClick={handleDisconnect}>
                  Déconnecter
                </button>
              </div>
            </div>

            <details className="divider-band form-stack">
              <summary className="section-heading" style={{ cursor: 'pointer' }}>
                Paramètres avancés Supabase (URL, clé publique et script SQL)
              </summary>
              <label className="field-label">
                <span>URL du projet Supabase</span>
                <input
                  type="url"
                  className="input-control"
                  placeholder="https://xxxxx.supabase.co"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
              <label className="field-label">
                <span>Clé publique (anon / publishable key)</span>
                <input
                  type="text"
                  className="input-control"
                  placeholder="sb_publishable_..."
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                />
              </label>
              <div className="level-row-head">
                <span className="page-desc">Script SQL (déjà exécuté dans Supabase SQL Editor)</span>
                <button type="button" className="btn btn-sm" onClick={handleCopySql}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'Copié' : 'Copier le SQL'}</span>
                </button>
              </div>
              <pre className="code-block">{SQL_SNIPPET}</pre>
            </details>
          </>
        ) : (
          <>
            <div className="divider-band form-stack">
              <div className="level-row-head">
                <span className="section-heading">1. Script SQL (à exécuter une fois dans Supabase SQL Editor)</span>
                <button type="button" className="btn btn-sm" onClick={handleCopySql}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'Copié' : 'Copier le SQL'}</span>
                </button>
              </div>
              <pre className="code-block">{SQL_SNIPPET}</pre>
            </div>

            <div className="divider-band form-stack">
              <span className="section-heading">2. Connexion de cet appareil</span>
              <label className="field-label">
                <span>URL du projet Supabase</span>
                <input
                  type="url"
                  className="input-control"
                  placeholder="https://xxxxx.supabase.co"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
              <label className="field-label">
                <span>Clé publique Anon (anon key)</span>
                <input
                  type="text"
                  className="input-control"
                  placeholder="eyJhbGciOi..."
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                />
              </label>
              <label className="field-label">
                <span>Mot de passe commun (Matthieu & Agathe)</span>
                <input
                  type="password"
                  className="input-control"
                  placeholder="Mémorisé sur cet appareil"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                />
              </label>
              <div className="toolbar-row">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={handleSave}>
                  {busy ? 'Synchronisation…' : 'Connecter et synchroniser'}
                </button>
                <button type="button" className="btn" onClick={handleDisconnect}>
                  Déconnecter
                </button>
              </div>
            </div>
          </>
        )}

        <div className="divider-band">
          <p className="section-heading">Sauvegarde manuelle JSON (secours)</p>
          <div className="toolbar-row">
            <button type="button" className="btn btn-sm" onClick={handleDownloadBackup}>
              <Download size={14} />
              <span>Exporter JSON</span>
            </button>
            <label className="btn btn-sm">
              <Upload size={14} />
              <span>Importer JSON</span>
              <input type="file" accept="application/json" hidden onChange={handleImportFile} />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
