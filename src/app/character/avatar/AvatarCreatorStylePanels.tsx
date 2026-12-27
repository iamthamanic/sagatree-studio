/**
 * AvatarCreatorStylePanels — CC-02 Skin, Eye Studio (Heterochromia), Skin Decal Layers & 3-Color Hair.
 * Location: src/app/character/avatar/AvatarCreatorStylePanels.tsx
 *
 * Uses Phosphor icons, shared UI primitives, Petrol active / Gold hover tokens, >=44px touch targets,
 * local-draft HexColorField so hex values can be freely typed, and unique accessible IDs/labels per layer.
 */

import { Cpu, Info, Sparkle } from '@phosphor-icons/react';
import { useLocale } from '../../../lib/i18n';
import {
  EYE_IRIS_PRESETS,
  EYE_PUPIL_LABELS_DE,
  EYE_PUPIL_TYPES,
  EYE_SCLERA_COLORS,
  EYE_SCLERA_LABELS_DE,
  SKIN_COLOR_PRESETS,
  type AvatarCreatorStyleV1,
  type EyePupilType,
  type EyeScleraColor,
} from '../../../domains/character/avatar';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { Slider } from '../../../shared/ui/slider';
import { Switch } from '../../../shared/ui/switch';
import { AvatarHornStudioPanel } from './AvatarHornStudioPanel';
import { AvatarSkinLayersPanel } from './AvatarSkinLayersPanel';
import { HexColorField } from './HexColorField';

interface AvatarCreatorStylePanelsProps {
  style: AvatarCreatorStyleV1;
  skinTone: string;
  hairColor: string;
  onSkinToneChange: (hex: string) => void;
  onHairColorChange: (hex: string) => void;
  onStyleChange: (
    next: AvatarCreatorStyleV1 | ((prev: AvatarCreatorStyleV1) => AvatarCreatorStyleV1),
  ) => void;
  onFocusRegion?: (region: 'face' | 'full') => void;
  onEyeshadowPreviewChange?: (closed: boolean) => void;
  equippedEarsTraitId?: string | null;
  onEquipHornTrait?: (traitId: string | null) => void;
  supportedOnCurrentModel?: boolean;
  disabled?: boolean;
}

