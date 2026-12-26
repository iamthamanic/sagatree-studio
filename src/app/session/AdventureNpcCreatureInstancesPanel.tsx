/**
 * AdventureNpcCreatureInstancesPanel — list/edit/remove adventure NPC instances (#201).
 * Used in Gamemaster / adventure context. German UI.
 * Location: src/app/session/AdventureNpcCreatureInstancesPanel.tsx
 */
import { useCallback, useEffect, useState } from 'react';
import {
  CircleNotch,
  Plus,
  ArrowsClockwise,
  Trash,
  Users
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useLocale, type I18nContextValue } from '../../lib/i18n';
import type {
  NpcCreatureInstance,
  NpcCreatureInstanceKind,
} from '../../domains/npc-creature';
import type { ProjectMemberDto, ProjectSummaryVm } from '../../domains/project/contracts/project.types';
import {
  listNpcCreatureInstances,
  removeNpcCreatureInstance,
  spawnNpcCreatureInstance,
  updateNpcCreatureInstanceRuntime,
} from '../../infrastructure/npc-creature/npc-creature-service';
import {
  listBuiltinNpcCreatureDefinitions,
  listCoreNpcCreatureDefinitions,
} from '../../domains/npc-creature';
import { projectMemberService } from '../../infrastructure/project/project-member-service';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import { Textarea } from '../../shared/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../shared/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../shared/ui/select';

const UNASSIGNED_VALUE = '__unassigned__';

export interface AdventureNpcCreatureInstancesPanelProps {
  /** Active campaigns where the current user is GM. */
  gmProjects: readonly ProjectSummaryVm[];
  /** Optional preselected project (e.g. current adventure). */
  initialProjectId?: string | null;
}

function kindLabel(kind: NpcCreatureInstanceKind, t: I18nContextValue['t']): string {
  return kind === 'persistent'
    ? t('sagaSession.adventure.instances.kindPersistent')
    : t('sagaSession.adventure.instances.kindGeneric');
}

