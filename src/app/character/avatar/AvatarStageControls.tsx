/**
 * AvatarStageControls — BG3 viewport outfit toggle, 3-point lighting modes, and 5 idle poses (CC-02).
 * Location: src/app/character/avatar/AvatarStageControls.tsx
 *
 * Uses shared `Button` primitive (`default` Petrol active / `outline` neutral, Gold hover tokens)
 * and >=44px touch targets.
 */

import { Flame, Lightning, PersonArmsSpread, Sun, TShirt } from '@phosphor-icons/react';
import {
  AVATAR_IDLE_POSES,
  AVATAR_IDLE_POSE_LABELS_DE,
  AVATAR_LIGHTING_MODES,
  AVATAR_LIGHTING_MODE_LABELS_DE,
  AVATAR_VIEWPORT_OUTFIT_LABELS_DE,
  AVATAR_VIEWPORT_OUTFIT_MODES,
  type AvatarIdlePoseId,
  type AvatarLightingModeId,
  type AvatarViewportOutfitMode,
} from '../../../domains/character/avatar';
import { Button } from '../../../shared/ui/button';

interface AvatarStageControlsProps {
  lightingMode: AvatarLightingModeId;
  onLightingModeChange: (mode: AvatarLightingModeId) => void;
  idlePose: AvatarIdlePoseId;
  onIdlePoseChange: (pose: AvatarIdlePoseId) => void;
  outfitMode: AvatarViewportOutfitMode;
  onOutfitModeChange: (mode: AvatarViewportOutfitMode) => void;
  hasToggleableOutfits?: boolean;
  disabled?: boolean;
}

function lightingIcon(mode: AvatarLightingModeId) {
  if (mode === 'tavern') return <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  if (mode === 'cyberpunk_neon') return <Lightning className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  return <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden />;
}

export function AvatarStageControls({
  lightingMode,
  onLightingModeChange,
  idlePose,
  onIdlePoseChange,
  outfitMode,
  onOutfitModeChange,
  hasToggleableOutfits = true,
  disabled,
}: AvatarStageControlsProps) {
  return (
    <div
      className="w-full min-w-0 space-y-2.5 rounded-md border border-border bg-muted/20 px-3 py-2.5 text-xs"
      data-testid="avatar-stage-controls"
    >
      {/* Licht-Test-Modi */}
      <div className="min-w-0 space-y-1.5" role="group" aria-label="Licht-Test-Modi" data-testid="avatar-lighting-mode-toggle">
        <p className="text-[11px] font-medium text-muted-foreground">Licht-Test (nur Vorschau)</p>
        <div className="flex flex-wrap gap-1.5">
          {AVATAR_LIGHTING_MODES.map((mode) => {
            const active = lightingMode === mode;
            return (
              <Button
                key={mode}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="sm"
                disabled={disabled}
                aria-pressed={active}
                data-lighting-mode={mode}
                className="min-h-11 gap-1.5 px-2.5 text-xs"
                onClick={() => onLightingModeChange(mode)}
              >
                {lightingIcon(mode)}
                <span>{AVATAR_LIGHTING_MODE_LABELS_DE[mode]}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* 5 Körperhaltungen / Idle-Posen */}
      <div className="min-w-0 space-y-1.5" role="group" aria-label="Körperhaltungen" data-testid="avatar-idle-pose-toggle">
        <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <PersonArmsSpread className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Haltung (nur Vorschau)
        </p>
        <div className="flex flex-wrap gap-1.5">
          {AVATAR_IDLE_POSES.map((pose) => {
            const active = idlePose === pose;
            return (
              <Button
                key={pose}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="sm"
                disabled={disabled}
                aria-pressed={active}
                data-idle-pose={pose}
                className="min-h-11 px-2.5 text-xs"
                onClick={() => onIdlePoseChange(pose)}
              >
                {AVATAR_IDLE_POSE_LABELS_DE[pose]}
              </Button>
            );
          })}
        </div>
      </div>

      {/* BG3 Viewport-Toggle */}
      <div className="min-w-0 space-y-1.5" role="group" aria-label="Ansicht" data-testid="avatar-viewport-outfit-toggle">
        <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <TShirt className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Ansicht
        </p>
        <div className="flex flex-wrap gap-1.5">
          {AVATAR_VIEWPORT_OUTFIT_MODES.map((mode) => {
            const active = outfitMode === mode;
            return (
              <Button
                key={mode}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="sm"
                disabled={disabled}
                aria-pressed={active}
                data-outfit-mode={mode}
                className="min-h-11 px-2.5 text-xs"
                onClick={() => onOutfitModeChange(mode)}
              >
                {AVATAR_VIEWPORT_OUTFIT_LABELS_DE[mode]}
              </Button>
            );
          })}
        </div>
        {!hasToggleableOutfits && outfitMode !== 'armor' ? (
          <p className="text-[11px] text-muted-foreground" role="status" data-testid="avatar-outfit-toggle-hint">
            Aktuell sind keine ausblendbaren Rüstungs- oder Kleidungs-Meshes angelegt — Basis-Ansicht aktiv.
          </p>
        ) : null}
      </div>
    </div>
  );
}
