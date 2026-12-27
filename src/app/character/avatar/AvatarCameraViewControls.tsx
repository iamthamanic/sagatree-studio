/**
 * AvatarCameraViewControls — inspect mode + quick camera frames for the 3D preview.
 * Location: src/app/character/avatar/AvatarCameraViewControls.tsx
 *
 * Default orbit stays locked; Untersuchen unlocks pan/closer zoom. Presets jump
 * to body regions (full / portrait / face / feet).
 */
import type { AvatarCameraFrameId } from '../../../infrastructure/character/avatar/character-studio-runtime';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';

const FRAME_KEYS = [
  { id: 'full', labelKey: 'editors.character.camera.full' },
  { id: 'portrait', labelKey: 'editors.character.camera.portrait' },
  { id: 'face', labelKey: 'editors.character.camera.face' },
  { id: 'feet', labelKey: 'editors.character.camera.feet' },
] as const satisfies ReadonlyArray<{ id: AvatarCameraFrameId; labelKey: string }>;

interface AvatarCameraViewControlsProps {
  inspectMode: boolean;
  activeFrame: AvatarCameraFrameId | null;
  disabled?: boolean;
  onInspectChange: (enabled: boolean) => void;
  onFrame: (frame: AvatarCameraFrameId) => void;
  onReset: () => void;
}

export function AvatarCameraViewControls({
  inspectMode,
  activeFrame,
  disabled,
  onInspectChange,
  onFrame,
  onReset,
}: AvatarCameraViewControlsProps) {
  const { t } = useLocale();
  return (
    <div
      className="space-y-2 rounded-md border border-border bg-muted/20 px-3 py-2 text-xs"
      data-avatar-camera-controls="true"
      data-avatar-inspect={inspectMode ? 'true' : 'false'}
      role="group"
      aria-label={t('editors.character.camera.aria')}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={inspectMode ? 'default' : 'outline'}
          disabled={disabled}
          aria-pressed={inspectMode}
          onClick={() => onInspectChange(!inspectMode)}
          data-testid="avatar-inspect-toggle"
        >
          {inspectMode ? t('editors.character.camera.inspectOn') : t('editors.character.camera.inspect')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={onReset}
          data-testid="avatar-camera-reset"
        >
          {t('editors.character.camera.reset')}
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('editors.character.camera.presetsAria')}>
        {FRAME_KEYS.map((frame) => (
          <Button
            key={frame.id}
            type="button"
            size="sm"
            variant={activeFrame === frame.id ? 'secondary' : 'outline'}
            className="h-7 px-2 text-[11px]"
            disabled={disabled}
            onClick={() => onFrame(frame.id)}
            data-testid={`avatar-camera-frame-${frame.id}`}
          >
            {t(frame.labelKey)}
          </Button>
        ))}
      </div>
      {inspectMode ? (
        <p className="text-[11px] text-muted-foreground" role="status">
          {t('editors.character.camera.hintInspect')}
        </p>
      ) : (
        <p className="text-[11px] text-muted-foreground" role="status">
          {t('editors.character.camera.hintLocked')}
        </p>
      )}
    </div>
  );
}
