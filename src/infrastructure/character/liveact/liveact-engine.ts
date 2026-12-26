/**
 * LiveActEngine — local webcam/MediaPipe performance-capture core (#329, #331, #445).
 * Location: src/infrastructure/character/liveact/liveact-engine.ts
 *
 * Wraps the shared MediaPipe face source. At most one active camera/detector.
 * Legacy AvatarFaceTrackingRuntime is compatibility-only (no productive canvas consumer).
 * RAW is the tracker's anatomical sample. #447 hybrid fuses anatomical semantic + anatomical
 * dense, then mirrors ONCE (LIVEACT_MIRROR_AVATAR) before map → #448 adaptive temporal →
 * calibrate → retarget → output. Dense (#445) / hybrid (#447) / iris (#446) are side-channels —
 * never stuffed as raw geometry into LiveActFrameV1 (hybrid writes semantic face only).
 */

import {
  DEFAULT_LIVEACT_LIMITS,
  LIVEACT_MIRROR_AVATAR,
  LIVEACT_RANGE_CALIBRATION_STEPS,
  assertDenseFaceFeaturesLocalOnly,
  assertHybridFaceLocalOnly,
  assertLiveActFrameLocalOnly,
  applyHybridFaceToSemantic,
  applyLiveActRetargetProfile,
  DEFAULT_LIVEACT_RETARGET_PROFILE,
  assertLiveActDiagnosticsV2LocalOnly,
  createEmptyLiveActFaceDiagnosticsFrame,
  createEmptyLiveActSourceSample,
  createLiveActDiagnosticsV2Snapshot,
  createLiveActInputCapabilities,
  createNeutralLiveActFrame,
  createUnavailableLiveActAppliedValues,
  liveActNeutralCalibrationPrompt,
  liveActStatusLabelDe,
  mapLiveActSourceSample,
  mirrorLiveActSourceSample,
  resolveLiveActQualityProfile,
  selectPrimaryLiveActFaceIndex,
  shouldDropLiveActInferenceTick,
  shouldThrottleLiveActUiStatus,
  snapshotLiveActDiagnosticsV2FromFrame,
  snapshotLiveActDiagnosticsV2FromSample,
  drivePerformanceFaceWeights,
  solveHybridFace,
  stepLiveActCalibratedFrame,
  liveActCalibrationSetFromPersonalProfile,
  loadLiveActPersonalCalibrationProfile,
  isLiveActPersonalCalibrationScopeComplete,
  type LiveActCalibratedStepV1,
  type LiveActCalibrationProfileV2,
  type LiveActPersonalCalibrationScopeV1,
  type LiveActDenseFaceFeaturesV1,
  type LiveActHybridFaceV1,
  type LiveActIrisGazeV1,
  type LiveActDiagnosticsV2Snapshot,
  type LiveActFaceDiagnosticsFrameV1,
  type LiveActFrameV1,
  type LiveActInputCapabilities,
  type LiveActLimits,
  type LiveActNeutralBaselineV1,
  type LiveActQualityProfile,
  type LiveActRangeCalibrationV1,
  type LiveActRetargetProfileV1,
  type LiveActSourceSample,
  type LiveActStatus,
} from '../../../domains/character/liveact';
import type { LiveActAvatarOutput } from './liveact-avatar-output';
import {
  createMediaPipeLiveActFaceSource,
  type LiveActFaceSource,
  type LiveActFaceSourceFactory,
} from './mediapipe-face-source';
import { claimLiveActCamera, releaseLiveActCamera } from './liveact-camera-claim';
import { LiveActCalibrationController } from './liveact-engine-calibration';
import {
  buildLiveActSideChannels,
  classifyCameraOpenError,
  createMutedPreviewVideo,
  isMobileHint,
  notifySet,
} from './liveact-engine-helpers';
import type {
  LiveActCalibrationResult,
  LiveActCalibrationStatus,
  LiveActDenseFaceFeaturesListener,
  LiveActDiagnosticsListener,
  LiveActDiagnosticsV2Listener,
  LiveActEngineState,
  LiveActFrameListener,
  LiveActHybridFaceListener,
  LiveActIrisGazeListener,
  LiveActStatusListener,
} from './liveact-engine.types';

