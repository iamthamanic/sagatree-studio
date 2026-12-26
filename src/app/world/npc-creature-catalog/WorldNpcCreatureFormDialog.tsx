/**
 * WorldNpcCreatureFormDialog — compact create/edit for world-scoped NPC/creature
 * definitions inside the world editor (#199). Reuses domain assemble/validate.
 * Location: src/app/world/npc-creature-catalog/WorldNpcCreatureFormDialog.tsx
 */
import { useEffect, useState } from 'react';
import { useLocale } from '../../../lib/i18n';
import {
  assembleNpcCreatureDefinition,
  NPC_CREATURE_CATEGORIES,
  validateNpcCreatureDefinition,
  type NpcCreatureCatalogRecord,
  type NpcCreatureCategory,
  type NpcCreatureDefinition,
  type NpcCreatureDefinitionWriteDraft,
  type NpcCreatureKind,
} from '../../../domains/npc-creature';
import {
  normalizeCombatRoleForProfile,
  type SagaTreeCombatProfile,
  type SagaTreeCombatRole,
  type SagaTreeNpcLevel,
} from '../../../domains/rules/sagatree/npc-creature-power';
import {
  createNpcCreatureDefinition,
  updateNpcCreatureDefinition,
} from '../../../infrastructure/npc-creature/npc-creature-service';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { Textarea } from '../../../shared/ui/textarea';

const COMBAT_PROFILES: readonly SagaTreeCombatProfile[] = [
  'noncombat',
  'balanced',
  'tough',
  'offensive',
  'mobile',
  'ranged',
  'control_support',
];

const COMBAT_ROLES: readonly SagaTreeCombatRole[] = ['standard', 'elite', 'boss'];
const LEVELS = Array.from({ length: 20 }, (_, index) => (index + 1) as SagaTreeNpcLevel);

export interface WorldNpcCreatureFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  worldProfileId: string;
  editing: NpcCreatureCatalogRecord | null;
  template: NpcCreatureDefinition | null;
  onSaved: () => void;
}

function draftFromDefinition(definition: NpcCreatureDefinition): NpcCreatureDefinitionWriteDraft {
  return {
    name: definition.name,
    description: definition.description,
    kind: definition.kind,
    category: definition.category,
    sheetMode: definition.sheetMode,
    level: definition.level,
    combatProfile: definition.combatProfile,
    combatRole: definition.combatRole,
    tags: [...definition.tags],
    notes: definition.notes,
    portraitAssetKey: definition.portraitAssetKey,
    statOverrides: definition.statOverrides,
    combatDetails: definition.combatDetails,
    detailExtras: definition.detailExtras,
    fullSheet: definition.fullSheet,
  };
}