export function AdventureNpcCreatureInstancesPanel({
  gmProjects,
  initialProjectId = null,
}: AdventureNpcCreatureInstancesPanelProps) {
  const { t } = useLocale();
  const [projectId, setProjectId] = useState(initialProjectId ?? '');
  const [instances, setInstances] = useState<NpcCreatureInstance[]>([]);
  const [members, setMembers] = useState<ProjectMemberDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [spawnOpen, setSpawnOpen] = useState(false);
  const [spawnDefinitionId, setSpawnDefinitionId] = useState('');
  const [spawnKind, setSpawnKind] = useState<NpcCreatureInstanceKind>('generic');
  const [spawning, setSpawning] = useState(false);
  const [editInstance, setEditInstance] = useState<NpcCreatureInstance | null>(null);
  const [editHp, setEditHp] = useState('0');
  const [editConditions, setEditConditions] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editController, setEditController] = useState(UNASSIGNED_VALUE);
  const [savingEdit, setSavingEdit] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const catalogOptions = [
    ...listCoreNpcCreatureDefinitions(),
    ...listBuiltinNpcCreatureDefinitions(),
  ];

  useEffect(() => {
    if (initialProjectId) {
      setProjectId(initialProjectId);
      return;
    }
    if (!projectId && gmProjects.length === 1) {
      setProjectId(gmProjects[0].id);
    }
  }, [initialProjectId, gmProjects, projectId]);

  const refresh = useCallback(async () => {
    if (!projectId) {
      setInstances([]);
      setMembers([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [rows, memberRows] = await Promise.all([
        listNpcCreatureInstances(projectId),
        projectMemberService.getMembers(projectId),
      ]);
      setInstances(rows);
      setMembers(memberRows.filter((row) => row.status === 'active'));
    } catch (err) {
      console.error('Adventure instances load failed:', err);
      setError(
        err instanceof Error ? err.message : t('sagaSession.adventure.instances.loadError'),
      );
      setInstances([]);
    } finally {
      setLoading(false);
    }
  }, [projectId, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const openEdit = (instance: NpcCreatureInstance) => {
    setEditInstance(instance);
    setEditHp(String(instance.runtime.currentHp));
    setEditConditions(instance.runtime.conditions.join(', '));
    setEditNotes(instance.runtime.encounterNotes);
    setEditController(instance.runtime.temporaryControllerUserId ?? UNASSIGNED_VALUE);
  };

  const handleSaveEdit = async () => {
    if (!editInstance) return;
    const hp = Number(editHp);
    if (!Number.isFinite(hp) || hp < 0) {
      toast.error(t('sagaSession.adventure.instances.hpValidationError'));
      return;
    }
    setSavingEdit(true);
    try {
      const conditions = editConditions
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      const updated = await updateNpcCreatureInstanceRuntime({
        instance: editInstance,
        patch: {
          currentHp: Math.floor(hp),
          conditions,
          encounterNotes: editNotes,
          temporaryControllerUserId:
            editController === UNASSIGNED_VALUE ? null : editController,
        },
        activeMemberUserIds: members.map((member) => member.user_id),
      });
      setInstances((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      toast.success(t('sagaSession.adventure.instances.runtimeSaved'));
      setEditInstance(null);
    } catch (err) {
      console.error('Instance runtime save failed:', err);
      toast.error(
        err instanceof Error ? err.message : t('sagaSession.adventure.instances.runtimeSaveError'),
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRemove = async (instance: NpcCreatureInstance) => {
    const confirmed = window.confirm(
      t('sagaSession.adventure.instances.removeConfirm', { name: instance.displayName }),
    );
    if (!confirmed) return;
    setRemovingId(instance.id);
    try {
      await removeNpcCreatureInstance(instance.id);
      setInstances((prev) => prev.filter((row) => row.id !== instance.id));
      toast.success(t('sagaSession.adventure.instances.removed'));
    } catch (err) {
      console.error('Remove instance failed:', err);
      toast.error(
        err instanceof Error ? err.message : t('sagaSession.adventure.instances.removeError'),
      );
    } finally {
      setRemovingId(null);
    }
  };

  const handleSpawn = async () => {
    if (!projectId || !spawnDefinitionId) {
      toast.error(t('sagaSession.adventure.instances.spawnMissingSelection'));
      return;
    }
    setSpawning(true);
    try {
      const created = await spawnNpcCreatureInstance({
        projectId,
        definitionId: spawnDefinitionId,
        instanceKind: spawnKind,
        activeMemberUserIds: members.map((member) => member.user_id),
      });
      setInstances((prev) => [created, ...prev]);
      toast.success(t('sagaSession.adventure.instances.spawned', { name: created.displayName }));
      setSpawnOpen(false);
      setSpawnDefinitionId('');
      setSpawnKind('generic');
    } catch (err) {
      console.error('Panel spawn failed:', err);
      toast.error(
        err instanceof Error ? err.message : t('sagaSession.adventure.instances.spawnError'),
      );
    } finally {
      setSpawning(false);
    }
  };

  if (gmProjects.length === 0) {
    return (
      <div
        className="rounded-lg border border-border/60 px-4 py-10 text-center"
        data-npc-adventure-instances
        data-npc-adventure-instances-empty-gm
      >
        <Users className="mx-auto mb-3 size-10 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">
          {t('sagaSession.adventure.instances.gmRequired')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-npc-adventure-instances>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2 flex-1">
          <Label htmlFor="npc-adventure-project">{t('sagaSession.adventure.instances.adventureLabel')}</Label>
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger
              id="npc-adventure-project"
              className="h-11 min-h-11"
              data-npc-adventure-project
            >
              <SelectValue placeholder={t('sagaSession.adventure.instances.adventurePlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              {gmProjects.map((project) => (
                <SelectItem key={project.id} value={project.id}>
                  {project.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 min-h-11"
            onClick={() => void refresh()}
            disabled={!projectId || loading}
            aria-label={t('sagaSession.adventure.instances.reloadAria')}
          >
            <ArrowsClockwise className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            className="h-11 min-h-11"
            onClick={() => setSpawnOpen(true)}
            disabled={!projectId}
            data-npc-adventure-spawn-open
          >
            <Plus className="mr-2 size-4" aria-hidden="true" />
            {t('sagaSession.adventure.instances.addFigure')}
          </Button>
        </div>
      </div>

      {error ? (
        <div
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-8 text-center"
          role="alert"
          data-npc-adventure-instances-error
        >
          <p className="mb-3 text-sm text-destructive">{error}</p>
          <Button
            type="button"
            variant="outline"
            className="h-11 min-h-11"
            onClick={() => void refresh()}
          >
            {t('common.actions.retry')}
          </Button>
        </div>
      ) : loading ? (
        <div
          className="flex items-center justify-center py-12"
          aria-busy="true"
          aria-label={t('sagaSession.adventure.instances.loadingAria')}
          data-npc-adventure-instances-loading
        >
          <CircleNotch className="size-8 animate-spin text-muted-foreground" />
        </div>
      ) : !projectId ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {t('sagaSession.adventure.instances.selectAdventureHint')}
        </p>
      ) : instances.length === 0 ? (
        <div
          className="rounded-lg border border-dashed border-border px-4 py-10 text-center"
          data-npc-adventure-instances-empty
        >
          <Users className="mx-auto mb-3 size-10 text-muted-foreground" aria-hidden="true" />
          <p className="mb-1 text-muted-foreground">{t('sagaSession.adventure.instances.emptyTitle')}</p>
          <p className="mb-4 text-sm text-muted-foreground">
            {t('sagaSession.adventure.instances.emptyHint')}
          </p>
          <Button
            type="button"
            className="h-11 min-h-11"
            onClick={() => setSpawnOpen(true)}
            data-npc-adventure-spawn-empty
          >
            <Plus className="mr-2 size-4" aria-hidden="true" />
            {t('sagaSession.adventure.instances.addFirstFigure')}
          </Button>
        </div>
      ) : (
        <ul className="space-y-2" data-npc-adventure-instances-list>
          {instances.map((instance) => (
            <li
              key={instance.id}
              className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card/40 p-3 sm:flex-row sm:items-center sm:justify-between"
              data-npc-adventure-instance-row
              data-instance-id={instance.id}
            >
              <div className="min-w-0 space-y-1">
                <p className="truncate font-medium">{instance.displayName}</p>
                <p className="text-xs text-muted-foreground">
                  {kindLabel(instance.instanceKind, t)}
                  {' · '}
                  {t('sagaSession.adventure.instances.hpSummary', {
                    current: instance.runtime.currentHp,
                    max: instance.snapshot.maxHealth,
                  })}
                  {instance.runtime.conditions.length > 0
                    ? ` · ${instance.runtime.conditions.join(', ')}`
                    : ''}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-11 min-h-11 flex-1 sm:flex-none"
                  onClick={() => openEdit(instance)}
                  data-npc-adventure-instance-open
                >
                  {t('sagaSession.adventure.instances.openButton')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-11 min-h-11"
                  aria-label={t('sagaSession.adventure.instances.removeAria', { name: instance.displayName })}
                  onClick={() => void handleRemove(instance)}
                  disabled={removingId === instance.id}
                  data-npc-adventure-instance-remove
                >
                  {removingId === instance.id ? (
                    <CircleNotch className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash className="size-4 text-destructive" aria-hidden="true" />
                  )}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={spawnOpen} onOpenChange={setSpawnOpen}>
        <DialogContent className="sm:max-w-md" data-npc-adventure-spawn-dialog>
          <DialogHeader>
            <DialogTitle>{t('sagaSession.adventure.instances.addFigure')}</DialogTitle>
            <DialogDescription>
              {t('sagaSession.adventure.instances.spawnDescription')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="npc-adventure-spawn-def">{t('sagaSession.adventure.instances.templateLabel')}</Label>
              <Select value={spawnDefinitionId} onValueChange={setSpawnDefinitionId}>
                <SelectTrigger
                  id="npc-adventure-spawn-def"
                  className="h-11 min-h-11"
                  data-npc-adventure-spawn-definition
                >
                  <SelectValue placeholder={t('sagaSession.adventure.instances.templatePlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {catalogOptions.map((definition) => (
                    <SelectItem key={definition.id} value={definition.id}>
                      {definition.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="npc-adventure-spawn-kind">{t('sagaSession.adventure.instances.instanceTypeLabel')}</Label>
              <Select
                value={spawnKind}
                onValueChange={(value) =>
                  setSpawnKind(value === 'persistent' ? 'persistent' : 'generic')
                }
              >
                <SelectTrigger
                  id="npc-adventure-spawn-kind"
                  className="h-11 min-h-11"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="generic">{t('sagaSession.adventure.instances.kindGeneric')}</SelectItem>
                  <SelectItem value="persistent">{t('sagaSession.adventure.instances.kindUniquePersistent')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 min-h-11"
              onClick={() => setSpawnOpen(false)}
              disabled={spawning}
            >
              {t('common.actions.cancel')}
            </Button>
            <Button
              type="button"
              className="h-11 min-h-11"
              onClick={() => void handleSpawn()}
              disabled={spawning || !spawnDefinitionId}
              data-npc-adventure-spawn-submit
            >
              {spawning ? (
                <>
                  <CircleNotch className="mr-2 size-4 animate-spin" aria-hidden="true" />
                  {t('sagaSession.adventure.instances.adding')}
                </>
              ) : (
                t('sagaSession.adventure.instances.addButton')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(editInstance)}
        onOpenChange={(open) => {
          if (!open) setEditInstance(null);
        }}
      >
        <DialogContent className="sm:max-w-md" data-npc-adventure-instance-editor>
          <DialogHeader>
            <DialogTitle>{editInstance?.displayName ?? t('sagaSession.adventure.instances.defaultTitle')}</DialogTitle>
            <DialogDescription>
              {t('sagaSession.adventure.instances.editDescription')}
            </DialogDescription>
          </DialogHeader>
          {editInstance ? (
            <div className="space-y-4 py-2">
              <p className="text-xs text-muted-foreground">
                {t('sagaSession.adventure.instances.snapshotMeta', {
                  name: editInstance.snapshot.name,
                  maxHp: editInstance.snapshot.maxHealth,
                  level: editInstance.snapshot.level,
                })}
              </p>
              <div className="space-y-2">
                <Label htmlFor="npc-instance-hp">{t('sagaSession.adventure.instances.currentHpLabel')}</Label>
                <Input
                  id="npc-instance-hp"
                  type="number"
                  min={0}
                  max={9999}
                  className="h-11 min-h-11"
                  value={editHp}
                  onChange={(event) => setEditHp(event.target.value)}
                  data-npc-instance-hp
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="npc-instance-conditions">{t('sagaSession.adventure.instances.conditionsLabel')}</Label>
                <Input
                  id="npc-instance-conditions"
                  className="h-11 min-h-11"
                  value={editConditions}
                  onChange={(event) => setEditConditions(event.target.value)}
                  placeholder={t('sagaSession.adventure.instances.conditionsPlaceholder')}
                  data-npc-instance-conditions
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="npc-instance-temp-controller">{t('sagaSession.adventure.instances.tempControllerLabel')}</Label>
                <Select value={editController} onValueChange={setEditController}>
                  <SelectTrigger
                    id="npc-instance-temp-controller"
                    className="h-11 min-h-11"
                    data-npc-instance-temp-controller
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNASSIGNED_VALUE}>{t('sagaSession.adventure.instances.gamemasterOption')}</SelectItem>
                    {members.map((member) => (
                      <SelectItem key={member.user_id} value={member.user_id}>
                        {member.user_id.slice(0, 8)}…
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="npc-instance-notes">{t('sagaSession.adventure.instances.encounterNotesLabel')}</Label>
                <Textarea
                  id="npc-instance-notes"
                  rows={3}
                  value={editNotes}
                  onChange={(event) => setEditNotes(event.target.value)}
                  data-npc-instance-notes
                />
              </div>
            </div>
          ) : null}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 min-h-11"
              onClick={() => setEditInstance(null)}
              disabled={savingEdit}
            >
              {t('common.actions.cancel')}
            </Button>
            <Button
              type="button"
              className="h-11 min-h-11"
              onClick={() => void handleSaveEdit()}
              disabled={savingEdit}
              data-npc-instance-save
            >
              {savingEdit ? (
                <>
                  <CircleNotch className="mr-2 size-4 animate-spin" aria-hidden="true" />
                  {t('sagaSession.adventure.instances.saving')}
                </>
              ) : (
                t('common.actions.save')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
