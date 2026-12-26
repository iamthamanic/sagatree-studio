/**
 * liveact-engine-calibration — Classic V1 neutral/range and Personal V2 calibration state machine.
 * Location: src/infrastructure/character/liveact/liveact-engine-calibration.ts
 *
 * Purely in-memory session state; delegates persistence of completed V2 profiles
 * to the domain store (no direct storage access here).
 */

import {
  LIVEACT_CALIBRATION_FRAME_TARGET,
  LIVEACT_CALIBRATION_TIMEOUT_MS,
  LIVEACT_PERSONAL_CALIBRATION_PHASES,
  LIVEACT_RANGE_CALIBRATION_STEPS,
  LIVEACT_RANGE_STEP_MIN_FRAMES,
  LIVEACT_RANGE_STEP_MIN_MS,
  advanceLiveActPersonalCalibrationPhase,
  createLiveActCalibrationAccumulator,
  createLiveActPersonalCalibrationSessionV2,
  createLiveActRangeCalibrationAccumulator,
  currentLiveActPersonalPhaseId,
  finalizeLiveActCalibration,
  finalizeLiveActPersonalCalibrationProfile,
  finalizeLiveActRangeCalibration,
  hasLiveActPersonalCalibrationEnoughValidSamples,
  isLiveActPersonalCalibrationPhaseComplete,
  liveActPersonalCalibrationPhaseRemainingSec,
  liveActRangeCalibrationStepPrompt,
  liveActRangeStepChannels,
  liveActRangeStepHoldMs,
  pushLiveActCalibrationSample,
  pushLiveActPersonalCalibrationSample,
  pushLiveActRangeCalibrationSample,
  saveLiveActPersonalCalibrationProfile,
  skipLiveActPersonalCalibrationPhase,
  type LiveActCalibrationAccumulator,
  type LiveActCalibrationProfileV2,
  type LiveActCalibrationStepPeakV1,
  type LiveActFaceChannelId,
  type LiveActLimits,
  type LiveActNeutralBaselineV1,
  type LiveActPersonalCalibrationScopeV1,
  type LiveActPersonalCalibrationSessionV2,
  type LiveActQualityProfile,
  type LiveActRangeCalibrationAccumulator,
  type LiveActRangeCalibrationV1,
  type LiveActRangeStepPhase,
  type LiveActSourceSample,
} from '../../../domains/character/liveact';
import type {
  LiveActCalibrationResult,
  LiveActCalibrationStatus,
} from './liveact-engine.types';

export interface LiveActCalibrationHost {
  readonly limits: LiveActLimits;
  readonly qualityProfile: LiveActQualityProfile;
  readonly pausedMessageDe: string;
  readonly sessionOnlyMessageDe: string;
  getNeutralBaseline(): LiveActNeutralBaselineV1 | null;
  setNeutralBaseline(value: LiveActNeutralBaselineV1 | null): void;
  setRangeCalibration(value: LiveActRangeCalibrationV1 | null): void;
  clearPersonalProfile(): void;
  applyPersonalProfile(profile: LiveActCalibrationProfileV2): void;
  getPersonalScope(): LiveActPersonalCalibrationScopeV1 | null;
  emitStatus(force: boolean): void;
}

export class LiveActCalibrationController {
  private personalSession: LiveActPersonalCalibrationSessionV2 | null = null;
  private personalCalibrating = false;
  private personalCapturePaused = false;
  private calibrating = false;
  private calibrationPhase: 'neutral' | 'range' = 'neutral';
  private calibrationAccumulator: LiveActCalibrationAccumulator =
    createLiveActCalibrationAccumulator();
  private rangeAccumulator: LiveActRangeCalibrationAccumulator =
    createLiveActRangeCalibrationAccumulator();
  private rangeStepIndex = 0;
  private rangeStepStartedAtMs = 0;
  private rangeStepFrameCount = 0;
  private rangeStepHoldMs: number = LIVEACT_RANGE_STEP_MIN_MS;
  private rangeStepPhase: LiveActRangeStepPhase = 'armed';
  private rangeStepPeakMax: Partial<Record<LiveActFaceChannelId, number>> = {};
  private rangeStepPeaks: LiveActCalibrationStepPeakV1[] = [];
  private lastEmittedCountdownSec: number | null = null;
  private calibrationStartedAtMs = 0;
  private calibrationResolve: ((result: LiveActCalibrationResult) => void) | null = null;
  private calibrationStatus: LiveActCalibrationStatus = 'idle';
  private calibrationMessage = '';

