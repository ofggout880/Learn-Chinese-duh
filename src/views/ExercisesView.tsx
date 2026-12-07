import { AlertTriangle, BookMarked, CheckCircle2, Eye, EyeOff, Play, Plus, RotateCcw, Volume2, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ExampleSentenceBlock } from '../components/ExampleSentenceBlock';
import { StudyNotesDrawer } from '../components/StudyNotesDrawer';
import { audioPlayer } from '../services/audioPlayer';
import { CATEGORIES, HSK_WORDS, categoriesById, sentencesById } from '../services/hskCatalog';
import { getActiveErrorWordIds, getActiveStudyNotes } from '../services/progressionEngine';
import {
  generateQuizSession,
  type QuizFormatFilter,
  type QuizOption,
  type QuizQuestion,
  type QuizSource,
} from '../services/quizGenerator';
import type { HskLevel, MasteryStatus, ProfileProgressState } from '../types/learning';

interface ExercisesViewProps {
  progress: ProfileProgressState;
  pendingRequest: { source: QuizSource; format: QuizFormatFilter } | null;
  onConsumePendingRequest: () => void;
  onAnswerWord: (wordId: number, isCorrect: boolean) => { prevStatus: MasteryStatus; nextStatus: MasteryStatus };
  onCompleteSession: () => void;
  onSaveNote: (input: {
    id: string;
    title: string;
    content: string;
    categoryId: string;
    level: HskLevel | 'all';
    pinned?: boolean;
  }) => void;
  onDeleteNote: (noteId: string) => void;
}

interface SessionOutcome {
  question: QuizQuestion;
  isCorrect: boolean;
  prevStatus: MasteryStatus;
  nextStatus: MasteryStatus;
}

const STATUS_NAMES: Record<MasteryStatus, string> = {
  0: 'Blanc',
  1: 'Rouge',
  2: 'Orange',
  3: 'Vert',
};

