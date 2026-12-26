/**
 * AvatarCreatorStylePanels — CC-02 Skin, Eye Studio (Heterochromia), Skin Decal Layers & 3-Color Hair.
 * Location: src/app/character/avatar/AvatarCreatorStylePanels.tsx
 *
 * Uses Phosphor icons, shared UI primitives, Petrol active / Gold hover tokens, >=44px touch targets,
 * local-draft HexColorField so hex values can be freely typed, and unique accessible IDs/labels per layer.
 */

import { useEffect, useState } from 'react';
import { Cpu, Eye, EyeSlash, Info, Plus, Sparkle, Trash } from '@phosphor-icons/react';
import {
  EYE_IRIS_PRESETS,
  EYE_PUPIL_LABELS_DE,
  EYE_PUPIL_TYPES,
  EYE_SCLERA_COLORS,
  EYE_SCLERA_LABELS_DE,
  MAX_SKIN_LAYERS,
  SKIN_COLOR_PRESETS,
  SKIN_LAYER_KINDS,
  SKIN_LAYER_LABELS_DE,
  createDefaultSkinLayer,
  type AvatarCreatorStyleV1,
  type AvatarSkinLayerV1,
  type EyePupilType,
  type EyeScleraColor,
  type SkinLayerKind,
} from '../../../domains/character/avatar';
import { Button } from '../../../shared/ui/button';
import { InDomColorPicker } from '../../../shared/ui';
import { Input } from '../../../shared/ui/input';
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

const HEX_FULL_RE = /^#[0-9A-Fa-f]{6}$/;

interface HexColorFieldProps {
  id: string;
  colorInputLabel: string;
  hexInputLabel: string;
  value: string;
  onCommit: (hex: string) => void;
  disabled?: boolean;
  hexTestId?: string;
}

