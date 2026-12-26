/**
 * SagaEditorThreatsSection — Threat templates for simulation (#579).
 * Location: src/app/saga/editor/SagaEditorThreatsSection.tsx
 */
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { useLocale } from '../../../lib/i18n';
import type {
  SagaDefinitionDraft,
  SagaDefinitionSimulationSlice,
} from '../../../domains/saga/contracts/saga-definition';

type Threat = SagaDefinitionSimulationSlice['threats'][number];

type Props = {
  readonly draft: SagaDefinitionDraft;
  readonly readOnly: boolean;
  readonly onChange: (simulation: SagaDefinitionSimulationSlice) => void;
};

function newId(): string {
  return `threat.${Date.now().toString(36)}`;
}

export function SagaEditorThreatsSection({ draft, readOnly, onChange }: Props) {
  const { t } = useLocale();
  const threats = draft.simulation.threats;
  const setThreats = (next: Threat[]) => {
    onChange({ ...draft.simulation, threats: next });
  };
  const updateAt = (index: number, patch: Partial<Threat>) => {
    setThreats(threats.map((th, i) => (i === index ? { ...th, ...patch } : th)));
  };

  return (
    <section className="flex flex-col gap-4" data-saga-editor-section="threats">
      <p className="text-sm text-muted-foreground">
        {t('sagaSession.saga.editor.threats.description')}
      </p>
      <ul className="flex flex-col gap-4">
        {threats.map((th, index) => (
          <li
            key={th.id}
            className="flex flex-col gap-2 rounded-md border border-border/50 p-3"
            data-saga-editor-threat={th.id}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor={`threat-label-${th.id}`}>{t('sagaSession.saga.editor.threats.nameLabel')}</Label>
                <Input
                  id={`threat-label-${th.id}`}
                  className="min-h-11"
                  value={th.label}
                  disabled={readOnly}
                  onChange={(e) => updateAt(index, { label: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`threat-max-${th.id}`}>{t('sagaSession.saga.editor.threats.maxLabel')}</Label>
                <Input
                  id={`threat-max-${th.id}`}
                  type="number"
                  min={1}
                  max={20}
                  className="min-h-11"
                  value={th.max}
                  disabled={readOnly}
                  onChange={(e) =>
                    updateAt(index, {
                      max: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`threat-tick-${th.id}`}>{t('sagaSession.saga.editor.threats.tickLabel')}</Label>
                <Input
                  id={`threat-tick-${th.id}`}
                  type="number"
                  min={0}
                  max={10}
                  className="min-h-11"
                  value={th.tickPerDay}
                  disabled={readOnly}
                  onChange={(e) =>
                    updateAt(index, {
                      tickPerDay: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`threat-vis-${th.id}`}>{t('sagaSession.saga.editor.threats.visibilityLabel')}</Label>
                <select
                  id={`threat-vis-${th.id}`}
                  className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={th.visibility}
                  disabled={readOnly}
                  onChange={(e) => updateAt(index, { visibility: e.target.value })}
                >
                  <option value="public">public</option>
                  <option value="shared">shared</option>
                  <option value="gm_only">gm_only</option>
                </select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={`threat-doom-p-${th.id}`}>{t('sagaSession.saga.editor.threats.doomPlayerLabel')}</Label>
                <Input
                  id={`threat-doom-p-${th.id}`}
                  className="min-h-11"
                  value={th.doomSummaryPlayer}
                  disabled={readOnly}
                  onChange={(e) => updateAt(index, { doomSummaryPlayer: e.target.value })}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={`threat-doom-g-${th.id}`}>{t('sagaSession.saga.editor.threats.doomGmLabel')}</Label>
                <Input
                  id={`threat-doom-g-${th.id}`}
                  className="min-h-11"
                  value={th.doomSummaryGm}
                  disabled={readOnly}
                  onChange={(e) => updateAt(index, { doomSummaryGm: e.target.value })}
                />
              </div>
            </div>
            {!readOnly ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full sm:w-auto"
                onClick={() => setThreats(threats.filter((_, i) => i !== index))}
              >
                {t('common.lore.relations.delete')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {!readOnly ? (
        <Button
          type="button"
          variant="secondary"
          className="min-h-11 w-full sm:w-auto"
          data-saga-editor-add-threat
          onClick={() =>
            setThreats([
              ...threats,
              {
                id: newId(),
                label: t('sagaSession.saga.editor.threats.defaultLabel'),
                max: 4,
                tickPerDay: 1,
                visibility: 'shared',
                doomSummaryPlayer: '',
                doomSummaryGm: '',
              },
            ])
          }
        >
          {t('sagaSession.saga.editor.threats.add')}
        </Button>
      ) : null}
    </section>
  );
}
