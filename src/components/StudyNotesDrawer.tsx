import {
  Bold,
  BookMarked,
  Edit3,
  Eye,
  Highlighter,
  List,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { CATEGORIES, categoriesById } from '../services/hskCatalog';
import type { HskLevel, StudyNoteCard } from '../types/learning';
import { renderFormattedNote, wrapSelectionInTextarea } from '../utils/noteFormatter';

interface StudyNotesDrawerProps {
  notes: StudyNoteCard[];
  open: boolean;
  selectedNoteId: string | null;
  onOpenChange: (open: boolean) => void;
  onSelectNoteId: (id: string | null) => void;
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

export function StudyNotesDrawer({
  notes,
  open,
  selectedNoteId,
  onOpenChange,
  onSelectNoteId,
  onSaveNote,
  onDeleteNote,
}: StudyNotesDrawerProps) {
  const [filterCat, setFilterCat] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(false);

  // État du formulaire de la fiche active
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftCategory, setDraftCategory] = useState('general');
  const [draftLevel, setDraftLevel] = useState<HskLevel | 'all'>('all');
  const [draftPinned, setDraftPinned] = useState(false);

  // Glisser tactile / souris pour ouvrir ou fermer vers la droite / gauche
  const drawerRef = useRef<HTMLElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [dragOffsetPx, setDragOffsetPx] = useState<number | null>(null);
  const dragMetaRef = useRef<{
    pointerId: number;
    startX: number;
    startOpen: boolean;
    width: number;
    moved: boolean;
  } | null>(null);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (filterCat !== 'all' && n.categoryId !== filterCat) return false;
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
    });
  }, [notes, filterCat, search]);

  const activeNote = useMemo(() => {
    if (!selectedNoteId) return notes[0] || null;
    return notes.find((n) => n.id === selectedNoteId) || notes[0] || null;
  }, [notes, selectedNoteId]);

  const lastSyncedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open && editing) {
      setEditing(false);
    }
  }, [open, editing]);

  useEffect(() => {
    const nextId = activeNote?.id ?? null;
    const idChanged = lastSyncedIdRef.current !== nextId;
    if (!idChanged && editing) {
      return;
    }
    lastSyncedIdRef.current = nextId;

    if (activeNote) {
      setDraftTitle(activeNote.title);
      setDraftContent(activeNote.content);
      setDraftCategory(activeNote.categoryId || 'general');
      setDraftLevel(activeNote.level || 'all');
      setDraftPinned(Boolean(activeNote.pinned));
    } else {
      setDraftTitle('');
      setDraftContent('');
      setDraftCategory('general');
      setDraftLevel('all');
      setDraftPinned(false);
    }
  }, [activeNote?.id, activeNote?.updatedAt, editing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  const commitDraft = (
    overrides?: Partial<{
      title: string;
      content: string;
      categoryId: string;
      level: HskLevel | 'all';
      pinned: boolean;
    }>
  ) => {
    if (!activeNote) return;
    onSaveNote({
      id: activeNote.id,
      title: (overrides?.title ?? draftTitle) || 'Nouvelle fiche',
      content: overrides?.content ?? draftContent,
      categoryId: overrides?.categoryId ?? draftCategory,
      level: overrides?.level ?? draftLevel,
      pinned: overrides?.pinned ?? draftPinned,
    });
  };

  const handleCreateNote = () => {
    const id = `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    onSaveNote({
      id,
      title: 'Nouvelle fiche',
      content: '# Points clés\n- **Mot chinois** : ==explication ou règle==',
      categoryId: filterCat !== 'all' ? filterCat : 'general',
      level: 'all',
      pinned: false,
    });
    onSelectNoteId(id);
    setEditing(true);
  };

  const applyFormat = (startMarker: string, endMarker: string, placeholder: string) => {
    const res = wrapSelectionInTextarea(
      textareaRef.current,
      draftContent,
      startMarker,
      endMarker,
      placeholder
    );
    setDraftContent(res.nextValue);
    commitDraft({ content: res.nextValue });
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(res.selectionStart, res.selectionEnd);
      }
    });
  };

  const handleTextareaKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applyFormat('**', '**', 'mot en gras');
    }
  };

  const handlePullPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const width = drawerRef.current?.getBoundingClientRect().width || 380;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragMetaRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startOpen: open,
      width,
      moved: false,
    };
  };

  const handlePullPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const meta = dragMetaRef.current;
    if (!meta || meta.pointerId !== e.pointerId) return;
    const dx = e.clientX - meta.startX;
    if (Math.abs(dx) > 6) {
      meta.moved = true;
    }
    if (!meta.moved) return;
    const baseOffset = meta.startOpen ? 0 : -meta.width;
    const clamped = Math.max(-meta.width, Math.min(0, baseOffset + dx));
    setDragOffsetPx(clamped);
  };

  const handlePullPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const meta = dragMetaRef.current;
    if (!meta || meta.pointerId !== e.pointerId) return;
    const dx = e.clientX - meta.startX;
    dragMetaRef.current = null;
    setDragOffsetPx(null);

    if (!meta.moved) {
      onOpenChange(!open);
      return;
    }

    if (meta.startOpen) {
      onOpenChange(dx > -60);
    } else {
      onOpenChange(dx > 60);
    }
  };

  const drawerTransform =
    dragOffsetPx !== null
      ? `translateX(${dragOffsetPx}px)`
      : open
        ? 'translateX(0)'
        : 'translateX(-100%)';

  return (
    <>
      {open && (
        <div
          className="notes-backdrop"
          aria-hidden="true"
          onClick={() => onOpenChange(false)}
        />
      )}

      <aside
        ref={drawerRef}
        className={`notes-drawer ${dragOffsetPx !== null ? 'is-dragging' : ''}`}
        style={{ transform: drawerTransform }}
        aria-label="Carnet de notes et petites fiches"
      >
        <button
          type="button"
          className="notes-pull-tab"
          aria-expanded={open}
          aria-label={open ? 'Refermer le carnet de notes' : 'Glisser ou cliquer pour ouvrir les fiches'}
          onPointerDown={handlePullPointerDown}
          onPointerMove={handlePullPointerMove}
          onPointerUp={handlePullPointerUp}
          onPointerCancel={() => {
            dragMetaRef.current = null;
            setDragOffsetPx(null);
          }}
        >
          <BookMarked size={16} aria-hidden="true" />
          <span className="notes-pull-label">Fiches</span>
          <span className="notes-pull-count">{notes.length}</span>
        </button>

        <div className="notes-drawer-inner">
          <div className="notes-drawer-head">
            <div>
              <h2 className="section-heading" style={{ margin: 0 }}>
                Carnet de fiches
              </h2>
              <p className="page-desc">Synchronisé sur vos appareils</p>
            </div>
            <div className="toolbar-row" style={{ marginBottom: 0 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleCreateNote}>
                <Plus size={14} />
                <span>Nouvelle</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Fermer le carnet"
                onClick={() => onOpenChange(false)}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="toolbar-row" style={{ marginBottom: 0 }}>
            <input
              type="search"
              className="input-control"
              style={{ flex: 1, minWidth: 120 }}
              placeholder="Rechercher une fiche…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="select-control"
              aria-label="Filtrer les fiches par thème"
              value={filterCat}
              onChange={(e) => setFilterCat(e.target.value)}
            >
              <option value="all">Tous thèmes</option>
              <option value="general">Général</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.short}
                </option>
              ))}
            </select>
          </div>

          {filteredNotes.length === 0 ? (
            <div className="alert-banner">
              <span>Aucune fiche enregistrée pour ce filtre. Clique sur « Nouvelle » pour créer ta première fiche.</span>
            </div>
          ) : (
            <div className="notes-cards-strip" role="list" aria-label="Liste des petites fiches">
              {filteredNotes.map((n) => {
                const cat = categoriesById.get(n.categoryId);
                return (
                  <button
                    key={n.id}
                    type="button"
                    className={`note-list-item ${activeNote?.id === n.id ? 'is-selected' : ''}`}
                    onClick={() => {
                      onSelectNoteId(n.id);
                      setEditing(false);
                    }}
                  >
                    <span>{n.title || 'Sans titre'}</span>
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

          {activeNote && (
            <div className="divider-band form-stack" style={{ marginTop: 4 }}>
              <div className="level-row-head">
                <div className="toolbar-row" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setEditing((v) => !v)}
                  >
                    {editing ? <Eye size={14} /> : <Edit3 size={14} />}
                    <span>{editing ? 'Mode lecture' : 'Modifier'}</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${draftPinned ? 'status-2' : ''}`}
                    aria-pressed={draftPinned}
                    onClick={() => {
                      const nextPin = !draftPinned;
                      setDraftPinned(nextPin);
                      commitDraft({ pinned: nextPin });
                    }}
                  >
                    <Pin size={14} />
                    <span>{draftPinned ? 'Épinglée' : 'Épingler'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  aria-label="Supprimer cette fiche"
                  onClick={() => {
                    onDeleteNote(activeNote.id);
                    onSelectNoteId(null);
                    setEditing(false);
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>

              {editing ? (
                <div className="form-stack">
                  <label className="field-label">
                    <span>Titre de la fiche</span>
                    <input
                      type="text"
                      className="input-control"
                      value={draftTitle}
                      maxLength={120}
                      onChange={(e) => {
                        setDraftTitle(e.target.value);
                        commitDraft({ title: e.target.value });
                      }}
                    />
                  </label>

                  <div className="toolbar-row" style={{ marginBottom: 0 }}>
                    <select
                      className="select-control"
                      aria-label="Thème de la fiche"
                      value={draftCategory}
                      onChange={(e) => {
                        setDraftCategory(e.target.value);
                        commitDraft({ categoryId: e.target.value });
                      }}
                    >
                      <option value="general">Général</option>
                      {CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>

                    <select
                      className="select-control"
                      aria-label="Niveau HSK de la fiche"
                      value={String(draftLevel)}
                      onChange={(e) => {
                        const v = e.target.value;
                        const lvl: HskLevel | 'all' = v === 'all' ? 'all' : (Number(v) as HskLevel);
                        setDraftLevel(lvl);
                        commitDraft({ level: lvl });
                      }}
                    >
                      <option value="all">Tous HSK</option>
                      <option value="1">HSK 1</option>
                      <option value="2">HSK 2</option>
                      <option value="3">HSK 3</option>
                    </select>
                  </div>

                  <div className="note-format-bar" role="toolbar" aria-label="Mise en forme">
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="Mettre en gras (Ctrl/Cmd+B)"
                      onClick={() => applyFormat('**', '**', 'mot en gras')}
                    >
                      <Bold size={14} />
                      <span>Gras</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm note-hl-amber"
                      title="Surligner en or"
                      onClick={() => applyFormat('==', '==', 'important')}
                    >
                      <Highlighter size={14} />
                      <span>Or</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm note-hl-red"
                      title="Surligner en rouge"
                      onClick={() => applyFormat('!!', '!!', 'attention')}
                    >
                      <Highlighter size={14} />
                      <span>Rouge</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm note-hl-green"
                      title="Surligner en vert"
                      onClick={() => applyFormat('++', '++', 'astuce')}
                    >
                      <Highlighter size={14} />
                      <span>Vert</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="Ajouter une puce"
                      onClick={() => applyFormat('\n- ', '', 'élément')}
                    >
                      <List size={14} />
                      <span>Puce</span>
                    </button>
                  </div>

                  <textarea
                    ref={textareaRef}
                    className="note-editor-area"
                    value={draftContent}
                    maxLength={12000}
                    placeholder="Écris tes notes ici. Sélectionne un mot et clique sur Gras ou Surligner…"
                    onKeyDown={handleTextareaKeyDown}
                    onChange={(e) => {
                      setDraftContent(e.target.value);
                      commitDraft({ content: e.target.value });
                    }}
                  />

                  <div>
                    <p className="page-desc" style={{ marginBottom: 4 }}>
                      Aperçu en direct
                    </p>
                    {renderFormattedNote(draftContent)}
                  </div>
                </div>
              ) : (
                <div>
                  <h3 className="section-heading" style={{ marginBottom: 6 }}>
                    {activeNote.title || 'Sans titre'}
                  </h3>
                  {renderFormattedNote(activeNote.content)}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
