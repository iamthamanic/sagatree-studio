/**
 * AvatarCanvas — React canvas host for the CharacterStudio Three.js runtime.
 * Location: src/app/character/avatar/AvatarCanvas.tsx
 */
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode, type RefObject } from 'react';
import { ArrowClockwise } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { useTheme } from '../../../lib/theme-provider';
import type { CharacterAvatarDto } from '../../../domains/character/domain/character.entity';
import {
  isLegacySpeciesModelUrl,
  type AvatarAnimationActionId,
  type AvatarAnimationSupportResult,
  type AvatarEquipmentVisual,
  type AvatarIdlePoseId,
  type AvatarLightingModeId,
  type AvatarRigAnalysisResult,
  type AvatarViewportOutfitMode,
  type FacialAvailability,
  type FacialCanonicalKey,
  type MtoonStyleCompatibility,
} from '../../../domains/character/avatar';
import { AvatarStageControls } from './AvatarStageControls';
import { CharacterStudioRuntime, type AvatarRuntimeState, type AvatarCameraFrameId } from '../../../infrastructure/character/avatar/character-studio-runtime';
import type { ModularTraitLoadStateEvent } from '../../../infrastructure/character/avatar/avatar-modular-traits-runtime';
import type { AvatarAnimationRuntimeState } from '../../../infrastructure/character/avatar/avatar-animation-runtime';
import type { AvatarFacialRuntimeState } from '../../../infrastructure/character/avatar/avatar-facial-runtime';
import { getAvatarAssetManifest, resolveAvatarModelUrl } from '../../../infrastructure/character/avatar/avatar-asset-manifests';
import { AvatarRigCapabilityPanel } from './AvatarRigCapabilityPanel';
import { AvatarAnimationPreviewControls } from './AvatarAnimationPreviewControls';
import { AvatarFacialPreviewControls } from './AvatarFacialPreviewControls';
import { AvatarCameraViewControls } from './AvatarCameraViewControls';
import { AvatarMtoonStyleToggle } from './AvatarMtoonStyleToggle';

/** Imperative portrait snapshot API for CharacterEditor (manual + auto after Meshy/import). */
export type AvatarPortraitCaptureHandle = {
  isReady: () => boolean;
  capturePortraitBlob: () => Promise<Blob | null>;
};

interface AvatarCanvasProps {
  avatar: CharacterAvatarDto;
  canvasRef?: RefObject<HTMLCanvasElement>;
  captureApiRef?: MutableRefObject<AvatarPortraitCaptureHandle | null>;
  /** Fires when the 3D model reaches ready (after load). Used for auto-portrait. */
  onRuntimeReady?: () => void;
  /** Fires when the 3D runtime fails to load the active model. */
  onRuntimeError?: (message: string) => void;
  /** Fires whenever rig analysis updates or resets (e.g. morph target gating). */
  onRigAnalysis?: (analysis: AvatarRigAnalysisResult | null) => void;
  className?: string;
  /**
   * editor = full preview controls; live = compact chrome only (Session/Player #244 / #334 LiveAct).
   * Default editor.
   */
  controlMode?: 'editor' | 'live';
  /** @deprecated LiveAct owns tracking via AvatarSurfaceViewer (#334). Kept for API compat. */
  enableFaceTracking?: boolean;
  /** Editor Surface hosts LiveAct gear (#330) — hide legacy bar under canvas. */
  hideEditorFaceTrackingBar?: boolean;
  /** Editor Surface hosts MToon in viewport gear (#330). */
  hideMtoonToggle?: boolean;
  /** Notify Surface chrome of MToon state + apply callback. */
  onMtoonState?: (enabled: boolean, apply: (enabled: boolean) => void) => void;
  /** Imperative access to CharacterStudioRuntime (LiveAct bind). */
  studioRuntimeRef?: MutableRefObject<CharacterStudioRuntime | null>;
  /**
   * Rendered immediately under the aspect-[4/5] 3D frame (before camera/anim controls).
   * Used for Face Mapping panel host (#420).
   */
  belowViewportSlot?: ReactNode;
  /** Camera frame applied once the model reaches ready (e.g. expand modal → face). */
  initialCameraFrame?: AvatarCameraFrameId;
  /** Active species id driving `sd_species_*` morphs on canonical CC-01 master rigs. */
  speciesId?: string | null;
  /** CC-03: Optional equipped armor outfit id derived from Inventory v2 `torsoOuter` / legacy `body` slot. */
  equippedArmorOutfitId?: string | null;
  /** CC-11 S3: Optional rigid socket equipment visuals projected from Inventory v2. */
  rigidEquipmentVisuals?: readonly AvatarEquipmentVisual[];
  /** CC-03 follow-up: live GLB load/error state events from AvatarModularTraitsRuntime. */
  onModularTraitLoadState?: (event: ModularTraitLoadStateEvent) => void;
}

