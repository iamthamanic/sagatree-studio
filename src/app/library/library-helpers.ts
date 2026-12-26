/**
 * library-helpers — Pure constants, tab parsing, clipboard, and search filters for Library.
 */
import type { CharacterSummaryVm } from '../../domains/character';
import type { ProjectSummaryVm } from '../../domains/project/contracts/project.types';
import type { WorldProfileVm } from '../../domains/world/contracts/world.types';
import {
  getCharacterCreationOptionLabel,
  normalizeSagaTreeRaceKey,
  sagaTreeRaceOptions,
} from '../../domains/rules/sagatree/character-creation';
import {
  parseLibraryTabFromPathname,
  parseLibraryTabParam,
  type LibraryTabId,
} from '../shell';
import type { EntityBrowserCornerMenuAnchor } from './EntityBrowserCornerMenu';

export type LibraryTab = LibraryTabId;

export const SPECIES_DEVELOPMENT_MODE_LABELS = {
  explicit: 'Explizit',
  progressive: 'Progressiv',
  disabled: 'Deaktiviert',
} as const;

export const CHARACTER_VIEW_MODE_STORAGE_KEY = 'sagatree_library_characters_view_mode';
export const ADVENTURE_VIEW_MODE_STORAGE_KEY = 'sagatree_library_adventures_view_mode';
export const WORLD_VIEW_MODE_STORAGE_KEY = 'sagatree_library_worlds_view_mode';

export const PROJECT_STATUS_LABELS: Record<ProjectSummaryVm['status'], string> = {
  active: 'Aktiv',
  paused: 'Pausiert',
  completed: 'Abgeschlossen',
  archived: 'Archiviert',
};

export type LibraryEntityMenuState =
  | {
      kind: 'saga';
      entity: ProjectSummaryVm;
      anchor: EntityBrowserCornerMenuAnchor;
    }
  | {
      kind: 'world';
      entity: WorldProfileVm;
      anchor: EntityBrowserCornerMenuAnchor;
    }
  | {
      kind: 'character';
      entity: CharacterSummaryVm;
      anchor: EntityBrowserCornerMenuAnchor;
    };

export function readLibraryTabFromLocation(): LibraryTab {
  if (typeof window === 'undefined') return 'characters';
  // Legacy `?tab=` wins on bare `/library` bookmarks, then slash segment.
  const fromQuery = parseLibraryTabParam(
    new URLSearchParams(window.location.search).get('tab'),
  );
  if (fromQuery) return fromQuery;
  return parseLibraryTabFromPathname(window.location.pathname) ?? 'characters';
}

export async function copyTextToClipboard(value: string): Promise<boolean> {
  const text = value.trim();
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    return true;
  } catch {
    return false;
  }
}

export function filterLibraryCharacters(
  characters: readonly CharacterSummaryVm[],
  normalizedSearch: string,
): CharacterSummaryVm[] {
  return characters.filter((char) => {
    if (!normalizedSearch) return true;
    return (
      char.name.toLowerCase().includes(normalizedSearch)
      || char.class.toLowerCase().includes(normalizedSearch)
      || char.race.toLowerCase().includes(normalizedSearch)
      || (char.publicId ?? '').toLowerCase().includes(normalizedSearch)
      || getCharacterCreationOptionLabel(
        sagaTreeRaceOptions,
        normalizeSagaTreeRaceKey(char.race),
      ).toLowerCase().includes(normalizedSearch)
    );
  });
}

export function filterLibraryWorlds(
  worlds: readonly WorldProfileVm[],
  normalizedSearch: string,
): WorldProfileVm[] {
  return worlds.filter(
    (world) =>
      world.name.toLowerCase().includes(normalizedSearch)
      || world.description.toLowerCase().includes(normalizedSearch)
      || world.publicId.toLowerCase().includes(normalizedSearch),
  );
}

export function filterLibraryProjects(
  projects: readonly ProjectSummaryVm[],
  normalizedSearch: string,
): ProjectSummaryVm[] {
  return projects.filter(
    (project) =>
      project.name.toLowerCase().includes(normalizedSearch)
      || (project.description ?? '').toLowerCase().includes(normalizedSearch)
      || project.code.toLowerCase().includes(normalizedSearch)
      || project.publicId.toLowerCase().includes(normalizedSearch)
      || (project.sagaTitle ?? '').toLowerCase().includes(normalizedSearch),
  );
}
