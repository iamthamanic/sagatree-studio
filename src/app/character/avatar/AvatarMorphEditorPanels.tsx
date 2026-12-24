/**
 * Avatar morph body/face editor — capability-driven live controls from #212 metadata.
 * Location: src/app/character/avatar/AvatarMorphEditorPanels.tsx
 *
 * Does not invent morph rules; uses AVATAR_MORPH_PARAM_META + validateAvatarMorphInput.
 * CE-02: Only renders active sliders for targets actually observed on the loaded 3D mesh
 * (`presentMorphTargetNames`). Unsupported morph groups stay collapsed with honest copy.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CaretDown, CaretRight, Info } from '@phosphor-icons/react';
import {
  AVATAR_MORPH_BODY_META,
  AVATAR_MORPH_FACE_META,
  BASE_BODY_SPECIES_PRESETS,
  FACE_PRESET_CATALOG,
  createDefaultAvatarMorphState,
  deriveSpeciesMorphState,
  generateSimilarFaceVariation,
  validateAvatarMorphInput,
  type AvatarFaceTriangleStateV1,
  type AvatarMorphBodyKey,
  type AvatarMorphCapabilityFlag,
  type AvatarMorphFaceKey,
  type AvatarMorphParamMeta,
  type BaseBodySpeciesId,
  type SagaTreeAvatarMorphStateV1,
} from '../../../domains/character/avatar';
import { AvatarFaceTrianglePicker } from './AvatarFaceTrianglePicker';
import { Button } from '../../../shared/ui/button';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { Slider } from '../../../shared/ui/slider';

interface AvatarMorphEditorPanelsProps {
  morph: SagaTreeAvatarMorphStateV1;
  onMorphChange: (next: SagaTreeAvatarMorphStateV1) => void;
  capabilities: readonly AvatarMorphCapabilityFlag[];
  /** Unique morph target names observed by rig-analyzer on the loaded 3D model. */
  presentMorphTargetNames?: readonly string[];
  /** True when no 3D model is loaded or the model failed to load (avoids infinite analyzing copy). */
  analysisUnavailable?: boolean;
  /** Optional CC-02 3-face morph triangle state. */
  faceTriangle?: AvatarFaceTriangleStateV1;
  onFaceTriangleChange?: (next: AvatarFaceTriangleStateV1) => void;
  /** Optional CC-02 smart auto-camera focus callback (`face` vs `full`). */
  onFocusRegion?: (region: 'face' | 'full') => void;
  /** Hide legacy Skin/Eyes/Hair color pickers when `AvatarCreatorStylePanels` renders them below. */
  hideLegacyColors?: boolean;
  disabled?: boolean;
}

function MorphSliderRow({
  meta,
  value,
  disabled,
  onChange,
}: {
  meta: AvatarMorphParamMeta;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={`morph-${meta.key}`}>{meta.labelDe}</Label>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 px-3 text-xs"
          disabled={disabled || value === meta.default}
          onClick={() => onChange(meta.default)}
        >
          Reset
        </Button>
      </div>
      <Slider
        id={`morph-${meta.key}`}
        aria-label={meta.labelDe}
        className="min-h-11"
        disabled={disabled}
        value={[value]}
        min={meta.min}
        max={meta.max}
        step={meta.step}
        onValueChange={(values) => onChange(values[0] ?? meta.default)}
      />
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{meta.min}</span>
        <span>{value.toFixed(2)}</span>
        <span>{meta.max}</span>
      </div>
    </div>
  );
}

