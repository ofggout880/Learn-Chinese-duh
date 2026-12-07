import { BookOpen, Cloud, CloudOff, Compass, Grid3X3, LayoutDashboard, RefreshCw, Target, User } from 'lucide-react';
import type { SyncStateStatus } from '../services/syncService';
import type { AppTab, ProfileId } from '../types/learning';

interface AppHeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  activeProfile: ProfileId;
  onProfileChange: (profile: ProfileId) => void;
  syncStatus: SyncStateStatus;
  onOpenSyncModal: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'parcours', label: 'Parcours & Fiches', icon: BookOpen },
  { id: 'exercices', label: 'Exercices', icon: Target },
  { id: 'map', label: 'Map HSK', icon: Grid3X3 },
];

export function AppHeader({
  activeTab,
  onTabChange,
  activeProfile,
  onProfileChange,
  syncStatus,
  onOpenSyncModal,
}: AppHeaderProps) {
  const syncLabel =
    syncStatus === 'synced'
      ? 'Cloud actif'
      : syncStatus === 'syncing'
        ? 'Synchro...'
        : syncStatus === 'offline'
          ? 'Hors-ligne'
          : syncStatus === 'error'
            ? 'Erreur sync'
            : 'Local';

  const syncClass =
    syncStatus === 'synced'
      ? 'sync-btn is-synced'
      : syncStatus === 'error'
        ? 'sync-btn is-error'
        : 'sync-btn';

  return (
    <>
      <header className="app-header">
        <div className="header-inner">
          <div className="brand-block">
            <span className="brand-seal" aria-hidden="true">汉</span>
            <div>
              <p className="brand-title">Carnet HSK</p>
              <p className="brand-subtitle">Chinois HSK 1 à 3 (1 000 mots)</p>
            </div>
          </div>

          <nav className="main-nav" aria-label="Navigation principale">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-tab ${activeTab === item.id ? 'is-active' : ''}`}
                  onClick={() => onTabChange(item.id)}
                  aria-current={activeTab === item.id ? 'page' : undefined}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="header-controls">
            <div className="profile-switch" role="group" aria-label="Espace apprenant">
              <button
                type="button"
                className={`profile-btn ${activeProfile === 'matthieu' ? 'is-active-matthieu' : ''}`}
                onClick={() => onProfileChange('matthieu')}
                aria-pressed={activeProfile === 'matthieu'}
              >
                <User size={14} aria-hidden="true" />
                <span>Matthieu</span>
              </button>
              <button
                type="button"
                className={`profile-btn ${activeProfile === 'agathe' ? 'is-active-agathe' : ''}`}
                onClick={() => onProfileChange('agathe')}
                aria-pressed={activeProfile === 'agathe'}
              >
                <Compass size={14} aria-hidden="true" />
                <span>Agathe</span>
              </button>
            </div>

            <button
              type="button"
              className={syncClass}
              onClick={onOpenSyncModal}
              title="Configurer ou vérifier la synchronisation Supabase"
            >
              {syncStatus === 'syncing' ? (
                <RefreshCw size={15} aria-hidden="true" />
              ) : syncStatus === 'offline' || syncStatus === 'local' ? (
                <CloudOff size={15} aria-hidden="true" />
              ) : (
                <Cloud size={15} aria-hidden="true" />
              )}
              <span>{syncLabel}</span>
            </button>
          </div>
        </div>
      </header>

      <nav className="mobile-bottom-nav" aria-label="Navigation mobile">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-nav-btn ${activeTab === item.id ? 'is-active' : ''}`}
              onClick={() => onTabChange(item.id)}
              aria-current={activeTab === item.id ? 'page' : undefined}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
