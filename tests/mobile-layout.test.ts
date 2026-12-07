import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AppHeader } from '../src/components/AppHeader';
import { HSK_UNITS, getWordsForUnit } from '../src/services/hskCatalog';
import { createEmptyProfileState, setWordStatusManual } from '../src/services/progressionEngine';
import { ExercisesView } from '../src/views/ExercisesView';
import { ParcoursView, getUnitPalierCode } from '../src/views/ParcoursView';

describe('Refonte mobile (tuiles 3 colonnes, header, quiz fiches & CSS)', () => {
  it('extrait correctement les codes paliers P1, P2, P3 sur les unités HSK', () => {
    expect(getUnitPalierCode(HSK_UNITS[0])).toBe('P1');
    expect(getUnitPalierCode(HSK_UNITS[1])).toBe('P2');
    expect(getUnitPalierCode(HSK_UNITS[2])).toBe('P3');

    const singleFood = HSK_UNITS.find((u) => u.id === 'hsk1-food-1');
    expect(singleFood).toBeDefined();
    expect(getUnitPalierCode(singleFood!)).toBe('P1');
  });

  it('affiche les tuiles compactes HSK 1 / Salutations / P1-P3 et ouvre le palier au clic', () => {
    const { container } = render(
      createElement(ParcoursView, {
        progress: createEmptyProfileState('matthieu'),
        onDiscoverWord: vi.fn(),
        onSetWordStatus: vi.fn(),
        onLaunchQuiz: vi.fn(),
        onOpenDetail: vi.fn(),
        onOpenNotes: vi.fn(),
        onSaveNote: vi.fn(),
      })
    );

    const tileGrid = container.querySelector('.units-tiles-mobile');
    expect(tileGrid).not.toBeNull();
    const tiles = container.querySelectorAll('.unit-tile-btn');
    expect(tiles.length).toBeGreaterThan(3);

    expect(tiles[0].textContent).toContain('HSK 1');
    expect(tiles[0].textContent).toContain('P1');
    expect(tiles[0].textContent).toContain('Salutations');
    expect(tiles[1].textContent).toContain('P2');
    expect(tiles[2].textContent).toContain('P3');

    fireEvent.click(tiles[1]);
    expect(screen.getByText(/Salutations — Palier 2/i)).toBeDefined();
  });

  it('expose un accès Fiches dans AppHeader mobile avec libellés courts en bas', () => {
    const onOpenNotes = vi.fn();
    const { container } = render(
      createElement(AppHeader, {
        activeTab: 'dashboard',
        onTabChange: vi.fn(),
        activeProfile: 'matthieu',
        onProfileChange: vi.fn(),
        syncStatus: 'synced',
        onOpenSyncModal: vi.fn(),
        notesCount: 4,
        onOpenNotes,
      })
    );

    const notesBtn = screen.getByRole('button', { name: /Ouvrir mes fiches de notes \(4\)/i });
    fireEvent.click(notesBtn);
    expect(onOpenNotes).toHaveBeenCalledTimes(1);

    const mobileLabels = Array.from(container.querySelectorAll('.mobile-nav-label')).map(
      (el) => el.textContent
    );
    expect(mobileLabels).toEqual(['Dashboard', 'Parcours', 'Exercices', 'Map']);
  });

  it('fournit un bouton inline Fiches (N) pendant un Quiz actif pour éviter toute superposition', () => {
    const onOpenNotes = vi.fn();
    render(
      createElement(ExercisesView, {
        progress: createEmptyProfileState('matthieu'),
        pendingRequest: { source: { type: 'level', level: 1 }, format: 'mix' },
        onConsumePendingRequest: vi.fn(),
        onAnswerWord: vi.fn(() => ({ prevStatus: 0 as const, nextStatus: 1 as const })),
        onCompleteSession: vi.fn(),
        onOpenNotes,
        onSaveNote: vi.fn(),
      })
    );

    const inlineNotesBtn = screen.getByRole('button', { name: /Fiches \(0\)/i });
    fireEvent.click(inlineNotesBtn);
    expect(onOpenNotes).toHaveBeenCalledTimes(1);
  });

  it('applique la règle mobile de dégagement bas de .app-main après la règle desktop', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    const desktopAppMainIdx = css.indexOf('/* Main Layout */\n.app-main');
    const mobileSectionIdx = css.indexOf('Refonte Mobile (<= 820px)');
    expect(desktopAppMainIdx).toBeGreaterThan(-1);
    expect(mobileSectionIdx).toBeGreaterThan(desktopAppMainIdx);

    const mobileBlock = css.slice(mobileSectionIdx);
    expect(mobileBlock).toContain('.app-main');
    expect(mobileBlock).toContain('env(safe-area-inset-bottom');
    expect(mobileBlock).toContain('.notes-pull-tab');
    expect(mobileBlock).toContain('.units-tiles-mobile');

    // Vérifie que .meter-track et .meter-fill sont en display: block (span visible sur mobile)
    expect(css).toMatch(/\.meter-track\s*\{[^}]*display:\s*block;/);
    expect(css).toMatch(/\.meter-fill\s*\{[^}]*display:\s*block;/);
    // Vérifie que .level-actions-row existe aussi hors media query pour l'espacement desktop
    expect(css.slice(0, mobileSectionIdx)).toMatch(/\.level-actions-row\s*\{[^}]*margin-top:\s*var\(--space-4\);/);
  });

  it('applique la classe is-progress et un scaleX > 0 sur les tuiles partiellement connues', () => {
    const firstUnitWords = getWordsForUnit(HSK_UNITS[0].id);
    let progress = createEmptyProfileState('matthieu');
    progress = setWordStatusManual(progress, firstUnitWords[0].id, 3);
    progress = setWordStatusManual(progress, firstUnitWords[1].id, 3);

    const { container } = render(
      createElement(ParcoursView, {
        progress,
        onDiscoverWord: vi.fn(),
        onSetWordStatus: vi.fn(),
        onLaunchQuiz: vi.fn(),
        onOpenDetail: vi.fn(),
        onOpenNotes: vi.fn(),
        onSaveNote: vi.fn(),
      })
    );

    const firstTile = container.querySelector('.units-tiles-mobile .unit-tile-btn');
    expect(firstTile?.classList.contains('is-progress')).toBe(true);
    const fill = firstTile?.querySelector('.meter-fill') as HTMLElement | null;
    expect(fill).not.toBeNull();
    expect(fill!.style.transform).toContain('scaleX(');
    expect(fill!.style.transform).not.toBe('scaleX(0)');
  });
});
