/**
 * PostFxLookInspector — Post-FX knobs in SagaTree terms (#344).
 * Location: src/app/look/editor/inspectors/PostFxLookInspector.tsx
 */
import { Label } from '../../../../shared/ui/label';
import { useLocale } from '../../../../lib/i18n';
import type { LookEditorUiDraft } from '../look-editor-draft';

type Props = {
  draft: LookEditorUiDraft;
  disabled?: boolean;
  onChange: (patch: Partial<LookEditorUiDraft>) => void;
};

export function PostFxLookInspector({ draft, disabled, onChange }: Props) {
  const { t } = useLocale();
  return (
    <div className="space-y-4" data-look-inspector="postFx">
      <p className="text-xs text-muted-foreground">{t('libraryItems.looks.inspectors.postFx.description')}</p>
      <div className="space-y-2">
        <Label htmlFor="look-fx-contrast">{t('libraryItems.looks.inspectors.postFx.contrast')}</Label>
        <input
          id="look-fx-contrast"
          type="range"
          min={0}
          max={100}
          className="range range-primary w-full"
          disabled={disabled}
          value={draft.postFxContrast}
          onChange={(e) => onChange({ postFxContrast: Number(e.target.value) })}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="look-fx-sat">{t('libraryItems.looks.inspectors.postFx.saturation')}</Label>
        <input
          id="look-fx-sat"
          type="range"
          min={0}
          max={100}
          className="range range-primary w-full"
          disabled={disabled}
          value={draft.postFxSaturation}
          onChange={(e) => onChange({ postFxSaturation: Number(e.target.value) })}
        />
      </div>
    </div>
  );
}