export type {
  LiveActCalibrationResult,
  LiveActCalibrationStatus,
  LiveActDenseFaceFeaturesListener,
  LiveActDiagnosticsListener,
  LiveActDiagnosticsV2Listener,
  LiveActEngineState,
  LiveActFrameListener,
  LiveActHybridFaceListener,
  LiveActIrisGazeListener,
  LiveActStatusListener,
};

const PERSONAL_CALIBRATION_PAUSED_DE = 'Gesicht nicht erkannt — Kalibrierung pausiert';
const PERSONAL_CALIBRATION_SESSION_ONLY_DE =
  'Premium-Kalibrierung aktiv — lokales Speichern nicht verfügbar. Gilt nur für diese Sitzung.';

/** At most one live LiveAct camera/detector app-wide. */
let activeLiveActEngine: LiveActEngine | null = null;

export function getActiveLiveActEngine(): LiveActEngine | null {
  return activeLiveActEngine;
}

export class LiveActEngine {
  private status: LiveActStatus = 'idle';
  private message = liveActStatusLabelDe('idle');
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private source: LiveActFaceSource | null = null;
  private raf = 0;
  private lastFrameAt = 0;
  private frame: LiveActFrameV1 | null = null;
  private pipelineStep: LiveActCalibratedStepV1 | null = null;
  private sequence = 0;
  private disposed = false;
  private visibilityHandler: (() => void) | null = null;
  private readonly limits: LiveActLimits;
  private readonly qualityProfile: LiveActQualityProfile;
  private readonly fpsCap: number;
  private output: LiveActAvatarOutput | null = null;
  private readonly statusListeners = new Set<LiveActStatusListener>();
  private readonly frameListeners = new Set<LiveActFrameListener>();
  private readonly diagnosticsListeners = new Set<LiveActDiagnosticsListener>();
  private readonly diagnosticsV2Listeners = new Set<LiveActDiagnosticsV2Listener>();
  private readonly denseFaceFeaturesListeners = new Set<LiveActDenseFaceFeaturesListener>();
  private readonly irisGazeListeners = new Set<LiveActIrisGazeListener>();
  private readonly hybridFaceListeners = new Set<LiveActHybridFaceListener>();
  private diagnosticsV2: LiveActDiagnosticsV2Snapshot | null = null;
  private denseFaceFeatures: LiveActDenseFaceFeaturesV1 | null = null;
  private irisGaze: LiveActIrisGazeV1 | null = null;
  private hybridFace: LiveActHybridFaceV1 | null = null;
  private neutralBaseline: LiveActNeutralBaselineV1 | null = null;
  private rangeCalibration: LiveActRangeCalibrationV1 | null = null;
  private personalProfile: LiveActCalibrationProfileV2 | null = null;
  /** Owner + character scope for Profile V2; incomplete ⇒ no persistent load/save. */
  private personalCalibrationScope: LiveActPersonalCalibrationScopeV1 | null = null;
  private readonly calibration: LiveActCalibrationController;
  private startGeneration = 0;
  private inferenceInFlight = 0;
  private droppedInferenceFrames = 0;
  private lastStatusEmitMs = 0;
  private pendingStatusCoalesce = false;
  private statusCoalesceTimer: ReturnType<typeof setTimeout> | null = null;
  private preferredDeviceId: string | undefined;
  private deviceChangeHandler: (() => void) | null = null;
  private retargetProfile: LiveActRetargetProfileV1 = DEFAULT_LIVEACT_RETARGET_PROFILE;

  constructor(
    private readonly sourceFactory: LiveActFaceSourceFactory = async (profile) => {
      const source = await createMediaPipeLiveActFaceSource(profile);
      if (!source) {
        throw new Error('unsupported');
      }
      return source;
    },
    limits: LiveActLimits = DEFAULT_LIVEACT_LIMITS,
  ) {
    this.limits = limits;
    this.qualityProfile = resolveLiveActQualityProfile({
      isMobile: isMobileHint(),
      maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
      limits,
    });
    this.fpsCap = this.qualityProfile.fpsCap;
    this.calibration = new LiveActCalibrationController({
      limits: this.limits,
      qualityProfile: this.qualityProfile,
      pausedMessageDe: PERSONAL_CALIBRATION_PAUSED_DE,
      sessionOnlyMessageDe: PERSONAL_CALIBRATION_SESSION_ONLY_DE,
      getNeutralBaseline: () => this.neutralBaseline,
      setNeutralBaseline: (value) => {
        this.neutralBaseline = value;
      },
      setRangeCalibration: (value) => {
        this.rangeCalibration = value;
      },
      clearPersonalProfile: () => {
        this.personalProfile = null;
      },
      applyPersonalProfile: (profile) => {
        this.applyPersonalProfile(profile);
      },
      getPersonalScope: () => this.personalCalibrationScope,
      emitStatus: (force) => {
        this.emitStatus(force);
      },
    });
    // No scope yet — fail closed (no shared `_default` profile load).
    this.emitStatus(true);
  }

