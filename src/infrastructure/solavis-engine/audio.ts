/**
 * audio — Solavis Audio 3D spatial & 4-layer atmosphere mixer (`#1462`, IV-16 / §13).
 * Location: src/infrastructure/solavis-engine/audio.ts
 *
 * Strictly decoupled from LiveKit / WebRTC transport (`livekit-media-plane-adapter.ts`).
 * WebGL context loss or 3D canvas unmount never interrupts voice/video calls; SolavisAudio
 * only consumes an optional voice-activity signal to duck ambience by 4–6 dB.
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import type * as THREE from 'three';
import {
  SOLAVIS_ACOUSTIC_PRESETS,
  SOLAVIS_AUDIO_LAYER_BUDGET,
  generateSolavisImpulseResponse,
  generateSolavisProceduralBuffer,
  resolveSolavisDuckingGain,
  resolveSolavisOcclusionCutoffHz,
  type SolavisAcousticPresetId,
  type SolavisAudioBufferLike,
  type SolavisProceduralSoundId,
} from './audio-presets';
import {
  syncSolavisAudioListenerFromCamera,
  type SolavisAudioConfig,
  type SolavisAudioContextLike,
  type SolavisAudioLayerRole,
  type SolavisAudioLayerSpec,
  type SolavisAudioParamLike,
  type SolavisAudioSnapshot,
  type SolavisBufferSourceNodeLike,
  type SolavisConvolverNodeLike,
  type SolavisFilterNodeLike,
  type SolavisGainNodeLike,
  type SolavisPannerNodeLike,
} from './audio-types';
import { detectPrefersReducedMotion, type SolavisQualityTier } from './quality';

export type {
  SolavisAudioConfig,
  SolavisAudioContextLike,
  SolavisAudioLayerRole,
  SolavisAudioLayerSpec,
  SolavisAudioNodeLike,
  SolavisAudioParamLike,
  SolavisAudioSnapshot,
  SolavisBufferSourceNodeLike,
  SolavisConvolverNodeLike,
  SolavisFilterNodeLike,
  SolavisGainNodeLike,
  SolavisPannerNodeLike,
} from './audio-types';

interface ActiveLayerHandle {
  readonly id: string;
  readonly role: SolavisAudioLayerRole;
  readonly source: SolavisBufferSourceNodeLike;
  readonly filter: SolavisFilterNodeLike;
  readonly panner: SolavisPannerNodeLike | null;
  readonly gain: SolavisGainNodeLike;
  readonly startedAt: number;
  volume: number;
  occluded: boolean;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  stopped: boolean;
}

function clamp01(value: number, fallback = 1): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

function rampParam(
  param: SolavisAudioParamLike,
  target: number,
  now: number,
  durationSec: number,
): void {
  if (typeof param.cancelScheduledValues === 'function') {
    param.cancelScheduledValues(now);
  }
  if (durationSec <= 0.001) {
    param.value = target;
    param.setValueAtTime?.(target, now);
    return;
  }
  if (typeof param.setValueAtTime === 'function' && typeof param.linearRampToValueAtTime === 'function') {
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(target, now + durationSec);
    return;
  }
  param.value = target;
}

function defaultCreateAudioContext(): SolavisAudioContextLike | null {
  if (typeof window === 'undefined') return null;
  const ctor =
    (window as unknown as { AudioContext?: new () => SolavisAudioContextLike }).AudioContext ??
    (window as unknown as { webkitAudioContext?: new () => SolavisAudioContextLike })
      .webkitAudioContext;
  if (typeof ctor !== 'function') return null;
  try {
    return new ctor();
  } catch {
    return null;
  }
}

export class SolavisAudio {
  private ctx: SolavisAudioContextLike | null = null;
  private masterGain: SolavisGainNodeLike | null = null;
  private duckGain: SolavisGainNodeLike | null = null;
  private dryGain: SolavisGainNodeLike | null = null;
  private wetGain: SolavisGainNodeLike | null = null;
  private convolver: SolavisConvolverNodeLike | null = null;
  private attachedCamera: THREE.Camera | null = null;
  private readonly positionalBuses = new Set<{ panner: SolavisPannerNodeLike; dispose(): void }>();

  private readonly bufferCache = new Map<SolavisProceduralSoundId, SolavisAudioBufferLike>();
  private readonly irCache = new Map<SolavisAcousticPresetId, SolavisAudioBufferLike>();
  private readonly envLayers = new Map<string, ActiveLayerHandle>();
  private readonly envOrder: string[] = [];
  private baseLayer: ActiveLayerHandle | null = null;
  private focalLayer: ActiveLayerHandle | null = null;
  private readonly fadingOut = new Set<ActiveLayerHandle>();

  private qualityTier: SolavisQualityTier;
  private acousticPreset: SolavisAcousticPresetId;
  private masterVolume: number;
  private muted: boolean;
  private muteOnHidden: boolean;
  private tabHidden = false;
  private readonly duckDb: number;
  private readonly prefersReducedMotion: boolean;
  private readonly createAudioContextFn: () => SolavisAudioContextLike | null;
  private voiceActivityLevel = 0;
  private currentDuckingGain = 1;
  private unlocked = false;
  private disposed = false;

  private unlockTarget: EventTarget | null = null;
  private unlockHandler: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;

  constructor(config: SolavisAudioConfig = {}) {
    this.qualityTier = config.qualityTier ?? 'balanced';
    this.acousticPreset = config.acousticPreset ?? 'open_sky';
    this.masterVolume = clamp01(config.masterVolume ?? 0.65, 0.65);
    this.muted = config.muted ?? true;
    this.muteOnHidden = config.muteOnHidden ?? true;
    this.duckDb = config.duckDb ?? -5;
    this.prefersReducedMotion = config.prefersReducedMotion ?? detectPrefersReducedMotion();
    this.createAudioContextFn = config.createAudioContext ?? defaultCreateAudioContext;
    if (this.muteOnHidden && typeof document !== 'undefined') {
      this.installVisibilityListener();
    }
  }

  private ensureContext(): SolavisAudioContextLike | null {
    if (this.disposed) return null;
    if (this.ctx) return this.ctx;
    const created = this.createAudioContextFn();
    if (!created) return null;
    this.ctx = created;
    this.unlocked = created.state === 'running';

    this.masterGain = created.createGain();
    this.duckGain = created.createGain();
    this.dryGain = created.createGain();
    this.wetGain = created.createGain();

    this.masterGain.gain.value = this.resolveEffectiveMasterGain();
    this.duckGain.gain.value = this.currentDuckingGain;
    this.duckGain.connect(this.dryGain);
    this.dryGain.connect(this.masterGain);
    this.wetGain.connect(this.masterGain);
    this.masterGain.connect(created.destination);

    if (typeof created.createConvolver === 'function') {
      this.convolver = created.createConvolver();
      this.duckGain.connect(this.convolver);
      this.convolver.connect(this.wetGain);
    }
    this.applyAcousticRouting(0);
    return this.ctx;
  }

  private resolveEffectiveMasterGain(): number {
    if (this.muted || (this.muteOnHidden && this.tabHidden)) return 0;
    return this.masterVolume;
  }

  private isReverbActive(): boolean {
    return (
      !this.disposed &&
      this.convolver !== null &&
      this.qualityTier !== 'lite' &&
      !this.prefersReducedMotion
    );
  }

  private resolvePannerModel(): 'HRTF' | 'equalpower' {
    return this.qualityTier === 'lite' ? 'equalpower' : 'HRTF';
  }

  private applyAcousticRouting(fadeSec = 0.25): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain || !this.wetGain) return;
    const preset = SOLAVIS_ACOUSTIC_PRESETS[this.acousticPreset];
    const useWet = this.isReverbActive();
    if (useWet && this.convolver) {
      let ir = this.irCache.get(this.acousticPreset);
      if (!ir) {
        ir = generateSolavisImpulseResponse(ctx, this.acousticPreset);
        this.irCache.set(this.acousticPreset, ir);
      }
      this.convolver.buffer = ir;
    }
    const wet = useWet ? preset.wetMix : 0;
    const dry = useWet ? Math.max(0.4, 1 - wet * 0.45) : 1;
    rampParam(this.wetGain.gain, wet, ctx.currentTime, fadeSec);
    rampParam(this.dryGain.gain, dry, ctx.currentTime, fadeSec);
  }

  private getOrCreateBuffer(
    ctx: SolavisAudioContextLike,
    soundId: SolavisProceduralSoundId,
  ): SolavisAudioBufferLike {
    const cached = this.bufferCache.get(soundId);
    if (cached) return cached;
    const generated = generateSolavisProceduralBuffer(ctx, soundId);
    this.bufferCache.set(soundId, generated);
    return generated;
  }

  private spawnLayer(role: SolavisAudioLayerRole, spec: SolavisAudioLayerSpec): ActiveLayerHandle | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.duckGain || !this.masterGain) return null;

    const source = ctx.createBufferSource();
    source.buffer = this.getOrCreateBuffer(ctx, spec.sound);
    source.loop = role === 'focal' ? (spec.loop ?? false) : (spec.loop ?? true);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = resolveSolavisOcclusionCutoffHz(Boolean(spec.occluded));
    filter.Q.value = 0.7;

    let panner: SolavisPannerNodeLike | null = null;
    if (spec.position && typeof ctx.createPanner === 'function') {
      panner = ctx.createPanner();
      panner.panningModel = this.resolvePannerModel();
      panner.distanceModel = 'inverse';
      panner.refDistance = 4;
      panner.maxDistance = 240;
      panner.rolloffFactor = 1.1;
      this.applyPannerPosition(panner, spec.position);
    }

    const gain = ctx.createGain();
    const targetVol = clamp01(spec.volume ?? (role === 'base' ? 0.5 : role === 'env' ? 0.45 : 0.75), 0.5);
    const fadeSec = Math.max(0, spec.fadeSec ?? (role === 'focal' ? 0.04 : 0.35));
    gain.gain.value = 0;
    rampParam(gain.gain, targetVol, ctx.currentTime, fadeSec);

    source.connect(filter);
    if (panner) {
      filter.connect(panner);
      panner.connect(gain);
    } else {
      filter.connect(gain);
    }
    gain.connect(this.duckGain);

    const handle: ActiveLayerHandle = {
      id: spec.id,
      role,
      source,
      filter,
      panner,
      gain,
      startedAt: ctx.currentTime,
      volume: targetVol,
      occluded: Boolean(spec.occluded),
      cleanupTimer: null,
      stopped: false,
    };

    source.onended = () => {
      if (handle.role === 'base' && this.baseLayer === handle) {
        this.baseLayer = null;
      } else if (handle.role === 'env' && this.envLayers.get(handle.id) === handle) {
        this.envLayers.delete(handle.id);
        const idx = this.envOrder.indexOf(handle.id);
        if (idx >= 0) this.envOrder.splice(idx, 1);
      } else if (handle.role === 'focal' && this.focalLayer === handle) {
        this.focalLayer = null;
      }
      this.releaseHandle(handle);
    };
    try {
      source.start(ctx.currentTime);
    } catch {
      this.releaseHandle(handle);
      return null;
    }
    return handle;
  }

  private applyPannerPosition(
    panner: SolavisPannerNodeLike,
    pos: readonly [number, number, number],
  ): void {
    const [x, y, z] = pos;
    if (typeof panner.setPosition === 'function') {
      panner.setPosition(x, y, z);
      return;
    }
    if (panner.positionX) panner.positionX.value = x;
    if (panner.positionY) panner.positionY.value = y;
    if (panner.positionZ) panner.positionZ.value = z;
  }

  private fadeAndRelease(handle: ActiveLayerHandle, fadeSec = 0.25): void {
    if (handle.stopped) return;
    if (this.disposed || !this.ctx || fadeSec <= 0.005) {
      this.releaseHandle(handle);
      return;
    }
    this.fadingOut.add(handle);
    rampParam(handle.gain.gain, 0, this.ctx.currentTime, fadeSec);
    if (handle.cleanupTimer) clearTimeout(handle.cleanupTimer);
    handle.cleanupTimer = setTimeout(() => {
      this.fadingOut.delete(handle);
      this.releaseHandle(handle);
    }, Math.ceil(fadeSec * 1000) + 16);
  }

  private releaseHandle(handle: ActiveLayerHandle): void {
    if (handle.cleanupTimer) {
      clearTimeout(handle.cleanupTimer);
      handle.cleanupTimer = null;
    }
    this.fadingOut.delete(handle);
    if (handle.stopped) return;
    handle.stopped = true;
    handle.source.onended = null;
    try {
      handle.source.stop();
    } catch {
      // Already stopped or never started.
    }
    try {
      handle.source.disconnect();
      handle.filter.disconnect();
      handle.panner?.disconnect();
      handle.gain.disconnect();
    } catch {
      // Safe idempotent disconnect.
    }
  }

  setBaseAmbience(spec: SolavisAudioLayerSpec | null): boolean {
    if (this.disposed) return false;
    const prev = this.baseLayer;
    if (!spec) {
      this.baseLayer = null;
      if (prev) this.fadeAndRelease(prev, 0.25);
      return true;
    }
    if (prev && prev.id === spec.id) {
      prev.volume = clamp01(spec.volume ?? prev.volume, prev.volume);
      prev.occluded = Boolean(spec.occluded);
      if (this.ctx) {
        rampParam(prev.gain.gain, prev.volume, this.ctx.currentTime, spec.fadeSec ?? 0.2);
        rampParam(
          prev.filter.frequency,
          resolveSolavisOcclusionCutoffHz(prev.occluded),
          this.ctx.currentTime,
          0.12,
        );
      }
      return true;
    }
    const next = this.spawnLayer('base', spec);
    if (!next) return false;
    this.baseLayer = next;
    if (prev) this.fadeAndRelease(prev, spec.fadeSec ?? 0.35);
    return true;
  }

  setEnvironmentalLayer(spec: SolavisAudioLayerSpec): boolean {
    if (this.disposed) return false;
    const existing = this.envLayers.get(spec.id);
    if (existing) {
      existing.volume = clamp01(spec.volume ?? existing.volume, existing.volume);
      existing.occluded = Boolean(spec.occluded);
      if (this.ctx) {
        rampParam(existing.gain.gain, existing.volume, this.ctx.currentTime, spec.fadeSec ?? 0.2);
        rampParam(
          existing.filter.frequency,
          resolveSolavisOcclusionCutoffHz(existing.occluded),
          this.ctx.currentTime,
          0.12,
        );
      }
      return true;
    }
    // Enforce hard env budget (max 2): deterministically evict oldest slot.
    while (this.envOrder.length >= SOLAVIS_AUDIO_LAYER_BUDGET.env) {
      const oldestId = this.envOrder.shift();
      if (!oldestId) break;
      const oldest = this.envLayers.get(oldestId);
      if (oldest) {
        this.envLayers.delete(oldestId);
        this.fadeAndRelease(oldest, 0.25);
      }
    }
    const next = this.spawnLayer('env', spec);
    if (!next) return false;
    this.envLayers.set(spec.id, next);
    this.envOrder.push(spec.id);
    return true;
  }

  removeEnvironmentalLayer(id: string, fadeSec = 0.25): void {
    const existing = this.envLayers.get(id);
    if (!existing) return;
    this.envLayers.delete(id);
    const idx = this.envOrder.indexOf(id);
    if (idx >= 0) this.envOrder.splice(idx, 1);
    this.fadeAndRelease(existing, fadeSec);
  }

  playFocalEvent(spec: SolavisAudioLayerSpec): boolean {
    if (this.disposed) return false;
    const prev = this.focalLayer;
    const next = this.spawnLayer('focal', spec);
    if (!next) return false;
    this.focalLayer = next;
    if (prev) this.fadeAndRelease(prev, 0.08);
    return true;
  }

  setLayerOccluded(id: string, occluded: boolean, fadeSec = 0.12): boolean {
    const target =
      this.baseLayer?.id === id
        ? this.baseLayer
        : this.focalLayer?.id === id
          ? this.focalLayer
          : this.envLayers.get(id) ?? null;
    if (!target) return false;
    target.occluded = occluded;
    if (this.ctx) {
      rampParam(
        target.filter.frequency,
        resolveSolavisOcclusionCutoffHz(occluded),
        this.ctx.currentTime,
        fadeSec,
      );
    }
    return true;
  }

  setFocalOccluded(occluded: boolean, fadeSec = 0.12): boolean {
    if (!this.focalLayer) return false;
    return this.setLayerOccluded(this.focalLayer.id, occluded, fadeSec);
  }

  setAcousticPreset(presetId: SolavisAcousticPresetId, fadeSec = 0.25): void {
    if (this.disposed || this.acousticPreset === presetId) return;
    this.acousticPreset = presetId;
    this.applyAcousticRouting(fadeSec);
  }

  setQualityTier(tier: SolavisQualityTier): void {
    if (this.disposed || this.qualityTier === tier) return;
    this.qualityTier = tier;
    const model = this.resolvePannerModel();
    const layers: ActiveLayerHandle[] = [];
    if (this.baseLayer) layers.push(this.baseLayer);
    if (this.focalLayer) layers.push(this.focalLayer);
    for (const layer of this.envLayers.values()) layers.push(layer);
    for (const layer of layers) {
      if (layer.panner) layer.panner.panningModel = model;
    }
    for (const bus of this.positionalBuses) {
      bus.panner.panningModel = model;
    }
    this.applyAcousticRouting(0.2);
  }

  setVoiceActivity(activeOrLevel: boolean | number): number {
    this.voiceActivityLevel =
      typeof activeOrLevel === 'boolean'
        ? activeOrLevel
          ? 1
          : 0
        : clamp01(activeOrLevel, 0);
    const nextGain = resolveSolavisDuckingGain(this.voiceActivityLevel, this.duckDb);
    const attackOrRelease = nextGain < this.currentDuckingGain ? 0.08 : 0.45;
    this.currentDuckingGain = nextGain;
    if (this.ctx && this.duckGain) {
      rampParam(this.duckGain.gain, nextGain, this.ctx.currentTime, attackOrRelease);
    }
    return nextGain;
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = clamp01(volume, this.masterVolume);
    if (this.ctx && this.masterGain) {
      rampParam(this.masterGain.gain, this.resolveEffectiveMasterGain(), this.ctx.currentTime, 0.06);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted) {
      this.ensureContext();
      void this.unlock().then((ok) => {
        if (ok) this.syncListenerFromCamera();
      });
    }
    if (this.ctx && this.masterGain) {
      rampParam(this.masterGain.gain, this.resolveEffectiveMasterGain(), this.ctx.currentTime, 0.06);
    }
  }

  setMuteOnHidden(enabled: boolean): void {
    this.muteOnHidden = enabled;
    if (enabled && typeof document !== 'undefined' && !this.visibilityHandler) {
      this.installVisibilityListener();
    } else if (!enabled && this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
      this.tabHidden = false;
    }
    if (this.ctx && this.masterGain) {
      rampParam(this.masterGain.gain, this.resolveEffectiveMasterGain(), this.ctx.currentTime, 0.06);
    }
  }

  private installVisibilityListener(): void {
    if (typeof document === 'undefined' || this.visibilityHandler) return;
    this.tabHidden = document.hidden;
    this.visibilityHandler = () => {
      this.tabHidden = document.hidden;
      if (this.ctx && this.masterGain) {
        rampParam(this.masterGain.gain, this.resolveEffectiveMasterGain(), this.ctx.currentTime, 0.08);
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'running') {
      this.unlocked = true;
      return true;
    }
    try {
      await ctx.resume();
      this.unlocked = ctx.state === 'running';
      if (this.unlocked) this.syncListenerFromCamera();
      return this.unlocked;
    } catch {
      this.unlocked = false;
      return false;
    }
  }

  installAutoplayUnlock(target: EventTarget | null = typeof window !== 'undefined' ? window : null): void {
    if (!target || this.unlockHandler) return;
    this.unlockTarget = target;
    this.unlockHandler = () => {
      void this.unlock().then((ok) => {
        if (ok && this.unlockTarget && this.unlockHandler) {
          this.unlockTarget.removeEventListener('pointerdown', this.unlockHandler);
          this.unlockTarget.removeEventListener('keydown', this.unlockHandler);
          this.unlockTarget = null;
          this.unlockHandler = null;
        }
      });
    };
    target.addEventListener('pointerdown', this.unlockHandler, { passive: true });
    target.addEventListener('keydown', this.unlockHandler, { passive: true });
  }

  attachCamera(camera: THREE.Camera): void {
    if (this.disposed || this.attachedCamera === camera) return;
    this.attachedCamera = camera;
    this.syncListenerFromCamera(camera);
  }

  syncListenerFromCamera(camera: THREE.Camera | null = this.attachedCamera): void {
    if (this.disposed || !camera || !this.ctx || !this.unlocked) return;
    syncSolavisAudioListenerFromCamera(this.ctx, camera);
  }

  /**
   * Creates a 3D spatial panner bus routed through this instance's owned `AudioContext`
   * and `duckGain` mixer so mute, master volume, ducking, and `dispose()` always apply.
   */
  createPositionalBus(
    position: readonly [number, number, number] = [0, 0, 0],
  ): { readonly panner: SolavisPannerNodeLike; readonly dispose: () => void } | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.duckGain || typeof ctx.createPanner !== 'function') return null;
    const panner = ctx.createPanner();
    panner.panningModel = this.resolvePannerModel();
    panner.distanceModel = 'inverse';
    panner.refDistance = 4;
    panner.maxDistance = 240;
    panner.rolloffFactor = 1.1;
    this.applyPannerPosition(panner, position);
    panner.connect(this.duckGain);
    let cleaned = false;
    const handle = {
      panner,
      dispose: () => {
        if (cleaned) return;
        cleaned = true;
        this.positionalBuses.delete(handle);
        try {
          panner.disconnect();
        } catch {
          // Safe idempotent disconnect.
        }
      },
    };
    this.positionalBuses.add(handle);
    return handle;
  }

  detachCamera(): void {
    this.attachedCamera = null;
  }

  getState(): SolavisAudioSnapshot {
    const occlusionByLayerId: Record<string, boolean> = {};
    if (this.baseLayer) occlusionByLayerId[this.baseLayer.id] = this.baseLayer.occluded;
    if (this.focalLayer) occlusionByLayerId[this.focalLayer.id] = this.focalLayer.occluded;
    for (const [id, layer] of this.envLayers) {
      occlusionByLayerId[id] = layer.occluded;
    }
    const baseCount = this.baseLayer ? 1 : 0;
    const envCount = this.envLayers.size;
    const focalCount = this.focalLayer ? 1 : 0;
    return {
      activeBaseId: this.baseLayer?.id ?? null,
      activeEnvIds: [...this.envOrder],
      activeFocalId: this.focalLayer?.id ?? null,
      layerCounts: {
        base: baseCount,
        env: envCount,
        focal: focalCount,
        total: baseCount + envCount + focalCount,
      },
      acousticPreset: this.acousticPreset,
      reverbActive: this.isReverbActive(),
      pannerModel: this.resolvePannerModel(),
      duckingActive: this.voiceActivityLevel > 0,
      duckingGain: this.currentDuckingGain,
      masterVolume: this.masterVolume,
      muted: this.muted,
      tabHidden: this.tabHidden,
      unlocked: this.unlocked,
      qualityTier: this.qualityTier,
      occlusionByLayerId,
      disposed: this.disposed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.unlockTarget && this.unlockHandler) {
      this.unlockTarget.removeEventListener('pointerdown', this.unlockHandler);
      this.unlockTarget.removeEventListener('keydown', this.unlockHandler);
      this.unlockTarget = null;
      this.unlockHandler = null;
    }
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (this.baseLayer) {
      this.releaseHandle(this.baseLayer);
      this.baseLayer = null;
    }
    if (this.focalLayer) {
      this.releaseHandle(this.focalLayer);
      this.focalLayer = null;
    }
    for (const layer of this.envLayers.values()) {
      this.releaseHandle(layer);
    }
    this.envLayers.clear();
    this.envOrder.length = 0;
    for (const fading of [...this.fadingOut]) {
      this.releaseHandle(fading);
    }
    this.fadingOut.clear();
    for (const bus of [...this.positionalBuses]) {
      bus.dispose();
    }
    this.positionalBuses.clear();
    this.detachCamera();
    try {
      this.convolver?.disconnect();
      this.dryGain?.disconnect();
      this.wetGain?.disconnect();
      this.duckGain?.disconnect();
      this.masterGain?.disconnect();
    } catch {
      // Safe idempotent disconnect.
    }
    this.convolver = null;
    this.dryGain = null;
    this.wetGain = null;
    this.duckGain = null;
    this.masterGain = null;
    this.bufferCache.clear();
    this.irCache.clear();
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => undefined);
    }
  }
}
