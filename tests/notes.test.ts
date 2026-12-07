import { fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { StudyNotesDrawer } from '../src/components/StudyNotesDrawer';
import { HSK_UNITS, getWordsForUnit } from '../src/services/hskCatalog';
import {
  createEmptyProfileState,
  deleteStudyNote,
  getActiveStudyNotes,
  mergeProfileStates,
  upsertStudyNote,
} from '../src/services/progressionEngine';
import { areProfileStatesEqual, sanitizeProfileState } from '../src/services/syncService';
import { renderFormattedNote } from '../src/utils/noteFormatter';
import { ParcoursView } from '../src/views/ParcoursView';

describe('Carnet de notes & petites fiches synchronisées', () => {
  it('crée, épingle, supprime par tombstone et fusionne entre deux appareils', () => {
    let mac = createEmptyProfileState('matthieu');
    mac = upsertStudyNote(
      mac,
      {
        id: 'note_1',
        title: 'Particule 的',
        content: '**的** indique la possession.\n- ==我的书== (mon livre)',
        categoryId: 'grammar',
        level: 1,
        pinned: true,
      },
      1000
    );

    let iphone = createEmptyProfileState('matthieu');
    iphone = upsertStudyNote(
      iphone,
      {
        id: 'note_2',
        title: 'Manger au resto',
        content: '++点菜++ = commander un plat',
        categoryId: 'food',
        level: 2,
      },
      1500
    );

    const merged = mergeProfileStates(mac, iphone);
    const active = getActiveStudyNotes(merged);
    expect(active).toHaveLength(2);
    expect(active[0].id).toBe('note_1'); // épinglée en premier

    // Suppression sur Mac à t=2000 -> doit l'emporter sur iPhone lors de la fusion
    const macAfterDelete = deleteStudyNote(merged, 'note_2', 2000);
    const reMerged = mergeProfileStates(iphone, macAfterDelete);
    expect(getActiveStudyNotes(reMerged).map((n) => n.id)).toEqual(['note_1']);
    expect(areProfileStatesEqual(macAfterDelete, reMerged)).toBe(true);
  });

  it('assainit les notes malformées et rend le formatage sans XSS', () => {
    const clean = sanitizeProfileState(
      {
        notes: {
          ok_id: {
            title: 'Test',
            content: '**gras** ==or== !!rouge!! ++vert++ <script>alert(1)</script>',
            categoryId: 'food',
            level: 1,
            updatedAt: 5000,
          },
          'bad id with spaces!': {
            title: 'Ignored',
            content: 'Nope',
            updatedAt: 5000,
          },
        },
      },
      'agathe',
      10_000
    );

    expect(Object.keys(clean.notes)).toEqual(['ok_id']);

    const { container } = render(renderFormattedNote(clean.notes.ok_id.content));
    expect(container.querySelector('strong')?.textContent).toBe('gras');
    expect(container.querySelector('.note-hl-amber')?.textContent).toBe('or');
    expect(container.querySelector('.note-hl-red')?.textContent).toBe('rouge');
    expect(container.querySelector('.note-hl-green')?.textContent).toBe('vert');
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('<script>alert(1)</script>');
  });

  it('rend le tiroir Fiches disponible dans App (y compris sur Parcours) et permet d’ajouter un mot depuis ParcoursView sans doublon', () => {
    window.location.hash = '#parcours';
    const appRender = render(createElement(App));
    expect(appRender.container.querySelector('.notes-pull-tab')).not.toBeNull();
    appRender.unmount();

    const unit = HSK_UNITS[0];
    const firstWord = getWordsForUnit(unit.id)[0];
    const onSaveNote = vi.fn();
    const onOpenNotes = vi.fn();

    const { rerender } = render(
      createElement(ParcoursView, {
        progress: createEmptyProfileState('matthieu'),
        onDiscoverWord: vi.fn(),
        onSetWordStatus: vi.fn(),
        onLaunchQuiz: vi.fn(),
        onOpenDetail: vi.fn(),
        onOpenNotes,
        onSaveNote,
      })
    );

    // Clic sur le bouton "Ouvrir les fiches" du premier palier pour entrer dans les mots
    fireEvent.click(screen.getAllByRole('button', { name: /Ouvrir les fiches/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Ajouter à une fiche/i }));

    expect(onSaveNote).toHaveBeenCalledTimes(1);
    const created = onSaveNote.mock.calls[0][0];
    expect(created.categoryId).toBe(firstWord.categoryId);
    expect(created.content).toContain(`**${firstWord.hanzi}** (${firstWord.pinyin}) : ${firstWord.fr}`);
    expect(onOpenNotes).toHaveBeenCalledWith(created.id);

    // Si une fiche de cette catégorie existe déjà avec un autre mot, on ajoute sans écraser
    let stateWithNote = upsertStudyNote(
      createEmptyProfileState('matthieu'),
      {
        id: 'existing_cat_note',
        title: 'Ma fiche',
        content: '# Notes\n- **autre**',
        categoryId: firstWord.categoryId,
        level: firstWord.level,
      },
      1000
    );

    onSaveNote.mockClear();
    onOpenNotes.mockClear();

    rerender(
      createElement(ParcoursView, {
        progress: stateWithNote,
        onDiscoverWord: vi.fn(),
        onSetWordStatus: vi.fn(),
        onLaunchQuiz: vi.fn(),
        onOpenDetail: vi.fn(),
        onOpenNotes,
        onSaveNote,
      })
    );

    fireEvent.click(screen.getByRole('button', { name: /Ajouter à une fiche/i }));
    expect(onSaveNote).toHaveBeenCalledTimes(1);
    const appended = onSaveNote.mock.calls[0][0];
    expect(appended.id).toBe('existing_cat_note');
    expect(appended.content).toContain('- **autre**');
    expect(appended.content).toContain(`- **${firstWord.hanzi}** (${firstWord.pinyin}) : ${firstWord.fr}`);

    // Un second clic alors que le mot est déjà dans la fiche ne crée pas de doublon
    stateWithNote = upsertStudyNote(stateWithNote, appended, 2000);
    onSaveNote.mockClear();
    rerender(
      createElement(ParcoursView, {
        progress: stateWithNote,
        onDiscoverWord: vi.fn(),
        onSetWordStatus: vi.fn(),
        onLaunchQuiz: vi.fn(),
        onOpenDetail: vi.fn(),
        onOpenNotes,
        onSaveNote,
      })
    );
    fireEvent.click(screen.getByRole('button', { name: /Ajouter à une fiche/i }));
    expect(onSaveNote).not.toHaveBeenCalled();
    expect(onOpenNotes).toHaveBeenCalledWith('existing_cat_note');
  });

  it('préserve la saisie en cours dans StudyNotesDrawer quand updatedAt évolue pendant l’édition', () => {
    const baseNote = {
      id: 'n1',
      title: 'Note',
      content: 'Début',
      categoryId: 'general',
      level: 'all' as const,
      updatedAt: 1000,
    };

    const { container, rerender } = render(
      createElement(StudyNotesDrawer, {
        notes: [baseNote],
        open: true,
        selectedNoteId: 'n1',
        onOpenChange: vi.fn(),
        onSelectNoteId: vi.fn(),
        onSaveNote: vi.fn(),
        onDeleteNote: vi.fn(),
      })
    );

    fireEvent.click(screen.getByRole('button', { name: /Modifier/i }));
    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();
    fireEvent.change(textarea, { target: { value: 'Texte tapé en direct' } });

    rerender(
      createElement(StudyNotesDrawer, {
        notes: [{ ...baseNote, content: 'Ancien texte serveur', updatedAt: 2000 }],
        open: true,
        selectedNoteId: 'n1',
        onOpenChange: vi.fn(),
        onSelectNoteId: vi.fn(),
        onSaveNote: vi.fn(),
        onDeleteNote: vi.fn(),
      })
    );

    expect((container.querySelector('textarea') as HTMLTextAreaElement).value).toBe(
      'Texte tapé en direct'
    );
  });
});
