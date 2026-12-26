/**
 * liveact-engine-helpers — Pure side-channel builders & stream helpers for LiveActEngine.
 * Location: src/infrastructure/character/liveact/liveact-engine-helpers.ts
 */
import {
  LIVEACT_MIRROR_AVATAR,
  assertDenseFaceFeaturesLocalOnly,
  assertIrisGazeLocalOnly,
  createEmptyDenseFaceFeatures,
  createEmptyIrisGaze,
  createEmptyLiveActFaceDiagnosticsFrame,
  mirrorIrisGaze,
  type LiveActDenseFaceFeaturesV1,
  type LiveActFaceDiagnosticsFrameV1,
  type LiveActIrisGazeV1,
  type LiveActSourceSample,
  type LiveActStatus,
} from '../../../domains/character/liveact';

export function isMobileHint(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mobi|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints ?? 0) > 1;
}

export function notifySet<T>(listeners: Set<(value: T) => void>, value: T): void {
  for (const listener of listeners) {
    listener(value);
  }
}

export function createMutedPreviewVideo(stream: MediaStream): HTMLVideoElement {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = stream;
  return video;
}

export function classifyCameraOpenError(
  error: unknown,
): { status: LiveActStatus; customMessage?: string } {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return { status: 'denied' };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return { status: 'unsupported', customMessage: 'Keine Kamera gefunden.' };
  }
  return { status: 'error' };
}

export function buildLiveActSideChannels(args: {
  sequence: number;
  timestampMs: number;
  trackingLost: boolean;
  sample: LiveActSourceSample;
  diagnosticsSeed: LiveActFaceDiagnosticsFrameV1 | null;
  denseSeed: LiveActDenseFaceFeaturesV1 | null;
  irisSeed: LiveActIrisGazeV1 | null;
}): {
  diagnostics: LiveActFaceDiagnosticsFrameV1;
  dense: LiveActDenseFaceFeaturesV1;
  iris: LiveActIrisGazeV1;
} {
  const diagnostics: LiveActFaceDiagnosticsFrameV1 = args.diagnosticsSeed
    ? {
        ...args.diagnosticsSeed,
        timestampMs: args.timestampMs,
        sequence: args.sequence,
        trackingLost: args.trackingLost,
        faceIndex: args.sample.faceIndex,
        faceCount: args.sample.faceCount,
      }
    : createEmptyLiveActFaceDiagnosticsFrame({
        timestampMs: args.timestampMs,
        sequence: args.sequence,
      });

  const dense: LiveActDenseFaceFeaturesV1 = args.denseSeed
    ? {
        ...args.denseSeed,
        sequence: args.sequence,
        timestampMs: args.timestampMs,
        presence: args.denseSeed.presence && !args.trackingLost,
      }
    : createEmptyDenseFaceFeatures({
        sequence: args.sequence,
        timestampMs: args.timestampMs,
        faceConfidence: 0,
        normalizationStatus: 'unavailable',
      });
  assertDenseFaceFeaturesLocalOnly(dense);

  const irisBase =
    args.irisSeed ??
    createEmptyIrisGaze({ sequence: args.sequence, timestampMs: args.timestampMs });
  const irisOriented = LIVEACT_MIRROR_AVATAR ? mirrorIrisGaze(irisBase) : irisBase;
  const iris: LiveActIrisGazeV1 = {
    ...irisOriented,
    sequence: args.sequence,
    timestampMs: args.timestampMs,
  };
  assertIrisGazeLocalOnly(iris);

  return { diagnostics, dense, iris };
}