  constructor(private readonly host: LiveActCalibrationHost) {}

  isRunning(): boolean {
    return this.calibrating || this.personalCalibrating;
  }

  getSnapshot(): {
    calibrationStatus: LiveActCalibrationStatus;
    calibrationMessage: string;
    canAdvanceCalibration: boolean;
    calibrationAdvanceLabelDe: 'Weiter' | 'Fertig' | null;
    calibrationStepPhase: LiveActRangeStepPhase | null;
    canStartCalibrationHold: boolean;
    canRetryCalibrationHold: boolean;
    calibrationStepPeaks: readonly LiveActCalibrationStepPeakV1[];
    calibrationCountdownSec: number | null;
    personalCalibrationActive: boolean;
    personalCalibrationPhaseLabelDe: string | null;
    canSkipPersonalCalibrationPhase: boolean;
  } {
    return {
      calibrationStatus: this.calibrationStatus,
      calibrationMessage: this.calibrationMessage,
      canAdvanceCalibration: this.computeCanAdvanceCalibration(),
      calibrationAdvanceLabelDe: this.computeCalibrationAdvanceLabel(),
      calibrationStepPhase:
        this.calibrating && this.calibrationPhase === 'range' ? this.rangeStepPhase : null,
      canStartCalibrationHold: this.computeCanStartCalibrationHold(),
      canRetryCalibrationHold: this.computeCanRetryCalibrationHold(),
      calibrationStepPeaks: this.rangeStepPeaks,
      calibrationCountdownSec: this.computeCalibrationCountdownSec(),
      personalCalibrationActive: this.personalCalibrating,
      personalCalibrationPhaseLabelDe: this.computePersonalPhaseLabelDe(),
      canSkipPersonalCalibrationPhase: this.computeCanSkipPersonalPhase(),
    };
  }

  startClassic(neutralPromptDe: string): Promise<LiveActCalibrationResult> {
    return new Promise((resolve) => {
      // Classic session override: disable Personal apply for this session.
      // Persisted Premium profile is NOT deleted — reload may restore it.
      this.host.clearPersonalProfile();
      this.calibrating = true;
      this.calibrationPhase = 'neutral';
      this.rangeStepIndex = 0;
      this.rangeStepFrameCount = 0;
      this.rangeStepPhase = 'armed';
      this.rangeStepPeaks = [];
      this.rangeStepPeakMax = {};
      this.lastEmittedCountdownSec = Math.ceil(LIVEACT_CALIBRATION_TIMEOUT_MS / 1000);
      this.calibrationAccumulator = createLiveActCalibrationAccumulator();
      this.calibrationStartedAtMs =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.calibrationResolve = resolve;
      this.setCalibrationUi('running', neutralPromptDe);
      this.host.emitStatus(true);
    });
  }

  startPersonalV2(): Promise<LiveActCalibrationResult> {
    return new Promise((resolve) => {
      this.personalCalibrating = true;
      this.personalCapturePaused = false;
      this.personalSession = createLiveActPersonalCalibrationSessionV2(
        this.host.getPersonalScope(),
      );
      this.calibrationResolve = resolve;
      const phase0 = LIVEACT_PERSONAL_CALIBRATION_PHASES[0];
      this.setCalibrationUi(
        'running',
        phase0 ? `${phase0.labelDe}: ${phase0.holdDe}` : 'Premium-Kalibrierung…',
      );
      this.host.emitStatus(true);
    });
  }

  skipPersonalPhase(): void {
    if (!this.personalCalibrating || !this.personalSession) return;
    if (!this.computeCanSkipPersonalPhase()) return;
    this.personalCapturePaused = false;
    const advanced = skipLiveActPersonalCalibrationPhase(this.personalSession);
    if (!advanced) {
      this.completePersonalCalibration();
      return;
    }
    this.emitPersonalPhasePrompt();
    this.host.emitStatus(true);
  }

