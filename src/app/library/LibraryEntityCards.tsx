/**
 * LibraryEntityCards — World and Character EntityBrowserCard renderers for Library.
 */
import { PencilSimple } from '@phosphor-icons/react';
import { SagaAtlasIcon } from '../../shared/ui';
import { Button } from '../../shared/ui/button';
import type { CharacterSummaryVm } from '../../domains/character';
import type { resolveAvatarSurfaceView } from '../../domains/character/avatar';
import {
  isSagatreeNativePregenName,
  sagatreeNativePregenPortraitUrlByName,
} from '../../domains/character/use-cases/sagatree-native-pregen-portraits';
import {
  getCharacterCreationOptionLabel,
  normalizeSagaTreeRaceKey,
  sagaTreeRaceOptions,
} from '../../domains/rules/sagatree/character-creation';
import type { WorldProfileVm } from '../../domains/world/contracts/world.types';
import { getSpeciesDevelopmentMode } from '../../domains/world/worldModuleRegistry';
import {
  sagatreeNativeWorldCoverUrlByName,
  sagatreeNativeWorldCoverUrlFromModules,
} from '../../domains/world/use-cases/sagatree-native-world-covers';
import { getSpeciesSketchUrl } from '../character';
import { useLocale } from '../../lib/i18n';
import type { EntityBrowserRenderContext } from './EntityBrowser';
import { EntityBrowserCard, type EntityBrowserChip } from './EntityBrowserCard';
import { EntityBrowserCornerMenuTrigger } from './EntityBrowserCornerMenu';
import { SAGATREE_NATIVE_CHIP } from './libraryNativeBadge';
import {
  type LibraryEntityMenuState,
} from './library-helpers';

export function LibraryWorldCard({
  world,
  context,
  worldMenuBusyId,
  entityMenu,
  onToggleWorldMenu,
  onNavigate,
  onEditWorld,
}: {
  readonly world: WorldProfileVm;
  readonly context: EntityBrowserRenderContext;
  readonly worldMenuBusyId: string | null;
  readonly entityMenu: LibraryEntityMenuState | null;
  readonly onToggleWorldMenu: (
    world: WorldProfileVm,
    rect: DOMRect,
    triggerEl: HTMLElement,
  ) => void;
  readonly onNavigate: (path: string) => void;
  readonly onEditWorld: (world: WorldProfileVm) => void;
}) {
  const { t } = useLocale();
  const speciesDevelopmentMode = getSpeciesDevelopmentMode(world.modules);
  const coverUrl =
    sagatreeNativeWorldCoverUrlFromModules(world.modules)
    ?? sagatreeNativeWorldCoverUrlByName(world.name);
  const isNativeWorld = Boolean(coverUrl);
  const menuKey = world.publicId || world.id;
  const menuBusy = worldMenuBusyId === world.id;
  const stopMenuBubble = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
  };
  const worldChips: EntityBrowserChip[] = [
    t('libraryItems.library.world.speciesDevChip', {
      mode: t(`libraryItems.library.speciesDev.${speciesDevelopmentMode}`),
    }),
  ];
  if (isNativeWorld) {
    worldChips.unshift(SAGATREE_NATIVE_CHIP);
  }

  return (
    <EntityBrowserCard
      title={world.name}
      meta={world.description || t('libraryItems.common.noDescription')}
      imageUrl={coverUrl ?? undefined}
      imageFallback={world.name}
      imageAlt={t('libraryItems.library.world.imageAlt', { name: world.name })}
      imageAspect="landscape"
      imageObjectFit="cover"
      imageObjectPosition="center bottom"
      metaChips={worldChips}
      variant={context.variant}
      isCenter={context.isCenter}
      onOpen={
        context.variant === 'list' ||
        context.variant === 'grid' ||
        context.isCenter
          ? () => onEditWorld(world)
          : undefined
      }
      cornerAction={
        <EntityBrowserCornerMenuTrigger
          compact={context.variant === 'list'}
          busy={menuBusy}
          label={t('libraryItems.common.actionsFor', { name: world.name })}
          menuKey={menuKey}
          open={entityMenu?.kind === 'world' && entityMenu.entity.id === world.id}
          onToggle={(rect, triggerEl) => onToggleWorldMenu(world, rect, triggerEl)}
          dataAttr="library-world-menu"
        />
      }
      actions={
        <div className="flex w-full min-w-0 flex-col gap-1.5">
          <Button
            variant="default"
            size="sm"
            className="min-h-11 w-full min-w-0 bg-cyan-600 text-white hover:bg-cyan-500"
            onClick={(event) => {
              stopMenuBubble(event);
              if (world.publicId) {
                onNavigate(`/library/worlds/${encodeURIComponent(world.publicId)}/map`);
              }
            }}
            disabled={!world.publicId}
            data-library-world-map={menuKey}
          >
            <SagaAtlasIcon className="mr-1 h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate text-xs">{t('libraryItems.library.world.mapButton')}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="min-h-11 w-full min-w-0"
            onClick={(event) => {
              stopMenuBubble(event);
              onEditWorld(world);
            }}
            data-library-world-open={menuKey}
          >
            <PencilSimple className="mr-1 h-3 w-3 shrink-0" />
            <span className="truncate text-xs">{t('library.actions.edit')}</span>
          </Button>
        </div>
      }
    />
  );
}

type LibraryTranslator = ReturnType<typeof useLocale>['t'];
type LibraryKey = Parameters<LibraryTranslator>[0];

