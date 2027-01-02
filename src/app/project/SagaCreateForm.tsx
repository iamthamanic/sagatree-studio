/**
 * SagaCreateForm — Create a Saga via project-service (#489, GRP-01 / #1606).
 * Location: src/app/project/SagaCreateForm.tsx
 *
 * User-facing „Saga“; persistence stays on projects table.
 */
import { useState, type FormEvent } from 'react';
import { WarningCircle } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '../../shared/ui/alert';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../shared/ui/select';
import { useWorldProfiles } from '../world';
import { projectService } from '../../infrastructure/project/project-service';
import { ENTITY_CACHE_KEYS, entityCache } from '../../lib/entityCache';
import { useLocale } from '../../lib/i18n';

const NO_WORLD_VALUE = '__none__';

export type SagaCreateFormProps = {
  onCancel: () => void;
  onCreated: (sagaPublicId: string) => void;
};

export function SagaCreateForm({ onCancel, onCreated }: SagaCreateFormProps) {
  const { t } = useLocale();
  const { worlds, isLoading: worldsLoading } = useWorldProfiles({ enabled: true });
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [worldProfileId, setWorldProfileId] = useState('');
  const [gmAssignment, setGmAssignment] = useState<'self' | 'other'>('self');
  const [gmUserId, setGmUserId] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      toast.error(t('sagaSession.project.create.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      const created = await projectService.createProject({
        name: name.trim(),
        description: description.trim() || undefined,
        world_profile_id: worldProfileId || undefined,
        gm_assignment: gmAssignment,
        gm_user_id: gmAssignment === 'other' ? gmUserId.trim() || null : null,
        creator_role: gmAssignment === 'other' ? 'player' : undefined,
      });
      entityCache.invalidate(ENTITY_CACHE_KEYS.projectSummaries);
      const publicId = created.publicId?.trim();
      if (!publicId) {
        throw new Error(t('sagaSession.project.create.missingPublicId'));
      }
      toast.success(t('sagaSession.project.create.success', { code: created.code }), {
        duration: 6000,
        description: t('sagaSession.project.create.successDescription'),
      });
      onCreated(publicId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('sagaSession.project.create.failed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={(e) => void handleSubmit(e)} data-saga-create-form>
      <div className="space-y-2">
        <Label htmlFor="saga-name">{t('sagaSession.project.create.nameLabel')}</Label>
        <Input
          id="saga-name"
          className="min-h-11"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('sagaSession.project.create.namePlaceholder')}
          disabled={saving}
          autoFocus
          data-saga-create-name
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="saga-description">{t('sagaSession.project.create.descriptionLabel')}</Label>
        <Input
          id="saga-description"
          className="min-h-11"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t('sagaSession.project.create.descriptionPlaceholder')}
          disabled={saving}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="saga-world">{t('sagaSession.project.create.worldLabel')}</Label>
        <Select
          value={worldProfileId || NO_WORLD_VALUE}
          onValueChange={(value) => setWorldProfileId(value === NO_WORLD_VALUE ? '' : value)}
          disabled={saving || worldsLoading}
        >
          <SelectTrigger id="saga-world" className="min-h-11 w-full" data-saga-create-world>
            <SelectValue placeholder={t('sagaSession.project.create.noWorldOption')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_WORLD_VALUE}>
              {t('sagaSession.project.create.noWorldOption')}
            </SelectItem>
            {worlds.map((world) => (
              <SelectItem key={world.id} value={world.id}>
                {world.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="saga-gm-assignment">{t('sagaSession.project.create.gmLabel')}</Label>
        <Select
          value={gmAssignment}
          onValueChange={(value) => {
            if (value === 'self' || value === 'other') setGmAssignment(value);
          }}
          disabled={saving}
        >
          <SelectTrigger
            id="saga-gm-assignment"
            className="min-h-11 w-full"
            data-saga-create-gm-assignment
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="self">{t('sagaSession.project.create.gmSelfOption')}</SelectItem>
            <SelectItem value="other">{t('sagaSession.project.create.gmOtherOption')}</SelectItem>
          </SelectContent>
        </Select>
        {gmAssignment === 'other' ? (
          <div className="space-y-2 pt-1">
            <Label htmlFor="saga-gm-user-id">{t('sagaSession.project.create.gmUserIdLabel')}</Label>
            <Input
              id="saga-gm-user-id"
              className="min-h-11"
              value={gmUserId}
              onChange={(e) => setGmUserId(e.target.value)}
              placeholder={t('sagaSession.project.create.gmUserIdPlaceholder')}
              disabled={saving}
              data-saga-create-gm-user-id
            />
            <p className="text-xs text-muted-foreground">
              {t('sagaSession.project.create.gmOtherHint')}
            </p>
          </div>
        ) : null}
      </div>

      <Alert className="border-border bg-card" data-saga-host-db-notice>
        <WarningCircle className="size-4 !text-[#DBA038]" aria-hidden />
        <AlertDescription className="text-xs text-muted-foreground">
          {t('sagaSession.project.hostGm.dbNotice')}
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap gap-2 pt-2">
        <Button type="submit" className="min-h-11" disabled={saving} data-saga-create-submit>
          {saving ? t('sagaSession.project.create.creating') : t('shell.dashboard.createSaga')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          disabled={saving}
          onClick={onCancel}
        >
          {t('common.actions.cancel')}
        </Button>
      </div>
    </form>
  );
}