async function dataUrlToPngBlob(dataUrl: string): Promise<Blob | null> {
  try {
    const response = await fetch(dataUrl);
    if (!response.ok) return null;
    const blob = await response.blob();
    return blob.type ? blob : new Blob([blob], { type: 'image/png' });
  } catch {
    return null;
  }
}

const initialState: AvatarRuntimeState = {
  status: 'loading',
  message: '3D-Runtime wird gestartet …',
};

export function AvatarCanvas({
  avatar,
  canvasRef,
  captureApiRef,
  onRuntimeReady,
  onRuntimeError,
  onRigAnalysis,
  className,
  controlMode = 'editor',
  enableFaceTracking: _enableFaceTracking = false,
  hideEditorFaceTrackingBar = false,
  hideMtoonToggle = false,
  onMtoonState,
  studioRuntimeRef,
  belowViewportSlot,
  initialCameraFrame = 'full',
  speciesId = null,
  equippedArmorOutfitId = null,
  rigidEquipmentVisuals,
  onModularTraitLoadState,
}: AvatarCanvasProps) {
  const localRef = useRef<HTMLCanvasElement>(null);
  const targetRef = canvasRef ?? localRef;
  const runtimeRef = useRef<CharacterStudioRuntime>();
  const onRuntimeReadyRef = useRef(onRuntimeReady);
  onRuntimeReadyRef.current = onRuntimeReady;
  const onRuntimeErrorRef = useRef(onRuntimeError);
  onRuntimeErrorRef.current = onRuntimeError;
  const onRigAnalysisRef = useRef(onRigAnalysis);
  onRigAnalysisRef.current = onRigAnalysis;
  const onModularTraitLoadStateRef = useRef(onModularTraitLoadState);
  onModularTraitLoadStateRef.current = onModularTraitLoadState;
  const initialCameraFrameRef = useRef(initialCameraFrame);
  initialCameraFrameRef.current = initialCameraFrame;
  const [runtimeState, setRuntimeState] = useState<AvatarRuntimeState>(initialState);
  const [reloadAttempt, setReloadAttempt] = useState(0);
  const [rigAnalysis, setRigAnalysis] = useState<AvatarRigAnalysisResult | null>(null);
  const [styleNotice, setStyleNotice] = useState<string | null>(null);
  const [animationSupport, setAnimationSupport] = useState<AvatarAnimationSupportResult | null>(null);
  const [activeAnimation, setActiveAnimation] = useState<AvatarAnimationActionId | null>(null);
  const [animationMessage, setAnimationMessage] = useState<string | undefined>(undefined);
  const [facialAvailability, setFacialAvailability] = useState<FacialAvailability | null>(null);
  const [activeFacialKey, setActiveFacialKey] = useState<FacialCanonicalKey | null>(null);
  const [facialMessage, setFacialMessage] = useState<string | undefined>(undefined);
  const [inspectMode, setInspectMode] = useState(false);
  const [activeFrame, setActiveFrame] = useState<AvatarCameraFrameId | null>(initialCameraFrame);
  const [mtoonStyleEnabled, setMtoonStyleEnabled] = useState(true);
  const [lightingMode, setLightingMode] = useState<AvatarLightingModeId>('daylight');
  const [idlePose, setIdlePose] = useState<AvatarIdlePoseId>('relaxed');
  const [outfitMode, setOutfitMode] = useState<AvatarViewportOutfitMode>('armor');
  const [showWeapons, setShowWeapons] = useState(true);
  const [hasToggleableOutfits, setHasToggleableOutfits] = useState(true);
  const manifest = getAvatarAssetManifest(avatar.preset);
  const manifestRef = useRef(manifest);
  manifestRef.current = manifest;
  const effectiveAvatar = useMemo(
    () =>
      isLegacySpeciesModelUrl(avatar.model_url) && avatar.face_anchors
        ? { ...avatar, face_anchors: undefined }
        : avatar,
    [avatar],
  );
  const avatarRef = useRef(effectiveAvatar);
  avatarRef.current = effectiveAvatar;
  const speciesIdRef = useRef(speciesId);
  speciesIdRef.current = speciesId;
  const rigidVisualsRef = useRef(rigidEquipmentVisuals);
  rigidVisualsRef.current = rigidEquipmentVisuals;
  const modelUrl = resolveAvatarModelUrl(effectiveAvatar);
  const { theme } = useTheme();
  const [systemPrefersLight, setSystemPrefersLight] = useState<boolean>(() =>
    typeof window !== 'undefined' ? Boolean(window.matchMedia?.('(prefers-color-scheme: light)').matches) : false,
  );
  useEffect(() => {
    if (theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setSystemPrefersLight(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);
  const resolvedThemeMode: 'dark' | 'light' =
    theme === 'light' ? 'light' : theme === 'dark' ? 'dark' : systemPrefersLight ? 'light' : 'dark';
  const themeModeRef = useRef<'dark' | 'light'>(resolvedThemeMode);
  themeModeRef.current = resolvedThemeMode;
  const controlModeRef = useRef<'editor' | 'live'>(controlMode);
  controlModeRef.current = controlMode;
  const showEditorControls = controlMode === 'editor';
  const showMtoonToggle = showEditorControls && !hideMtoonToggle;

  useEffect(() => {
    const canvas = targetRef.current;
    if (!canvas) return;

    const onAnimation = (state: AvatarAnimationRuntimeState) => {
      setAnimationSupport(state.support);
      setActiveAnimation(state.activeAction);
      setAnimationMessage(state.message);
    };
    const onFacial = (state: AvatarFacialRuntimeState) => {
      setFacialAvailability(state.availability);
      const entries = Object.entries(state.weights).filter(([, w]) => (w ?? 0) > 0.01);
      const top = entries.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
      setActiveFacialKey((top?.[0] as FacialCanonicalKey | undefined) ?? 'neutral');
      setFacialMessage(state.message);
    };
    const onStateChange = (state: AvatarRuntimeState) => {
      setRuntimeState(state);
      if (state.status === 'ready') {
        setHasToggleableOutfits(runtimeRef.current?.hasToggleableOutfitMeshes() ?? false);
        const frame = initialCameraFrameRef.current;
        if (frame && frame !== 'full') {
          runtimeRef.current?.applyCameraFrame(frame);
          setActiveFrame(frame);
          setInspectMode(runtimeRef.current?.isInspectMode() ?? true);
        }
        onRuntimeReadyRef.current?.();
      } else if (state.status === 'error') {
        setRigAnalysis(null);
        onRigAnalysisRef.current?.(null);
        onRuntimeErrorRef.current?.(state.message);
      }
    };

    const handleRigAnalysis = (analysis: AvatarRigAnalysisResult | null) => {
      setRigAnalysis(analysis);
      onRigAnalysisRef.current?.(analysis);
    };

    const handleCameraFrameChange = (frame: AvatarCameraFrameId, nextInspectMode: boolean) => {
      setActiveFrame(frame);
      setInspectMode(nextInspectMode);
    };

    const runtime = new CharacterStudioRuntime(
      canvas,
      onStateChange,
      handleRigAnalysis,
      onAnimation,
      onFacial,
      handleCameraFrameChange,
      (hasOutfits) => setHasToggleableOutfits(hasOutfits),
      (event) => onModularTraitLoadStateRef.current?.(event),
      { controlMode: controlModeRef.current, themeMode: themeModeRef.current },
    );
    runtimeRef.current = runtime;
    if (studioRuntimeRef) studioRuntimeRef.current = runtime;

    const win = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : null;
    const prevTelemetry = win ? win.__SAGA_STUDIO_TELEMETRY__ : undefined;
    const telemetryFn = () => ({
      telemetry: runtime.getTelemetrySnapshot(),
      look: runtime.getSolavisLookState(),
      showcase: runtime.getShowcaseRuntimeInfo(),
    });
    if (win) {
      win.__SAGA_STUDIO_TELEMETRY__ = telemetryFn;
    }

    if (captureApiRef) {
      captureApiRef.current = {
        isReady: () => Boolean(runtimeRef.current?.isPortraitReady()),
        capturePortraitBlob: async () => {
          const active = runtimeRef.current;
          if (!active?.isPortraitReady()) return null;
          // Let layout/resize settle one frame before snapshot.
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          });
          if (!runtimeRef.current?.isPortraitReady()) return null;
          return dataUrlToPngBlob(runtimeRef.current.capturePortraitDataUrl());
        },
      };
    }

    return () => {
      if (win && win.__SAGA_STUDIO_TELEMETRY__ === telemetryFn) {
        if (prevTelemetry === undefined) delete win.__SAGA_STUDIO_TELEMETRY__;
        else win.__SAGA_STUDIO_TELEMETRY__ = prevTelemetry;
      }
      if (captureApiRef) captureApiRef.current = null;
      runtime.dispose();
      runtimeRef.current = undefined;
      if (studioRuntimeRef) studioRuntimeRef.current = null;
      setRigAnalysis(null);
      onRigAnalysisRef.current?.(null);
    };
  }, [targetRef, captureApiRef, studioRuntimeRef]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => runtimeRef.current?.setPrefersReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;

    if (!modelUrl) {
      const missingMessage = 'Für dieses Avatar-Preset ist noch kein sicheres VRM/GLB-Modell hinterlegt.';
      runtime.applyMorphState({ body: {}, face: {}, age: 0 }, null);
      setRuntimeState({
        status: 'error',
        message: missingMessage,
      });
      setRigAnalysis(null);
      onRigAnalysisRef.current?.(null);
      setAnimationSupport(null);
      setActiveAnimation(null);
      setFacialAvailability(null);
      setActiveFacialKey(null);
      onRuntimeErrorRef.current?.(missingMessage);
      return;
    }

    setRigAnalysis(null);
    onRigAnalysisRef.current?.(null);
    void runtime.loadModel(modelUrl, avatarRef.current, manifestRef.current, rigidVisualsRef.current);
    runtime.applyMorphState(avatarRef.current.morph ?? { body: {}, face: {}, age: 0 }, speciesIdRef.current);
    setInspectMode(false);
    setActiveFrame(initialCameraFrameRef.current);
    setMtoonStyleEnabled(true);
  }, [modelUrl, reloadAttempt]);

  useEffect(() => {
    runtimeRef.current?.setThemeMode(resolvedThemeMode);
  }, [resolvedThemeMode]);

  useEffect(() => {
    runtimeRef.current?.setEquippedArmorOutfitId(equippedArmorOutfitId);
  }, [equippedArmorOutfitId]);

  useEffect(() => {
    if (runtimeState.status !== 'ready') return;
    void runtimeRef.current?.applyRigidEquipmentVisuals(rigidEquipmentVisuals ?? []);
  }, [rigidEquipmentVisuals, runtimeState.status]);

  useEffect(() => {
    runtimeRef.current?.applyAppearance(effectiveAvatar, manifest);
    runtimeRef.current?.applyMorphState(
      effectiveAvatar.morph ?? { body: {}, face: {}, age: 0 },
      speciesId,
    );
    const compatibility: MtoonStyleCompatibility | undefined =
      runtimeRef.current?.getStyleCompatibility();
    setStyleNotice(compatibility?.noticeDe ?? null);
  }, [effectiveAvatar, manifest, speciesId]);

  useEffect(() => {
    const apply = (enabled: boolean) => {
      runtimeRef.current?.setMtoonStyleEnabled(enabled);
      setMtoonStyleEnabled(enabled);
      const compatibility = runtimeRef.current?.getStyleCompatibility();
      setStyleNotice(compatibility?.noticeDe ?? null);
    };
    onMtoonState?.(mtoonStyleEnabled, apply);
  }, [mtoonStyleEnabled, onMtoonState, runtimeState.status]);

  return (
    <div className={className ?? 'relative flex w-full flex-col gap-2'}>
      <div
        className="relative aspect-[4/5] max-h-[min(60vh,560px)] w-full overflow-hidden rounded-lg border border-border bg-[#ECE8DF] shadow-inner dark:bg-[#0A1120] @[768px]/editor:sticky @[768px]/editor:top-0 @[768px]/editor:z-10 @[768px]/editor:max-h-[min(52vh,480px)]"
        data-avatar-canvas-viewport="true"
      >
        <canvas
          ref={targetRef}
          className="absolute inset-0 h-full w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={`Interaktive echte 3D-Vorschau für ${manifest.displayName}`}
          tabIndex={0}
        />

        {showMtoonToggle ? (
          <AvatarMtoonStyleToggle
            enabled={mtoonStyleEnabled}
            disabled={runtimeState.status !== 'ready'}
            onChange={(enabled) => {
              runtimeRef.current?.setMtoonStyleEnabled(enabled);
              setMtoonStyleEnabled(enabled);
              const compatibility = runtimeRef.current?.getStyleCompatibility();
              setStyleNotice(compatibility?.noticeDe ?? null);
            }}
          />
        ) : null}

        {runtimeState.status === 'loading' && (
          <div className="pointer-events-none absolute left-3 top-3 z-[1] flex items-center gap-2 rounded-md border border-white/10 bg-black/45 px-2.5 py-1.5 text-[11px] text-slate-200 backdrop-blur-sm">
            <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-amber-400" />
            <span>{runtimeState.message}</span>
          </div>
        )}

        {runtimeState.status === 'error' && (
          <div
            className="pointer-events-auto absolute inset-x-3 bottom-3 z-[5] max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-lg border border-red-400/70 bg-slate-950/92 p-3 text-center text-xs text-slate-100 backdrop-blur"
            data-testid="avatar-canvas-error"
            role="alert"
          >
            <p className="break-words">{runtimeState.message}</p>
            <Button
              type="button"
              variant="outline"
              className="mt-2 min-h-[44px] border-slate-600 bg-slate-900/90 text-slate-100 hover:border-amber-400/70 hover:bg-slate-800 hover:text-amber-300"
              data-testid="avatar-canvas-retry"
              onClick={() => setReloadAttempt((attempt) => attempt + 1)}
            >
              <ArrowClockwise className="mr-1.5 h-4 w-4" aria-hidden />
              Erneut laden
            </Button>
          </div>
        )}

        {styleNotice && runtimeState.status === 'ready' ? (
          <div
            className="pointer-events-none absolute inset-x-3 bottom-3 z-[1] rounded-md border border-amber-400/25 bg-slate-950/80 px-2.5 py-1.5 text-[11px] text-amber-100 backdrop-blur"
            data-testid="avatar-mtoon-style-notice"
            role="status"
          >
            {styleNotice}
          </div>
        ) : null}
      </div>
      {belowViewportSlot}
      {showEditorControls ? (
        <AvatarCameraViewControls
          inspectMode={inspectMode}
          activeFrame={activeFrame}
          disabled={runtimeState.status !== 'ready'}
          onInspectChange={(enabled) => {
            runtimeRef.current?.setInspectMode(enabled);
            setInspectMode(enabled);
          }}
          onFrame={(frame) => {
            runtimeRef.current?.applyCameraFrame(frame);
            setActiveFrame(frame);
            setInspectMode(runtimeRef.current?.isInspectMode() ?? frame !== 'full');
          }}
          onReset={() => {
            runtimeRef.current?.resetCamera();
            setInspectMode(false);
            setActiveFrame('full');
          }}
        />
      ) : null}
      {showEditorControls ? (
        <AvatarStageControls
          lightingMode={lightingMode}
          onLightingModeChange={(mode) => {
            setLightingMode(mode);
            runtimeRef.current?.setLightingMode(mode);
          }}
          idlePose={idlePose}
          onIdlePoseChange={(pose) => {
            setIdlePose(pose);
            runtimeRef.current?.setIdlePose(pose);
          }}
          outfitMode={outfitMode}
          onOutfitModeChange={(mode) => {
            setOutfitMode(mode);
            runtimeRef.current?.setViewportOutfitMode(mode);
            setHasToggleableOutfits(runtimeRef.current?.hasToggleableOutfitMeshes() ?? false);
          }}
          showWeapons={showWeapons}
          onShowWeaponsChange={(visible) => {
            setShowWeapons(visible);
            runtimeRef.current?.setShowWeapons(visible);
          }}
          hasToggleableOutfits={hasToggleableOutfits}
          disabled={runtimeState.status !== 'ready'}
        />
      ) : null}
      {showEditorControls ? (
        <AvatarAnimationPreviewControls
          support={animationSupport}
          activeAction={activeAnimation}
          message={animationMessage}
          disabled={runtimeState.status !== 'ready'}
          onSelect={(actionId) => {
            runtimeRef.current?.playAnimation(actionId);
          }}
        />
      ) : null}
      {showEditorControls ? (
        <AvatarFacialPreviewControls
          availability={facialAvailability}
          activeKey={activeFacialKey}
          message={facialMessage}
          disabled={runtimeState.status !== 'ready'}
          onSet={(key, weight) => {
            runtimeRef.current?.setFacialWeight(key, weight);
          }}
          onReset={() => {
            runtimeRef.current?.resetFacialToNeutral();
          }}
        />
      ) : null}
      {showEditorControls ? <AvatarRigCapabilityPanel analysis={rigAnalysis} /> : null}
    </div>
  );
}
