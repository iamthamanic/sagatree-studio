/**
 * AvatarStageControls — BG3 viewport outfit toggle, 3-point lighting modes, and 5 idle poses (CC-02).
 * Location: src/app/character/avatar/AvatarStageControls.tsx
 *
 * Uses shared `Button` primitive (`default` Petrol active / `outline` neutral, Gold hover tokens)
 * and >=44px touch targets.
 */

import { Flame, Lightning, PersonArmsSpread, Sun, Sword, TShirt } from '@phosphor-icons/react';
import {
  AVATAR_IDLE_POSES,
  AVATAR_LIGHTING_MODES,
  AVATAR_VIEWPORT_OUTFIT_MODES,
  type AvatarIdlePoseId,
  type AvatarLightingModeId,
  type AvatarViewportOutfitMode,
} from '../../../domains/character/avatar';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';

interface AvatarStageControlsProps {
  lightingMode: AvatarLightingModeId;
  onLightingModeChange: (mode: AvatarLightingModeId) => void;
  idlePose: AvatarIdlePoseId;
  onIdlePoseChange: (pose: AvatarIdlePoseId) => void;
  outfitMode: AvatarViewportOutfitMode;
  onOutfitModeChange: (mode: AvatarViewportOutfitMode) => void;
  showWeapons?: boolean;
  onShowWeaponsChange?: (visible: boolean) => void;
  hasToggleableOutfits?: boolean;
  disabled?: boolean;
}

type StageTranslator = ReturnType<typeof useLocale>['t'];
type StageKey = Parameters<StageTranslator>[0];

const LIGHTING_KEYS = new Map<AvatarLightingModeId, StageKey>([
  ['daylight', 'editors.character.stage.lighting.daylight'],
  ['tavern', 'editors.character.stage.lighting.tavern'],
  ['cyberpunk_neon', 'editors.character.stage.lighting.cyberpunk_neon'],
]);

const POSE_KEYS = new Map<AvatarIdlePoseId, StageKey>([
  ['relaxed', 'editors.character.stage.pose.relaxed'],
  ['proud', 'editors.character.stage.pose.proud'],
  ['combat_ready', 'editors.character.stage.pose.combat_ready'],
  ['stealth', 'editors.character.stage.pose.stealth'],
  ['arcane', 'editors.character.stage.pose.arcane'],
]);

const OUTFIT_KEYS = new Map<AvatarViewportOutfitMode, StageKey>([
  ['armor', 'editors.character.stage.outfit.armor'],
  ['casual', 'editors.character.stage.outfit.casual'],
  ['base_underwear', 'editors.character.stage.outfit.base_underwear'],
]);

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
  showWeapons = true,
  onShowWeaponsChange,
  hasToggleableOutfits = true,
  disabled,
}: AvatarStageControlsProps) {
  const { t } = useLocale();
  return (
    <div
      className="w-full min-w-0 space-y-2.5 rounded-md border border-border bg-muted/20 px-3 py-2.5 text-xs"
      data-testid="avatar-stage-controls"
    >
      {/* Licht-Test-Modi */}
      <div className="min-w-0 space-y-1.5" role="group" aria-label={t('editors.character.stage.lightingAria')} data-testid="avatar-lighting-mode-toggle">
        <p className="text-[11px] font-medium text-muted-foreground">{t('editors.character.stage.lightingTitle')}</p>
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
                <span>{t(LIGHTING_KEYS.get(mode) ?? 'editors.character.stage.lighting.daylight')}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* 5 Körperhaltungen / Idle-Posen */}
      <div className="min-w-0 space-y-1.5" role="group" aria-label={t('editors.character.stage.poseAria')} data-testid="avatar-idle-pose-toggle">
        <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <PersonArmsSpread className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {t('editors.character.stage.poseTitle')}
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
                {t(POSE_KEYS.get(pose) ?? 'editors.character.stage.pose.relaxed')}
              </Button>
            );
          })}
        </div>
      </div>

      {/* BG3 Viewport-Toggle */}
      <div className="min-w-0 space-y-1.5" role="group" aria-label={t('editors.character.stage.outfitTitle')} data-testid="avatar-viewport-outfit-toggle">
        <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <TShirt className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {t('editors.character.stage.outfitTitle')}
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
                {t(OUTFIT_KEYS.get(mode) ?? 'editors.character.stage.outfit.armor')}
              </Button>
            );
          })}
          {onShowWeaponsChange ? (
            <Button
              type="button"
              variant={showWeapons ? 'default' : 'outline'}
              size="sm"
              disabled={disabled}
              aria-pressed={showWeapons}
              data-testid="avatar-show-weapons-toggle"
              className="min-h-11 gap-1.5 px-2.5 text-xs"
              onClick={() => onShowWeaponsChange(!showWeapons)}
            >
              <Sword className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{t('editors.character.stage.showWeapons')}</span>
            </Button>
          ) : null}
        </div>
        {!hasToggleableOutfits && outfitMode !== 'armor' ? (
          <p className="text-[11px] text-muted-foreground" role="status" data-testid="avatar-outfit-toggle-hint">
            {t('editors.character.stage.outfitNoToggleHint')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