export function AvatarCreatorStylePanels({
  style,
  skinTone,
  hairColor,
  onSkinToneChange,
  onHairColorChange,
  onStyleChange,
  onFocusRegion,
  onEyeshadowPreviewChange,
  equippedEarsTraitId,
  onEquipHornTrait,
  supportedOnCurrentModel = true,
  disabled,
}: AvatarCreatorStylePanelsProps) {
  const { t } = useLocale();
  const naturalSwatches = SKIN_COLOR_PRESETS.filter((p) => p.group === 'natural');
  const fantasySwatches = SKIN_COLOR_PRESETS.filter((p) => p.group === 'fantasy');
  const effectiveDisabled = Boolean(disabled || !supportedOnCurrentModel);

  const updateEyes = (patch: Partial<AvatarCreatorStyleV1['eyes']>) => {
    onStyleChange((prev) => {
      const nextEyes = { ...prev.eyes, ...patch };
      if (!nextEyes.heterochromia) {
        nextEyes.rightIrisColor = nextEyes.leftIrisColor;
      }
      return { ...prev, eyes: nextEyes };
    });
  };

  const renderSkinSwatch = (swatch: (typeof SKIN_COLOR_PRESETS)[number]) => {
    const active = skinTone.toUpperCase() === swatch.hex.toUpperCase();
    return (
      <button
        key={swatch.id}
        type="button"
        disabled={effectiveDisabled}
        title={swatch.labelDe}
        aria-label={t('editors.character.avatar.skinColorLabel', { label: swatch.labelDe })}
        aria-pressed={active}
        data-testid={`skin-swatch-${swatch.id}`}
        className={`h-11 w-11 shrink-0 rounded-md border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
          active ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:border-accent'
        }`}
        style={{ backgroundColor: swatch.hex }}
        onClick={() => {
          onSkinToneChange(swatch.hex);
          onStyleChange((prev) => ({
            ...prev,
            skin: { ...prev.skin, metallic: swatch.defaultMetallic ?? 0 },
          }));
        }}
      />
    );
  };

  return (
    <div className="w-full min-w-0 space-y-6" data-testid="avatar-creator-style-panels">
      {!supportedOnCurrentModel ? (
        <div
          className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground/90"
          role="status"
          data-testid="avatar-creator-style-unsupported-notice"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 break-words">
            {t('editors.character.avatar.shadersOnlyMaster')}
          </span>
        </div>
      ) : null}

      {/* 1. Haut & Metallic */}
      <section
        className="w-full min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
        aria-labelledby="creator-skin-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="creator-skin-heading" className="text-base font-semibold">
            {t('editors.character.avatar.skinSurface')}
          </h3>
          <span className="text-xs text-muted-foreground">{t('editors.character.avatar.skinSurfaceHint')}</span>
        </div>

        <div className="min-w-0 space-y-2">
          <Label className="text-xs text-muted-foreground">{t('editors.character.avatar.naturalSkinTones')}</Label>
          <div className="flex flex-wrap gap-2">{naturalSwatches.map(renderSkinSwatch)}</div>
        </div>

        <div className="min-w-0 space-y-2">
          <Label className="text-xs text-muted-foreground">{t('editors.character.avatar.fantasyCyber')}</Label>
          <div className="flex flex-wrap gap-2">{fantasySwatches.map(renderSkinSwatch)}</div>
        </div>

        <div className="min-w-0 space-y-2">
          <Label htmlFor="creator-skin-hex">{t('editors.character.avatar.customSkinColor')}</Label>
          <HexColorField
            id="creator-skin-hex"
            colorInputLabel={t('editors.character.avatar.customSkinColorPick')}
            hexInputLabel={t('editors.character.avatar.customSkinColorHex')}
            hexTestId="skin-hex-input"
            value={skinTone}
            disabled={effectiveDisabled}
            onCommit={onSkinToneChange}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 @[460px]/controls:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="skin-metallic" className="inline-flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />{t('editors.character.avatar.metallicCyborg')}</Label>
              <output className="font-mono">{Math.round(style.skin.metallic * 100)}%</output>
            </div>
            <Slider
              id="skin-metallic"
              data-testid="skin-metallic-slider"
              aria-label={t('editors.character.avatar.metallicCyborg')}
              className="min-h-11"
              disabled={effectiveDisabled}
              min={0}
              max={1}
              step={0.05}
              value={[style.skin.metallic]}
              onValueChange={(v) =>
                onStyleChange((prev) => ({
                  ...prev,
                  skin: { ...prev.skin, metallic: v[0] ?? 0 },
                }))
              }
            />
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="skin-wrinkles" className="inline-flex items-center gap-1.5"><Sparkle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />{t('editors.character.avatar.wrinklesAge')}</Label>
              <output className="font-mono">{Math.round(style.skin.wrinkleIntensity * 100)}%</output>
            </div>
            <Slider
              id="skin-wrinkles"
              data-testid="skin-wrinkles-slider"
              aria-label={t('editors.character.avatar.wrinklesAge')}
              className="min-h-11"
              disabled={effectiveDisabled}
              min={0}
              max={1}
              step={0.05}
              value={[style.skin.wrinkleIntensity]}
              onPointerDown={() => onFocusRegion?.('face')}
              onValueChange={(v) =>
                onStyleChange((prev) => ({
                  ...prev,
                  skin: { ...prev.skin, wrinkleIntensity: v[0] ?? 0 },
                }))
              }
            />
          </div>
        </div>
      </section>

      {/* 2. Augen-Studio */}
      <section
        className="w-full min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
        aria-labelledby="creator-eyes-heading"
        data-testid="avatar-eye-studio"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="creator-eyes-heading" className="text-base font-semibold">
            {t('editors.character.avatar.eyeStudio')}
          </h3>
          <label
            htmlFor="eye-heterochromia"
            className="flex min-h-11 cursor-pointer items-center gap-2 px-1 text-xs"
          >
            <span>{t('editors.character.avatar.heterochromia')}</span>
            <Switch
              id="eye-heterochromia"
              data-testid="eye-heterochromia-switch"
              disabled={effectiveDisabled}
              checked={style.eyes.heterochromia}
              onCheckedChange={(checked) => {
                onFocusRegion?.('face');
                updateEyes({ heterochromia: checked });
              }}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 @[460px]/controls:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="eye-left-color">
              {style.eyes.heterochromia ? t('editors.character.avatar.leftIris') : t('editors.character.avatar.irisColor')}
            </Label>
            <HexColorField
              id="eye-left-color"
              colorInputLabel={t('editors.character.avatar.irisLeftPick')}
              hexInputLabel={t('editors.character.avatar.irisLeftHex')}
              hexTestId="eye-left-hex-input"
              value={style.eyes.leftIrisColor}
              disabled={effectiveDisabled}
              onCommit={(hex) => updateEyes({ leftIrisColor: hex })}
            />
            <div className="flex flex-wrap gap-1.5">
              {EYE_IRIS_PRESETS.map((p) => {
                const active = style.eyes.leftIrisColor.toUpperCase() === p.hex.toUpperCase();
                return (
                  <button
                    key={`l-${p.id}`}
                    type="button"
                    disabled={effectiveDisabled}
                    title={p.labelDe}
                    aria-label={`${t('editors.character.avatar.leftIris')} ${p.labelDe}`}
                    aria-pressed={active}
                    data-testid={`eye-left-swatch-${p.id}`}
                    className={`h-11 w-11 shrink-0 rounded-full border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
                      active
                        ? 'border-primary ring-2 ring-primary/30'
                        : 'border-border hover:border-accent'
                    }`}
                    style={{ backgroundColor: p.hex }}
                    onClick={() => {
                      onFocusRegion?.('face');
                      updateEyes({ leftIrisColor: p.hex });
                    }}
                  />
                );
              })}
            </div>
          </div>

          {style.eyes.heterochromia ? (
            <div className="min-w-0 space-y-2">
              <Label htmlFor="eye-right-color">{t('editors.character.avatar.rightIris')}</Label>
              <HexColorField
                id="eye-right-color"
                colorInputLabel={t('editors.character.avatar.irisRightPick')}
                hexInputLabel={t('editors.character.avatar.irisRightHex')}
                hexTestId="eye-right-hex-input"
                value={style.eyes.rightIrisColor}
                disabled={effectiveDisabled}
                onCommit={(hex) => updateEyes({ rightIrisColor: hex })}
              />
              <div className="flex flex-wrap gap-1.5">
                {EYE_IRIS_PRESETS.map((p) => {
                  const active = style.eyes.rightIrisColor.toUpperCase() === p.hex.toUpperCase();
                  return (
                    <button
                      key={`r-${p.id}`}
                      type="button"
                      disabled={effectiveDisabled}
                      title={p.labelDe}
                      aria-label={`${t('editors.character.avatar.rightIris')} ${p.labelDe}`}
                      aria-pressed={active}
                      data-testid={`eye-right-swatch-${p.id}`}
                      className={`h-11 w-11 shrink-0 rounded-full border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
                        active
                          ? 'border-primary ring-2 ring-primary/30'
                          : 'border-border hover:border-accent'
                      }`}
                      style={{ backgroundColor: p.hex }}
                      onClick={() => {
                        onFocusRegion?.('face');
                        updateEyes({ rightIrisColor: p.hex });
                      }}
                    />
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 @[460px]/controls:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="eye-pupil-select">{t('editors.character.avatar.pupilType')}</Label>
            <Select
              value={style.eyes.pupilType}
              disabled={effectiveDisabled}
              onValueChange={(v) => {
                onFocusRegion?.('face');
                updateEyes({ pupilType: v as EyePupilType });
              }}
            >
              <SelectTrigger id="eye-pupil-select" className="min-h-11 w-full" data-testid="eye-pupil-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EYE_PUPIL_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {EYE_PUPIL_LABELS_DE[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="eye-sclera-select">{t('editors.character.avatar.sclera')}</Label>
            <Select
              value={style.eyes.scleraColor}
              disabled={effectiveDisabled}
              onValueChange={(v) => {
                onFocusRegion?.('face');
                updateEyes({ scleraColor: v as EyeScleraColor });
              }}
            >
              <SelectTrigger id="eye-sclera-select" className="min-h-11 w-full" data-testid="eye-sclera-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EYE_SCLERA_COLORS.map((sc) => (
                  <SelectItem key={sc} value={sc}>
                    {EYE_SCLERA_LABELS_DE[sc]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <Label htmlFor="eye-glow" className="flex items-center gap-1.5">
              <Sparkle className="h-4 w-4 text-primary" aria-hidden />
              {t('editors.character.avatar.glowIntensity')}
            </Label>
            <output className="font-mono">{Math.round(style.eyes.emissiveGlow * 100)}%</output>
          </div>
          <Slider
            id="eye-glow"
            data-testid="eye-glow-slider"
            aria-label={t('editors.character.avatar.eyeGlowAria')}
            className="min-h-11"
            disabled={effectiveDisabled}
            min={0}
            max={1}
            step={0.05}
            value={[style.eyes.emissiveGlow]}
            onPointerDown={() => onFocusRegion?.('face')}
            onValueChange={(v) => updateEyes({ emissiveGlow: v[0] ?? 0 })}
          />
        </div>
      </section>

      {/* 3. Haut-Ebenen (Narben, Tattoos, Make-up & Cyberware) */}
      <AvatarSkinLayersPanel
        skinLayers={style.skinLayers}
        disabled={effectiveDisabled}
        onFocusRegion={onFocusRegion}
        onEyeshadowPreviewChange={onEyeshadowPreviewChange}
        onChange={(updater) =>
          onStyleChange((prev) => ({
            ...prev,
            skinLayers: updater(prev.skinLayers),
          }))
        }
      />

      {/* 4. Hörner-Studio (Paket B / CC-05B) */}
      <AvatarHornStudioPanel
        horns={style.horns}
        equippedEarsTraitId={equippedEarsTraitId}
        disabled={effectiveDisabled}
        onFocusFace={() => onFocusRegion?.('face')}
        onEquipHornTrait={onEquipHornTrait}
        onChange={(nextHorns) =>
          onStyleChange((prev) => ({
            ...prev,
            horns: nextHorns,
          }))
        }
      />

      {/* 5. 3-Farben-Haar-Shader */}
      <section
        className="w-full min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
        aria-labelledby="creator-hair-heading"
        data-testid="avatar-hair-shader-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="creator-hair-heading" className="text-base font-semibold">
            {t('editors.character.avatar.hairShaderTitle')}
          </h3>
          <span className="text-xs text-muted-foreground">{t('editors.character.avatar.hairShaderSubtitle')}</span>
        </div>

        <div className="grid grid-cols-1 gap-4 @[460px]/controls:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="hair-base-color">{t('editors.character.avatar.baseColor')}</Label>
            <HexColorField
              id="hair-base-color"
              colorInputLabel={t('editors.character.avatar.baseColorPick')}
              hexInputLabel={t('editors.character.avatar.baseColorHex')}
              hexTestId="hair-base-hex-input"
              value={hairColor}
              disabled={effectiveDisabled}
              onCommit={(hex) => {
                onHairColorChange(hex);
                onStyleChange((prev) => ({
                  ...prev,
                  hair: { ...prev.hair, baseColor: hex },
                }));
              }}
            />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="hair-highlight-color">{t('editors.character.avatar.highlights')}</Label>
            <HexColorField
              id="hair-highlight-color"
              colorInputLabel={t('editors.character.avatar.highlightsPick')}
              hexInputLabel={t('editors.character.avatar.highlightsHex')}
              hexTestId="hair-highlight-hex-input"
              value={style.hair.highlightColor}
              disabled={effectiveDisabled}
              onCommit={(hex) =>
                onStyleChange((prev) => ({
                  ...prev,
                  hair: { ...prev.hair, highlightColor: hex },
                }))
              }
            />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex justify-between text-xs">
              <Label htmlFor="hair-highlight-strength">{t('editors.character.avatar.highlightStrength')}</Label>
              <output className="font-mono">{Math.round(style.hair.highlightStrength * 100)}%</output>
            </div>
            <Slider
              id="hair-highlight-strength"
              data-testid="hair-highlight-strength-slider"
              aria-label={t('editors.character.avatar.highlightStrength')}
              className="min-h-11"
              disabled={effectiveDisabled}
              min={0}
              max={1}
              step={0.05}
              value={[style.hair.highlightStrength]}
              onValueChange={(v) =>
                onStyleChange((prev) => ({
                  ...prev,
                  hair: { ...prev.hair, highlightStrength: v[0] ?? 0 },
                }))
              }
            />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex justify-between text-xs">
              <Label htmlFor="hair-graying">{t('editors.character.avatar.graying')}</Label>
              <output className="font-mono">{Math.round(style.hair.graying * 100)}%</output>
            </div>
            <Slider
              id="hair-graying"
              data-testid="hair-graying-slider"
              aria-label={t('editors.character.avatar.graying')}
              className="min-h-11"
              disabled={effectiveDisabled}
              min={0}
              max={1}
              step={0.05}
              value={[style.hair.graying]}
              onValueChange={(v) =>
                onStyleChange((prev) => ({
                  ...prev,
                  hair: { ...prev.hair, graying: v[0] ?? 0 },
                }))
              }
            />
          </div>
        </div>
      </section>
    </div>
  );
}
