import { ArrowLeft, BookMarked, CheckCircle2, ChevronLeft, ChevronRight, Play, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ExampleSentenceBlock } from '../components/ExampleSentenceBlock';
import type { DetailTarget } from '../components/WordDetailModal';
import { audioPlayer } from '../services/audioPlayer';
import {
  CATEGORIES,
  HSK_UNITS,
  categoriesById,
  getSentenceForWord,
  getWordChars,
  getWordsForUnit,
} from '../services/hskCatalog';
import { countWordStatuses, getActiveStudyNotes, getWordStatus } from '../services/progressionEngine';
import type { QuizFormatFilter, QuizSource } from '../services/quizGenerator';
import type { HskLevel, HskUnit, MasteryStatus, ProfileProgressState } from '../types/learning';

interface ParcoursViewProps {
  progress: ProfileProgressState;
  onDiscoverWord: (wordId: number) => void;
  onSetWordStatus: (wordId: number, status: MasteryStatus) => void;
  onLaunchQuiz: (source: QuizSource, format?: QuizFormatFilter) => void;
  onOpenDetail: (target: DetailTarget) => void;
  onOpenNotes: (noteId?: string | null) => void;
  onSaveNote: (input: {
    id: string;
    title: string;
    content: string;
    categoryId: string;
    level: HskLevel | 'all';
    pinned?: boolean;
  }) => void;
}

