/**
 * telemetry — Lightweight ring-buffered frame & GPU telemetry helper (`SOLAVIS-05`).
 * Location: src/infrastructure/solavis-engine/telemetry.ts
 *
 * Pre-allocates a `Float64Array` ring buffer so per-frame sampling produces zero
 * heap allocations while tracking FPS, frame time, visible triangles, draw calls,
 * GPU resource counts, and active MSAA samples on low-end hardware.
 *
 * Note on `renderer.info`: when `SolavisPostFxPipeline` runs with
 * `preserveRendererInfo: false`, `OutputPass` resets counters to `1` triangle / `1` call.
 * Enable `preserveRendererInfo: true` on pipelines feeding telemetry (noting that
 * `GTAOPass` adds a G-buffer scene pass when active).
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
export interface SolavisRendererInfoLike {
  readonly render?: {
    readonly triangles?: number;
    readonly calls?: number;
  };
  readonly memory?: {
    readonly textures?: number;
    readonly geometries?: number;
  };
}

export interface SolavisFrameTelemetrySnapshot {
  readonly sampleCount: number;
  readonly windowSize: number;
  readonly frameTimeMs: number;
  readonly avgFrameTimeMs: number;
  readonly maxFrameTimeMs: number;
  readonly fps: number;
  readonly triangles: number;
  readonly drawCalls: number;
  readonly textures: number;
  readonly geometries: number;
  readonly activeSamples: number;
}

const DEFAULT_WINDOW_SIZE = 60;
const MAX_FRAME_TIME_MS = 10_000;

export class SolavisFrameTelemetry {
  readonly windowSize: number;
  private readonly frameTimes: Float64Array;
  private writeIndex = 0;
  private sampleCount = 0;
  private lastFrameTimeMs = 0;
  private triangles = 0;
  private drawCalls = 0;
  private textures = 0;
  private geometries = 0;
  private activeSamples = 0;

  constructor(windowSize = DEFAULT_WINDOW_SIZE) {
    const safeWindow = Number.isFinite(windowSize) ? Math.floor(windowSize) : DEFAULT_WINDOW_SIZE;
    this.windowSize = Math.max(1, Math.min(600, safeWindow));
    this.frameTimes = new Float64Array(this.windowSize);
  }

  recordFrame(input: {
    readonly frameTimeMs: number;
    readonly rendererInfo?: SolavisRendererInfoLike | null;
    readonly activeSamples?: number;
  }): void {
    // Skip invalid or non-positive frame durations so they cannot deflate avgFrameTimeMs.
    if (Number.isFinite(input.frameTimeMs) && input.frameTimeMs > 0) {
      const dtMs = Math.min(input.frameTimeMs, MAX_FRAME_TIME_MS);
      if (this.sampleCount < this.windowSize) {
        this.sampleCount += 1;
      }
      this.frameTimes[this.writeIndex] = dtMs;
      this.writeIndex = (this.writeIndex + 1) % this.windowSize;
      this.lastFrameTimeMs = dtMs;
    }

    const info = input.rendererInfo;
    if (info?.render) {
      const tris = info.render.triangles;
      const calls = info.render.calls;
      this.triangles = typeof tris === 'number' && Number.isFinite(tris) ? Math.max(0, Math.floor(tris)) : 0;
      this.drawCalls = typeof calls === 'number' && Number.isFinite(calls) ? Math.max(0, Math.floor(calls)) : 0;
    }
    if (info?.memory) {
      const tex = info.memory.textures;
      const geo = info.memory.geometries;
      this.textures = typeof tex === 'number' && Number.isFinite(tex) ? Math.max(0, Math.floor(tex)) : 0;
      this.geometries = typeof geo === 'number' && Number.isFinite(geo) ? Math.max(0, Math.floor(geo)) : 0;
    }
    if (typeof input.activeSamples === 'number' && Number.isFinite(input.activeSamples)) {
      this.activeSamples = Math.max(0, Math.floor(input.activeSamples));
    }
  }

  snapshot(): SolavisFrameTelemetrySnapshot {
    let sumFrameTimeMs = 0;
    let maxFrameTimeMs = 0;
    for (let i = 0; i < this.sampleCount; i += 1) {
      const sample = this.frameTimes[i];
      sumFrameTimeMs += sample;
      if (sample > maxFrameTimeMs) maxFrameTimeMs = sample;
    }
    const avgFrameTimeMs = this.sampleCount > 0 ? sumFrameTimeMs / this.sampleCount : 0;
    const fps = avgFrameTimeMs > 0 ? 1000 / avgFrameTimeMs : 0;
    return {
      sampleCount: this.sampleCount,
      windowSize: this.windowSize,
      frameTimeMs: this.lastFrameTimeMs,
      avgFrameTimeMs,
      maxFrameTimeMs,
      fps,
      triangles: this.triangles,
      drawCalls: this.drawCalls,
      textures: this.textures,
      geometries: this.geometries,
      activeSamples: this.activeSamples,
    };
  }

  reset(): void {
    this.frameTimes.fill(0);
    this.writeIndex = 0;
    this.sampleCount = 0;
    this.lastFrameTimeMs = 0;
    this.triangles = 0;
    this.drawCalls = 0;
    this.textures = 0;
    this.geometries = 0;
    this.activeSamples = 0;
  }
}
