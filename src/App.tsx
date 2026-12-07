import { useCallback, useEffect, useRef, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { SupabaseSyncModal } from './components/SupabaseSyncModal';
import { WordDetailModal, type DetailTarget } from './components/WordDetailModal';
import { wordsById } from './services/hskCatalog';
import {
  getCharStatus,
  getWordStatus,
  incrementCompletedSessions,
  markWordDiscovered,
  recordExerciseAnswer,
  setCharStatusManual,
  setWordStatusManual,
  setWordsStatusBatch,
} from './services/progressionEngine';
import type { QuizFormatFilter, QuizSource } from './services/quizGenerator';
import {
  loadActiveProfileId,
  loadLocalProfilesStore,
  saveActiveProfileId,
  saveLocalProfilesStore,
  setProfileDirty,
  syncProfileWithSupabase,
  type SyncStateStatus,
} from './services/syncService';
import type {
  AppTab,
  HskChar,
  MasteryStatus,
  ProfileId,
  ProfileProgressState,
  ProfilesStore,
} from './types/learning';
import { DashboardView } from './views/DashboardView';
import { ExercisesView } from './views/ExercisesView';
import { MapView } from './views/MapView';
import { ParcoursView } from './views/ParcoursView';

function parseTabFromHash(): AppTab {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (hash === 'parcours' || hash === 'exercices' || hash === 'map' || hash === 'dashboard') {
    return hash;
  }
  return 'dashboard';
}

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(() => parseTabFromHash());
  const [activeProfile, setActiveProfile] = useState<ProfileId>(() => loadActiveProfileId());
  const [store, setStore] = useState<ProfilesStore>(() => loadLocalProfilesStore());
  const [syncStatus, setSyncStatus] = useState<SyncStateStatus>('local');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<DetailTarget | null>(null);
  const [pendingQuiz, setPendingQuiz] = useState<{ source: QuizSource; format: QuizFormatFilter } | null>(null);

  const syncTimerRef = useRef<number | null>(null);
  const currentProgress = store[activeProfile];

  useEffect(() => {
    const onHash = () => setActiveTab(parseTabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const handleTabChange = (tab: AppTab) => {
    setActiveTab(tab);
    window.location.hash = `#/${tab}`;
  };

  const runCloudSync = useCallback(
    async (profile: ProfileId, stateSnapshot: ProfileProgressState) => {
      setSyncStatus('syncing');
      const res = await syncProfileWithSupabase(profile, stateSnapshot);
      setSyncStatus(res.status);
      setSyncMessage(res.message || null);
      if (res.mergedState) {
        setStore((prev) => {
          const next = { ...prev, [profile]: res.mergedState! };
          saveLocalProfilesStore(next);
          return next;
        });
      }
    },
    []
  );

  // Sync au chargement et au changement de profil
  useEffect(() => {
    void runCloudSync(activeProfile, store[activeProfile]);
  }, [activeProfile]);

  // Sync quand la connexion internet revient
  useEffect(() => {
    const onOnline = () => {
      void runCloudSync(activeProfile, store[activeProfile]);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [activeProfile, store, runCloudSync]);

  const updateCurrentProfile = useCallback(
    (updater: (prev: ProfileProgressState) => ProfileProgressState) => {
      setStore((prevStore) => {
        const prevProfileState = prevStore[activeProfile];
        const nextProfileState = updater(prevProfileState);
        if (nextProfileState === prevProfileState) return prevStore;

        const nextStore: ProfilesStore = {
          ...prevStore,
          [activeProfile]: nextProfileState,
        };
        saveLocalProfilesStore(nextStore);
        setProfileDirty(activeProfile, true);

        if (syncTimerRef.current) {
          window.clearTimeout(syncTimerRef.current);
        }
        syncTimerRef.current = window.setTimeout(() => {
          void runCloudSync(activeProfile, nextProfileState);
        }, 800);

        return nextStore;
      });
    },
    [activeProfile, runCloudSync]
  );

  const handleProfileChange = (nextProfile: ProfileId) => {
    setActiveProfile(nextProfile);
    saveActiveProfileId(nextProfile);
    setDetailTarget(null);
  };

  const handleLaunchQuiz = (source: QuizSource, format: QuizFormatFilter = 'mix') => {
    setPendingQuiz({ source, format });
    handleTabChange('exercices');
  };

  const detailStatus: MasteryStatus = detailTarget
    ? detailTarget.kind === 'word'
      ? getWordStatus(currentProgress, detailTarget.word.id)
      : getCharStatus(currentProgress, detailTarget.charEntry, wordsById)
    : 0;

  return (
    <div className="app-shell">
      <AppHeader
        activeTab={activeTab}
        onTabChange={handleTabChange}
        activeProfile={activeProfile}
        onProfileChange={handleProfileChange}
        syncStatus={syncStatus}
        onOpenSyncModal={() => setSyncModalOpen(true)}
      />

      <main className="app-main">
        {activeTab === 'dashboard' && (
          <DashboardView
            profileId={activeProfile}
            progress={currentProgress}
            onNavigateTab={handleTabChange}
            onLaunchQuiz={handleLaunchQuiz}
            onOpenDetail={setDetailTarget}
          />
        )}

        {activeTab === 'parcours' && (
          <ParcoursView
            progress={currentProgress}
            onDiscoverWord={(wordId) =>
              updateCurrentProfile((prev) => markWordDiscovered(prev, wordId))
            }
            onSetWordStatus={(wordId, status) =>
              updateCurrentProfile((prev) => setWordStatusManual(prev, wordId, status))
            }
            onLaunchQuiz={handleLaunchQuiz}
            onOpenDetail={setDetailTarget}
          />
        )}

        {activeTab === 'exercices' && (
          <ExercisesView
            progress={currentProgress}
            pendingRequest={pendingQuiz}
            onConsumePendingRequest={() => setPendingQuiz(null)}
            onAnswerWord={(wordId, isCorrect) => {
              let shift = { prevStatus: 0 as MasteryStatus, nextStatus: 0 as MasteryStatus };
              updateCurrentProfile((prev) => {
                const res = recordExerciseAnswer(prev, wordId, isCorrect);
                shift = { prevStatus: res.prevStatus, nextStatus: res.nextStatus };
                return res.nextState;
              });
              return shift;
            }}
            onCompleteSession={() =>
              updateCurrentProfile((prev) => incrementCompletedSessions(prev))
            }
          />
        )}

        {activeTab === 'map' && (
          <MapView
            progress={currentProgress}
            onOpenDetail={setDetailTarget}
            onSetWordStatus={(wordId, status) =>
              updateCurrentProfile((prev) => setWordStatusManual(prev, wordId, status))
            }
            onSetWordsStatusBatch={(wordIds, status) =>
              updateCurrentProfile((prev) => setWordsStatusBatch(prev, wordIds, status))
            }
            onSetCharStatus={(charEntry: HskChar, status) =>
              updateCurrentProfile((prev) => setCharStatusManual(prev, charEntry, status, wordsById))
            }
            onRestoreProfileSnapshot={(snapshot) => updateCurrentProfile(() => snapshot)}
          />
        )}
      </main>

      <WordDetailModal
        target={detailTarget}
        status={detailStatus}
        onClose={() => setDetailTarget(null)}
        onSetWordStatus={(wordId, status) =>
          updateCurrentProfile((prev) => setWordStatusManual(prev, wordId, status))
        }
        onSetCharStatus={(charEntry, status) =>
          updateCurrentProfile((prev) => setCharStatusManual(prev, charEntry, status, wordsById))
        }
        onSelectTarget={setDetailTarget}
      />

      <SupabaseSyncModal
        open={syncModalOpen}
        syncStatus={syncStatus}
        syncMessage={syncMessage}
        store={store}
        onClose={() => setSyncModalOpen(false)}
        onConnectAndSync={async () => {
          await runCloudSync('matthieu', store.matthieu);
          await runCloudSync('agathe', store.agathe);
        }}
        onImportStore={(nextStore) => {
          setStore(nextStore);
          saveLocalProfilesStore(nextStore);
          void runCloudSync(activeProfile, nextStore[activeProfile]);
        }}
      />
    </div>
  );
}

export default App;
