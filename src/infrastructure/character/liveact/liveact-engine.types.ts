/**
 * liveact-engine.types — Public state and listener types for LiveActEngine.
 * Location: src/infrastructure/character/liveact/liveact-engine.types.ts
 */

import type {
  LiveActCalibrationStepPeakV1,
  LiveActDenseFaceFeaturesV1,
  LiveActDiagnosticsV2Snapshot,
  LiveActFaceDiagnosticsFrameV1,
  LiveActFrameV1,
  LiveActHybridFaceV1,
  LiveActIrisGazeV1,
  LiveActQualityProfile,
  LiveActRangeStepPhase,
  LiveActStatus,
} from '../../../domains/character/liveact';

export type LiveActCalibrationStatus = 'idle' | 'running' | 'success' | 'failed';

export interface LiveActCalibrationResult {
  ok: boolean;
  messageDe: string;
  /**
   * Premium V2 only: whether device-local profile persistence succeeded.
   * `false` = capture applied for this session only (no false “gespeichert”).
   */
  persisted?: boolean;
}

export interface LiveActEngineState {
  status: LiveActStatus;
  message: string;
  frame: LiveActFrameV1 | null;
  fpsCap: number;
  qualityProfileId: LiveActQualityProfile['id'];
  qualityProfileLabelDe: string;
  calibrationStatus: LiveActCalibrationStatus;
  calibrationMessage: string;
  hasNeutralBaseline: boolean;
  /** Max pass succeeded — at least one face channel carries a range gain. */
  hasRangeCalibration: boolean;
  /** True while review phase — Weiter / Fertig unlocked. */
  canAdvanceCalibration: boolean;
  /** Label for the advance control while in review; null otherwise. */
  calibrationAdvanceLabelDe: 'Weiter' | 'Fertig' | null;
  /** armed = wait for Start; holding = countdown; review = show peaks. Null outside range steps. */
  calibrationStepPhase: LiveActRangeStepPhase | null;
  /** True when Start is available for the current expression. */
  canStartCalibrationHold: boolean;
  /** True when Wiederholen is available (review). */
  canRetryCalibrationHold: boolean;
  /** Peak RAW values for the focus channels of the current step (after hold). */
  calibrationStepPeaks: readonly LiveActCalibrationStepPeakV1[];
  /**
   * Whole seconds left in the current hold (neutral or holding). Null when not counting down.
   */
  calibrationCountdownSec: number | null;
  /** Premium Personal Calibration V2 (#449) in progress. */
  personalCalibrationActive: boolean;
  /** Current V2 phase label (DE), null when inactive. */
  personalCalibrationPhaseLabelDe: string | null;
  /** True when Skip is available for the current V2 phase. */
  canSkipPersonalCalibrationPhase: boolean;
  /** Valid local Profile V2 loaded or just captured. */
  hasPersonalCalibrationProfile: boolean;
  /** Inference ticks dropped due to in-flight backpressure (UI-throttled metric). */
  droppedInferenceFrames: number;
}

export type LiveActStatusListener = (state: LiveActEngineState) => void;
export type LiveActFrameListener = (frame: LiveActFrameV1) => void;
export type LiveActDiagnosticsListener = (frame: LiveActFaceDiagnosticsFrameV1) => void;
export type LiveActDiagnosticsV2Listener = (snapshot: LiveActDiagnosticsV2Snapshot) => void;
/** Future #447 consumer access — single engine side-channel, not UI/DOM. */
export type LiveActDenseFaceFeaturesListener = (frame: LiveActDenseFaceFeaturesV1) => void;
/** Iris gaze side-channel (#446) — not a second avatar gaze driver. */
export type LiveActIrisGazeListener = (gaze: LiveActIrisGazeV1) => void;
export type LiveActHybridFaceListener = (frame: LiveActHybridFaceV1) => void;
