import { Check, Copy, Download, Upload, X } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import schemaSql from '../../supabase/schema.sql?raw';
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

const SQL_SNIPPET = schemaSql;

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
    if (!url.trim() || !anonKey.trim() || secret.trim().length < 8) {
      setLocalInfo('Renseigne l’URL Supabase, la clé publique et votre mot de passe commun (8 caractères minimum).');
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
                <span>Mot de passe commun (8 caractères minimum)</span>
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