  /**
   * Bind Personal Calibration persistence to authenticated owner + character.
   * Incomplete scope clears runtime personal profile and never loads `_default`.
   */
  setPersonalCalibrationScope(scope: LiveActPersonalCalibrationScopeV1 | null): void {
    const next =
      scope && isLiveActPersonalCalibrationScopeComplete(scope)
        ? {
            ownerLocalId: scope.ownerLocalId.trim(),
            characterLocalId: scope.characterLocalId.trim(),
          }
        : null;
    const prev = this.personalCalibrationScope;
    if (
      prev?.ownerLocalId === next?.ownerLocalId &&
      prev?.characterLocalId === next?.characterLocalId
    ) {
      return;
    }
    // Detach prior scoped profile immediately on switch / clear.
    this.personalProfile = null;
    this.personalCalibrationScope = next;
    this.reloadPersonalProfileFromStore();
    this.emitStatus(true);
  }

  /** @deprecated Use {@link setPersonalCalibrationScope}. Character-only is insufficient. */
  setCharacterLocalId(characterLocalId: string | null): void {
    if (!characterLocalId) {
      this.setPersonalCalibrationScope(null);
      return;
    }
    const owner = this.personalCalibrationScope?.ownerLocalId ?? '';
    this.setPersonalCalibrationScope(owner ? { ownerLocalId: owner, characterLocalId } : null);
  }

  getPersonalCalibrationProfile(): LiveActCalibrationProfileV2 | null {
    return this.personalProfile;
  }

  getPersonalCalibrationScope(): LiveActPersonalCalibrationScopeV1 | null {
    return this.personalCalibrationScope;
  }

  private reloadPersonalProfileFromStore(): void {
    if (!isLiveActPersonalCalibrationScopeComplete(this.personalCalibrationScope)) {
      this.personalProfile = null;
      return;
    }
    const loaded = loadLiveActPersonalCalibrationProfile(this.personalCalibrationScope);
    if (loaded.status === 'valid' && loaded.profile) {
      this.applyPersonalProfile(loaded.profile);
      return;
    }
    // Invalid/mismatched profiles must not apply silently.
    this.personalProfile = null;
  }

  private applyPersonalProfile(profile: LiveActCalibrationProfileV2): void {
    this.personalProfile = profile;
    const set = liveActCalibrationSetFromPersonalProfile(profile);
    this.neutralBaseline = set.neutral;
    this.rangeCalibration = set.range;
  }

  bindOutput(output: LiveActAvatarOutput | null): void {
    const swapped = output !== this.output;
    this.output = output;
    // Model swap must not leak prior applied values or #448 temporal state.
    if (!output) {
      this.diagnosticsV2 = null;
    }
    if (swapped) {
      // Temporal reset only — calibration baselines are product-owned separately.
      this.pipelineStep = null;
    }
  }

  /** First-party retarget profile (identity by default; no filename-based selection). */
  setRetargetProfile(profile: LiveActRetargetProfileV1 | null | undefined): void {
    this.retargetProfile = profile ?? DEFAULT_LIVEACT_RETARGET_PROFILE;
  }

  subscribeStatus(listener: LiveActStatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.getState());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  subscribeFrame(listener: LiveActFrameListener): () => void {
    this.frameListeners.add(listener);
    if (this.frame) listener(this.frame);
    return () => {
      this.frameListeners.delete(listener);
    };
  }

  subscribeDiagnostics(listener: LiveActDiagnosticsListener): () => void {
    this.diagnosticsListeners.add(listener);
    return () => {
      this.diagnosticsListeners.delete(listener);
    };
  }

