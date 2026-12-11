/**
 * NpcCreatureCardMenus — the library ⋮ menu for one NPC, reusable on saga cards.
 * Location: src/app/library/npc-creatures/NpcCreatureCardMenus.tsx
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Copy,
  CopySimple,
  Sword,
  Trash,
  UserMinus,
  UserPlus,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  classifyNpcLibraryPromotionAction,
  listBuiltinNpcCreatureDefinitions,
  listCoreNpcCreatureDefinitions,
  planCompactToFullPromotion,
  planTemplateToCharacterPromotion,
  type NpcCreatureCatalogRecord,
  type NpcCreatureDefinition,
} from '../../../domains/npc-creature';
import type { ProjectSummaryVm } from '../../../domains/project/contracts/project.types';
import { deriveStablePublicResourceId } from '../../../domains/resource-id';
import { getAuthenticatedUserId } from '../../../lib/authenticatedUser';
import { useAuth } from '../../../lib/auth-context';
import {
  archiveNpcCreatureDefinition,
  duplicateNpcCreatureDefinition,
  listNpcCreatureDefinitions,
} from '../../../infrastructure/npc-creature/npc-creature-service';
import { projectService } from '../../../infrastructure/project/project-service';
import { setCharacterEditorBootstrap } from '../../character';
import {
  EntityBrowserCornerMenuPortal,
  EntityBrowserCornerMenuTrigger,
  copyPublicIdMenuLabel,
  type EntityBrowserCornerMenuItem,
} from '../EntityBrowserCornerMenu';
import { copyLibraryField } from '../copyLibraryField';
import { useLibraryCornerMenu } from '../useLibraryCornerMenu';
import { NpcCreatureAssignControllerDialog } from './NpcCreatureAssignControllerDialog';
import { NpcCreatureSpawnInstanceDialog } from './NpcCreatureSpawnInstanceDialog';

type NpcCreatureCardMenusProps = {
  onNavigateToCharacterEditor?: () => void;
  /** Removes the saga binding only. The library definition stays. */
  onRemoveFromSaga?: (definitionId: string) => Promise<void> | void;
  children: (triggerFor: (definitionId: string) => ReactNode) => ReactNode;
};

function localRecord(definition: NpcCreatureDefinition): NpcCreatureCatalogRecord {
  return {
    definition,
    status: 'active',
    ownerUserId: '',
    worldProfileId: null,
    publicId: deriveStablePublicResourceId('npcCreature', definition.id),
  };
}

