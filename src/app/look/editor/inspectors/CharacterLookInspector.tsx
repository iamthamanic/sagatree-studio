/**
 * CharacterLookInspector — Character knobs in SagaTree terms (#344).
 * Location: src/app/look/editor/inspectors/CharacterLookInspector.tsx
 */
import { Label } from '../../../../shared/ui/label';
import { useLocale } from '../../../../lib/i18n';
import type { LookEditorUiDraft } from '../look-editor-draft';

type Props = {
  draft: LookEditorUiDraft;
  disabled?: boolean;
  onChange: (patch: Partial<LookEditorUiDraft>) => void;
};

export function CharacterLookInspector({ draft, disabled, onChange }: Props) {
  const { t } = useLocale();
  return (
    <div className="space-y-4" data-look-inspector="character">
      <p className="text-xs text-muted-foreground">
        {t('libraryItems.looks.inspectors.character.description')}
      </p>
      <div className="space-y-2">
        <Label htmlFor="look-char-style">{t('libraryItems.looks.inspectors.character.stylization')}</Label>
        <input
          id="look-char-style"
          type="range"
          min={0}
          max={100}
          className="range range-primary w-full"
          disabled={disabled}
          value={draft.characterStylization}
          onChange={(e) => onChange({ characterStylization: Number(e.target.value) })}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="look-char-outline">{t('libraryItems.looks.inspectors.character.outline')}</Label>
        <input
          id="look-char-outline"
          type="range"
          min={0}
          max={100}
          className="range range-primary w-full"
          disabled={disabled}
          value={draft.characterOutline}
          onChange={(e) => onChange({ characterOutline: Number(e.target.value) })}
        />
      </div>
    </div>
  );
}
