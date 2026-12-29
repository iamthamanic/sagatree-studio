/**
 * AvatarSkinLayersPanel — Paket B (CC-05B) Skin Layers UI:
 * - Rune Tattoo freestyle drawing pad + custom PNG/JPEG/WebP upload
 * - Warpaint & Scar custom decal upload
 * - Lip makeup dedicated patterns, metallic slider, secondary color, randomizer & upload
 * - Eyeshadow upper-eyelid auto-close eyes preview toggle with safe release
 * - 20 curated cyberware face-seam patterns
 * Location: src/app/character/avatar/AvatarSkinLayersPanel.tsx
 */
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../../lib/i18n';
import { LookSliderIcon } from './icons/LookSliderIcon';
import { DiceFive, Eye, EyeSlash, PaintBrush, Plus, Trash, UploadSimple, X } from '@phosphor-icons/react';
import {
  CYBERWARE_SEAM_PATTERNS, LIP_PATTERN_STYLES, MAX_CUSTOM_DECAL_DATA_URL_LENGTH, MAX_SKIN_LAYERS, SKIN_LAYER_KINDS,
  createDefaultSkinLayer, randomizeLipLayer, sanitizeCustomDecalDataUrl, type AvatarSkinLayerV1, type SkinLayerKind,
} from '../../../domains/character/avatar';
import { Button } from '../../../shared/ui/button';
import { Label } from '../../../shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select';
import { Slider } from '../../../shared/ui/slider';
import { HexColorField } from './HexColorField';
import { RuneTattooPatternSelect } from './RuneTattooPatternSelect';
import { RuneTattooDrawingPad } from './RuneTattooDrawingPad';

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_PREDECODE_DIM = 4096;
const UPLOAD_CANVAS_SIZE = 256;
const UPLOAD_ERROR_KEY_MAP = {
  uploadMimeError: 'editors.character.avatar.uploadMimeError',
  uploadSizeError: 'editors.character.avatar.uploadSizeError',
  uploadCanvasError: 'editors.character.avatar.uploadCanvasError',
  uploadCompactError: 'editors.character.avatar.uploadCompactError',
  uploadFailed: 'editors.character.avatar.uploadFailed',
} as const;

function readPreDecodeDims(bytes: Uint8Array): { width: number; height: number } | null {
  // PNG: signature + IHDR width/height (big-endian uint32 at 16..23)
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
  }
  // WebP: RIFF....WEBP (VP8X / VP8L / VP8)
  if (bytes.length >= 30 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    if (bytes[15] === 0x58) {
      const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { width: w, height: h };
    }
    if (bytes[15] === 0x4c && bytes[20] === 0x2f) {
      const b0 = bytes[21], b1 = bytes[22], b2 = bytes[23], b3 = bytes[24];
      return { width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
    }
  }
  // JPEG: scan SOF0..SOF2 markers within header slice
  if (bytes.length >= 12 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i += 1; continue; }
      const m = bytes[i + 1];
      if (m === 0xc0 || m === 0xc1 || m === 0xc2) {
        return { width: (bytes[i + 7] << 8) | bytes[i + 8], height: (bytes[i + 5] << 8) | bytes[i + 6] };
      }
      if (m === 0xd8 || m === 0xd9 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
      if (segLen < 2) break;
      i += 2 + segLen;
    }
  }
  return null;
}