export function NpcCreatureCardMenus({
  onNavigateToCharacterEditor,
  onRemoveFromSaga,
  children,
}: NpcCreatureCardMenusProps) {
  const { user } = useAuth();
  const [recordsById, setRecordsById] = useState<ReadonlyMap<string, NpcCreatureCatalogRecord>>(
    () => new Map(),
  );
  const [gmProjects, setGmProjects] = useState<readonly ProjectSummaryVm[]>([]);
  const [menuRecord, setMenuRecord] = useState<NpcCreatureCatalogRecord | null>(null);
  const [assignDefinition, setAssignDefinition] = useState<NpcCreatureDefinition | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [spawnDefinition, setSpawnDefinition] = useState<NpcCreatureDefinition | null>(null);
  const [spawnOpen, setSpawnOpen] = useState(false);
  const menu = useLibraryCornerMenu();

  useEffect(() => {
    let cancelled = false;
    void listNpcCreatureDefinitions()
      .then((persisted) => {
        if (cancelled) return;
        const byId = new Map<string, NpcCreatureCatalogRecord>();
        for (const definition of [
          ...listCoreNpcCreatureDefinitions(),
          ...listBuiltinNpcCreatureDefinitions(),
        ]) {
          byId.set(definition.id, localRecord(definition));
        }
        for (const record of persisted) byId.set(record.definition.id, record);
        setRecordsById(byId);
      })
      .catch(() => {
        if (!cancelled) setRecordsById(new Map());
      });
    void projectService.getUserProjectSummaries().then((projects) => {
      if (cancelled) return;
      setGmProjects(
        projects.filter(
          (project) =>
            project.status === 'active'
            && Boolean(user?.id)
            && project.gmUserId === user?.id,
        ),
      );
    }).catch(() => {
      if (!cancelled) setGmProjects([]);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const closeMenu = useCallback(() => {
    menu.close();
    setMenuRecord(null);
  }, [menu]);

  const openEditor = () => {
    if (onNavigateToCharacterEditor) {
      onNavigateToCharacterEditor();
      return;
    }
    toast.error('Charakter-Editor ist nicht verfügbar.');
  };

  const triggerFor = (definitionId: string): ReactNode => {
    const record = recordsById.get(definitionId);
    if (!record) return null;
    const menuKey = record.publicId || record.definition.id;
    return (
      <EntityBrowserCornerMenuTrigger
        compact
        busy={menu.busyKey === menuKey}
        label={`Aktionen für ${record.definition.name}`}
        menuKey={menuKey}
        open={menu.isOpen(menuKey)}
        dataAttr="library-npc-menu"
        onToggle={(rect, triggerEl) => {
          const wasOpen = menu.isOpen(menuKey);
          menu.toggle(menuKey, rect, triggerEl);
          setMenuRecord(wasOpen ? null : record);
        }}
      />
    );
  };

  const items = (): EntityBrowserCornerMenuItem[] => {
    if (!menuRecord) return [];
    const definition = menuRecord.definition;
    const promotion = classifyNpcLibraryPromotionAction(definition);
    const next: EntityBrowserCornerMenuItem[] = [
      {
        id: 'copy-id',
        label: copyPublicIdMenuLabel('NPC-ID', menuRecord.publicId),
        icon: <Copy className="size-4 shrink-0" aria-hidden />,
        disabled: !menuRecord.publicId,
        onSelect: () => void copyLibraryField('NPC-ID', menuRecord.publicId ?? ''),
      },
      {
        id: 'duplicate',
        label: 'NPC duplizieren',
        icon: <CopySimple className="size-4 shrink-0" aria-hidden />,
        onSelect: () => {
          const menuKey = menuRecord.publicId || definition.id;
          menu.setBusyKey(menuKey);
          void duplicateNpcCreatureDefinition(definition.id, definition)
            .then((created) => {
              toast.success(`NPC dupliziert${created.publicId ? ` (${created.publicId})` : ''}`);
            })
            .catch((err: unknown) => {
              toast.error(err instanceof Error ? err.message : 'Duplizieren fehlgeschlagen');
            })
            .finally(() => menu.setBusyKey(null));
        },
      },
    ];
    if (gmProjects.length > 0) {
      next.push({
        id: 'spawn',
        label: 'Zu einer weiteren Saga hinzufügen',
        icon: <Sword className="size-4 shrink-0" aria-hidden />,
        onSelect: () => {
          setSpawnDefinition(definition);
          setSpawnOpen(true);
        },
      });
    }
    if (promotion === 'template-to-character') {
      next.push({
        id: 'template-to-character',
        label: 'Charakter daraus erstellen',
        icon: <UserPlus className="size-4 shrink-0" aria-hidden />,
        onSelect: () => {
          const result = planTemplateToCharacterPromotion(definition);
          if (result.ok === false) {
            toast.error(result.message);
            return;
          }
          setCharacterEditorBootstrap({ kind: 'npc-promotion', plan: result.plan });
          openEditor();
        },
      });
    } else if (promotion === 'compact-to-full') {
      next.push({
        id: 'compact-to-full',
        label: 'Als vollständigen Charakter ausbauen',
        icon: <UserPlus className="size-4 shrink-0" aria-hidden />,
        onSelect: () => {
          void (async () => {
            try {
              const userId = await getAuthenticatedUserId();
              const result = planCompactToFullPromotion(menuRecord, {
                userId,
                editableWorldProfileIds:
                  menuRecord.worldProfileId && definition.scope === 'world'
                    ? [menuRecord.worldProfileId]
                    : [],
              });
              if (result.ok === false) {
                toast.error(result.message);
                return;
              }
              setCharacterEditorBootstrap({ kind: 'npc-promotion', plan: result.plan });
              openEditor();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'Ausbauen nicht möglich.');
            }
          })();
        },
      });
    } else if (promotion === 'controller-assign' && gmProjects.length > 0) {
      next.push({
        id: 'assign-controller',
        label: 'Spieler zuweisen',
        icon: <UserPlus className="size-4 shrink-0" aria-hidden />,
        onSelect: () => {
          setAssignDefinition(definition);
          setAssignOpen(true);
        },
      });
    }
    if (onRemoveFromSaga) {
      next.push({
        id: 'remove-from-saga',
        label: 'NPC/Kreatur aus Saga entfernen',
        icon: <UserMinus className="size-4 shrink-0" aria-hidden />,
        destructive: true,
        separatorBefore: true,
        onSelect: () => {
          if (
            !confirm(
              `„${definition.name}“ aus dieser Saga entfernen? In der Bibliothek bleibt die Figur erhalten.`,
            )
          ) {
            return;
          }
          const menuKey = menuRecord.publicId || definition.id;
          menu.setBusyKey(menuKey);
          void Promise.resolve(onRemoveFromSaga(definition.id))
            .then(() => toast.success('Aus der Saga entfernt'))
            .catch((err: unknown) => {
              toast.error(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen');
            })
            .finally(() => menu.setBusyKey(null));
        },
      });
    }
    if (definition.scope === 'personal' || definition.scope === 'world') {
      next.push({
        id: 'archive',
        label: 'NPC archivieren',
        icon: <Trash className="size-4 shrink-0" aria-hidden />,
        destructive: true,
        separatorBefore: true,
        onSelect: () => {
          if (!confirm(`„${definition.name}“ archivieren?`)) return;
          const menuKey = menuRecord.publicId || definition.id;
          menu.setBusyKey(menuKey);
          void archiveNpcCreatureDefinition(definition.id)
            .then(() => toast.success('NPC/Kreatur archiviert'))
            .catch((err: unknown) => {
              toast.error(err instanceof Error ? err.message : 'Archivieren fehlgeschlagen');
            })
            .finally(() => menu.setBusyKey(null));
        },
      });
    }
    return next;
  };

  return (
    <>
      {children(triggerFor)}
      {menu.anchor && menuRecord ? (
        <EntityBrowserCornerMenuPortal
          anchor={menu.anchor}
          busy={menu.busyKey === menu.anchor.menuKey}
          dataAttr="library-npc-menu"
          contentDataAttr="library-npc-menu-content"
          onClose={closeMenu}
          items={items()}
        />
      ) : null}
      <NpcCreatureAssignControllerDialog
        open={assignOpen}
        onOpenChange={(open) => {
          setAssignOpen(open);
          if (!open) setAssignDefinition(null);
        }}
        definition={assignDefinition}
        gmProjects={gmProjects}
      />
      <NpcCreatureSpawnInstanceDialog
        open={spawnOpen}
        onOpenChange={(open) => {
          setSpawnOpen(open);
          if (!open) setSpawnDefinition(null);
        }}
        definition={spawnDefinition}
        gmProjects={gmProjects}
      />
    </>
  );
}