  /** Diagnostics V2 stage trace (#397) — ref-friendly; no hot-path React state. */
  subscribeDiagnosticsV2(listener: LiveActDiagnosticsV2Listener): () => void {
    this.diagnosticsV2Listeners.add(listener);
    if (this.diagnosticsV2) listener(this.diagnosticsV2);
    return () => {
      this.diagnosticsV2Listeners.delete(listener);
    };
  }

  /**
   * Dense face features side-channel (#445).
   * Single access point for future #446/#447 — not part of LiveActFrameV1.
   */
  subscribeDenseFaceFeatures(listener: LiveActDenseFaceFeaturesListener): () => void {
    this.denseFaceFeaturesListeners.add(listener);
    if (this.denseFaceFeatures) listener(this.denseFaceFeatures);
    return () => {
      this.denseFaceFeaturesListeners.delete(listener);
    };
  }

  getDenseFaceFeatures(): LiveActDenseFaceFeaturesV1 | null {
    return this.denseFaceFeatures;
  }

  subscribeIrisGaze(listener: LiveActIrisGazeListener): () => void {
    this.irisGazeListeners.add(listener);
    if (this.irisGaze) listener(this.irisGaze);
    return () => {
      this.irisGazeListeners.delete(listener);
    };
  }

  getIrisGaze(): LiveActIrisGazeV1 | null {
    return this.irisGaze;
  }

  /**
   * Hybrid mouth/cheek/nose face side-channel (#447).
   * Semantic controls only — raw dense geometry stays out of LiveActFrameV1.
   */
  subscribeHybridFace(listener: LiveActHybridFaceListener): () => void {
    this.hybridFaceListeners.add(listener);
    if (this.hybridFace) listener(this.hybridFace);
    return () => {
      this.hybridFaceListeners.delete(listener);
    };
  }

  getHybridFace(): LiveActHybridFaceV1 | null {
    return this.hybridFace;
  }

  getDiagnosticsV2(): LiveActDiagnosticsV2Snapshot | null {
    return this.diagnosticsV2;
  }

  /** Session range gains from the last successful max pass; null until then. */
  getRangeCalibration(): LiveActRangeCalibrationV1 | null {
    return this.rangeCalibration;
  }

  getState(): LiveActEngineState {
    const cal = this.calibration.getSnapshot();
    return {
      status: this.status,
      message: this.message,
      frame: this.frame,
      fpsCap: this.fpsCap,
      qualityProfileId: this.qualityProfile.id,
      qualityProfileLabelDe: this.qualityProfile.labelDe,
      calibrationStatus: cal.calibrationStatus,
      calibrationMessage: cal.calibrationMessage,
      hasNeutralBaseline: this.neutralBaseline !== null,
      hasRangeCalibration: this.rangeCalibration !== null,
      canAdvanceCalibration: cal.canAdvanceCalibration,
      calibrationAdvanceLabelDe: cal.calibrationAdvanceLabelDe,
      calibrationStepPhase: cal.calibrationStepPhase,
      canStartCalibrationHold: cal.canStartCalibrationHold,
      canRetryCalibrationHold: cal.canRetryCalibrationHold,
      calibrationStepPeaks: cal.calibrationStepPeaks,
      calibrationCountdownSec: cal.calibrationCountdownSec,
      personalCalibrationActive: cal.personalCalibrationActive,
      personalCalibrationPhaseLabelDe: cal.personalCalibrationPhaseLabelDe,
      canSkipPersonalCalibrationPhase: cal.canSkipPersonalCalibrationPhase,
      hasPersonalCalibrationProfile: this.personalProfile !== null,
      droppedInferenceFrames: this.droppedInferenceFrames,
    };
  }

  /** Switch active camera device without releasing the global claim. */
  async switchCameraDevice(deviceId: string | undefined): Promise<void> {
    if (this.disposed) return;
    const sameDevice =
      deviceId === this.preferredDeviceId &&
      Boolean(this.stream?.getVideoTracks().some((track) => track.readyState === 'live'));
    if (sameDevice) return;
    this.preferredDeviceId = deviceId;
    if (this.status !== 'active' && this.status !== 'lost' && this.status !== 'paused') {
      return;
    }
    const gen = this.startGeneration;
    await this.reopenCameraStream(gen);
  }

  getQualityProfile(): LiveActQualityProfile {
    return this.qualityProfile;
  }