export function ParcoursView({
  progress,
  onDiscoverWord,
  onSetWordStatus,
  onLaunchQuiz,
  onOpenDetail,
  onOpenNotes,
  onSaveNote,
}: ParcoursViewProps) {
  const [selectedLevel, setSelectedLevel] = useState<HskLevel>(1);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeUnit, setActiveUnit] = useState<HskUnit | null>(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [playingPath, setPlayingPath] = useState<string | null>(null);

  useEffect(() => {
    return audioPlayer.subscribe(setPlayingPath);
  }, []);

  const units = useMemo(() => {
    return HSK_UNITS.filter(
      (u) => u.level === selectedLevel && (selectedCategory === 'all' || u.categoryId === selectedCategory)
    );
  }, [selectedLevel, selectedCategory]);

  const unitWords = useMemo(() => {
    return activeUnit ? getWordsForUnit(activeUnit.id) : [];
  }, [activeUnit]);

  const currentWord = unitWords[cardIndex] || null;

  useEffect(() => {
    if (activeUnit && currentWord) {
      onDiscoverWord(currentWord.id);
    }
  }, [activeUnit, currentWord?.id]);

  const base = (import.meta.env?.BASE_URL as string | undefined) || './';
  const normBase = base.endsWith('/') ? base : `${base}/`;
  const activeNotes = useMemo(() => getActiveStudyNotes(progress), [progress]);

  if (activeUnit && currentWord) {
    const status = getWordStatus(progress, currentWord.id);
    const sentence = getSentenceForWord(currentWord);
    const chars = getWordChars(currentWord);
    const cat = categoriesById.get(currentWord.categoryId);

    const handleAddWordToNote = () => {
      const existing = activeNotes.find((n) => n.categoryId === currentWord.categoryId);
      const line = `- **${currentWord.hanzi}** (${currentWord.pinyin}) : ${currentWord.fr}`;
      if (existing) {
        if (!existing.content.includes(`**${currentWord.hanzi}**`)) {
          onSaveNote({
            id: existing.id,
            title: existing.title,
            content: existing.content.trimEnd() ? `${existing.content.trimEnd()}\n${line}` : line,
            categoryId: existing.categoryId,
            level: existing.level,
            pinned: existing.pinned,
          });
        }
        onOpenNotes(existing.id);
        return;
      }

      const id = `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      onSaveNote({
        id,
        title: `Fiche ${cat?.short || 'Vocabulaire'}`,
        content: `# ${cat?.label || 'Vocabulaire'}\n${line}`,
        categoryId: currentWord.categoryId,
        level: currentWord.level,
        pinned: false,
      });
      onOpenNotes(id);
    };

    return (
      <div className="flashcard-stage">
        <div className="toolbar-row">
          <button type="button" className="btn btn-sm" onClick={() => setActiveUnit(null)}>
            <ArrowLeft size={15} />
            <span>Retour aux paliers</span>
          </button>
          <span className="page-desc">
            HSK {activeUnit.level} / {activeUnit.title} ({cardIndex + 1} sur {unitWords.length})
          </span>
          <button type="button" className="btn btn-sm" onClick={() => onOpenNotes()}>
            <BookMarked size={14} />
            <span>Fiches ({activeNotes.length})</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onLaunchQuiz({ type: 'unit', unitId: activeUnit.id }, 'mix')}
          >
            <Play size={14} />
            <span>Tester ce palier</span>
          </button>
        </div>

        <article className="surface-panel">
          <div className="flashcard-body">
            <div>
              <h1 className="hanzi-hero">{currentWord.hanzi}</h1>
              <p className="pinyin-lead">{currentWord.pinyin}</p>
              <p className="fr-lead">{currentWord.fr}</p>
              {currentWord.frAlt.length > 0 && (
                <p className="page-desc">Autres sens : {currentWord.frAlt.join(', ')}</p>
              )}
              <div className="toolbar-row" style={{ marginTop: 8, marginBottom: 0 }}>
                <span className={`status-badge status-${status}`}>
                  {status === 0
                    ? 'Blanc (Non appris)'
                    : status === 1
                      ? 'Rouge (Découvert)'
                      : status === 2
                        ? 'Orange (En cours)'
                        : 'Vert (Connu 100 %)'}
                </span>
                {cat && <span className="status-badge">{cat.label}</span>}
              </div>

              <div className="toolbar-row section-gap">
                <button
                  type="button"
                  className={`icon-audio-btn ${playingPath === currentWord.audio ? 'is-playing' : ''}`}
                  onClick={() => audioPlayer.play(currentWord.audio, currentWord.hanzi)}
                >
                  <Volume2 size={16} />
                  <span>Écouter (MP3)</span>
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${status === 3 ? 'status-3' : ''}`}
                  onClick={() => onSetWordStatus(currentWord.id, status === 3 ? 2 : 3)}
                >
                  <CheckCircle2 size={15} />
                  <span>{status === 3 ? 'Connu à 100 %' : 'Marquer déjà connu'}</span>
                </button>
                <button type="button" className="btn btn-sm" onClick={handleAddWordToNote}>
                  <BookMarked size={15} />
                  <span>Ajouter à une fiche</span>
                </button>
              </div>
            </div>

            {currentWord.illustration && (
              <div className="illus-frame">
                <img src={`${normBase}${currentWord.illustration}`} alt={currentWord.fr} />
              </div>
            )}
          </div>

          {chars.length > 0 && (
            <div className="divider-band">
              <p className="section-heading">Caractères du mot</p>
              <div className="char-breakdown-grid">
                {chars.map((c) => (
                  <div key={c.char} className="char-pill-btn">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onOpenDetail({ kind: 'char', charEntry: c })}
                    >
                      <span className="word-chip-hanzi">{c.char}</span>
                    </button>
                    <div>
                      <div>{c.pinyin}</div>
                      <div className="page-desc">{c.fr}</div>
                    </div>
                    <button
                      type="button"
                      className={`icon-audio-btn ${playingPath === c.audio ? 'is-playing' : ''}`}
                      onClick={() => audioPlayer.play(c.audio, c.char)}
                      aria-label={`Écouter ${c.char}`}
                    >
                      <Volume2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {sentence && (
            <div className="divider-band">
              <ExampleSentenceBlock
                sentence={sentence}
                targetWord={currentWord}
                playingPath={playingPath}
              />
            </div>
          )}

          <div className="divider-band level-row-head">
            <button
              type="button"
              className="btn"
              disabled={cardIndex === 0}
              onClick={() => setCardIndex((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft size={16} />
              <span>Précédent</span>
            </button>

            {cardIndex < unitWords.length - 1 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCardIndex((i) => Math.min(unitWords.length - 1, i + 1))}
              >
                <span>Mot suivant</span>
                <ChevronRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onLaunchQuiz({ type: 'unit', unitId: activeUnit.id }, 'mix')}
              >
                <Play size={16} />
                <span>Tester le palier</span>
              </button>
            )}
          </div>
        </article>

        <section className="surface-panel section-gap" aria-label="Tous les mots de ce palier">
          <h2 className="section-heading">Aperçu du palier</h2>
          <div className="word-chip-list">
            {unitWords.map((w, idx) => (
              <button
                key={w.id}
                type="button"
                className={`word-chip status-${getWordStatus(progress, w.id)}`}
                onClick={() => setCardIndex(idx)}
              >
                <span className="word-chip-hanzi">{w.hanzi}</span>
                <span>{w.fr}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">Parcours & Fiches thématiques</h1>
          <p className="page-desc">
            Découvre les mots HSK 1, 2 et 3 palier par palier avec leur image, piste MP3, décomposition et phrase d’exemple avant de passer aux exercices.
          </p>
        </div>
        <button type="button" className="btn" onClick={() => onOpenNotes()}>
          <BookMarked size={16} />
          <span>Ouvrir mes fiches ({activeNotes.length})</span>
        </button>
      </div>

      <div className="toolbar-row">
        <div className="seg-group" role="group" aria-label="Niveau HSK">
          {([1, 2, 3] as HskLevel[]).map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={`seg-btn ${selectedLevel === lvl ? 'is-active' : ''}`}
              onClick={() => setSelectedLevel(lvl)}
            >
              HSK {lvl} ({lvl === 1 ? '300' : lvl === 2 ? '+200' : '+500'} mots)
            </button>
          ))}
        </div>

        <select
          className="select-control"
          aria-label="Filtrer par thème"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
        >
          <option value="all">Tous les thèmes</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      <div className="units-grid">
        {units.map((unit) => {
          const words = getWordsForUnit(unit.id);
          const counts = countWordStatuses(words, progress);
          const ratio = words.length ? counts[3] / words.length : 0;
          const cat = categoriesById.get(unit.categoryId);

          return (
            <article key={unit.id} className="unit-card">
              <div>
                <div className="level-row-head">
                  <span className="status-badge">HSK {unit.level}</span>
                  <span className="unit-meta tabular-num">
                    {counts[3]} / {words.length} connus
                  </span>
                </div>
                <h2 className="unit-title" style={{ marginTop: 8 }}>
                  {unit.title}
                </h2>
                {cat && <p className="unit-meta">{cat.desc}</p>}
              </div>

              <div>
                <div className="meter-track" style={{ marginBottom: 12 }}>
                  <div className="meter-fill" style={{ transform: `scaleX(${ratio})` }} />
                </div>
                <div className="toolbar-row" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setActiveUnit(unit);
                      setCardIndex(0);
                    }}
                  >
                    Ouvrir les fiches
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onLaunchQuiz({ type: 'unit', unitId: unit.id }, 'mix')}
                  >
                    <Play size={14} />
                    <span>Quiz</span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