export function ExercisesView({
  progress,
  pendingRequest,
  onConsumePendingRequest,
  onAnswerWord,
  onCompleteSession,
  onSaveNote,
  onDeleteNote,
}: ExercisesViewProps) {
  const [sourceMode, setSourceMode] = useState<'category' | 'level' | 'errors' | 'review'>('level');
  const [selectedLevel, setSelectedLevel] = useState<HskLevel | 'all'>(1);
  const [selectedCategory, setSelectedCategory] = useState<string>('food');
  const [format, setFormat] = useState<QuizFormatFilter>('mix');
  const [length, setLength] = useState<number>(10);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const notes = useMemo(() => getActiveStudyNotes(progress), [progress]);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [selectedOptId, setSelectedOptId] = useState<string | null>(null);
  const [pickedTokens, setPickedTokens] = useState<number[]>([]);
  const [answeredCorrect, setAnsweredCorrect] = useState<boolean | null>(null);
  const [statusShift, setStatusShift] = useState<{ prev: MasteryStatus; next: MasteryStatus } | null>(null);
  const [outcomes, setOutcomes] = useState<SessionOutcome[]>([]);
  const [playingPath, setPlayingPath] = useState<string | null>(null);
  const [showPromptPinyin, setShowPromptPinyin] = useState(false);

  useEffect(() => {
    return audioPlayer.subscribe(setPlayingPath);
  }, []);

  const errorIds = useMemo(() => getActiveErrorWordIds(progress), [progress]);

  const startSession = (source: QuizSource, fmt: QuizFormatFilter, count: number) => {
    const generated = generateQuizSession({
      source,
      format: fmt,
      count,
      allWords: HSK_WORDS,
      sentencesById,
      progress,
    });
    setQuestions(generated);
    setQIndex(0);
    setSelectedOptId(null);
    setPickedTokens([]);
    setAnsweredCorrect(null);
    setStatusShift(null);
    setOutcomes([]);
    setShowPromptPinyin(false);
  };

  useEffect(() => {
    if (pendingRequest) {
      startSession(pendingRequest.source, pendingRequest.format, length);
      onConsumePendingRequest();
    }
  }, [pendingRequest]);

  const currentQuestion = questions[qIndex] || null;
  const sessionFinished = questions.length > 0 && qIndex >= questions.length;

  useEffect(() => {
    setShowPromptPinyin(false);
    if (currentQuestion && (currentQuestion.kind === 'audio-to-hanzi' || currentQuestion.kind === 'audio-to-fr')) {
      if (currentQuestion.audioPath) {
        audioPlayer.play(currentQuestion.audioPath, currentQuestion.word.hanzi);
      }
    }
  }, [currentQuestion?.uid]);

  const base = (import.meta.env?.BASE_URL as string | undefined) || './';
  const normBase = base.endsWith('/') ? base : `${base}/`;

  const handleSelectOption = (opt: QuizOption) => {
    if (answeredCorrect !== null || !currentQuestion) return;
    setSelectedOptId(opt.id);
    const ok = opt.isCorrect;
    setAnsweredCorrect(ok);
    const { prevStatus, nextStatus } = onAnswerWord(currentQuestion.word.id, ok);
    setStatusShift({ prev: prevStatus, next: nextStatus });
    setOutcomes((prev) => [...prev, { question: currentQuestion, isCorrect: ok, prevStatus, nextStatus }]);
    if (currentQuestion.audioPath) {
      audioPlayer.play(currentQuestion.audioPath, currentQuestion.word.hanzi);
    }
  };

  const handleValidateSentenceOrder = () => {
    if (answeredCorrect !== null || !currentQuestion || !currentQuestion.shuffledTokens || !currentQuestion.orderedTokens) return;
    const built = pickedTokens.map((idx) => currentQuestion.shuffledTokens![idx]).join('');
    const expected = currentQuestion.orderedTokens.join('');
    const ok = built === expected;
    setAnsweredCorrect(ok);
    const { prevStatus, nextStatus } = onAnswerWord(currentQuestion.word.id, ok);
    setStatusShift({ prev: prevStatus, next: nextStatus });
    setOutcomes((prev) => [...prev, { question: currentQuestion, isCorrect: ok, prevStatus, nextStatus }]);
    if (currentQuestion.audioPath) {
      audioPlayer.play(currentQuestion.audioPath, currentQuestion.sentence?.hanzi);
    }
  };

  const handleNextQuestion = () => {
    const nextIdx = qIndex + 1;
    setQIndex(nextIdx);
    setSelectedOptId(null);
    setPickedTokens([]);
    setAnsweredCorrect(null);
    setStatusShift(null);
    if (nextIdx >= questions.length) {
      onCompleteSession();
    }
  };

  const renderDrawer = () => (
    <StudyNotesDrawer
      notes={notes}
      open={drawerOpen}
      selectedNoteId={selectedNoteId}
      onOpenChange={setDrawerOpen}
      onSelectNoteId={setSelectedNoteId}
      onSaveNote={onSaveNote}
      onDeleteNote={onDeleteNote}
    />
  );

  if (sessionFinished) {
    const score = outcomes.filter((o) => o.isCorrect).length;
    const wrongOutcomes = outcomes.filter((o) => !o.isCorrect);

    return (
      <>
        {renderDrawer()}
        <div className="quiz-shell surface-panel">
        <h1 className="page-title">Bilan de la session</h1>
        <p className="fr-lead tabular-num">
          Score : {score} sur {outcomes.length} ({Math.round((score / Math.max(1, outcomes.length)) * 100)} %)
        </p>

        <div className="divider-band">
          <h2 className="section-heading">Évolution des mots</h2>
          <div className="word-chip-list">
            {outcomes.map((o) => (
              <div
                key={o.question.uid}
                className={`word-chip status-${o.nextStatus}`}
              >
                <span className="word-chip-hanzi">{o.question.word.hanzi}</span>
                <span>{o.question.word.fr}</span>
                <span>
                  ({STATUS_NAMES[o.prevStatus]} vers {STATUS_NAMES[o.nextStatus]})
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="toolbar-row section-gap">
          <button type="button" className="btn btn-primary" onClick={() => setQuestions([])}>
            Nouvelle session
          </button>
          {wrongOutcomes.length > 0 && (
            <button
              type="button"
              className="btn"
              onClick={() => startSession({ type: 'errors' }, 'mix', Math.max(10, wrongOutcomes.length))}
            >
              <RotateCcw size={15} />
              <span>Rejouer mes erreurs ({wrongOutcomes.length})</span>
            </button>
          )}
        </div>
      </div>
      </>
    );
  }

  if (currentQuestion) {
    const ratio = (qIndex + (answeredCorrect !== null ? 1 : 0)) / questions.length;
    return (
      <>
        {renderDrawer()}
        <div className="quiz-shell">
        <div className="level-row-head">
          <button type="button" className="btn btn-sm" onClick={() => setQuestions([])}>
            Quitter la session
          </button>
          <span className="tabular-num page-desc">
            Question {qIndex + 1} sur {questions.length}
          </span>
        </div>

        <div className="meter-track" style={{ margin: '12px 0 20px' }}>
          <div className="meter-fill" style={{ transform: `scaleX(${ratio})` }} />
        </div>

        <article className="surface-panel">
          {currentQuestion.kind !== 'image-to-hanzi' &&
            currentQuestion.kind !== 'audio-to-hanzi' &&
            currentQuestion.kind !== 'audio-to-fr' && (
              <h2
                className={
                  currentQuestion.kind === 'fr-to-hanzi' || currentQuestion.kind === 'sentence-order'
                    ? 'fr-lead'
                    : 'hanzi-hero'
                }
              >
                {currentQuestion.promptMain}
              </h2>
            )}

          <p className="page-desc">{currentQuestion.promptTitle}</p>

          {currentQuestion.illustrationPath && (
            <div className="illus-frame" style={{ margin: '12px auto' }}>
              <img src={`${normBase}${currentQuestion.illustrationPath}`} alt={currentQuestion.word.fr} />
            </div>
          )}

          {currentQuestion.promptSub &&
            currentQuestion.kind !== 'hanzi-to-pinyin' &&
            (currentQuestion.kind === 'sentence-order' ? (
              <div className="toolbar-row" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-expanded={showPromptPinyin}
                  onClick={() => setShowPromptPinyin((v) => !v)}
                >
                  {showPromptPinyin ? <EyeOff size={14} /> : <Eye size={14} />}
                  <span>{showPromptPinyin ? 'Masquer le pinyin' : 'Afficher le pinyin'}</span>
                </button>
                {showPromptPinyin && <span className="sentence-pinyin">{currentQuestion.promptSub}</span>}
              </div>
            ) : (
              <p className="page-desc">{currentQuestion.promptSub}</p>
            ))}

          {currentQuestion.audioPath && (
            <div className="toolbar-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className={`icon-audio-btn ${playingPath === currentQuestion.audioPath ? 'is-playing' : ''}`}
                onClick={() => audioPlayer.play(currentQuestion.audioPath!, currentQuestion.word.hanzi)}
              >
                <Volume2 size={16} />
                <span>Écouter la piste MP3</span>
              </button>
            </div>
          )}

          {currentQuestion.options && (
            <div className="quiz-options-grid">
              {currentQuestion.options.map((opt) => {
                let stateClass = '';
                if (answeredCorrect !== null) {
                  if (opt.isCorrect) stateClass = 'is-correct';
                  else if (selectedOptId === opt.id) stateClass = 'is-wrong';
                }
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`quiz-option-btn ${stateClass}`}
                    disabled={answeredCorrect !== null}
                    onClick={() => handleSelectOption(opt)}
                  >
                    {opt.illustration && (
                      <img
                        src={`${normBase}${opt.illustration}`}
                        alt={opt.label}
                        className="quiz-option-img"
                      />
                    )}
                    <span className={opt.illustration || currentQuestion.kind.endsWith('-to-fr') || currentQuestion.kind === 'hanzi-to-pinyin' ? 'fr-lead' : 'quiz-option-hanzi'}>
                      {opt.label}
                    </span>
                    {answeredCorrect !== null && opt.sublabel && (
                      <span className="page-desc">{opt.sublabel}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {currentQuestion.kind === 'sentence-order' && currentQuestion.shuffledTokens && (
            <div>
              <div className="token-answer-tray" aria-label="Phrase construite">
                {pickedTokens.length === 0 ? (
                  <span className="page-desc">Clique sur les mots ci-dessous dans le bon ordre…</span>
                ) : (
                  pickedTokens.map((tokIdx, pos) => (
                    <button
                      key={`${tokIdx}-${pos}`}
                      type="button"
                      className="token-chip"
                      disabled={answeredCorrect !== null}
                      onClick={() => setPickedTokens((prev) => prev.filter((_, p) => p !== pos))}
                    >
                      {currentQuestion.shuffledTokens![tokIdx]}
                    </button>
                  ))
                )}
              </div>

              <div className="token-bank">
                {currentQuestion.shuffledTokens.map((tok, idx) => {
                  const used = pickedTokens.includes(idx);
                  return (
                    <button
                      key={`${tok}-${idx}`}
                      type="button"
                      className="token-chip"
                      disabled={used || answeredCorrect !== null}
                      onClick={() => setPickedTokens((prev) => [...prev, idx])}
                    >
                      {tok}
                    </button>
                  );
                })}
              </div>

              {answeredCorrect === null && (
                <div className="toolbar-row section-gap">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={pickedTokens.length !== currentQuestion.shuffledTokens.length}
                    onClick={handleValidateSentenceOrder}
                  >
                    Valider la phrase
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setPickedTokens([])}
                  >
                    Effacer
                  </button>
                </div>
              )}
            </div>
          )}

          {answeredCorrect !== null && (
            <div className={`alert-banner section-gap ${answeredCorrect ? 'is-success' : 'is-error'}`}>
              <div className="level-row-head">
                <div className="toolbar-row" style={{ marginBottom: 0 }}>
                  {answeredCorrect ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                  <strong>
                    {answeredCorrect ? 'Bonne réponse' : 'À retravailler'} : {currentQuestion.word.hanzi} ({currentQuestion.word.pinyin}) = {currentQuestion.word.fr}
                  </strong>
                </div>
                {statusShift && (
                  <span className={`status-badge status-${statusShift.next}`}>
                    {STATUS_NAMES[statusShift.prev]} vers {STATUS_NAMES[statusShift.next]}
                  </span>
                )}
              </div>
              {(currentQuestion.sentence ||
                (currentQuestion.word.sentenceId
                  ? sentencesById.get(currentQuestion.word.sentenceId)
                  : undefined)) && (
                <ExampleSentenceBlock
                  sentence={
                    (currentQuestion.sentence ||
                      sentencesById.get(currentQuestion.word.sentenceId!))!
                  }
                  targetWord={currentQuestion.word}
                  playingPath={playingPath}
                  compact
                />
              )}
              <div style={{ marginTop: 12 }}>
                <button type="button" className="btn btn-primary" onClick={handleNextQuestion}>
                  {qIndex + 1 < questions.length ? 'Question suivante' : 'Voir le bilan'}
                </button>
              </div>
            </div>
          )}
        </article>
      </div>
      </>
    );
  }

  const handleLaunchConfigured = () => {
    let source: QuizSource;
    if (sourceMode === 'category') {
      source = { type: 'category', categoryId: selectedCategory, level: selectedLevel };
    } else if (sourceMode === 'level') {
      source = { type: 'level', level: selectedLevel };
    } else if (sourceMode === 'errors') {
      source = { type: 'errors' };
    } else {
      source = { type: 'review' };
    }
    startSession(source, format, length);
  };

  const handleCreateQuickNote = () => {
    const id = `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const catId = sourceMode === 'category' ? selectedCategory : 'general';
    const catLabel = categoriesById.get(catId)?.short || 'Général';
    onSaveNote({
      id,
      title: `Fiche ${catLabel}`,
      content: '# À retenir\n- **Mot** : ==signification ou astuce==',
      categoryId: catId,
      level: selectedLevel,
      pinned: false,
    });
    setSelectedNoteId(id);
    setDrawerOpen(true);
  };

  return (
    <>
      {renderDrawer()}
      <div className="quiz-shell">
        <div className="page-head">
          <div>
            <h1 className="page-title">Centre d’exercices</h1>
            <p className="page-desc">
              Entraîne-toi par sujet, sur un niveau HSK global ou sur tes erreurs passées (images, pistes MP3, vocabulaire et phrases en contexte).
            </p>
          </div>
          <button type="button" className="btn" onClick={() => setDrawerOpen(true)}>
            <BookMarked size={16} />
            <span>Ouvrir mes fiches ({notes.length})</span>
          </button>
        </div>

        <section className="surface-panel form-stack" style={{ marginBottom: 20 }}>
          <div className="level-row-head">
            <div>
              <h2 className="section-heading" style={{ marginBottom: 4 }}>
                Mes petites fiches de notes
              </h2>
              <p className="page-desc">
                Choisis une fiche pour la relire ou glisse l’onglet vert à gauche vers la droite pendant tes exercices.
              </p>
            </div>
            <button type="button" className="btn btn-sm" onClick={handleCreateQuickNote}>
              <Plus size={14} />
              <span>Nouvelle fiche</span>
            </button>
          </div>

          {notes.length === 0 ? (
            <p className="page-desc">
              Aucune petite fiche créée pour l’instant. Crée une fiche pour noter des règles, du gras et du surlignage sur tes leçons.
            </p>
          ) : (
            <div className="notes-home-grid">
              {notes.slice(0, 6).map((n) => {
                const cat = categoriesById.get(n.categoryId);
                return (
                  <button
                    key={n.id}
                    type="button"
                    className="note-home-tile"
                    onClick={() => {
                      setSelectedNoteId(n.id);
                      setDrawerOpen(true);
                    }}
                  >
                    <strong>{n.title || 'Sans titre'}</strong>
                    <span className="page-desc">
                      {n.pinned ? 'Épinglée ' : ''}
                      {n.level !== 'all' ? `HSK ${n.level} ` : ''}
                      {cat ? cat.short : 'Général'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

      <section className="surface-panel form-stack">
        <div>
          <p className="section-heading">1. Source des mots</p>
          <div className="seg-group" role="group" aria-label="Mode d'exercice">
            <button
              type="button"
              className={`seg-btn ${sourceMode === 'level' ? 'is-active' : ''}`}
              onClick={() => setSourceMode('level')}
            >
              Global niveau HSK
            </button>
            <button
              type="button"
              className={`seg-btn ${sourceMode === 'category' ? 'is-active' : ''}`}
              onClick={() => setSourceMode('category')}
            >
              Par sujet / thème
            </button>
            <button
              type="button"
              className={`seg-btn ${sourceMode === 'errors' ? 'is-active' : ''}`}
              onClick={() => setSourceMode('errors')}
            >
              Erreurs passées ({errorIds.length})
            </button>
            <button
              type="button"
              className={`seg-btn ${sourceMode === 'review' ? 'is-active' : ''}`}
              onClick={() => setSourceMode('review')}
            >
              Révision mes acquis
            </button>
          </div>
        </div>

        {(sourceMode === 'level' || sourceMode === 'category') && (
          <div className="toolbar-row" style={{ marginBottom: 0 }}>
            <label className="field-label">
              <span>Niveau HSK</span>
              <select
                className="select-control"
                value={String(selectedLevel)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedLevel(val === 'all' ? 'all' : (Number(val) as HskLevel));
                }}
              >
                <option value="1">HSK 1 (300 mots)</option>
                <option value="2">HSK 2 (200 mots)</option>
                <option value="3">HSK 3 (500 mots)</option>
                <option value="all">HSK 1 à 3 (1 000 mots)</option>
              </select>
            </label>

            {sourceMode === 'category' && (
              <label className="field-label">
                <span>Sujet / Catégorie</span>
                <select
                  className="select-control"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}

        {sourceMode === 'errors' && errorIds.length === 0 && (
          <div className="alert-banner is-success">
            <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            <span>Aucune erreur passée en attente de révision pour ce profil.</span>
          </div>
        )}

        <div>
          <p className="section-heading">2. Format des exercices</p>
          <div className="seg-group" role="group" aria-label="Format">
            <button
              type="button"
              className={`seg-btn ${format === 'mix' ? 'is-active' : ''}`}
              onClick={() => setFormat('mix')}
            >
              Mix complet
            </button>
            <button
              type="button"
              className={`seg-btn ${format === 'images' ? 'is-active' : ''}`}
              onClick={() => setFormat('images')}
            >
              Images
            </button>
            <button
              type="button"
              className={`seg-btn ${format === 'audio' ? 'is-active' : ''}`}
              onClick={() => setFormat('audio')}
            >
              Audio MP3
            </button>
            <button
              type="button"
              className={`seg-btn ${format === 'vocab' ? 'is-active' : ''}`}
              onClick={() => setFormat('vocab')}
            >
              Pinyin & Sens
            </button>
            <button
              type="button"
              className={`seg-btn ${format === 'sentences' ? 'is-active' : ''}`}
              onClick={() => setFormat('sentences')}
            >
              Phrases
            </button>
          </div>
        </div>

        <div className="toolbar-row" style={{ marginBottom: 0 }}>
          <label className="field-label">
            <span>Nombre de questions</span>
            <select
              className="select-control"
              value={length}
              onChange={(e) => setLength(Number(e.target.value))}
            >
              <option value={10}>10 questions</option>
              <option value={20}>20 questions</option>
              <option value={30}>30 questions</option>
            </select>
          </label>
        </div>

        <div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={sourceMode === 'errors' && errorIds.length === 0}
            onClick={handleLaunchConfigured}
          >
            <Play size={16} />
            <span>Démarrer la session</span>
          </button>
        </div>
      </section>
      </div>
    </>
  );
}