const SPECIES_I18N_KEY_MAP = new Map<string, LibraryKey>([
  ['human', 'editors.character.speciesName.human'],
  ['elf', 'editors.character.speciesName.elf'],
  ['dwarf', 'editors.character.speciesName.dwarf'],
  ['halfling', 'editors.character.speciesName.halfling'],
  ['orc', 'editors.character.speciesName.orc'],
  ['cyborg', 'editors.character.speciesName.cyborg'],
  ['alien', 'editors.character.speciesName.alien'],
]);

const CLASS_I18N_KEY_MAP = new Map<string, LibraryKey>([
  ['fighter', 'editors.character.archetypeName.fighter'],
  ['kämpfer', 'editors.character.archetypeName.fighter'],
  ['kämpferin', 'editors.character.archetypeName.fighter'],
  ['krieger', 'editors.character.archetypeName.fighter'],
  ['kriegerin', 'editors.character.archetypeName.fighter'],
  ['thinker', 'editors.character.archetypeName.thinker'],
  ['denker', 'editors.character.archetypeName.thinker'],
  ['denkerin', 'editors.character.archetypeName.thinker'],
  ['healer', 'editors.character.archetypeName.healer'],
  ['heiler', 'editors.character.archetypeName.healer'],
  ['heilerin', 'editors.character.archetypeName.healer'],
  ['rebel', 'editors.character.archetypeName.rebel'],
  ['rebell', 'editors.character.archetypeName.rebel'],
  ['rebellin', 'editors.character.archetypeName.rebel'],
  ['diplomat', 'editors.character.archetypeName.diplomat'],
  ['diplomatin', 'editors.character.archetypeName.diplomat'],
  ['zollgesandter', 'editors.character.archetypeName.diplomat'],
]);

export function LibraryCharacterCard({
  char,
  context,
  t,
  characterMenuBusyId,
  entityMenu,
  resolveAvatarSurface,
  onToggleCharacterMenu,
  onOpenEditor,
}: {
  readonly char: CharacterSummaryVm;
  readonly context: EntityBrowserRenderContext;
  readonly t: ReturnType<typeof useLocale>['t'];
  readonly characterMenuBusyId: string | null;
  readonly entityMenu: LibraryEntityMenuState | null;
  readonly resolveAvatarSurface: typeof resolveAvatarSurfaceView;
  readonly onToggleCharacterMenu: (
    char: CharacterSummaryVm,
    rect: DOMRect,
    triggerEl: HTMLElement,
  ) => void;
  readonly onOpenEditor: (characterId: string) => void;
}) {
  const surface = resolveAvatarSurface({
    surface: 'library',
    ref: {
      characterId: char.id,
      displayName: char.name,
      portraitUrl: char.portraitUrl,
    },
  });
  // Prefer owner portrait → Dornhain native art → Spezies-Skizze.
  const nativePortrait = sagatreeNativePregenPortraitUrlByName(char.name);
  const isNativeCharacter = isSagatreeNativePregenName(char.name);
  const imageUrl =
    surface.portraitUrl ?? nativePortrait ?? getSpeciesSketchUrl(char.race || 'human');
  const imageObjectFit = surface.portraitUrl || nativePortrait ? 'cover' : 'contain';
  const menuKey = char.publicId || char.id;
  const menuBusy = characterMenuBusyId === char.id;
  const openEditor = () => onOpenEditor(char.id);
  const stopMenuBubble = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
  };

  const speciesKey = normalizeSagaTreeRaceKey(char.race);
  const speciesLabelKey = SPECIES_I18N_KEY_MAP.get(speciesKey);
  const localizedSpecies = speciesLabelKey
    ? t(speciesLabelKey)
    : getCharacterCreationOptionLabel(sagaTreeRaceOptions, speciesKey);
  const classRaw = (char.class || '').trim();
  const classI18nKey = CLASS_I18N_KEY_MAP.get(classRaw.toLowerCase());
  const localizedClass = classI18nKey ? t(classI18nKey) : (classRaw || '—');

  return (
    <EntityBrowserCard
      title={char.name}
      meta={`${t('editors.character.level')} ${char.level} · ${localizedSpecies} · ${localizedClass}`}
      metaChips={isNativeCharacter ? [SAGATREE_NATIVE_CHIP] : undefined}
      badges={
        char.sheetStatus === 'incomplete'
          ? [{ label: t('libraryItems.library.character.incomplete'), variant: 'destructive' }]
          : undefined
      }
      imageUrl={imageUrl}
      imageAlt={t('libraryItems.library.character.portraitAlt', { name: char.name })}
      imageFallback={char.name}
      imageObjectFit={imageObjectFit}
      imageObjectPosition={imageObjectFit === 'cover' ? 'center 20%' : undefined}
      variant={context.variant}
      isCenter={context.isCenter}
      onOpen={
        context.variant === 'list' ||
        context.variant === 'grid' ||
        context.isCenter
          ? openEditor
          : undefined
      }
      cornerAction={
        <EntityBrowserCornerMenuTrigger
          compact={context.variant === 'list'}
          busy={menuBusy}
          label={t('libraryItems.common.actionsFor', { name: char.name })}
          menuKey={menuKey}
          open={entityMenu?.kind === 'character' && entityMenu.entity.id === char.id}
          onToggle={(rect, triggerEl) => onToggleCharacterMenu(char, rect, triggerEl)}
          dataAttr="library-character-menu"
        />
      }
      actions={
        <Button
          variant="default"
          size="sm"
          className="min-h-11 w-full min-w-0 bg-cyan-600 text-white hover:bg-cyan-500"
          onClick={(event) => {
            stopMenuBubble(event);
            openEditor();
          }}
          data-library-character-open={menuKey}
        >
          <PencilSimple className="mr-1 h-3 w-3 shrink-0" />
          <span className="truncate text-xs">{t('library.actions.edit')}</span>
        </Button>
      }
    />
  );
}