async function readFileAsCompactDataUrl(file: File): Promise<{ dataUrl?: string; errorKey?: keyof typeof UPLOAD_ERROR_KEY_MAP }> {
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    return { errorKey: 'uploadMimeError' };
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return { errorKey: 'uploadSizeError' };
  }
  const headBytes = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
  const dims = readPreDecodeDims(headBytes);
  if (dims && (dims.width <= 0 || dims.height <= 0 || dims.width > MAX_PREDECODE_DIM || dims.height > MAX_PREDECODE_DIM)) {
    return { errorKey: 'uploadSizeError' };
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('load'));
      el.src = objectUrl;
    });
    const maxDim = Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
    const scale = Math.min(1, UPLOAD_CANVAS_SIZE / maxDim);
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { errorKey: 'uploadCanvasError' };
    ctx.drawImage(img, 0, 0, width, height);

    let candidate = canvas.toDataURL('image/png');
    if (candidate.length > MAX_CUSTOM_DECAL_DATA_URL_LENGTH) {
      candidate = canvas.toDataURL('image/webp', 0.85);
    }
    if (candidate.length > MAX_CUSTOM_DECAL_DATA_URL_LENGTH) {
      candidate = canvas.toDataURL('image/webp', 0.65);
    }
    const sanitized = sanitizeCustomDecalDataUrl(candidate);
    if (!sanitized) {
      return { errorKey: 'uploadCompactError' };
    }
    return { dataUrl: sanitized };
  } catch {
    return { errorKey: 'uploadFailed' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface AvatarSkinLayersPanelProps {
  skinLayers: readonly AvatarSkinLayerV1[];
  disabled?: boolean;
  onFocusRegion?: (region: 'face' | 'full') => void;
  onEyeshadowPreviewChange?: (closed: boolean) => void;
  onChange: (updater: (prev: readonly AvatarSkinLayerV1[]) => readonly AvatarSkinLayerV1[]) => void;
}

export function AvatarSkinLayersPanel({
  skinLayers,
  disabled,
  onFocusRegion,
  onEyeshadowPreviewChange,
  onChange,
}: AvatarSkinLayersPanelProps) {
  const { t } = useLocale();
  const [openRunePadLayerId, setOpenRunePadLayerId] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [quickUploadError, setQuickUploadError] = useState<string | null>(null);
  const [eyesClosedPreview, setEyesClosedPreview] = useState(false);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const quickUploadInputRef = useRef<HTMLInputElement | null>(null);
  const onEyeshadowPreviewChangeRef = useRef(onEyeshadowPreviewChange);
  onEyeshadowPreviewChangeRef.current = onEyeshadowPreviewChange;
  const mountedRef = useRef(true);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const skinLayersRef = useRef(skinLayers);
  skinLayersRef.current = skinLayers;

  const hasEnabledEyeshadow = skinLayers.some((l) => l.kind === 'makeup_eyeshadow' && l.enabled);

  const setEyesPreview = (closed: boolean) => {
    setEyesClosedPreview(closed);
    onEyeshadowPreviewChangeRef.current?.(closed);
  };

  useEffect(() => {
    if ((!hasEnabledEyeshadow || disabled) && eyesClosedPreview) {
      setEyesClosedPreview(false);
      onEyeshadowPreviewChangeRef.current?.(false);
    }
  }, [hasEnabledEyeshadow, disabled, eyesClosedPreview]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      onEyeshadowPreviewChangeRef.current?.(false);
    };
  }, []);

  const addLayer = (kind: SkinLayerKind) => {
    onFocusRegion?.('face');
    if (kind === 'makeup_eyeshadow') {
      setEyesPreview(true);
    }
    onChange((prev) => {
      if (prev.length >= MAX_SKIN_LAYERS) return prev;
      const existingIds = new Set(prev.map((l) => l.id));
      return [...prev, createDefaultSkinLayer(kind, undefined, existingIds)];
    });
  };

  const updateLayer = (id: string, patch: Partial<AvatarSkinLayerV1>) => {
    onChange((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const removeLayer = (id: string) => {
    if (openRunePadLayerId === id) setOpenRunePadLayerId(null);
    setUploadErrors((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onChange((prev) => prev.filter((l) => l.id !== id));
  };

  const handleCustomUpload = async (layerId: string, file: File | undefined) => {
    if (!file || disabled) return;
    setUploadErrors((prev) => {
      const next = { ...prev };
      delete next[layerId];
      return next;
    });
    const res = await readFileAsCompactDataUrl(file);
    if (!mountedRef.current || disabledRef.current || !skinLayersRef.current.some((l) => l.id === layerId)) return;
    if (res.errorKey || !res.dataUrl) {
      setUploadErrors((prev) => ({ ...prev, [layerId]: t(UPLOAD_ERROR_KEY_MAP[res.errorKey ?? 'uploadFailed']) }));
      return;
    }
    onFocusRegion?.('face');
    updateLayer(layerId, { customDataUrl: res.dataUrl, enabled: true });
  };

  const handleQuickCustomUpload = async (file: File | undefined) => {
    if (!file || disabled) return;
    if (skinLayersRef.current.length >= MAX_SKIN_LAYERS) {
      setQuickUploadError(t('editors.character.avatar.layersCount', { count: skinLayersRef.current.length, max: MAX_SKIN_LAYERS }));
      return;
    }
    setQuickUploadError(null);
    const res = await readFileAsCompactDataUrl(file);
    if (!mountedRef.current || disabledRef.current) return;
    if (res.errorKey || !res.dataUrl) {
      setQuickUploadError(t(UPLOAD_ERROR_KEY_MAP[res.errorKey ?? 'uploadFailed']));
      return;
    }
    if (skinLayersRef.current.length >= MAX_SKIN_LAYERS) {
      setQuickUploadError(t('editors.character.avatar.layersCount', { count: skinLayersRef.current.length, max: MAX_SKIN_LAYERS }));
      return;
    }
    onFocusRegion?.('face');
    onChange((prev) => {
      if (prev.length >= MAX_SKIN_LAYERS) return prev;
      const existingIds = new Set(prev.map((l) => l.id));
      return [
        ...prev,
        { ...createDefaultSkinLayer('rune_tattoo', undefined, existingIds), customDataUrl: res.dataUrl, enabled: true },
      ];
    });
  };

  const kindLabel = (kind: SkinLayerKind): string => {
    switch (kind) {
      case 'scar': return t('editors.character.avatar.skinLayerKind.scar');
      case 'rune_tattoo': return t('editors.character.avatar.skinLayerKind.rune_tattoo');
      case 'warpaint': return t('editors.character.avatar.skinLayerKind.warpaint');
      case 'freckles': return t('editors.character.avatar.skinLayerKind.freckles');
      case 'makeup_lips': return t('editors.character.avatar.skinLayerKind.makeup_lips');
      case 'makeup_eyeshadow': return t('editors.character.avatar.skinLayerKind.makeup_eyeshadow');
      case 'cyberware_seams': return t('editors.character.avatar.skinLayerKind.cyberware_seams');
      default: return kind;
    }
  };

  const kindCounts = new Map<SkinLayerKind, number>();
  const kindSeen = new Map<SkinLayerKind, number>();
  for (const l of skinLayers) {
    kindCounts.set(l.kind, (kindCounts.get(l.kind) ?? 0) + 1);
  }

  return (
    <section
      className="w-full min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
      aria-labelledby="creator-layers-heading"
      data-testid="avatar-skin-layers-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="creator-layers-heading" className="text-base font-semibold">
          {t('editors.character.avatar.layersTitle')}
        </h3>
        <span className="text-xs text-muted-foreground" aria-live="polite" data-testid="skin-layers-count">
          {t('editors.character.avatar.layersCount', { count: skinLayers.length, max: MAX_SKIN_LAYERS })}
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
            disabled={disabled || skinLayers.length >= MAX_SKIN_LAYERS}
            onClick={() => addLayer(kind)}
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {kindLabel(kind)}
          </Button>
        ))}
        <Button
          type="button"
          variant="outline"
          className="min-h-11 gap-1.5 border-primary/60 text-xs text-foreground hover:border-accent"
          data-testid="add-skin-layer-custom-upload"
          aria-label={t('editors.character.avatar.addCustomUploadAria')}
          disabled={disabled || skinLayers.length >= MAX_SKIN_LAYERS}
          onClick={() => quickUploadInputRef.current?.click()}
        >
          <Plus className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
          {t('editors.character.avatar.addCustomUpload')}
        </Button>
        <input
          ref={quickUploadInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          data-testid="skin-layer-quick-custom-input"
          disabled={disabled || skinLayers.length >= MAX_SKIN_LAYERS}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            void handleQuickCustomUpload(file);
            e.currentTarget.value = '';
          }}
        />
      </div>
      {quickUploadError ? (
        <p className="text-xs text-destructive" role="alert" data-testid="skin-layer-quick-upload-error">
          {quickUploadError}
        </p>
      ) : null}

      {skinLayers.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t('editors.character.avatar.layersEmpty')}
        </p>
      ) : (
        <div className="space-y-3">
          {skinLayers.map((layer) => {
            const seen = (kindSeen.get(layer.kind) ?? 0) + 1;
            kindSeen.set(layer.kind, seen);
            const totalOfKind = kindCounts.get(layer.kind) ?? 1;
            const baseLabel = kindLabel(layer.kind);
            const displayLabel = totalOfKind > 1 ? `${baseLabel} #${seen}` : baseLabel;
            const idPrefix = `layer-${layer.id}`;
            const isBodyTattoo =
              layer.kind === 'rune_tattoo' && layer.patternId === 'dwarven-arms-neck';
            const canUploadCustom =
              !isBodyTattoo &&
              (layer.kind === 'rune_tattoo' ||
                layer.kind === 'warpaint' ||
                layer.kind === 'scar' ||
                layer.kind === 'makeup_lips');
            const uploadError = uploadErrors[layer.id];

            return (
              <div
                key={layer.id}
                className="min-w-0 space-y-3 rounded-md border border-border bg-muted/20 p-3"
                data-testid={`skin-layer-item-${layer.kind}`}
                data-layer-id={layer.id}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{displayLabel}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {layer.kind === 'makeup_eyeshadow' ? (
                      <Button
                        type="button"
                        variant={eyesClosedPreview ? 'default' : 'outline'}
                        className="min-h-11 gap-1.5 px-2.5 text-xs"
                        data-testid="eyeshadow-eyes-toggle"
                        disabled={disabled || !layer.enabled}
                        onClick={() => {
                          onFocusRegion?.('face');
                          setEyesPreview(!eyesClosedPreview);
                        }}
                      >
                        {eyesClosedPreview ? (
                          <Eye className="h-4 w-4 shrink-0" aria-hidden />
                        ) : (
                          <EyeSlash className="h-4 w-4 shrink-0" aria-hidden />
                        )}
                        {eyesClosedPreview ? t('editors.character.avatar.openEyes') : t('editors.character.avatar.closeEyes')}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11 min-w-11 px-2"
                      aria-label={t(layer.enabled ? 'editors.character.avatar.hideLayer' : 'editors.character.avatar.showLayer', { label: displayLabel })}
                      data-testid={`skin-layer-toggle-${layer.id}`}
                      disabled={disabled}
                      onClick={() => {
                        const nextEnabled = !layer.enabled;
                        if (layer.kind === 'makeup_eyeshadow' && nextEnabled) {
                          onFocusRegion?.('face');
                          setEyesPreview(true);
                        }
                        updateLayer(layer.id, { enabled: nextEnabled });
                      }}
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
                      aria-label={t('editors.character.avatar.removeLayer', { label: displayLabel })}
                      data-testid={`skin-layer-remove-${layer.id}`}
                      disabled={disabled}
                      onClick={() => removeLayer(layer.id)}
                    >
                      <Trash className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </div>

                {/* Rune tattoo placement pattern */}
                {layer.kind === 'rune_tattoo' ? (
                  <RuneTattooPatternSelect
                    id={`${idPrefix}-rune-pattern`}
                    value={layer.patternId}
                    disabled={disabled}
                    onChange={(v) => {
                      onFocusRegion?.(v === 'dwarven-arms-neck' ? 'full' : 'face');
                      updateLayer(layer.id, { patternId: v });
                    }}
                  />
                ) : null}

                {/* Cyberware 20 curated patterns */}
                {layer.kind === 'cyberware_seams' ? (
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor={`${idPrefix}-pattern`} className="text-xs">
                      {t('editors.character.avatar.seamPattern')}
                    </Label>
                    <Select
                      value={layer.patternId ?? CYBERWARE_SEAM_PATTERNS[0].id}
                      disabled={disabled}
                      onValueChange={(v) => {
                        onFocusRegion?.('face');
                        updateLayer(layer.id, { patternId: v });
                      }}
                    >
                      <SelectTrigger
                        id={`${idPrefix}-pattern`}
                        className="min-h-11 w-full"
                        data-testid="cyberware-seam-pattern-select"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CYBERWARE_SEAM_PATTERNS.map((pat) => (
                          <SelectItem key={pat.id} value={pat.id}>
                            {pat.labelDe}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                {/* Lip makeup controls */}
                {layer.kind === 'makeup_lips' ? (
                  <div className="space-y-3 rounded-md border border-border/70 bg-background/40 p-2.5">
                    <div className="grid grid-cols-1 gap-3 @[460px]/controls:grid-cols-2">
                      <div className="min-w-0 space-y-1">
                        <Label htmlFor={`${idPrefix}-lip-pattern`} className="text-xs">
                          {t('editors.character.avatar.lipPattern')}
                        </Label>
                        <Select
                          value={layer.patternId ?? LIP_PATTERN_STYLES[0].id}
                          disabled={disabled}
                          onValueChange={(v) => {
                            onFocusRegion?.('face');
                            updateLayer(layer.id, { patternId: v });
                          }}
                        >
                          <SelectTrigger
                            id={`${idPrefix}-lip-pattern`}
                            className="min-h-11 w-full"
                            data-testid="lip-pattern-select"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {LIP_PATTERN_STYLES.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.labelDe}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="min-w-0 space-y-1">
                        <Label htmlFor={`${idPrefix}-secondary-color`} className="text-xs">
                          {t('editors.character.avatar.secondaryColor')}
                        </Label>
                        <HexColorField
                          id={`${idPrefix}-secondary-color`}
                          colorInputLabel={t('editors.character.avatar.pickSecondaryColor', { label: displayLabel })}
                          hexInputLabel={t('editors.character.avatar.hexColorLabel', { label: displayLabel })}
                          hexTestId="lip-secondary-hex-input"
                          value={layer.secondaryColor ?? '#3B1826'}
                          disabled={disabled}
                          onCommit={(hex) => updateLayer(layer.id, { secondaryColor: hex })}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 items-end gap-3 @[460px]/controls:grid-cols-[1fr_auto]">
                      <div className="min-w-0 space-y-1">
                        <div className="flex justify-between text-xs">
                          <Label htmlFor={`${idPrefix}-metallic`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="lipMetallic" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.metallic')}</Label>
                          <output className="font-mono">
                            {Math.round((layer.metallic ?? 0) * 100)}%
                          </output>
                        </div>
                        <Slider
                          id={`${idPrefix}-metallic`}
                          data-testid="lip-metallic-slider"
                          aria-label={`${displayLabel} ${t('editors.character.avatar.metallic')}`}
                          className="min-h-11"
                          disabled={disabled}
                          min={0}
                          max={1}
                          step={0.05}
                          value={[layer.metallic ?? 0]}
                          onPointerDown={() => onFocusRegion?.('face')}
                          onValueChange={(v) => updateLayer(layer.id, { metallic: v[0] ?? 0 })}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 gap-1.5 text-xs"
                        data-testid="lip-randomizer-btn"
                        disabled={disabled}
                        onClick={() => {
                          onFocusRegion?.('face');
                          const next = randomizeLipLayer();
                          updateLayer(layer.id, next);
                        }}
                      >
                        <DiceFive className="h-4 w-4 shrink-0" aria-hidden />
                        {t('editors.character.avatar.randomPattern')}
                      </Button>
                    </div>
                  </div>
                ) : null}

                {/* Rune pad & custom decal upload */}
                {canUploadCustom ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {layer.kind === 'rune_tattoo' ? (
                        <Button
                          type="button"
                          variant={openRunePadLayerId === layer.id ? 'default' : 'outline'}
                          className="min-h-11 gap-1.5 text-xs"
                          aria-expanded={openRunePadLayerId === layer.id}
                          data-testid="open-rune-pad-btn"
                          disabled={disabled}
                          onClick={() => {
                            onFocusRegion?.('face');
                            setUploadErrors((prev) => {
                              if (!(layer.id in prev)) return prev;
                              const next = { ...prev };
                              delete next[layer.id];
                              return next;
                            });
                            setOpenRunePadLayerId((cur) => (cur === layer.id ? null : layer.id));
                          }}
                        >
                          <PaintBrush className="h-4 w-4 shrink-0" aria-hidden />
                          {openRunePadLayerId === layer.id ? t('editors.character.avatar.closePad') : t('editors.character.avatar.drawRune')}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 gap-1.5 text-xs"
                        data-testid={`skin-layer-upload-btn-${layer.kind}`}
                        disabled={disabled}
                        onClick={() => fileInputRefs.current[layer.id]?.click()}
                      >
                        <UploadSimple className="h-4 w-4 shrink-0" aria-hidden />
                        {t('editors.character.avatar.uploadImage')}
                      </Button>
                      <input
                        ref={(el) => {
                          fileInputRefs.current[layer.id] = el;
                        }}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        data-testid={`skin-layer-upload-input-${layer.kind}`}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleCustomUpload(layer.id, file);
                          e.currentTarget.value = '';
                        }}
                      />
                      {layer.customDataUrl ? (
                        <div className="flex items-center gap-2 rounded-md border border-border bg-background/60 px-2 py-1">
                          <img
                            src={layer.customDataUrl}
                            alt={t('editors.character.avatar.previewPrefix', { label: displayLabel })}
                            data-testid={`skin-layer-custom-thumb-${layer.kind}`}
                            className="h-9 w-9 rounded object-contain"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            className="min-h-11 min-w-11 px-2"
                            aria-label={t('editors.character.avatar.removeImage', { label: displayLabel })}
                            data-testid={`skin-layer-clear-custom-${layer.kind}`}
                            disabled={disabled}
                            onClick={() => updateLayer(layer.id, { customDataUrl: undefined })}
                          >
                            <X className="h-4 w-4" aria-hidden />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                    {uploadError ? (
                      <p className="text-xs text-destructive" role="alert">
                        {uploadError}
                      </p>
                    ) : null}
                    {layer.kind === 'rune_tattoo' && openRunePadLayerId === layer.id ? (
                      <RuneTattooDrawingPad
                        strokeColor={layer.color}
                        disabled={disabled}
                        onCancel={() => setOpenRunePadLayerId(null)}
                        onApply={(dataUrl) => {
                          const clean = sanitizeCustomDecalDataUrl(dataUrl);
                          if (!clean) {
                            setUploadErrors((prev) => ({
                              ...prev,
                              [layer.id]: t('editors.character.avatar.drawingLimitError'),
                            }));
                            return;
                          }
                          onFocusRegion?.('face');
                          updateLayer(layer.id, { customDataUrl: clean, enabled: true });
                          setOpenRunePadLayerId(null);
                        }}
                      />
                    ) : null}
                  </div>
                ) : null}

                {/* Base color, opacity & spatial transform */}
                <div className="grid grid-cols-1 gap-3 @[460px]/controls:grid-cols-2">
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor={`${idPrefix}-color`} className="text-xs">
                      {t('editors.character.avatar.color')}
                    </Label>
                    <HexColorField
                      id={`${idPrefix}-color`}
                      colorInputLabel={t('editors.character.avatar.pickColor', { label: displayLabel })}
                      hexInputLabel={t('editors.character.avatar.hexColorLabel', { label: displayLabel })}
                      hexTestId={`skin-layer-hex-${layer.id}`}
                      value={layer.color}
                      disabled={disabled}
                      onCommit={(hex) => updateLayer(layer.id, { color: hex })}
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex justify-between text-xs">
                      <Label htmlFor={`${idPrefix}-opacity`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="layerOpacity" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.opacity')}</Label>
                      <output className="font-mono">{Math.round(layer.opacity * 100)}%</output>
                    </div>
                    <Slider
                      id={`${idPrefix}-opacity`}
                      aria-label={`${displayLabel} Deckkraft`}
                      className="min-h-11"
                      disabled={disabled}
                      min={0}
                      max={1}
                      step={0.05}
                      value={[layer.opacity]}
                      onPointerDown={() => onFocusRegion?.(isBodyTattoo ? 'full' : 'face')}
                      onValueChange={(v) => updateLayer(layer.id, { opacity: v[0] ?? 0.8 })}
                    />
                  </div>
                  {layer.kind !== 'makeup_lips' && !isBodyTattoo ? (
                    <>
                      <div className="min-w-0 space-y-1">
                        <div className="flex justify-between text-xs">
                          <Label htmlFor={`${idPrefix}-x`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="layerOffsetX" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.posX')}</Label>
                          <output className="font-mono">{layer.offsetX.toFixed(2)}</output>
                        </div>
                        <Slider
                          id={`${idPrefix}-x`}
                          aria-label={`${displayLabel} Position X`}
                          className="min-h-11"
                          disabled={disabled}
                          min={-1}
                          max={1}
                          step={0.05}
                          value={[layer.offsetX]}
                          onPointerDown={() => {
                            onFocusRegion?.('face');
                            if (layer.kind === 'makeup_eyeshadow') setEyesPreview(true);
                          }}
                          onValueChange={(v) => updateLayer(layer.id, { offsetX: v[0] ?? 0 })}
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex justify-between text-xs">
                          <Label htmlFor={`${idPrefix}-y`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="layerOffsetY" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.posY')}</Label>
                          <output className="font-mono">{layer.offsetY.toFixed(2)}</output>
                        </div>
                        <Slider
                          id={`${idPrefix}-y`}
                          aria-label={`${displayLabel} Position Y`}
                          className="min-h-11"
                          disabled={disabled}
                          min={-1}
                          max={1}
                          step={0.05}
                          value={[layer.offsetY]}
                          onPointerDown={() => {
                            onFocusRegion?.('face');
                            if (layer.kind === 'makeup_eyeshadow') setEyesPreview(true);
                          }}
                          onValueChange={(v) => updateLayer(layer.id, { offsetY: v[0] ?? 0 })}
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex justify-between text-xs">
                          <Label htmlFor={`${idPrefix}-scale`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="layerScale" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.size')}</Label>
                          <output className="font-mono">{layer.scale.toFixed(2)}×</output>
                        </div>
                        <Slider
                          id={`${idPrefix}-scale`}
                          aria-label={`${displayLabel} Größe`}
                          className="min-h-11"
                          disabled={disabled}
                          min={0.25}
                          max={2.5}
                          step={0.05}
                          value={[layer.scale]}
                          onPointerDown={() => {
                            onFocusRegion?.('face');
                            if (layer.kind === 'makeup_eyeshadow') setEyesPreview(true);
                          }}
                          onValueChange={(v) => updateLayer(layer.id, { scale: v[0] ?? 1 })}
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex justify-between text-xs">
                          <Label htmlFor={`${idPrefix}-rot`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="layerRotation" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.rotation')}</Label>
                          <output className="font-mono">{Math.round(layer.rotationDeg)}°</output>
                        </div>
                        <Slider
                          id={`${idPrefix}-rot`}
                          aria-label={`${displayLabel} Drehung`}
                          className="min-h-11"
                          disabled={disabled}
                          min={-180}
                          max={180}
                          step={5}
                          value={[layer.rotationDeg]}
                          onPointerDown={() => {
                            onFocusRegion?.('face');
                            if (layer.kind === 'makeup_eyeshadow') setEyesPreview(true);
                          }}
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
  );
}