  /**
   * Engine/face-source input support only (#381) — never derived from avatar mesh.
   * Available before tracking starts (quality profile); face always true for MediaPipe Face.
   */
  getInputCapabilities(): LiveActInputCapabilities {
    return createLiveActInputCapabilities({
      face: true,
      headPose: this.qualityProfile.enableHeadPose,
      eyeGaze: true,
    });
  }

  /** Preview video element while tracking (engine remains stream owner). */
  getPreviewVideo(): HTMLVideoElement | null {
    return this.video;
  }

  private guardCalibrationStart(): LiveActCalibrationResult | null {
    if (this.disposed) {
      return { ok: false, messageDe: 'LiveAct ist nicht verfügbar.' };
    }
    if (this.status !== 'active' && this.status !== 'lost') {
      return { ok: false, messageDe: 'Kalibrierung erfordert aktives Tracking.' };
    }
    if (this.calibration.isRunning()) {
      return { ok: false, messageDe: 'Kalibrierung läuft bereits.' };
    }
    return null;
  }

  /**
   * Step 1: 30 valid neutral frames within 2 s (on failure the previous calibration is kept).
   * Then one max-pass expression at a time; the user advances with {@link advanceCalibration}.
   * Classic V1 / fallback path — prefer {@link calibratePersonalV2} for Premium Fidelity.
   */
  calibrate(): Promise<LiveActCalibrationResult> {
    const blocked = this.guardCalibrationStart();
    if (blocked) return Promise.resolve(blocked);
    return this.calibration.startClassic(liveActNeutralCalibrationPrompt());
  }

  /**
   * Premium Personal Calibration V2 (#449) — compact auto-advancing ~20–40 s session.
   * Persists a local fingerprint-bound profile (result carries `persisted`); V1 classic {@link calibrate} remains.
   */
  calibratePersonalV2(): Promise<LiveActCalibrationResult> {
    const blocked = this.guardCalibrationStart();
    if (blocked) return Promise.resolve(blocked);
    return this.calibration.startPersonalV2();
  }

  /** Skip current Personal V2 phase when allowed (motor limitation / N/A). */
  skipPersonalCalibrationPhase(): void {
    this.calibration.skipPersonalPhase();
  }

  /** Begin the countdown/hold for the current armed expression. */
  startCalibrationHold(): void {
    this.calibration.startHold();
  }

  /** Discard the last hold and wait for Start again. */
  retryCalibrationHold(): void {
    this.calibration.retryHold();
  }

  /**
   * Advance from review to the next expression, or finish after the last.
   * No-op until the hold is complete and reviewed.
   */
  advanceCalibration(): void {
    this.calibration.advance(LIVEACT_RANGE_CALIBRATION_STEPS.length);
  }

  /** Explicit user action only — never auto-start on construct/reload. */
  async start(deviceId?: string): Promise<void> {
    if (this.disposed) return;
    if (this.status === 'active' || this.status === 'starting') return;

    if (typeof deviceId === 'string' && deviceId.length > 0) {
      this.preferredDeviceId = deviceId;
    }

    const generation = ++this.startGeneration;

    if (activeLiveActEngine && activeLiveActEngine !== this) {
      activeLiveActEngine.stop();
    }
    claimLiveActCamera(this);
    activeLiveActEngine = this;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.setStatus('unsupported', liveActStatusLabelDe('unsupported'));
      this.releaseActiveClaim();
      return;
    }

    this.setStatus('starting', liveActStatusLabelDe('starting'));

    try {
      this.stream = await this.openCameraStream();
    } catch (error) {
      if (generation !== this.startGeneration) return;
      const classified = classifyCameraOpenError(error);
      this.setStatus(classified.status, classified.customMessage ?? liveActStatusLabelDe(classified.status));
      this.releaseActiveClaim();
      return;
    }

    if (this.disposed || activeLiveActEngine !== this || generation !== this.startGeneration) {
      this.cleanupMedia();
      return;
    }

    try {
      this.source = await this.sourceFactory(this.qualityProfile);
    } catch {
      this.cleanupMedia();
      this.setStatus('unsupported', liveActStatusLabelDe('unsupported'));
      this.releaseActiveClaim();
      return;
    }

    if (this.disposed || activeLiveActEngine !== this || generation !== this.startGeneration) {
      this.cleanupMedia();
      return;
    }

    this.video = createMutedPreviewVideo(this.stream);
    await this.video.play().catch(() => undefined);