export function WorldNpcCreatureFormDialog({
  open,
  onOpenChange,
  worldProfileId,
  editing,
  template,
  onSaved,
}: WorldNpcCreatureFormDialogProps) {
  const { t } = useLocale();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<NpcCreatureKind>('npc');
  const [category, setCategory] = useState<NpcCreatureCategory>('npc');
  const [level, setLevel] = useState<SagaTreeNpcLevel>(1);
  const [combatProfile, setCombatProfile] = useState<SagaTreeCombatProfile>('balanced');
  const [combatRole, setCombatRole] = useState<SagaTreeCombatRole>('standard');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const source = editing?.definition ?? template;
    if (source) {
      const draft = draftFromDefinition(source);
      setName(draft.name);
      setDescription(draft.description);
      setKind(draft.kind);
      setCategory(draft.category);
      setLevel(draft.level);
      setCombatProfile(draft.combatProfile);
      setCombatRole(draft.combatRole);
    } else {
      setName('');
      setDescription('');
      setKind('npc');
      setCategory('npc');
      setLevel(1);
      setCombatProfile('balanced');
      setCombatRole('standard');
    }
    setFormError(null);
  }, [open, editing, template]);

  useEffect(() => {
    if (combatProfile === 'noncombat') {
      setCombatRole('standard');
    }
  }, [combatProfile]);

  const handleSave = async () => {
    setFormError(null);
    const role = normalizeCombatRoleForProfile(combatProfile, combatRole);
    const draft: NpcCreatureDefinitionWriteDraft = {
      name: name.trim(),
      description: description.trim(),
      kind,
      category,
      sheetMode: 'compact',
      level,
      combatProfile,
      combatRole: role,
      tags: [],
    };

    const candidate = assembleNpcCreatureDefinition(
      editing?.definition.id ?? 'world:preview',
      'world',
      draft,
    );
    const validation = validateNpcCreatureDefinition(candidate);
    if (validation.ok === false) {
      setFormError(validation.errors[0] ?? t('worldTools.npcCatalog.form.invalidInput'));
      return;
    }

    setIsSaving(true);
    try {
      if (editing) {
        await updateNpcCreatureDefinition({
          definitionId: editing.definition.id,
          draft,
        });
      } else {
        await createNpcCreatureDefinition({
          target: { scope: 'world', worldProfileId },
          draft,
        });
      }
      onSaved();
      onOpenChange(false);
    } catch (err: unknown) {
      console.error('[worlds] npc-creature world save failed', err);
      setFormError(err instanceof Error ? err.message : t('worldTools.common.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isSaving && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editing
              ? t('worldTools.npcCatalog.form.editTitle')
              : t('worldTools.npcCatalog.form.createTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('worldTools.npcCatalog.form.description')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="world-npc-name">{t('worldTools.common.nameRequiredLabel')}</Label>
            <Input
              id="world-npc-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('worldTools.npcCatalog.form.namePlaceholder')}
              className="min-h-11"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="world-npc-kind">{t('worldTools.npcCatalog.form.kindLabel')}</Label>
              <Select
                value={kind}
                onValueChange={(value) => {
                  const next = value as NpcCreatureKind;
                  setKind(next);
                  setCategory(next === 'npc' ? 'npc' : 'kreatur');
                }}
              >
                <SelectTrigger id="world-npc-kind" className="min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="npc">{t('worldTools.npcCatalog.form.kindNpc')}</SelectItem>
                  <SelectItem value="creature">{t('worldTools.npcCatalog.form.kindCreature')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="world-npc-category">{t('worldTools.npcCatalog.form.categoryLabel')}</Label>
              <Select
                value={category}
                onValueChange={(value) => setCategory(value as NpcCreatureCategory)}
              >
                <SelectTrigger id="world-npc-category" className="min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NPC_CREATURE_CATEGORIES.map((entry) => (
                    <SelectItem key={entry} value={entry}>
                      {t(`libraryItems.npcs.category.${entry}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="world-npc-level">{t('worldTools.npcCatalog.form.levelLabel')}</Label>
              <Select
                value={String(level)}
                onValueChange={(value) => setLevel(Number(value) as SagaTreeNpcLevel)}
              >
                <SelectTrigger id="world-npc-level" className="min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LEVELS.map((entry) => (
                    <SelectItem key={entry} value={String(entry)}>
                      {entry}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="world-npc-profile">{t('worldTools.npcCatalog.form.combatProfileLabel')}</Label>
              <Select
                value={combatProfile}
                onValueChange={(value) => setCombatProfile(value as SagaTreeCombatProfile)}
              >
                <SelectTrigger id="world-npc-profile" className="min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMBAT_PROFILES.map((entry) => (
                    <SelectItem key={entry} value={entry}>
                      {t(`libraryItems.npcs.combatProfile.${entry}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {combatProfile !== 'noncombat' && (
            <div className="space-y-2">
              <Label htmlFor="world-npc-role">{t('worldTools.npcCatalog.form.combatRoleLabel')}</Label>
              <Select
                value={combatRole}
                onValueChange={(value) => setCombatRole(value as SagaTreeCombatRole)}
              >
                <SelectTrigger id="world-npc-role" className="min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMBAT_ROLES.map((entry) => (
                    <SelectItem key={entry} value={entry}>
                      {t(`libraryItems.npcs.combatRole.${entry}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="world-npc-description">{t('worldTools.common.descriptionLabel')}</Label>
            <Textarea
              id="world-npc-description"
              value={description}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t('worldTools.npcCatalog.form.descriptionPlaceholder')}
            />
          </div>

          {formError && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isSaving}
            onClick={() => onOpenChange(false)}
          >
            {t('common.actions.cancel')}
          </Button>
          <Button type="button" disabled={isSaving || !name.trim()} onClick={() => void handleSave()}>
            {isSaving ? t('workspace.saga.saving') : t('common.actions.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
