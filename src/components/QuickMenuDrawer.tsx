import {
  AlertTriangle,
  BookMarked,
  Cloud,
  CloudOff,
  Compass,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sun,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { audioPlayer } from '../services/audioPlayer';
import { HSK_WORDS, categoriesById } from '../services/hskCatalog';
import { getWordStatus } from '../services/progressionEngine';
import type { SyncStateStatus } from '../services/syncService';
import type { ProfileId, ProfileProgressState, StudyNoteCard } from '../types/learning';
import type { DetailTarget } from './WordDetailModal';

export function stripPinyinTones(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '');
}

interface QuickMenuDrawerProps {
  open: boolean;
  onClose: () => void;
  activeProfile: ProfileId;
  onProfileChange: (profile: ProfileId) => void;
  theme: 'light' | 'dark';
  onThemeChange: (theme: 'light' | 'dark') => void;
  progress: ProfileProgressState;
  notes: StudyNoteCard[];
  errorCount: number;
  syncStatus: SyncStateStatus;
  onOpenNotes: (noteId?: string | null) => void;
  onCreateQuickNote: () => void;
  onLaunchErrorsQuiz: () => void;
  onOpenDetail: (target: DetailTarget) => void;
  onTriggerSync: () => void;
  onOpenSyncModal: () => void;
}