    if (generation !== this.startGeneration) {
      this.cleanupMedia();
      return;
    }

    this.attachRuntimeListeners();

    this.setStatus('active', liveActStatusLabelDe('active'));
    this.lastFrameAt = 0;
    this.droppedInferenceFrames = 0;
    this.loop();
  }

  stop(): void {
    if (this.disposed) return;
    this.startGeneration += 1;
    this.calibration.cancel('LiveAct gestoppt.');
    this.cancelLoop();
    this.cleanupMedia();
    this.clearRuntimeSamples();
    this.output?.resetLiveActPose();
    this.releaseActiveClaim();
    this.setStatus('stopped', liveActStatusLabelDe('stopped'));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.startGeneration += 1;
    this.calibration.cancel('LiveAct beendet.');
    this.neutralBaseline = null;
    this.rangeCalibration = null;
    this.personalProfile = null;
    this.calibration.resetForDispose();
    this.cancelLoop();
    this.cleanupMedia();
    this.clearRuntimeSamples();
    this.output = null;
    this.statusListeners.clear();
    this.frameListeners.clear();
    this.diagnosticsListeners.clear();
    this.diagnosticsV2Listeners.clear();
    this.denseFaceFeaturesListeners.clear();
    this.irisGazeListeners.clear();
    this.hybridFaceListeners.clear();
    this.releaseActiveClaim();
    this.setStatus('idle', liveActStatusLabelDe('idle'));
  }

  /** Test helper: push one sample through map/smooth without camera. */
  ingestSampleForTests(sample: LiveActSourceSample, timestampMs = 0): LiveActFrameV1 {
    return this.processSample(sample, timestampMs, null, null, null);
  }

  /** Test helper: inject dense features without MediaPipe (#445). */
  ingestDenseFaceFeaturesForTests(frame: LiveActDenseFaceFeaturesV1): void {
    assertDenseFaceFeaturesLocalOnly(frame);
    this.denseFaceFeatures = frame;
    notifySet(this.denseFaceFeaturesListeners, frame);
  }

  private clearRuntimeSamples(): void {
    this.frame = null;
    this.pipelineStep = null;
    this.diagnosticsV2 = null;
    this.denseFaceFeatures = null;
    this.irisGaze = null;
    this.hybridFace = null;
  }

  private releaseActiveClaim(): void {
    if (activeLiveActEngine === this) {
      activeLiveActEngine = null;
    }
    releaseLiveActCamera(this);
  }

  private loop = (): void => {
    if (this.disposed || this.status === 'stopped' || this.status === 'idle') return;
    this.raf = requestAnimationFrame(this.loop);

    if (this.status === 'paused') return;
    const video = this.video;
    const source = this.source;
    if (!video || !source || video.readyState < 2) return;

    const now = performance.now();
    const minDelta = 1000 / Math.max(1, this.fpsCap);
    if (now - this.lastFrameAt < minDelta) return;
    this.lastFrameAt = now;

    if (shouldDropLiveActInferenceTick(this.inferenceInFlight)) {
      this.droppedInferenceFrames += 1;
      this.scheduleCoalescedStatusEmit();
      return;
    }

    this.inferenceInFlight += 1;
    let detect;
    try {
      detect = source.detect(video, now);
    } catch (error) {
      console.warn('[liveact] detect failed', error);
      this.setStatus('error', liveActStatusLabelDe('error'));
      this.stop();
      return;
    } finally {
      this.inferenceInFlight = Math.max(0, this.inferenceInFlight - 1);
    }

    const primary = selectPrimaryLiveActFaceIndex(detect.samples);
    const sample =
      primary >= 0
        ? { ...detect.samples[primary], faceIndex: primary, faceCount: detect.samples.length }
        : createEmptyLiveActSourceSample();

    const diagnosticsRaw =
      primary >= 0 && detect.diagnostics[primary]
        ? detect.diagnostics[primary]
        : createEmptyLiveActFaceDiagnosticsFrame({ timestampMs: now, sequence: this.sequence + 1 });

    const denseRaw =
      primary >= 0 && detect.denseFeatures[primary] ? detect.denseFeatures[primary] : null;

    const irisRaw =
      primary >= 0 && detect.irisGaze[primary] ? detect.irisGaze[primary] : null;

    this.processSample(sample, now, diagnosticsRaw, denseRaw, irisRaw);
  };

  private tickCalibration(sample: LiveActSourceSample): void {
    this.calibration.tick(sample);
  }

  private processSample(
    sample: LiveActSourceSample,
    timestampMs: number,
    diagnosticsSeed: LiveActFaceDiagnosticsFrameV1 | null,
    denseSeed: LiveActDenseFaceFeaturesV1 | null,
    irisSeed: LiveActIrisGazeV1 | null,
  ): LiveActFrameV1 {
    this.sequence += 1;

    // #447 Orientation authority = anatomical.
    // Fuse RAW anatomical semantic + RAW anatomical dense, then mirror ONCE.
    // Never fuse mirrored semantic against unmirrored dense (L/R mismatch).
    const denseForHybrid: LiveActDenseFaceFeaturesV1 | null = denseSeed
      ? {
          ...denseSeed,
          sequence: this.sequence,
          timestampMs,
          presence: denseSeed.presence,
        }
      : null;
    const hybrid = solveHybridFace({
      semanticFace: sample.face,
      dense: denseForHybrid,
      sequence: this.sequence,
      timestampMs,
      denseSequence: denseForHybrid?.sequence ?? null,
    });
    assertHybridFaceLocalOnly(hybrid);
    this.hybridFace = hybrid;
    notifySet(this.hybridFaceListeners, hybrid);

    const anatomicalFused: LiveActSourceSample = {
      ...sample,
      face: applyHybridFaceToSemantic(sample.face, hybrid),
    };
    // Single mirror point — avatar orientation for map/calibrate/output.
    const oriented = LIVEACT_MIRROR_AVATAR
      ? mirrorLiveActSourceSample(anatomicalFused)
      : anatomicalFused;

    const mapped = mapLiveActSourceSample(oriented, {
      timestampMs,
      sequence: this.sequence,
      limits: this.limits,
    });

    this.tickCalibration(oriented);

    const step = stepLiveActCalibratedFrame(
      this.pipelineStep,
      mapped,
      { neutral: this.neutralBaseline, range: this.rangeCalibration },
      this.limits,
      'adaptive',
      this.personalProfile,
    );
    this.pipelineStep = step;
    const { smoothed, calibrated } = step;
    assertLiveActFrameLocalOnly(calibrated);
    this.frame = calibrated;
    const retargeted = applyLiveActRetargetProfile(calibrated, this.retargetProfile);
    this.output?.applyLiveActFrame(retargeted);
    // #451 Premium PerformanceFace — only writes when bind report is premiumEligible.
    const performanceWeights = drivePerformanceFaceWeights({
      hybrid: this.hybridFace,
      face: retargeted.face,
    });
    this.output?.applyPerformanceFaceWeights(performanceWeights);
    notifySet(this.frameListeners, calibrated);

    const applied = this.output
      ? this.output.getAppliedDiagnostics()
      : createUnavailableLiveActAppliedValues();

    const diagnosticsV2 = createLiveActDiagnosticsV2Snapshot({
      timestampMs,
      sequence: this.sequence,
      trackingLost: mapped.trackingLost,
      // RAW remains pre-hybrid tracker sample; mapped includes hybrid face controls.
      raw: snapshotLiveActDiagnosticsV2FromSample(sample),
      mapped: snapshotLiveActDiagnosticsV2FromFrame(mapped),
      smoothed: snapshotLiveActDiagnosticsV2FromFrame(smoothed),
      calibrated: snapshotLiveActDiagnosticsV2FromFrame(calibrated),
      retargeted: snapshotLiveActDiagnosticsV2FromFrame(retargeted),
      applied,
    });
    assertLiveActDiagnosticsV2LocalOnly(diagnosticsV2);
    this.diagnosticsV2 = diagnosticsV2;
    notifySet(this.diagnosticsV2Listeners, diagnosticsV2);

    const { diagnostics, dense, iris } = buildLiveActSideChannels({
      sequence: this.sequence,
      timestampMs,
      trackingLost: mapped.trackingLost,
      sample,
      diagnosticsSeed,
      denseSeed,
      irisSeed,
    });
    notifySet(this.diagnosticsListeners, diagnostics);
    assertLiveActFrameLocalOnly(calibrated);
    this.denseFaceFeatures = dense;
    notifySet(this.denseFaceFeaturesListeners, dense);
    this.irisGaze = iris;
    notifySet(this.irisGazeListeners, iris);

    if (mapped.trackingLost) {
      if (this.status !== 'lost') this.setStatus('lost', liveActStatusLabelDe('lost'));
    } else if (this.status === 'lost') {
      this.setStatus('active', liveActStatusLabelDe('active'));
    } else {
      this.emitStatus(false);
    }

    return calibrated;
  }

  private async openCameraStream(): Promise<MediaStream> {
    const videoConstraints: MediaTrackConstraints = {
      facingMode: 'user',
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: this.fpsCap, max: this.fpsCap },
    };
    if (this.preferredDeviceId) {
      videoConstraints.deviceId = { exact: this.preferredDeviceId };
      delete videoConstraints.facingMode;
    }
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: videoConstraints,
    });
  }

  private async reopenCameraStream(generation: number): Promise<void> {
    this.cleanupStreamOnly();
    if (generation !== this.startGeneration || this.disposed) return;
    try {
      this.stream = await this.openCameraStream();
    } catch {
      this.setStatus('unsupported', 'Kamera nicht verfügbar.');
      this.stop();
      return;
    }
    if (generation !== this.startGeneration || this.disposed) {
      this.cleanupStreamOnly();
      return;
    }
    this.video = createMutedPreviewVideo(this.stream);
    await this.video.play().catch(() => undefined);
    if (generation !== this.startGeneration) {
      this.cleanupStreamOnly();
    }
  }

  private attachRuntimeListeners(): void {
    if (typeof document !== 'undefined' && !this.visibilityHandler) {
      this.visibilityHandler = () => {
        if (typeof document === 'undefined') return;
        if (document.visibilityState === 'hidden') {
          if (this.status === 'active') {
            this.setStatus('paused', liveActStatusLabelDe('paused'));
          }
        } else if (this.status === 'paused') {
          this.setStatus('active', liveActStatusLabelDe('active'));
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
    if (typeof navigator !== 'undefined' && navigator.mediaDevices && !this.deviceChangeHandler) {
      this.deviceChangeHandler = () => {
        if (this.status !== 'active' && this.status !== 'lost' && this.status !== 'paused') {
          return;
        }
        void this.switchCameraDevice(this.preferredDeviceId);
      };
      navigator.mediaDevices.addEventListener('devicechange', this.deviceChangeHandler);
    }
  }

  private cleanupStreamOnly(): void {
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
      this.video = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  private cancelLoop(): void {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private cleanupMedia(): void {
    if (this.statusCoalesceTimer !== null) {
      clearTimeout(this.statusCoalesceTimer);
      this.statusCoalesceTimer = null;
    }
    this.pendingStatusCoalesce = false;
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (this.deviceChangeHandler && typeof navigator !== 'undefined' && navigator.mediaDevices) {
      navigator.mediaDevices.removeEventListener('devicechange', this.deviceChangeHandler);
      this.deviceChangeHandler = null;
    }
    try {
      this.source?.dispose();
    } catch {
      // ignore
    }
    this.source = null;
    this.cleanupStreamOnly();
    this.inferenceInFlight = 0;
  }

  private setStatus(status: LiveActStatus, message: string): void {
    this.status = status;
    this.message = message;
    this.emitStatus(true);
  }

  private scheduleCoalescedStatusEmit(): void {
    if (this.pendingStatusCoalesce || this.statusCoalesceTimer !== null) return;
    this.pendingStatusCoalesce = true;
    const delay = Math.max(50, 1000 / 5);
    this.statusCoalesceTimer = setTimeout(() => {
      this.statusCoalesceTimer = null;
      this.pendingStatusCoalesce = false;
      this.emitStatus(false);
    }, delay);
  }

  private emitStatus(force: boolean): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && shouldThrottleLiveActUiStatus(this.lastStatusEmitMs, now)) {
      this.scheduleCoalescedStatusEmit();
      return;
    }
    this.lastStatusEmitMs = now;
    notifySet(this.statusListeners, this.getState());
  }
}

/** Neutral empty frame helper for adapters that need a typed placeholder. */
export function createIdleLiveActFrame(): LiveActFrameV1 {
  return createNeutralLiveActFrame({ timestampMs: 0, sequence: 0, trackingLost: true });
}
