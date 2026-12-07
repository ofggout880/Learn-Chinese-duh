import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  createEmptyProfileState,
  deleteStudyNote,
  getActiveStudyNotes,
  mergeProfileStates,
  upsertStudyNote,
} from '../src/services/progressionEngine';
import { areProfileStatesEqual, sanitizeProfileState } from '../src/services/syncService';
import { renderFormattedNote } from '../src/utils/noteFormatter';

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
});
