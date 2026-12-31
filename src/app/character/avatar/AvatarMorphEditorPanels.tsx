/**
 * AvatarMorphEditorPanels — Full 66-morph anatomical Body & Face sculptor
 * with D&D Height (`0.45–5.00 m`), Age (`0–1000` Jahre), `cm`/`%` unit toggles,
 * direct numeric inputs, Phosphor icons, and Face Triangle (`sd_face_preset_0..7`).
 * Location: src/app/character/avatar/AvatarMorphEditorPanels.tsx
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CaretDown, CaretRight, Info } from '@phosphor-icons/react';
import { useLocale } from '../../../lib/i18n';
import {
  AGE_YEARS_DEFAULT,
  AVATAR_MORPH_BODY_META,
  AVATAR_MORPH_BODY_REGIONS,
  AVATAR_MORPH_FACE_META,
  AVATAR_MORPH_FACE_REGIONS,
  AVATAR_MORPH_MEASUREMENT_SPECS,
  BASE_BODY_SPECIES_PRESETS,
  FACE_PRESET_CATALOG,
  HEIGHT_METERS_DEFAULT,
  ageYearsToMorphWeight,
  bodyHeightMorphToHeightMeters,
  clampAgeYears,
  clampHeightMeters,
  createDefaultAvatarMorphState,
  deriveSpeciesMorphState,
  generateSimilarFaceVariation,
  heightMetersToBodyHeightMorph,
  morphWeightToAgeYears,
  resolveDefaultMuscleRegionVisibility,
  validateAvatarMorphInput,
  type AvatarFaceTriangleStateV1,
  type AvatarMorphBodyKey,
  type AvatarMorphBodyRegionId,
  type AvatarMorphCapabilityFlag,
  type AvatarMorphFaceKey,
  type AvatarMorphFaceRegionId,
  type AvatarMorphParamKey,
  type AvatarMorphParamMeta,
  type AvatarMuscleVisibilityMapV1,
  type BaseBodySpeciesId,
  type SagaTreeAvatarMorphStateV1,
} from '../../../domains/character/avatar';
import { MORPH_LABEL_I18N_KEYS, MORPH_REGION_I18N_KEYS } from './morph-i18n-keys';
import { AvatarFaceTrianglePicker } from './AvatarFaceTrianglePicker';
import { AvatarMuscleVisibilityControls } from './AvatarMuscleVisibilityControls';
import { DndHeightAndAgeControls } from './DndHeightAndAgeControls';
import { HeroFaceDetailSlider } from './HeroFaceDetailSlider';
import { MorphRegionAccordion, MorphUnitToggle, type MorphUnitMode } from './MorphSliderField';
import { Button } from '../../../shared/ui/button';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';

interface AvatarMorphEditorPanelsProps {
  morph: SagaTreeAvatarMorphStateV1;
  onMorphChange: (next: SagaTreeAvatarMorphStateV1) => void;
  capabilities: readonly AvatarMorphCapabilityFlag[];
  presentMorphTargetNames?: readonly string[];
  analysisUnavailable?: boolean;
  implicitHeightMeters?: number;
  faceTriangle?: AvatarFaceTriangleStateV1;
  onFaceTriangleChange?: (next: AvatarFaceTriangleStateV1) => void;
  heroFaceActive?: boolean;
  heroFaceDetailStrength?: number;
  onHeroFaceDetailStrengthChange?: (next: number) => void;
  muscleVisibility?: AvatarMuscleVisibilityMapV1;
  onMuscleVisibilityChange?: (next: AvatarMuscleVisibilityMapV1 | undefined) => void;
  masterVariant?: 'masculine' | 'feminine' | 'neutral' | null;
  onFocusRegion?: (region: 'face' | 'full') => void;
  hideLegacyColors?: boolean;
  disabled?: boolean;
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
  const { t } = useLocale();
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
            {t('editors.character.avatar.unsupportedCount', { count: items.length })}
          </span>
        </span>
      </button>
      {open ? (
        <div
          id={panelId}
          className="space-y-2 border-t border-border px-3 py-2.5 text-xs text-muted-foreground"
        >
          <p>
            {t('editors.character.avatar.unsupportedBodyDesc')}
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
  implicitHeightMeters,
  faceTriangle,
  onFaceTriangleChange,
  heroFaceActive = false,
  heroFaceDetailStrength = 1,
  onHeroFaceDetailStrengthChange,
  muscleVisibility,
  onMuscleVisibilityChange,
  masterVariant = null,
  onFocusRegion,
  hideLegacyColors = false,
  disabled = false,
}: AvatarMorphEditorPanelsProps) {
  const { t } = useLocale();
  const [speciesId, setSpeciesId] = useState<BaseBodySpeciesId>('human');
  const [pendingSpecies, setPendingSpecies] = useState<BaseBodySpeciesId | null>(null);
  const [expertFaceOpen, setExpertFaceOpen] = useState(false);
  const [bodyUnit, setBodyUnit] = useState<MorphUnitMode>('cm');
  const [faceUnit, setFaceUnit] = useState<MorphUnitMode>('cm');
  const [openBodyRegions, setOpenBodyRegions] = useState<ReadonlySet<AvatarMorphBodyRegionId>>(
    () => new Set<AvatarMorphBodyRegionId>(['overall']),
  );
  const [openFaceRegions, setOpenFaceRegions] = useState<ReadonlySet<AvatarMorphFaceRegionId>>(
    () => new Set<AvatarMorphFaceRegionId>(['nose', 'eyes']),
  );

  const debounceRef = useRef<number | null>(null);
  const pendingCommitRef = useRef<SagaTreeAvatarMorphStateV1 | null>(null);
  const draftRef = useRef(morph);
  const onMorphChangeRef = useRef(onMorphChange);
  onMorphChangeRef.current = onMorphChange;
  const [draft, setDraft] = useState(morph);

  useEffect(() => {
    if (debounceRef.current != null || pendingCommitRef.current) return;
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
  const ageYears =
    typeof draft.ageYears === 'number' && Number.isFinite(draft.ageYears)
      ? clampAgeYears(draft.ageYears)
      : typeof draft.age === 'number' && draft.age > 0
        ? morphWeightToAgeYears(draft.age)
        : AGE_YEARS_DEFAULT;
  const hasExplicitHeight =
    typeof draft.heightMeters === 'number' && Number.isFinite(draft.heightMeters);
  const baseImplicitMeters =
    typeof implicitHeightMeters === 'number' && Number.isFinite(implicitHeightMeters)
      ? clampHeightMeters(implicitHeightMeters)
      : undefined;
  const baselineHeightMeters =
    baseImplicitMeters !== undefined
      ? clampHeightMeters(baseImplicitMeters + (draft.body.height ?? 0) * 0.3)
      : bodyHeightMorphToHeightMeters(draft.body.height ?? 0);
  const heightMeters = hasExplicitHeight
    ? clampHeightMeters(draft.heightMeters as number)
    : baselineHeightMeters;

  const setAgeYears = (years: number) => {
    const safeYears = clampAgeYears(years);
    const current = draftRef.current;
    publish({ ...current, ageYears: safeYears, age: ageYearsToMorphWeight(safeYears) });
  };

  const setHeightMeters = (meters: number) => {
    const safeMeters = clampHeightMeters(meters);
    const current = draftRef.current;
    publish({
      ...current,
      heightMeters: safeMeters,
      body: { ...current.body, height: heightMetersToBodyHeightMorph(safeMeters) },
    });
  };

  const resetHeightMeters = () => {
    const current = draftRef.current;
    const next: SagaTreeAvatarMorphStateV1 = { ...current, body: { ...current.body, height: 0 } };
    delete next.heightMeters;
    publish(next);
  };

  const setBody = (key: AvatarMorphBodyKey, value: number) => {
    const current = draftRef.current;
    const next: SagaTreeAvatarMorphStateV1 = { ...current, body: { ...current.body, [key]: value } };
    if (key === 'height') delete next.heightMeters;
    publish(next);
  };
  const setFace = (key: AvatarMorphFaceKey, value: number) => {
    const current = draftRef.current;
    publish({ ...current, face: { ...current.face, [key]: value } });
  };

  const toggleBodyRegion = (id: AvatarMorphBodyRegionId) => {
    onFocusRegion?.('full');
    setOpenBodyRegions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleFaceRegion = (id: AvatarMorphFaceRegionId) => {
    onFocusRegion?.('face');
    setOpenFaceRegions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalMorphCount =
    (bodyEnabled ? AVATAR_MORPH_BODY_META.length : 0) +
    (faceEnabled ? AVATAR_MORPH_FACE_META.length : 0);
  const supportedMorphCount = supportedBodyMeta.length + supportedFaceMeta.length;

  const publishNow = (next: SagaTreeAvatarMorphStateV1) => {
    if (debounceRef.current != null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    draftRef.current = next;
    pendingCommitRef.current = null;
    setDraft(next);
    onMorphChangeRef.current(validateAvatarMorphInput(next).state);
  };

  const localizeItem = (m: AvatarMorphParamMeta): AvatarMorphParamMeta => ({
    ...m,
    labelDe: t(MORPH_LABEL_I18N_KEYS[m.key as AvatarMorphParamKey]),
  });
  const localizeRegion = (region: { id: AvatarMorphBodyRegionId | AvatarMorphFaceRegionId; labelDe: string; descriptionDe: string; iconKey: string }) => ({
    ...region,
    labelDe: t(MORPH_REGION_I18N_KEYS[region.id].label),
    descriptionDe: t(MORPH_REGION_I18N_KEYS[region.id].desc),
  });
  const inheritedMuscleVisibility = useMemo(
    () => resolveDefaultMuscleRegionVisibility(draft.body, masterVariant),
    [draft.body, masterVariant],
  );
  const muscleOverrideCount =
    onMuscleVisibilityChange && muscleVisibility
      ? Object.entries(muscleVisibility).filter(
          ([k, v]) =>
            (k === 'chestDefinition' ||
              k === 'absDefinition' ||
              k === 'shoulderDefinition' ||
              k === 'upperArmDefinition' ||
              k === 'forearmDefinition' ||
              k === 'backDefinition' ||
              k === 'gluteDefinition' ||
              k === 'thighDefinition' ||
              k === 'calfDefinition') &&
            typeof v === 'number' &&
            Number.isFinite(v),
        ).length
      : 0;

  const resetSupportedBody = () => {
    const defaults = createDefaultAvatarMorphState().body;
    const current = draftRef.current;
    const nextBody = { ...current.body };
    for (const meta of supportedBodyMeta) {
      const key = meta.key as AvatarMorphBodyKey;
      nextBody[key] = defaults[key];
    }
    const next: SagaTreeAvatarMorphStateV1 = { ...current, body: nextBody };
    delete next.heightMeters;
    onMuscleVisibilityChange?.(undefined);
    publishNow(next);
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

  // Exclude `height` from body region accordions since DndHeightAndAgeControls renders it above.
  const bodyNonHeightMeta = useMemo(
    () => supportedBodyMeta.filter((m) => m.key !== 'height'),
    [supportedBodyMeta],
  );

  if (!bodyEnabled && !faceEnabled) {
    return (
      <div
        className="rounded-lg border border-border bg-muted/30 p-4 text-sm text-muted-foreground"
        data-testid="avatar-morph-unsupported"
        role="status"
      >
        {t('editors.character.avatar.unsupportedMorphs')}
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-6" data-testid="avatar-morph-editor">
      <section className="space-y-3 rounded-lg border border-border p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-48 space-y-1.5">
            <Label htmlFor="avatar-morph-species-select">{t('editors.character.avatar.speciesPreset')}</Label>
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
                {(() => {
                  const speciesLabelMap: Readonly<Record<BaseBodySpeciesId, string>> = {
                    human: t('editors.character.avatar.species.human'),
                    elf: t('editors.character.avatar.species.elf'),
                    dwarf: t('editors.character.avatar.species.dwarf'),
                    halfling: t('editors.character.avatar.species.halfling'),
                    orc: t('editors.character.avatar.species.orc'),
                    cyborg: t('editors.character.avatar.species.cyborg'),
                    alien: t('editors.character.avatar.species.alien'),
                  };
                  return BASE_BODY_SPECIES_PRESETS.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id}>
                      {speciesLabelMap[preset.id]}
                    </SelectItem>
                  ));
                })()}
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
            {t('editors.character.avatar.applyPresetEllipsis')}
          </Button>
        </div>
        {morphAnalysisReady && supportedMorphCount === 0 ? (
          <p
            className="flex items-start gap-2 rounded-md border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground/85"
            data-testid="avatar-morph-preset-no-visible-effect"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 break-words">
              {t('editors.character.avatar.noBlendshapesNotice')}
            </span>
          </p>
        ) : null}
        {pendingSpecies ? (
          <div
            className="flex flex-col gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 sm:flex-row sm:items-center"
            role="alertdialog"
            aria-label={t('editors.character.avatar.confirmSpeciesPreset')}
          >
            <p className="flex-1 text-sm">
              {t('editors.character.avatar.presetOverwrite', {
                detail: morphAnalysisReady
                  ? t('editors.character.avatar.presetOverwriteCount', { supported: supportedMorphCount, total: totalMorphCount })
                  : '',
              })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="min-h-11"
                onClick={() => {
                  const preset = deriveSpeciesMorphState(pendingSpecies);
                  publish({
                    ...preset,
                    age: draftRef.current.age ?? 0,
                    ageYears: draftRef.current.ageYears ?? AGE_YEARS_DEFAULT,
                  });
                  setPendingSpecies(null);
                }}
              >
                {t('editors.character.avatar.applyPreset')}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setPendingSpecies(null)}
              >
                {t('editors.character.avatar.keepOwnValues')}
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
              ? t('editors.character.avatar.noModelLoaded')
              : t('editors.character.avatar.analyzingMorphs')}
          </span>
        </div>
      ) : null}

      <DndHeightAndAgeControls
        ageYears={ageYears}
        heightMeters={heightMeters}
        defaultHeightMeters={baseImplicitMeters ?? HEIGHT_METERS_DEFAULT}
        hasExplicitHeight={hasExplicitHeight || Math.abs(draft.body.height ?? 0) >= 0.005}
        supportedAge={supportedAge}
        disabled={disabled}
        onAgeYearsChange={setAgeYears}
        onHeightMetersChange={setHeightMeters}
        onResetHeight={resetHeightMeters}
      />

      {bodyEnabled ? (
        <section className="space-y-3" aria-labelledby="morph-body-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="morph-body-heading" className="min-w-0 font-medium">
                {t('editors.character.avatar.bodyHeading', { count: bodyNonHeightMeta.length })}
              </h3>
              {bodyUnit === 'cm' ? (
                <p className="text-xs text-muted-foreground">
                  {t('editors.character.avatar.cmHint')}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <MorphUnitToggle
                unit={bodyUnit}
                onChange={setBodyUnit}
                ariaLabel={t('editors.character.avatar.bodyUnitAria')}
                testIdPrefix="body"
                disabled={disabled}
              />
              {supportedBodyMeta.length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  disabled={disabled}
                  onClick={resetSupportedBody}
                >
                  {t('editors.character.avatar.bodyReset')}
                </Button>
              ) : null}
            </div>
          </div>
          {bodyNonHeightMeta.length > 0 ? (
            <div className="space-y-2.5">
              {AVATAR_MORPH_BODY_REGIONS.map((region) => {
                const items = bodyNonHeightMeta
                  .filter((m) => AVATAR_MORPH_MEASUREMENT_SPECS[m.key].region === region.id)
                  .map(localizeItem);
                const isMuscles = region.id === 'muscles';
                const modifiedCount =
                  items.filter((m) => Math.abs(draft.body[m.key as AvatarMorphBodyKey] ?? 0) > 0.01).length +
                  (isMuscles ? muscleOverrideCount : 0);
                const muscleHeader = isMuscles && onMuscleVisibilityChange ? (
                  <AvatarMuscleVisibilityControls
                    visibility={muscleVisibility}
                    onChange={onMuscleVisibilityChange}
                    inheritedVisibility={inheritedMuscleVisibility}
                    disabled={disabled}
                  />
                ) : undefined;
                return (
                  <MorphRegionAccordion
                    key={region.id}
                    region={localizeRegion(region)}
                    items={items}
                    isOpen={openBodyRegions.has(region.id)}
                    onToggle={() => toggleBodyRegion(region.id)}
                    modifiedCount={modifiedCount}
                    unit={bodyUnit}
                    getValue={(k) => draft.body[k as AvatarMorphBodyKey] ?? 0}
                    onChange={(k, v) => setBody(k as AvatarMorphBodyKey, v)}
                    disabled={disabled}
                    testIdPrefix="body"
                    headerContent={muscleHeader}
                    slidersHeading={muscleHeader ? t('editors.character.avatar.muscleVis.volumeHeading') : undefined}
                    totalCount={muscleHeader ? items.length + 9 : undefined}
                  />
                );
              })}
            </div>
          ) : null}
          {morphAnalysisReady ? (
            <UnsupportedMorphDisclosure
              testId="avatar-morph-body-unsupported"
              labelDe={supportedBodyMeta.length > 0 ? t('editors.character.avatar.moreBodyMorphs') : t('editors.character.avatar.bodyMorphs')}
              items={unsupportedBodyMeta.map(localizeItem)}
            />
          ) : null}
        </section>
      ) : null}

      {faceEnabled ? (
        <section className="space-y-3" aria-labelledby="morph-face-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="morph-face-heading" className="min-w-0 font-medium">
                {t('editors.character.avatar.faceHeading', { count: supportedFaceMeta.length })}
              </h3>
              {faceUnit === 'cm' ? (
                <p className="text-xs text-muted-foreground">
                  {t('editors.character.avatar.cmHint')}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <MorphUnitToggle
                unit={faceUnit}
                onChange={setFaceUnit}
                ariaLabel={t('editors.character.avatar.faceUnitAria')}
                testIdPrefix="face"
                disabled={disabled}
              />
              {supportedFaceMeta.length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  disabled={disabled}
                  onClick={resetSupportedFace}
                >
                  {t('editors.character.avatar.faceReset')}
                </Button>
              ) : null}
            </div>
          </div>
          {heroFaceActive && onHeroFaceDetailStrengthChange ? (
            <HeroFaceDetailSlider value={heroFaceDetailStrength} disabled={disabled} onChange={onHeroFaceDetailStrengthChange} onFocusFace={() => onFocusRegion?.('face')} />
          ) : null}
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
          {supportedFaceMeta.length > 0 ? (() => {
            const renderFaceRegions = () => AVATAR_MORPH_FACE_REGIONS.map((region) => {
              const items = supportedFaceMeta.filter((m) => AVATAR_MORPH_MEASUREMENT_SPECS[m.key].region === region.id).map(localizeItem);
              const modifiedCount = items.filter((m) => Math.abs(draft.face[m.key as AvatarMorphFaceKey] ?? 0) > 0.01).length;
              return <MorphRegionAccordion key={region.id} region={localizeRegion(region)} items={items} isOpen={openFaceRegions.has(region.id)} onToggle={() => toggleFaceRegion(region.id)} modifiedCount={modifiedCount} unit={faceUnit} getValue={(k) => draft.face[k as AvatarMorphFaceKey] ?? 0} onChange={(k, v) => setFace(k as AvatarMorphFaceKey, v)} disabled={disabled} testIdPrefix="face" />;
            });
            return faceTriangle && onFaceTriangleChange && allFacePresetsAvailable ? (
              <div className="rounded-lg border border-border bg-muted/15">
                <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="avatar-face-expert-toggle" aria-expanded={expertFaceOpen} aria-controls="avatar-face-expert-panel" onClick={() => { onFocusRegion?.('face'); setExpertFaceOpen((prev) => !prev); }}>
                  {expertFaceOpen ? <CaretDown className="h-4 w-4 text-primary" aria-hidden /> : <CaretRight className="h-4 w-4 text-muted-foreground" aria-hidden />}
                  <span>{t('editors.character.avatar.expertTuning', { count: supportedFaceMeta.length })}</span>
                </button>
                {expertFaceOpen ? <div id="avatar-face-expert-panel" className="space-y-2.5 border-t border-border p-3">{renderFaceRegions()}</div> : null}
              </div>
            ) : (
              <div className="space-y-2.5">{renderFaceRegions()}</div>
            );
          })() : null}
          {morphAnalysisReady ? (
            <UnsupportedMorphDisclosure
              testId="avatar-morph-face-unsupported"
              labelDe={supportedFaceMeta.length > 0 ? t('editors.character.avatar.moreFaceMorphs') : t('editors.character.avatar.faceMorphs')}
              items={unsupportedFaceMeta.map(localizeItem)}
            />
          ) : null}
        </section>
      ) : null}

      {!hideLegacyColors ? (
        <section className="space-y-3" aria-labelledby="morph-colors-heading">
          <h3 id="morph-colors-heading" className="font-medium">
            {t('editors.character.avatar.colors')}
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {(
              [
                ['skin', t('editors.character.avatar.skin')],
                ['eyes', t('editors.character.avatar.eyes')],
                ['hair', t('editors.character.avatar.hair')],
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
          if (window.confirm(t('editors.character.avatar.resetAllConfirm'))) {
            resetFaceTriangleNeutral();
            onMuscleVisibilityChange?.(undefined);
            publishNow(createDefaultAvatarMorphState());
          }
        }}
      >
        {t('editors.character.avatar.resetAll')}
      </Button>
    </div>
  );
}