export function QuickMenuDrawer({
  open,
  onClose,
  activeProfile,
  onProfileChange,
  theme,
  onThemeChange,
  progress,
  notes,
  errorCount,
  syncStatus,
  onOpenNotes,
  onCreateQuickNote,
  onLaunchErrorsQuiz,
  onOpenDetail,
  onTriggerSync,
  onOpenSyncModal,
}: QuickMenuDrawerProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const searchResults = useMemo(() => {
    const raw = query.trim();
    if (!raw) return [];
    const normalized = stripPinyinTones(raw);
    const lower = raw.toLowerCase();

    return HSK_WORDS.filter((w) => {
      if (w.hanzi.includes(raw)) return true;
      if (w.fr.toLowerCase().includes(lower)) return true;
      if (stripPinyinTones(w.pinyin).includes(normalized)) return true;
      return w.frAlt.some((alt) => alt.toLowerCase().includes(lower));
    }).slice(0, 8);
  }, [query]);

  const syncSummary =
    syncStatus === 'synced'
      ? 'Cloud synchronisé'
      : syncStatus === 'syncing'
        ? 'Synchronisation en cours…'
        : syncStatus === 'offline'
          ? 'Mode hors-ligne'
          : syncStatus === 'error'
            ? 'Erreur de synchronisation'
            : 'Stockage local';

  if (!open) return null;

  return (
    <>
      <div className="quick-menu-backdrop" aria-hidden="true" onClick={onClose} />

      <aside className="quick-menu-drawer" aria-label="Menu rapide et outils">
        <div className="quick-menu-inner">
          <div className="quick-menu-head">
            <h2 className="section-heading" style={{ margin: 0 }}>
              Menu rapide
            </h2>
            <button type="button" className="btn btn-sm" aria-label="Fermer le menu" onClick={onClose}>
              <X size={16} />
            </button>
          </div>

          <section aria-label="Dictionnaire éclair HSK">
            <label className="field-label">
              <span>Dictionnaire éclair (1 000 mots)</span>
              <div className="quick-search-wrap">
                <Search size={15} className="quick-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  className="input-control quick-search-input"
                  placeholder="Chercher hanzi, pinyin (nihao) ou français…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </label>

            {query.trim().length > 0 && (
              <div className="quick-dict-results">
                {searchResults.length === 0 ? (
                  <p className="page-desc">Aucun mot HSK trouvé pour « {query} ».</p>
                ) : (
                  searchResults.map((w) => {
                    const st = getWordStatus(progress, w.id);
                    return (
                      <div key={w.id} className="quick-dict-row">
                        <button
                          type="button"
                          className="quick-dict-main"
                          onClick={() => {
                            onOpenDetail({ kind: 'word', word: w });
                            onClose();
                          }}
                        >
                          <span className="word-chip-hanzi">{w.hanzi}</span>
                          <span className="quick-dict-meta">
                            <span>{w.pinyin}</span>
                            <span className="page-desc">{w.fr}</span>
                          </span>
                          <span className={`status-badge status-${st}`}>HSK {w.level}</span>
                        </button>
                        <button
                          type="button"
                          className="icon-audio-btn"
                          aria-label={`Écouter ${w.hanzi}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            audioPlayer.play(w.audio, w.hanzi);
                          }}
                        >
                          <Volume2 size={14} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </section>

          <section className="divider-band form-stack" aria-label="Mes petites fiches de notes">
            <div className="level-row-head" style={{ marginBottom: 0 }}>
              <span className="level-name">Mes petites fiches</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onCreateQuickNote();
                }}
              >
                <Plus size={14} />
                <span>Nouvelle fiche</span>
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                onOpenNotes();
              }}
            >
              <BookMarked size={16} />
              <span>Ouvrir mes fiches ({notes.length})</span>
            </button>

            {notes.length > 0 && (
              <div className="quick-notes-list">
                {notes.slice(0, 3).map((n) => {
                  const cat = categoriesById.get(n.categoryId);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      className="note-list-item"
                      onClick={() => {
                        onClose();
                        onOpenNotes(n.id);
                      }}
                    >
                      <span>{n.title || 'Sans titre'}</span>
                      <span className="page-desc">{cat ? cat.short : 'Général'}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="divider-band form-stack" aria-label="Révision rapide">
            <span className="level-name">Révision ciblée</span>
            <button
              type="button"
              className="btn"
              disabled={errorCount === 0}
              onClick={() => {
                onClose();
                onLaunchErrorsQuiz();
              }}
            >
              <AlertTriangle size={16} />
              <span>Erreurs passées ({errorCount})</span>
            </button>
          </section>

          <section className="divider-band form-stack" aria-label="Profil et apparence">
            <span className="level-name">Profil & Apparence</span>
            <div className="seg-group quick-seg-2" role="group" aria-label="Choisir le profil">
              <button
                type="button"
                className={`seg-btn ${activeProfile === 'matthieu' ? 'is-active' : ''}`}
                onClick={() => onProfileChange('matthieu')}
              >
                <User size={14} />
                <span> Matthieu</span>
              </button>
              <button
                type="button"
                className={`seg-btn ${activeProfile === 'agathe' ? 'is-active' : ''}`}
                onClick={() => onProfileChange('agathe')}
              >
                <Compass size={14} />
                <span> Agathe</span>
              </button>
            </div>

            <div className="seg-group quick-seg-2" role="group" aria-label="Choisir le thème">
              <button
                type="button"
                className={`seg-btn ${theme === 'light' ? 'is-active' : ''}`}
                onClick={() => onThemeChange('light')}
              >
                <Sun size={14} />
                <span> Mode Papier</span>
              </button>
              <button
                type="button"
                className={`seg-btn ${theme === 'dark' ? 'is-active' : ''}`}
                onClick={() => onThemeChange('dark')}
              >
                <Moon size={14} />
                <span> Mode Nuit</span>
              </button>
            </div>
          </section>

          <section className="divider-band form-stack quick-sync-footer" aria-label="Synchronisation Cloud">
            <div className="level-row-head" style={{ marginBottom: 0 }}>
              <span className="quick-sync-status">
                <span className={`menu-sync-dot is-${syncStatus}`} aria-hidden="true" />
                {syncStatus === 'offline' || syncStatus === 'local' ? (
                  <CloudOff size={15} aria-hidden="true" />
                ) : (
                  <Cloud size={15} aria-hidden="true" />
                )}
                <span>{syncSummary}</span>
              </span>
            </div>

            <div className="quick-sync-actions">
              <button type="button" className="btn btn-sm" onClick={onTriggerSync}>
                <RefreshCw size={14} />
                <span>Synchroniser</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onOpenSyncModal();
                }}
              >
                <Settings2 size={14} />
                <span>Configurer & JSON</span>
              </button>
            </div>
          </section>
        </div>
      </aside>
    </>
  );
}
