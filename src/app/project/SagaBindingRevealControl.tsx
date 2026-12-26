/**
 * SagaBindingRevealControl — GM toggle for binding reveal (#617).
 * Location: src/app/project/SagaBindingRevealControl.tsx
 */
import { useState } from 'react';
import type { SagaRevealStatus } from '../../domains/saga/permissions';
import { sagaPermissionService } from '../../infrastructure/project/saga-permission-service';
import { useLocale } from '../../lib/i18n';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../shared/ui/select';

export type SagaBindingRevealControlProps = {
  projectId: string;
  bindingId: string;
  reveal: SagaRevealStatus;
  disabled?: boolean;
  onChanged?: (next: SagaRevealStatus) => void;
};

function revealLabelKey(reveal: SagaRevealStatus) {
  switch (reveal) {
    case 'gm_only':
      return 'sagaSession.project.reveal.gmOnly' as const;
    case 'party':
      return 'sagaSession.project.reveal.party' as const;
    case 'unlisted':
      return 'sagaSession.project.reveal.unlisted' as const;
  }
}

export function SagaBindingRevealControl({
  projectId,
  bindingId,
  reveal,
  disabled,
  onChanged,
}: SagaBindingRevealControlProps) {
  const { t } = useLocale();
  const [value, setValue] = useState<SagaRevealStatus>(reveal);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSelect = async (next: string) => {
    if (next !== 'gm_only' && next !== 'party' && next !== 'unlisted') return;
    if (next === value) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await sagaPermissionService.setBindingReveal({
        projectId,
        bindingId,
        reveal: next,
      });
      setValue(updated.reveal);
      onChanged?.(updated.reveal);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sagaSession.project.reveal.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-1" data-saga-reveal={bindingId}>
      <Select
        value={value}
        disabled={disabled || saving}
        onValueChange={(v) => void onSelect(v)}
      >
        <SelectTrigger className="min-h-11 w-[11rem]" aria-label={t('sagaSession.project.reveal.ariaLabel')}>
          <SelectValue>{t(revealLabelKey(value))}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="gm_only">{t('sagaSession.project.reveal.gmOnly')}</SelectItem>
          <SelectItem value="party">{t('sagaSession.project.reveal.party')}</SelectItem>
          <SelectItem value="unlisted">{t('sagaSession.project.reveal.unlisted')}</SelectItem>
        </SelectContent>
      </Select>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