  startHold(): void {
    if (!this.computeCanStartCalibrationHold()) return;
    this.rangeStepPhase = 'holding';
    this.rangeStepFrameCount = 0;
    this.rangeStepPeakMax = {};
    this.rangeStepPeaks = [];
    this.rangeStepStartedAtMs =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastEmittedCountdownSec = Math.ceil(this.rangeStepHoldMs / 1000);
    this.host.emitStatus(true);
  }

  retryHold(): void {
    if (!this.computeCanRetryCalibrationHold()) return;
    this.beginRangeStep(this.rangeStepIndex);
    this.host.emitStatus(true);
  }

  advance(stepCount: number): void {
    if (!this.calibrating || this.calibrationPhase !== 'range') return;
    if (!this.computeCanAdvanceCalibration()) return;
    const next = this.rangeStepIndex + 1;
    if (next >= stepCount) {
      this.completeRangeCalibration();
      return;
    }
    this.beginRangeStep(next);
    this.host.emitStatus(true);
  }

  tick(sample: LiveActSourceSample): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.personalCalibrating) {
      this.tickPersonalCalibration(sample, now);
      return;
    }
    if (!this.calibrating) return;

    if (this.calibrationPhase === 'range') {
      this.tickRangeCalibration(sample, now);
      return;
    }
    this.emitCountdownIfChanged();
    if (now - this.calibrationStartedAtMs > LIVEACT_CALIBRATION_TIMEOUT_MS) {
      this.fail('Kalibrierung fehlgeschlagen — zu wenig gültige Frames.');
      return;
    }

    const pushed = pushLiveActCalibrationSample(this.calibrationAccumulator, sample, {
      headPoseSupported: this.host.qualityProfile.enableHeadPose,
      limits: this.host.limits,
    });
    if (!pushed) {
      this.fail('Gesicht verloren — Kalibrierung abgebrochen.');
      return;
    }
    if (this.calibrationAccumulator.count >= LIVEACT_CALIBRATION_FRAME_TARGET) {
      this.completeCalibration();
    }
  }

  cancel(messageDe: string): void {
    if (!this.calibrating && !this.personalCalibrating) return;
    this.calibrating = false;
    this.personalCalibrating = false;
    this.personalSession = null;
    this.calibrationPhase = 'neutral';
    this.rangeStepPhase = 'armed';
    this.rangeStepPeaks = [];
    this.lastEmittedCountdownSec = null;
    const resolve = this.calibrationResolve;
    this.calibrationResolve = null;
    this.setCalibrationUi('idle', messageDe);
    resolve?.({ ok: false, messageDe });
  }

  resetForDispose(): void {
    this.personalSession = null;
    this.personalCalibrating = false;
    this.setCalibrationUi('idle', '');
  }

  private completeCalibration(): void {
    const next = finalizeLiveActCalibration(this.calibrationAccumulator);
    if (!next) {
      this.fail('Kalibrierung fehlgeschlagen.');
      return;
    }
    this.host.setNeutralBaseline(next);
    // Range gains are spans above the neutral pose — a new baseline invalidates them.
    this.host.setRangeCalibration(null);
    this.calibrationPhase = 'range';
    this.rangeAccumulator = createLiveActRangeCalibrationAccumulator();
    this.beginRangeStep(0);
    this.host.emitStatus(true);
  }

  private beginRangeStep(stepIndex: number): void {
    this.rangeStepIndex = stepIndex;
    this.rangeStepFrameCount = 0;
    this.rangeStepHoldMs = liveActRangeStepHoldMs(stepIndex);
    this.rangeStepPhase = 'armed';
    this.rangeStepPeakMax = {};
    this.rangeStepPeaks = [];
    this.lastEmittedCountdownSec = null;
    this.setCalibrationUi('running', liveActRangeCalibrationStepPrompt(stepIndex));
  }

  private computeCanStartCalibrationHold(): boolean {
    return (
      this.calibrating &&
      this.calibrationPhase === 'range' &&
      this.rangeStepPhase === 'armed'
    );
  }

  private computeCanRetryCalibrationHold(): boolean {
    return (
      this.calibrating &&
      this.calibrationPhase === 'range' &&
      this.rangeStepPhase === 'review'
    );
  }

  private computeCanAdvanceCalibration(): boolean {
    return (
      this.calibrating &&
      this.calibrationPhase === 'range' &&
      this.rangeStepPhase === 'review'
    );
  }

  private computeCalibrationAdvanceLabel(): 'Weiter' | 'Fertig' | null {
    if (!this.computeCanAdvanceCalibration()) return null;
    return this.rangeStepIndex >= LIVEACT_RANGE_CALIBRATION_STEPS.length - 1
      ? 'Fertig'
      : 'Weiter';
  }

  private computeCalibrationCountdownSec(): number | null {
    if (this.calibrationStatus !== 'running') return null;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.personalCalibrating && this.personalSession) {
      return liveActPersonalCalibrationPhaseRemainingSec(this.personalSession);
    }
    if (!this.calibrating) return null;
    if (this.calibrationPhase === 'neutral') {
      const remaining = LIVEACT_CALIBRATION_TIMEOUT_MS - (now - this.calibrationStartedAtMs);
      return Math.max(0, Math.ceil(remaining / 1000));
    }
    if (this.rangeStepPhase !== 'holding') return null;
    const remaining = this.rangeStepHoldMs - (now - this.rangeStepStartedAtMs);
    return Math.max(0, Math.ceil(remaining / 1000));
  }

  private emitCountdownIfChanged(): void {
    const sec = this.computeCalibrationCountdownSec();
    if (sec === this.lastEmittedCountdownSec) return;
    this.lastEmittedCountdownSec = sec;
    this.host.emitStatus(true);
  }

  private tickRangeCalibration(sample: LiveActSourceSample, now: number): void {
    if (this.rangeStepPhase !== 'holding') return;

    const pushed = pushLiveActRangeCalibrationSample(
      this.rangeAccumulator,
      sample,
      this.host.limits,
    );
    if (pushed) {
      this.rangeStepFrameCount += 1;
      for (const channel of liveActRangeStepChannels(this.rangeStepIndex)) {
        const value = sample.face[channel];
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        const prev = this.rangeStepPeakMax[channel] ?? 0;
        if (value > prev) this.rangeStepPeakMax[channel] = value;
      }
    }
    this.emitCountdownIfChanged();

    const holdDone =
      this.rangeStepFrameCount >= LIVEACT_RANGE_STEP_MIN_FRAMES &&
      now - this.rangeStepStartedAtMs >= this.rangeStepHoldMs;

    if (!holdDone) return;

    this.rangeStepPeaks = liveActRangeStepChannels(this.rangeStepIndex).map((channel) => ({
      channel,
      max: Math.round((this.rangeStepPeakMax[channel] ?? 0) * 1000) / 1000,
    }));
    this.rangeStepPhase = 'review';
    this.lastEmittedCountdownSec = 0;
    this.host.emitStatus(true);
  }

  private completeRangeCalibration(): void {
    const baseline = this.host.getNeutralBaseline();
    const range = baseline
      ? finalizeLiveActRangeCalibration(this.rangeAccumulator, baseline)
      : null;
    this.host.setRangeCalibration(range);
    this.calibrating = false;
    this.calibrationPhase = 'neutral';
    this.rangeStepPhase = 'armed';
    this.rangeStepPeaks = [];
    this.lastEmittedCountdownSec = null;
    const resolve = this.calibrationResolve;
    this.calibrationResolve = null;
    const channelCount = range ? Object.keys(range.gain).length : 0;
    const messageDe = range
      ? `Kalibriert: Neutral + Maximal (${channelCount} Kanäle, nur diese Sitzung).`
      : 'Neutral gespeichert — Maximal-Schritt ohne genug Bewegung, Ausschlag bleibt 1:1.';
    if (!range) {
      console.warn('[liveact] range calibration skipped', {
        frames: this.rangeAccumulator.count,
      });
    }
    this.setCalibrationUi('success', messageDe);
    resolve?.({ ok: true, messageDe });
    this.host.emitStatus(true);
  }

  private tickPersonalCalibration(sample: LiveActSourceSample, now: number): void {
    const session = this.personalSession;
    if (!session) return;

    const pushed = pushLiveActPersonalCalibrationSample(session, sample, {
      headPoseSupported: this.host.qualityProfile.enableHeadPose,
      limits: this.host.limits,
      nowMs: now,
    });
    if (!pushed) {
      // Tracking lost / invalid sample: pause valid-capture clock (no wall-clock advance).
      if (!this.personalCapturePaused) {
        this.personalCapturePaused = true;
        this.setCalibrationUi('running', this.host.pausedMessageDe);
      }
      this.emitCountdownIfChanged();
      return;
    }

    if (this.personalCapturePaused) {
      this.personalCapturePaused = false;
      this.emitPersonalPhasePrompt();
    }

    this.emitCountdownIfChanged();
    if (!isLiveActPersonalCalibrationPhaseComplete(session, now)) return;

    const hasNext = advanceLiveActPersonalCalibrationPhase(session);
    if (!hasNext) {
      this.completePersonalCalibration();
      return;
    }
    this.emitPersonalPhasePrompt();
    this.host.emitStatus(true);
  }

  private completePersonalCalibration(): void {
    const session = this.personalSession;
    if (!session || !hasLiveActPersonalCalibrationEnoughValidSamples(session)) {
      this.fail('Premium-Kalibrierung unvollständig — zu wenig gültige Samples.');
      return;
    }
    const createdAt =
      typeof performance !== 'undefined' ? Date.now() : 1_700_000_000_000;
    const profile = finalizeLiveActPersonalCalibrationProfile(session, createdAt);
    if (profile.status !== 'valid') {
      this.fail('Premium-Kalibrierung unvollständig — zu wenig gültige Samples.');
      return;
    }
    // Persist only with complete owner+character scope; otherwise session-only.
    // Persistence lives in the domain store (not inline in the engine stack).
    const persisted = saveLiveActPersonalCalibrationProfile(profile);
    this.host.applyPersonalProfile(profile);
    this.personalCalibrating = false;
    this.personalCapturePaused = false;
    this.personalSession = null;
    this.lastEmittedCountdownSec = null;
    const resolve = this.calibrationResolve;
    this.calibrationResolve = null;
    const messageDe = persisted
      ? 'Premium-Kalibrierung gespeichert (lokal) — Neutral, Range, Noise Floor aktiv.'
      : this.host.sessionOnlyMessageDe;
    this.setCalibrationUi('success', messageDe);
    resolve?.({ ok: true, messageDe, persisted });
    this.host.emitStatus(true);
  }

  private computePersonalPhaseLabelDe(): string | null {
    if (!this.personalCalibrating || !this.personalSession) return null;
    const id = currentLiveActPersonalPhaseId(this.personalSession);
    const phase = LIVEACT_PERSONAL_CALIBRATION_PHASES.find((p) => p.id === id);
    return phase?.labelDe ?? null;
  }

  private computeCanSkipPersonalPhase(): boolean {
    if (!this.personalCalibrating || !this.personalSession) return false;
    const id = currentLiveActPersonalPhaseId(this.personalSession);
    const phase = LIVEACT_PERSONAL_CALIBRATION_PHASES.find((p) => p.id === id);
    return Boolean(phase?.skipAllowed);
  }

  private emitPersonalPhasePrompt(): void {
    if (!this.personalSession) return;
    const id = currentLiveActPersonalPhaseId(this.personalSession);
    const phase = LIVEACT_PERSONAL_CALIBRATION_PHASES.find((p) => p.id === id);
    if (!phase) return;
    this.setCalibrationUi('running', `${phase.labelDe}: ${phase.holdDe}`);
  }

  private fail(messageDe: string): void {
    this.calibrating = false;
    this.personalCalibrating = false;
    this.personalSession = null;
    this.calibrationPhase = 'neutral';
    this.rangeStepPhase = 'armed';
    this.rangeStepPeaks = [];
    this.lastEmittedCountdownSec = null;
    const resolve = this.calibrationResolve;
    this.calibrationResolve = null;
    this.setCalibrationUi('failed', messageDe);
    resolve?.({ ok: false, messageDe });
    this.host.emitStatus(true);
  }

  private setCalibrationUi(status: LiveActCalibrationStatus, message: string): void {
    this.calibrationStatus = status;
    this.calibrationMessage = message;
  }
}