function HexColorField({
  id,
  colorInputLabel,
  hexInputLabel,
  value,
  onCommit,
  disabled,
  hexTestId,
}: HexColorFieldProps) {
  const safeValue = HEX_FULL_RE.test(value) ? value.toUpperCase() : '#000000';
  const [draft, setDraft] = useState(safeValue);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(HEX_FULL_RE.test(value) ? value.toUpperCase() : value);
    setInvalid(false);
  }, [value]);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <InDomColorPicker
        id={id}
        label={colorInputLabel}
        value={safeValue}
        disabled={disabled}
        onChange={(next) => { const upper = next.toUpperCase(); setDraft(upper); setInvalid(false); onCommit(upper); }}
        svLabel="Sättigung und Helligkeit" hueLabel="Farbton" presetsLabel="Voreinstellungen" hexLabel="HEX"
      />
      <Input
        aria-label={hexInputLabel}
        aria-invalid={invalid || undefined}
        data-testid={hexTestId}
        disabled={disabled}
        value={draft}
        maxLength={7}
        placeholder="#RRGGBB"
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const trimmed = raw.trim();
          if (HEX_FULL_RE.test(trimmed)) {
            setInvalid(false);
            onCommit(trimmed.toUpperCase());
          }
        }}
        onBlur={() => {
          const trimmed = draft.trim();
          if (HEX_FULL_RE.test(trimmed)) {
            setInvalid(false);
            const normalized = trimmed.toUpperCase();
            setDraft(normalized);
            if (normalized !== value.toUpperCase()) onCommit(normalized);
          } else {
            setInvalid(false);
            setDraft(safeValue);
          }
        }}
        className="min-h-11 min-w-[6.5rem] flex-1 font-mono"
      />
    </div>
  );
}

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
  supportedOnCurrentModel = true,
  disabled,
}: AvatarCreatorStylePanelsProps) {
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

  const addLayer = (kind: SkinLayerKind) => {
    onFocusRegion?.('face');
    onStyleChange((prev) => {
      if (prev.skinLayers.length >= MAX_SKIN_LAYERS) return prev;
      const existingIds = new Set(prev.skinLayers.map((l) => l.id));
      const layer = createDefaultSkinLayer(kind, undefined, existingIds);
      return { ...prev, skinLayers: [...prev.skinLayers, layer] };
    });
  };

  const updateLayer = (id: string, patch: Partial<AvatarSkinLayerV1>) => {
    onStyleChange((prev) => ({
      ...prev,
      skinLayers: prev.skinLayers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };

  const removeLayer = (id: string) => {
    onStyleChange((prev) => ({
      ...prev,
      skinLayers: prev.skinLayers.filter((l) => l.id !== id),
    }));
  };

  const renderSkinSwatch = (swatch: (typeof SKIN_COLOR_PRESETS)[number]) => {
    const active = skinTone.toUpperCase() === swatch.hex.toUpperCase();
    return (
      <button
        key={swatch.id}
        type="button"
        disabled={effectiveDisabled}
        title={swatch.labelDe}
        aria-label={`Hautfarbe ${swatch.labelDe}`}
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

  // Precompute ordinal labels per layer kind so duplicate scars/tattoos have unique screen-reader names.
  const kindCounts = new Map<SkinLayerKind, number>();
  const kindSeen = new Map<SkinLayerKind, number>();
  for (const l of style.skinLayers) {
    kindCounts.set(l.kind, (kindCounts.get(l.kind) ?? 0) + 1);
  }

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
            Echtzeit-Haut-, Augen-, Ebenen- und Haar-Shader sind nur für die SagaTree-Master-Modelle
            verfügbar. Auf importierten oder externen Modellen werden diese Regler nicht angewendet.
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
            Haut &amp; Oberfläche
          </h3>
          <span className="text-xs text-muted-foreground">Natürlich, Fantasy &amp; Cyborg</span>
        </div>

        <div className="min-w-0 space-y-2">
          <Label className="text-xs text-muted-foreground">Natürliche Hauttöne</Label>
          <div className="flex flex-wrap gap-2">{naturalSwatches.map(renderSkinSwatch)}</div>
        </div>

        <div className="min-w-0 space-y-2">
          <Label className="text-xs text-muted-foreground">Fantasy &amp; Cyber</Label>
          <div className="flex flex-wrap gap-2">{fantasySwatches.map(renderSkinSwatch)}</div>
        </div>

        <div className="min-w-0 space-y-2">
          <Label htmlFor="creator-skin-hex">Eigene Hautfarbe</Label>
          <HexColorField
            id="creator-skin-hex"
            colorInputLabel="Eigene Hautfarbe auswählen"
            hexInputLabel="Eigene Hautfarbe Hexwert"
            hexTestId="skin-hex-input"
            value={skinTone}
            disabled={effectiveDisabled}
            onCommit={onSkinToneChange}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="skin-metallic" className="inline-flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />Metallisch (Cyborg)</Label>
              <output className="font-mono">{Math.round(style.skin.metallic * 100)}%</output>
            </div>
            <Slider
              id="skin-metallic"
              data-testid="skin-metallic-slider"
              aria-label="Metallisch (Cyborg)"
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
              <Label htmlFor="skin-wrinkles" className="inline-flex items-center gap-1.5"><Sparkle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />Falten / Hautalter</Label>
              <output className="font-mono">{Math.round(style.skin.wrinkleIntensity * 100)}%</output>
            </div>
            <Slider
              id="skin-wrinkles"
              data-testid="skin-wrinkles-slider"
              aria-label="Falten / Hautalter"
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
            Augen-Studio
          </h3>
          <label
            htmlFor="eye-heterochromia"
            className="flex min-h-11 cursor-pointer items-center gap-2 px-1 text-xs"
          >
            <span>Heterochromie</span>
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

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="eye-left-color">
              {style.eyes.heterochromia ? 'Iris links' : 'Irisfarbe'}
            </Label>
            <HexColorField
              id="eye-left-color"
              colorInputLabel="Irisfarbe links auswählen"
              hexInputLabel="Irisfarbe links Hexwert"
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
                    aria-label={`Iris links ${p.labelDe}`}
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
              <Label htmlFor="eye-right-color">Iris rechts</Label>
              <HexColorField
                id="eye-right-color"
                colorInputLabel="Irisfarbe rechts auswählen"
                hexInputLabel="Irisfarbe rechts Hexwert"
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
                      aria-label={`Iris rechts ${p.labelDe}`}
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

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="eye-pupil-select">Pupillen-Typ</Label>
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
            <Label htmlFor="eye-sclera-select">Sklera (Augapfel)</Label>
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
              Leucht-Intensität
            </Label>
            <output className="font-mono">{Math.round(style.eyes.emissiveGlow * 100)}%</output>
          </div>
          <Slider
            id="eye-glow"
            data-testid="eye-glow-slider"
            aria-label="Augen Leucht-Intensität"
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
      <section
        className="w-full min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
        aria-labelledby="creator-layers-heading"
        data-testid="avatar-skin-layers-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="creator-layers-heading" className="text-base font-semibold">
            Narben, Tattoos, Make-up &amp; Cyberware
          </h3>
          <span className="text-xs text-muted-foreground" data-testid="skin-layers-count">
            {style.skinLayers.length} / {MAX_SKIN_LAYERS} Ebenen
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {SKIN_LAYER_KINDS.map((kind) => (
            <Button
              key={kind}
              type="button"
              variant="outline"
              className="min-h-11 gap-1.5 text-xs"
              data-testid={`add-skin-layer-${kind}`}
              disabled={effectiveDisabled || style.skinLayers.length >= MAX_SKIN_LAYERS}
              onClick={() => addLayer(kind)}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {SKIN_LAYER_LABELS_DE[kind]}
            </Button>
          ))}
        </div>

        {style.skinLayers.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Keine Haut-Ebenen aktiv. Füge oben eine Narbe, ein Runen-Tattoo, Kriegsbemalung,
            Sommersprossen, Make-up oder Cyberware-Gesichtsfugen hinzu.
          </p>
        ) : (
          <div className="space-y-3">
            {style.skinLayers.map((layer) => {
              const seen = (kindSeen.get(layer.kind) ?? 0) + 1;
              kindSeen.set(layer.kind, seen);
              const totalOfKind = kindCounts.get(layer.kind) ?? 1;
              const baseLabel = SKIN_LAYER_LABELS_DE[layer.kind];
              const displayLabel = totalOfKind > 1 ? `${baseLabel} #${seen}` : baseLabel;
              const idPrefix = `layer-${layer.id}`;
              return (
                <div
                  key={layer.id}
                  className="min-w-0 space-y-3 rounded-md border border-border bg-muted/20 p-3"
                  data-testid={`skin-layer-item-${layer.kind}`}
                  data-layer-id={layer.id}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium">{displayLabel}</span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11 min-w-11 px-2"
                        aria-label={`${displayLabel} ${layer.enabled ? 'ausblenden' : 'einblenden'}`}
                        data-testid={`skin-layer-toggle-${layer.id}`}
                        disabled={effectiveDisabled}
                        onClick={() => updateLayer(layer.id, { enabled: !layer.enabled })}
                      >
                        {layer.enabled ? (
                          <Eye className="h-4 w-4 text-primary" aria-hidden />
                        ) : (
                          <EyeSlash className="h-4 w-4 text-muted-foreground" aria-hidden />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11 min-w-11 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`${displayLabel} entfernen`}
                        data-testid={`skin-layer-remove-${layer.id}`}
                        disabled={effectiveDisabled}
                        onClick={() => removeLayer(layer.id)}
                      >
                        <Trash className="h-4 w-4" aria-hidden />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="min-w-0 space-y-1">
                      <Label htmlFor={`${idPrefix}-color`} className="text-xs">
                        Farbe
                      </Label>
                      <HexColorField
                        id={`${idPrefix}-color`}
                        colorInputLabel={`${displayLabel} Farbe auswählen`}
                        hexInputLabel={`${displayLabel} Hexwert`}
                        hexTestId={`skin-layer-hex-${layer.id}`}
                        value={layer.color}
                        disabled={effectiveDisabled}
                        onCommit={(hex) => updateLayer(layer.id, { color: hex })}
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex justify-between text-xs">
                        <Label htmlFor={`${idPrefix}-opacity`}>Deckkraft</Label>
                        <output className="font-mono">{Math.round(layer.opacity * 100)}%</output>
                      </div>
                      <Slider
                        id={`${idPrefix}-opacity`}
                        aria-label={`${displayLabel} Deckkraft`}
                        className="min-h-11"
                        disabled={effectiveDisabled}
                        min={0}
                        max={1}
                        step={0.05}
                        value={[layer.opacity]}
                        onPointerDown={() => onFocusRegion?.('face')}
                        onValueChange={(v) => updateLayer(layer.id, { opacity: v[0] ?? 0.8 })}
                      />
                    </div>
                    {layer.kind !== 'makeup_lips' ? (
                      <>
                        <div className="min-w-0 space-y-1">
                          <div className="flex justify-between text-xs">
                            <Label htmlFor={`${idPrefix}-x`}>Position X</Label>
                            <output className="font-mono">{layer.offsetX.toFixed(2)}</output>
                          </div>
                          <Slider
                            id={`${idPrefix}-x`}
                            aria-label={`${displayLabel} Position X`}
                            className="min-h-11"
                            disabled={effectiveDisabled}
                            min={-1}
                            max={1}
                            step={0.05}
                            value={[layer.offsetX]}
                            onPointerDown={() => onFocusRegion?.('face')}
                            onValueChange={(v) => updateLayer(layer.id, { offsetX: v[0] ?? 0 })}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex justify-between text-xs">
                            <Label htmlFor={`${idPrefix}-y`}>Position Y</Label>
                            <output className="font-mono">{layer.offsetY.toFixed(2)}</output>
                          </div>
                          <Slider
                            id={`${idPrefix}-y`}
                            aria-label={`${displayLabel} Position Y`}
                            className="min-h-11"
                            disabled={effectiveDisabled}
                            min={-1}
                            max={1}
                            step={0.05}
                            value={[layer.offsetY]}
                            onPointerDown={() => onFocusRegion?.('face')}
                            onValueChange={(v) => updateLayer(layer.id, { offsetY: v[0] ?? 0 })}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex justify-between text-xs">
                            <Label htmlFor={`${idPrefix}-scale`}>Größe</Label>
                            <output className="font-mono">{layer.scale.toFixed(2)}×</output>
                          </div>
                          <Slider
                            id={`${idPrefix}-scale`}
                            aria-label={`${displayLabel} Größe`}
                            className="min-h-11"
                            disabled={effectiveDisabled}
                            min={0.25}
                            max={2.5}
                            step={0.05}
                            value={[layer.scale]}
                            onPointerDown={() => onFocusRegion?.('face')}
                            onValueChange={(v) => updateLayer(layer.id, { scale: v[0] ?? 1 })}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex justify-between text-xs">
                            <Label htmlFor={`${idPrefix}-rot`}>Drehung</Label>
                            <output className="font-mono">{Math.round(layer.rotationDeg)}°</output>
                          </div>
                          <Slider
                            id={`${idPrefix}-rot`}
                            aria-label={`${displayLabel} Drehung`}
                            className="min-h-11"
                            disabled={effectiveDisabled}
                            min={-180}
                            max={180}
                            step={5}
                            value={[layer.rotationDeg]}
                            onPointerDown={() => onFocusRegion?.('face')}
                            onValueChange={(v) => updateLayer(layer.id, { rotationDeg: v[0] ?? 0 })}
                          />
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. 3-Farben-Haar-Shader */}
      <section
        className="w-full min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
        aria-labelledby="creator-hair-heading"
        data-testid="avatar-hair-shader-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="creator-hair-heading" className="text-base font-semibold">
            3-Farben-Haar-Shader
          </h3>
          <span className="text-xs text-muted-foreground">Grundfarbe + Strähnen + Ergrauen</span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="hair-base-color">Grundfarbe</Label>
            <HexColorField
              id="hair-base-color"
              colorInputLabel="Haar Grundfarbe auswählen"
              hexInputLabel="Haar Grundfarbe Hexwert"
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
            <Label htmlFor="hair-highlight-color">Highlights / Strähnen</Label>
            <HexColorField
              id="hair-highlight-color"
              colorInputLabel="Haar Highlights auswählen"
              hexInputLabel="Haar Highlights Hexwert"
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
              <Label htmlFor="hair-highlight-strength">Strähnen-Stärke</Label>
              <output className="font-mono">{Math.round(style.hair.highlightStrength * 100)}%</output>
            </div>
            <Slider
              id="hair-highlight-strength"
              data-testid="hair-highlight-strength-slider"
              aria-label="Strähnen-Stärke"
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
              <Label htmlFor="hair-graying">Ergrauen</Label>
              <output className="font-mono">{Math.round(style.hair.graying * 100)}%</output>
            </div>
            <Slider
              id="hair-graying"
              data-testid="hair-graying-slider"
              aria-label="Ergrauen"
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