function UnsupportedMorphDisclosure({
  testId,
  labelDe,
  items,
}: {
  testId: string;
  labelDe: string;
  items: readonly AvatarMorphParamMeta[];
}) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const panelId = `${testId}-panel`;

  return (
    <div
      className="rounded-lg border border-border bg-muted/20"
      data-testid={testId}
      data-open={open ? 'true' : 'false'}
    >
      <button
        type="button"
        className="flex min-h-11 w-full items-start gap-2 rounded-lg px-3 py-2.5 text-left text-xs text-foreground/85 transition-colors hover:border-accent/40 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden>
          {open ? <CaretDown className="h-4 w-4" /> : <CaretRight className="h-4 w-4" />}
        </span>
        <span className="min-w-0 flex-1 break-words">
          <span className="font-medium">{labelDe}</span>
          <span className="ml-1 text-muted-foreground">
            ({items.length} Regler) — vom geladenen 3D-Modell nicht unterstützt
          </span>
        </span>
      </button>
      {open ? (
        <div
          id={panelId}
          className="space-y-2 border-t border-border px-3 py-2.5 text-xs text-muted-foreground"
        >
          <p>
            Das aktuell geladene 3D-Modell enthält keine Blendshapes für diese Parameter. Werte
            bleiben am Charakterbogen gespeichert, zeigen an diesem Modell aber keine sichtbare
            Verformung.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {items.map((item) => (
              <span
                key={item.key}
                className="rounded border border-border bg-background/60 px-2 py-0.5 text-foreground/75"
              >
                {item.labelDe}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AvatarMorphEditorPanels({
  morph,
  onMorphChange,
  capabilities,
  presentMorphTargetNames,
  analysisUnavailable = false,
  faceTriangle,
  onFaceTriangleChange,
  onFocusRegion,
  hideLegacyColors = false,
  disabled = false,
}: AvatarMorphEditorPanelsProps) {
  const [speciesId, setSpeciesId] = useState<BaseBodySpeciesId>('human');
  const [pendingSpecies, setPendingSpecies] = useState<BaseBodySpeciesId | null>(null);
  const [expertFaceOpen, setExpertFaceOpen] = useState(false);
  const debounceRef = useRef<number | null>(null);
  const pendingCommitRef = useRef<SagaTreeAvatarMorphStateV1 | null>(null);
  const draftRef = useRef(morph);
  const onMorphChangeRef = useRef(onMorphChange);
  onMorphChangeRef.current = onMorphChange;
  const [draft, setDraft] = useState(morph);

  useEffect(() => {
    if (debounceRef.current != null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    pendingCommitRef.current = null;
    draftRef.current = morph;
    setDraft(morph);
  }, [morph]);

  useEffect(() => {
    return () => {
      if (debounceRef.current != null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (pendingCommitRef.current) {
        const pending = pendingCommitRef.current;
        pendingCommitRef.current = null;
        onMorphChangeRef.current(validateAvatarMorphInput(pending).state);
      }
    };
  }, []);

  const bodyEnabled = capabilities.includes('morph-body-v1');
  const faceEnabled = capabilities.includes('morph-face-v1');

  const morphAnalysisReady = presentMorphTargetNames !== undefined;
  const targetSet = useMemo(
    () => (presentMorphTargetNames ? new Set(presentMorphTargetNames) : null),
    [presentMorphTargetNames],
  );

  const supportedBodyMeta = useMemo(
    () =>
      bodyEnabled && targetSet
        ? AVATAR_MORPH_BODY_META.filter((meta) => targetSet.has(`sd_body_${meta.key}`))
        : [],
    [bodyEnabled, targetSet],
  );
  const unsupportedBodyMeta = useMemo(
    () =>
      bodyEnabled && targetSet
        ? AVATAR_MORPH_BODY_META.filter((meta) => !targetSet.has(`sd_body_${meta.key}`))
        : [],
    [bodyEnabled, targetSet],
  );
  const supportedFaceMeta = useMemo(
    () =>
      faceEnabled && targetSet
        ? AVATAR_MORPH_FACE_META.filter((meta) => targetSet.has(`sd_face_${meta.key}`))
        : [],
    [faceEnabled, targetSet],
  );
  const unsupportedFaceMeta = useMemo(
    () =>
      faceEnabled && targetSet
        ? AVATAR_MORPH_FACE_META.filter((meta) => !targetSet.has(`sd_face_${meta.key}`))
        : [],
    [faceEnabled, targetSet],
  );

  const publish = (next: SagaTreeAvatarMorphStateV1) => {
    draftRef.current = next;
    pendingCommitRef.current = next;
    setDraft(next);
    if (debounceRef.current != null) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      const toCommit = pendingCommitRef.current ?? next;
      pendingCommitRef.current = null;
      onMorphChangeRef.current(validateAvatarMorphInput(toCommit).state);
    }, 50);
  };

  const supportedAge = Boolean(targetSet?.has('sd_age'));
  const ageValue = typeof draft.age === 'number' && Number.isFinite(draft.age) ? draft.age : 0;

  const setAge = (value: number) => {
    const safe = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    const current = draftRef.current;
    publish({ ...current, age: safe });
  };

  const setBody = (key: AvatarMorphBodyKey, value: number) => {
    const current = draftRef.current;
    publish({ ...current, body: { ...current.body, [key]: value } });
  };
  const setFace = (key: AvatarMorphFaceKey, value: number) => {
    const current = draftRef.current;
    publish({ ...current, face: { ...current.face, [key]: value } });
  };

  const totalMorphCount =
    (bodyEnabled ? AVATAR_MORPH_BODY_META.length : 0) +
    (faceEnabled ? AVATAR_MORPH_FACE_META.length : 0);
  const supportedMorphCount = supportedBodyMeta.length + supportedFaceMeta.length;

  const resetSupportedBody = () => {
    const defaults = createDefaultAvatarMorphState().body;
    const current = draftRef.current;
    const nextBody = { ...current.body };
    for (const meta of supportedBodyMeta) {
      const key = meta.key as AvatarMorphBodyKey;
      nextBody[key] = defaults[key];
    }
    publish({ ...current, body: nextBody });
  };

  const resetFaceTriangleNeutral = () => {
    if (!onFaceTriangleChange) return;
    onFaceTriangleChange({
      enabled: false,
      corners: ['heroic', 'noble', 'soft'],
      weights: [1 / 3, 1 / 3, 1 / 3],
    });
  };

  const resetSupportedFace = () => {
    const defaults = createDefaultAvatarMorphState().face;
    const current = draftRef.current;
    const nextFace = { ...current.face };
    for (const meta of supportedFaceMeta) {
      const key = meta.key as AvatarMorphFaceKey;
      nextFace[key] = defaults[key];
    }
    resetFaceTriangleNeutral();
    publish({ ...current, face: nextFace });
  };

  const allFacePresetsAvailable = Boolean(
    targetSet && FACE_PRESET_CATALOG.every((p) => targetSet.has(p.targetName)),
  );

  if (!bodyEnabled && !faceEnabled) {
    return (
      <div
        className="rounded-lg border border-border bg-muted/30 p-4 text-sm text-muted-foreground"
        data-testid="avatar-morph-unsupported"
        role="status"
      >
        Dieses Modell unterstützt keine Body-/Face-Morphs. Slider bleiben ausgeblendet.
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-6" data-testid="avatar-morph-editor">
      <section className="space-y-3 rounded-lg border border-border p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-48 space-y-1.5">
            <Label htmlFor="avatar-morph-species-select">Species-Preset</Label>
            <Select
              value={speciesId}
              disabled={disabled}
              onValueChange={(value) => setSpeciesId(value as BaseBodySpeciesId)}
            >
              <SelectTrigger
                id="avatar-morph-species-select"
                className="w-full"
                data-testid="avatar-morph-species"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BASE_BODY_SPECIES_PRESETS.map((preset) => (
                  <SelectItem key={preset.id} value={preset.id}>
                    {preset.labelDe}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={disabled}
            onClick={() => setPendingSpecies(speciesId)}
            data-testid="avatar-morph-species-apply"
          >
            Preset anwenden…
          </Button>
        </div>
        {morphAnalysisReady && supportedMorphCount === 0 ? (
          <p
            className="flex items-start gap-2 rounded-md border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground/85"
            data-testid="avatar-morph-preset-no-visible-effect"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 break-words">
              Dieses 3D-Modell enthält keine Körper-/Gesichts-Blendshapes. Ein Species-Preset
              speichert Werte und Farben am Charakterbogen, verändert die 3D-Form dieses Modells
              jedoch nicht.
            </span>
          </p>
        ) : null}
        {pendingSpecies ? (
          <div
            className="flex flex-col gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 sm:flex-row sm:items-center"
            role="alertdialog"
            aria-label="Species-Preset bestätigen"
          >
            <p className="flex-1 text-sm">
              Preset überschreibt Morph-Werte
              {morphAnalysisReady
                ? ` (${supportedMorphCount} von ${totalMorphCount} Morphs auf diesem Modell sichtbar)`
                : ''}
              . Eigene Werte behalten?
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="min-h-11"
                onClick={() => {
                  const preset = deriveSpeciesMorphState(pendingSpecies);
                  // Preserve user's chosen age when applying a species proportion preset.
                  publish({ ...preset, age: draftRef.current.age ?? 0 });
                  setPendingSpecies(null);
                }}
              >
                Preset anwenden
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setPendingSpecies(null)}
              >
                Eigene Werte behalten
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      {!morphAnalysisReady ? (
        <div
          className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground/85"
          role="status"
          data-testid={analysisUnavailable ? 'avatar-morph-unavailable' : 'avatar-morph-analyzing'}
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 break-words">
            {analysisUnavailable
              ? 'Aktuell ist kein 3D-Modell geladen — Morph-Targets konnten nicht geprüft werden. Werte am Charakterbogen bleiben erhalten.'
              : 'Modell-Morph-Targets werden geprüft … Aktive Regler erscheinen erst nach abgeschlossener Rig-Analyse.'}
          </span>
        </div>
      ) : null}

      {supportedAge ? (
        <section className="space-y-3 rounded-lg border border-border p-4" aria-labelledby="morph-age-label">
          <div className="flex items-center justify-between gap-2">
            <Label id="morph-age-label" htmlFor="morph-age">
              Alter
            </Label>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 px-3 text-xs"
              disabled={disabled || ageValue === 0}
              onClick={() => setAge(0)}
            >
              Zurücksetzen
            </Button>
          </div>
          <Slider
            id="morph-age"
            data-testid="avatar-morph-age"
            aria-label="Alter"
            aria-valuetext={`${Math.round(ageValue * 100)} Prozent`}
            className="min-h-11"
            disabled={disabled}
            value={[ageValue]}
            min={0}
            max={1}
            step={0.05}
            onValueChange={(values) => setAge(values[0] ?? 0)}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Jung (0.00)</span>
            <output htmlFor="morph-age">{ageValue.toFixed(2)}</output>
            <span>Alt (1.00)</span>
          </div>
        </section>
      ) : null}

      {bodyEnabled ? (
        <section className="space-y-3" aria-labelledby="morph-body-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="morph-body-heading" className="min-w-0 font-medium">
              Körper
            </h3>
            {supportedBodyMeta.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                disabled={disabled}
                onClick={resetSupportedBody}
              >
                Körper reset
              </Button>
            ) : null}
          </div>
          {supportedBodyMeta.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {supportedBodyMeta.map((meta) => (
                <MorphSliderRow
                  key={meta.key}
                  meta={meta}
                  value={draft.body[meta.key as AvatarMorphBodyKey]}
                  disabled={disabled}
                  onChange={(value) => setBody(meta.key as AvatarMorphBodyKey, value)}
                />
              ))}
            </div>
          ) : null}
          {morphAnalysisReady ? (
            <UnsupportedMorphDisclosure
              testId="avatar-morph-body-unsupported"
              labelDe={
                supportedBodyMeta.length > 0 ? 'Weitere Körper-Morphs' : 'Körper-Morphs'
              }
              items={unsupportedBodyMeta}
            />
          ) : null}
        </section>
      ) : null}

      {faceEnabled ? (
        <section className="space-y-3" aria-labelledby="morph-face-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="morph-face-heading" className="min-w-0 font-medium">
              Gesicht
            </h3>
            {supportedFaceMeta.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                disabled={disabled}
                onClick={resetSupportedFace}
              >
                Gesicht reset
              </Button>
            ) : null}
          </div>
          {faceTriangle && onFaceTriangleChange && allFacePresetsAvailable ? (
            <AvatarFaceTrianglePicker
              triangle={faceTriangle}
              disabled={disabled}
              onFocusFace={() => onFocusRegion?.('face')}
              onChange={(next) => {
                onFaceTriangleChange(next);
              }}
              onSimilarVariation={() => {
                onFocusRegion?.('face');
                const supportedDraftFace: Partial<Record<AvatarMorphFaceKey, number>> = {};
                for (const meta of supportedFaceMeta) {
                  const k = meta.key as AvatarMorphFaceKey;
                  supportedDraftFace[k] = draftRef.current.face[k];
                }
                const variation = generateSimilarFaceVariation(faceTriangle, supportedDraftFace);
                onFaceTriangleChange(variation.triangle);
                publish({
                  ...draftRef.current,
                  face: { ...draftRef.current.face, ...variation.faceOverrides },
                });
              }}
            />
          ) : null}
          {supportedFaceMeta.length > 0 ? (
            faceTriangle && onFaceTriangleChange && allFacePresetsAvailable ? (
              <div className="rounded-lg border border-border bg-muted/15">
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  data-testid="avatar-face-expert-toggle"
                  aria-expanded={expertFaceOpen}
                  aria-controls="avatar-face-expert-panel"
                  onClick={() => {
                    onFocusRegion?.('face');
                    setExpertFaceOpen((prev) => !prev);
                  }}
                >
                  {expertFaceOpen ? (
                    <CaretDown className="h-4 w-4 text-primary" aria-hidden />
                  ) : (
                    <CaretRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                  )}
                  <span>Experten-Feintuning ({supportedFaceMeta.length} Regler)</span>
                </button>
                {expertFaceOpen ? (
                  <div
                    id="avatar-face-expert-panel"
                    className="grid grid-cols-1 gap-4 border-t border-border p-4 md:grid-cols-2"
                  >
                    {supportedFaceMeta.map((meta) => (
                      <MorphSliderRow
                        key={meta.key}
                        meta={meta}
                        value={draft.face[meta.key as AvatarMorphFaceKey]}
                        disabled={disabled}
                        onChange={(value) => {
                          setFace(meta.key as AvatarMorphFaceKey, value);
                        }}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {supportedFaceMeta.map((meta) => (
                  <MorphSliderRow
                    key={meta.key}
                    meta={meta}
                    value={draft.face[meta.key as AvatarMorphFaceKey]}
                    disabled={disabled}
                    onChange={(value) => {
                      setFace(meta.key as AvatarMorphFaceKey, value);
                    }}
                  />
                ))}
              </div>
            )
          ) : null}
          {morphAnalysisReady ? (
            <UnsupportedMorphDisclosure
              testId="avatar-morph-face-unsupported"
              labelDe={
                supportedFaceMeta.length > 0 ? 'Weitere Gesichts-Morphs' : 'Gesichts-Morphs'
              }
              items={unsupportedFaceMeta}
            />
          ) : null}
        </section>
      ) : null}

      {!hideLegacyColors ? (
        <section className="space-y-3" aria-labelledby="morph-colors-heading">
          <h3 id="morph-colors-heading" className="font-medium">
            Farben
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {(
              [
                ['skin', 'Haut'],
                ['eyes', 'Augen'],
                ['hair', 'Haare'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex min-h-11 items-center gap-3">
                <span className="w-16 text-sm">{label}</span>
                <input
                  type="color"
                  className="h-11 w-16 cursor-pointer rounded border border-border bg-transparent"
                  value={draft.colors[key].toLowerCase()}
                  disabled={disabled}
                  aria-label={label}
                  onChange={(event) => {
                    const current = draftRef.current;
                    publish({
                      ...current,
                      colors: { ...current.colors, [key]: event.target.value.toUpperCase() },
                    });
                  }}
                />
              </label>
            ))}
          </div>
        </section>
      ) : null}

      <Button
        type="button"
        variant="destructive"
        className="min-h-11"
        disabled={disabled}
        data-testid="avatar-morph-reset-all"
        onClick={() => {
          if (window.confirm('Gesamten Avatar-Morph auf Defaults zurücksetzen?')) {
            resetFaceTriangleNeutral();
            publish(createDefaultAvatarMorphState());
          }
        }}
      >
        Avatar-Morph komplett zurücksetzen
      </Button>
    </div>
  );
}
