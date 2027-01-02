/**
 * LibraryEntityModals — Saga duplicate dialog and corner action menu portals for Library.
 */
import { ArrowCounterClockwise, Copy, CopySimple, Trash } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../shared/ui/dialog';
import type { CharacterSummaryVm } from '../../domains/character';
import type { ProjectSummaryVm } from '../../domains/project/contracts/project.types';
import { isSagaGmRole, normalizeSagaRole } from '../../domains/saga/roles';
import type { WorldProfileVm } from '../../domains/world/contracts/world.types';
import type { useLocale } from '../../lib/i18n';
import {
  copyPublicIdMenuLabel,
  EntityBrowserCornerMenuPortal,
  type EntityBrowserCornerMenuItem,
} from './EntityBrowserCornerMenu';
import type { LibraryEntityMenuState } from './library-helpers';

export function LibraryEntityModals({
  t,
  userId,
  duplicateTarget,
  sagaMenuBusyId,
  worldMenuBusyId,
  characterMenuBusyId,
  entityMenu,
  onCloseDuplicate,
  onDuplicateSagaRun,
  onCloseEntityMenu,
  onCopyField,
  onSetDuplicateTarget,
  onDeleteSagaRun,
  onDuplicateWorld,
  onDeleteWorld,
  onDuplicateCharacter,
  onDeleteCharacter,
}: {
  readonly t: ReturnType<typeof useLocale>['t'];
  readonly userId: string | undefined;
  readonly duplicateTarget: ProjectSummaryVm | null;
  readonly sagaMenuBusyId: string | null;
  readonly worldMenuBusyId: string | null;
  readonly characterMenuBusyId: string | null;
  readonly entityMenu: LibraryEntityMenuState | null;
  readonly onCloseDuplicate: () => void;
  readonly onDuplicateSagaRun: (project: ProjectSummaryVm, mode: 'fresh' | 'with_progress') => void;
  readonly onCloseEntityMenu: () => void;
  readonly onCopyField: (label: string, value: string) => void;
  readonly onSetDuplicateTarget: (project: ProjectSummaryVm) => void;
  readonly onDeleteSagaRun: (project: ProjectSummaryVm) => void;
  readonly onDuplicateWorld: (world: WorldProfileVm) => void;
  readonly onDeleteWorld: (world: WorldProfileVm) => void;
  readonly onDuplicateCharacter: (char: CharacterSummaryVm) => void;
  readonly onDeleteCharacter: (char: CharacterSummaryVm) => void;
}) {
  return (
    <>
      <Dialog
        open={duplicateTarget !== null}
        onOpenChange={(open) => {
          if (!open && sagaMenuBusyId === null) onCloseDuplicate();
        }}
      >
        <DialogContent className="max-w-md" data-library-saga-duplicate-dialog>
          <DialogHeader>
            <DialogTitle>{t('library.duplicate.title')}</DialogTitle>
            <DialogDescription>
              {duplicateTarget
                ? t('library.duplicate.descriptionNamed', {
                    name: duplicateTarget.sagaTitle?.trim() || duplicateTarget.name,
                  })
                : t('library.duplicate.descriptionDefault')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
            <Button
              type="button"
              className="min-h-11 w-full justify-start gap-2"
              disabled={!duplicateTarget || sagaMenuBusyId === duplicateTarget.id}
              onClick={() => {
                if (duplicateTarget) onDuplicateSagaRun(duplicateTarget, 'with_progress');
              }}
              data-library-saga-duplicate-progress
            >
              <CopySimple className="size-4 shrink-0" aria-hidden="true" />
              {t('library.duplicate.withProgress')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full justify-start gap-2"
              disabled={!duplicateTarget || sagaMenuBusyId === duplicateTarget.id}
              onClick={() => {
                if (duplicateTarget) onDuplicateSagaRun(duplicateTarget, 'fresh');
              }}
              data-library-saga-duplicate-fresh
            >
              <ArrowCounterClockwise className="size-4 shrink-0" aria-hidden="true" />
              {t('library.duplicate.fresh')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 w-full"
              disabled={Boolean(duplicateTarget && sagaMenuBusyId === duplicateTarget.id)}
              onClick={onCloseDuplicate}
            >
              {t('library.actions.cancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {entityMenu?.kind === 'saga' ? (
        <EntityBrowserCornerMenuPortal
          anchor={entityMenu.anchor}
          busy={sagaMenuBusyId === entityMenu.entity.id}
          dataAttr="library-saga-menu"
          contentDataAttr="library-saga-menu-content"
          onClose={onCloseEntityMenu}
          items={(() => {
            const project = entityMenu.entity;
            const isGm =
              project.selfRole !== undefined
                ? isSagaGmRole(normalizeSagaRole(project.selfRole))
                : Boolean(userId) && project.gmUserId === userId;
            const canDuplicate = isGm && Boolean(project.sagaId && project.sagaVersionId);
            const items: EntityBrowserCornerMenuItem[] = [
              {
                id: 'copy-id',
                label: copyPublicIdMenuLabel(t('libraryItems.library.idLabel.saga'), project.publicId),
                icon: <Copy className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => onCopyField(t('libraryItems.library.idLabel.saga'), project.publicId),
              },
            ];
            if (canDuplicate) {
              items.push({
                id: 'duplicate',
                label: t('library.menu.sagaDuplicate'),
                icon: <CopySimple className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => onSetDuplicateTarget(project),
              });
            }
            if (isGm) {
              items.push({
                id: 'delete',
                label: t('library.menu.sagaDelete'),
                icon: <Trash className="size-4 shrink-0" aria-hidden="true" />,
                destructive: true,
                separatorBefore: true,
                onSelect: () => onDeleteSagaRun(project),
              });
            }
            return items;
          })()}
        />
      ) : null}

      {entityMenu?.kind === 'world' ? (
        <EntityBrowserCornerMenuPortal
          anchor={entityMenu.anchor}
          busy={worldMenuBusyId === entityMenu.entity.id}
          dataAttr="library-world-menu"
          contentDataAttr="library-world-menu-content"
          onClose={onCloseEntityMenu}
          items={[
            {
              id: 'copy-id',
              label: copyPublicIdMenuLabel(t('libraryItems.library.idLabel.world'), entityMenu.entity.publicId),
              icon: <Copy className="size-4 shrink-0" aria-hidden="true" />,
              disabled: !entityMenu.entity.publicId,
              onSelect: () => onCopyField(t('libraryItems.library.idLabel.world'), entityMenu.entity.publicId),
            },
            {
              id: 'duplicate',
              label: t('library.menu.worldDuplicate'),
              icon: <CopySimple className="size-4 shrink-0" aria-hidden="true" />,
              onSelect: () => onDuplicateWorld(entityMenu.entity),
            },
            {
              id: 'delete',
              label: t('library.menu.worldDelete'),
              icon: <Trash className="size-4 shrink-0" aria-hidden="true" />,
              destructive: true,
              separatorBefore: true,
              onSelect: () => onDeleteWorld(entityMenu.entity),
            },
          ]}
        />
      ) : null}

      {entityMenu?.kind === 'character' ? (
        <EntityBrowserCornerMenuPortal
          anchor={entityMenu.anchor}
          busy={characterMenuBusyId === entityMenu.entity.id}
          dataAttr="library-character-menu"
          contentDataAttr="library-character-menu-content"
          onClose={onCloseEntityMenu}
          items={[
            {
              id: 'copy-id',
              label: copyPublicIdMenuLabel(t('libraryItems.library.idLabel.character'), entityMenu.entity.publicId),
              icon: <Copy className="size-4 shrink-0" aria-hidden="true" />,
              disabled: !entityMenu.entity.publicId,
              onSelect: () => onCopyField(t('libraryItems.library.idLabel.character'), entityMenu.entity.publicId ?? ''),
            },
            {
              id: 'duplicate',
              label: t('library.menu.characterDuplicate'),
              icon: <CopySimple className="size-4 shrink-0" aria-hidden="true" />,
              onSelect: () => onDuplicateCharacter(entityMenu.entity),
            },
            {
              id: 'delete',
              label: t('library.menu.characterDelete'),
              icon: <Trash className="size-4 shrink-0" aria-hidden="true" />,
              destructive: true,
              separatorBefore: true,
              onSelect: () => onDeleteCharacter(entityMenu.entity),
            },
          ]}
        />
      ) : null}
    </>
  );
}
