/**
 * aiberto-hardware-probe — cached async WebGPU / memory / provider readiness probe (AIB-T2).
 * Location: src/infrastructure/ai/aiberto-hardware-probe.ts
 *
 * Strictly read-only, strictly typed, deterministic pure evaluator exported for unit tests.
 */
import { aiProviderCredentialsService } from './ai-provider-credentials-service';
import { ollamaSettingsService } from './ollama-settings-service';

export type AibertoTierReadinessStatus =
  | 'ready'
  | 'limited'
  | 'unsupported'
  | 'setup-required';

export type AibertoScholarUnsupportedReason =
  | 'no-webgpu'
  | 'no-adapter'
  | 'software-adapter'
  | 'probe-error';

export type AibertoScholarModelRecommendation = {
  readonly modelId: string;
  readonly displayName: string;
  readonly sizeMb: number;
  readonly tier: 'standard' | 'compact';
};

export type AibertoHardwareSnapshot = {
  readonly hasWebGpu: boolean;
  readonly hasAdapter: boolean;
  readonly isSoftwareAdapter: boolean;
  readonly shaderF16: boolean;
  readonly deviceMemoryGb: number | null;
  readonly adapterLabel: string | null;
  readonly probeError: boolean;
  readonly hasSageProvider: boolean;
};

export type AibertoHardwareReport = {
  readonly checkedAtMs: number;
  readonly snapshot: AibertoHardwareSnapshot;
  readonly novice: {
    readonly status: 'ready';
  };
  readonly scholar:
    | {
        readonly status: 'ready' | 'limited';
        readonly recommendedModel: AibertoScholarModelRecommendation;
      }
    | {
        readonly status: 'unsupported';
        readonly reason: AibertoScholarUnsupportedReason;
      };
  readonly sage: {
    readonly status: 'ready' | 'setup-required';
  };
};

export const SCHOLAR_STANDARD_MODEL: AibertoScholarModelRecommendation = Object.freeze({
  modelId: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
  displayName: 'Qwen2.5 1.5B (q4f16)',
  sizeMb: 950,
  tier: 'standard',
});

export const SCHOLAR_COMPACT_F16_MODEL: AibertoScholarModelRecommendation = Object.freeze({
  modelId: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC',
  displayName: 'Qwen2.5 0.5B (q4f16)',
  sizeMb: 360,
  tier: 'compact',
});

export const SCHOLAR_COMPACT_MODEL: AibertoScholarModelRecommendation = Object.freeze({
  modelId: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC',
  displayName: 'Qwen2.5 0.5B (q4f32)',
  sizeMb: 400,
  tier: 'compact',
});

const SOFTWARE_ADAPTER_RE = /swiftshader|llvmpipe|software|basic\s*render|warp|lavapipe/i;

/**
 * Pure deterministic capability evaluator for unit tests & UI rendering.
 */
export function evaluateHardwareCapabilities(
  snapshot: AibertoHardwareSnapshot,
  checkedAtMs = Date.now(),
): AibertoHardwareReport {
  const sage: AibertoHardwareReport['sage'] = {
    status: snapshot.hasSageProvider ? 'ready' : 'setup-required',
  };

  if (snapshot.probeError) {
    return {
      checkedAtMs,
      snapshot,
      novice: { status: 'ready' },
      scholar: { status: 'unsupported', reason: 'probe-error' },
      sage,
    };
  }
  if (!snapshot.hasWebGpu) {
    return {
      checkedAtMs,
      snapshot,
      novice: { status: 'ready' },
      scholar: { status: 'unsupported', reason: 'no-webgpu' },
      sage,
    };
  }
  if (!snapshot.hasAdapter) {
    return {
      checkedAtMs,
      snapshot,
      novice: { status: 'ready' },
      scholar: { status: 'unsupported', reason: 'no-adapter' },
      sage,
    };
  }
  if (snapshot.isSoftwareAdapter) {
    return {
      checkedAtMs,
      snapshot,
      novice: { status: 'ready' },
      scholar: { status: 'unsupported', reason: 'software-adapter' },
      sage,
    };
  }

  const lowMemory =
    typeof snapshot.deviceMemoryGb === 'number' &&
    Number.isFinite(snapshot.deviceMemoryGb) &&
    snapshot.deviceMemoryGb < 4;

  if (lowMemory || !snapshot.shaderF16) {
    return {
      checkedAtMs,
      snapshot,
      novice: { status: 'ready' },
      scholar: {
        status: 'limited',
        recommendedModel: snapshot.shaderF16 ? SCHOLAR_COMPACT_F16_MODEL : SCHOLAR_COMPACT_MODEL,
      },
      sage,
    };
  }

  return {
    checkedAtMs,
    snapshot,
    novice: { status: 'ready' },
    scholar: { status: 'ready', recommendedModel: SCHOLAR_STANDARD_MODEL },
    sage,
  };
}

type GpuAdapterInfoLike = {
  readonly vendor?: string;
  readonly architecture?: string;
  readonly device?: string;
  readonly description?: string;
};

type GpuAdapterLike = {
  readonly isFallbackAdapter?: boolean;
  readonly features?: { readonly has?: (feature: string) => boolean };
  readonly info?: GpuAdapterInfoLike;
  readonly requestAdapterInfo?: () => Promise<GpuAdapterInfoLike>;
};

type GpuNavigatorLike = {
  readonly gpu?: {
    readonly requestAdapter?: () => Promise<GpuAdapterLike | null>;
  };
  readonly deviceMemory?: number;
};

export type HardwareProbeDeps = {
  readonly navigatorLike?: GpuNavigatorLike | null;
  readonly checkSageProvider?: () => Promise<boolean>;
  readonly nowMs?: () => number;
};

async function defaultCheckSageProvider(): Promise<boolean> {
  try {
    const [textProviders, ollama] = await Promise.all([
      aiProviderCredentialsService.list('text').catch(() => []),
      ollamaSettingsService.get().catch(() => null),
    ]);
    if (textProviders.some((row) => row.configured && (!row.status || row.status === 'active'))) {
      return true;
    }
    if (ollama && ollama.source === 'user' && ollama.model.trim().length > 0) return true;
    return false;
  } catch {
    return false;
  }
}

function getBrowserNavigator(): GpuNavigatorLike | null {
  if (typeof navigator === 'undefined') return null;
  return navigator as GpuNavigatorLike;
}

const PROBE_CACHE_TTL_MS = 60_000;
let cachedReport: AibertoHardwareReport | null = null;
let inFlightProbe: Promise<AibertoHardwareReport> | null = null;

export function resetAibertoHardwareProbeCache(): void {
  cachedReport = null;
  inFlightProbe = null;
}

export async function probeAibertoHardware(
  deps: HardwareProbeDeps = {},
): Promise<AibertoHardwareReport> {
  const useCache =
    deps.navigatorLike === undefined &&
    deps.checkSageProvider === undefined &&
    deps.nowMs === undefined;
  const now = deps.nowMs ?? Date.now;
  if (useCache && cachedReport && now() - cachedReport.checkedAtMs < PROBE_CACHE_TTL_MS) {
    return cachedReport;
  }
  if (useCache && inFlightProbe) return inFlightProbe;

  const run = async (): Promise<AibertoHardwareReport> => {
    const nav = deps.navigatorLike !== undefined ? deps.navigatorLike : getBrowserNavigator();
    const checkSage = deps.checkSageProvider ?? defaultCheckSageProvider;

    const deviceMemoryGb =
      nav && typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
        ? nav.deviceMemory
        : null;

    const hasSageProvider = await checkSage().catch(() => false);

    if (!nav || !nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
      return evaluateHardwareCapabilities(
        {
          hasWebGpu: false,
          hasAdapter: false,
          isSoftwareAdapter: false,
          shaderF16: false,
          deviceMemoryGb,
          adapterLabel: null,
          probeError: false,
          hasSageProvider,
        },
        now(),
      );
    }

    try {
      const adapter = await nav.gpu.requestAdapter();
      if (!adapter) {
        return evaluateHardwareCapabilities(
          {
            hasWebGpu: true,
            hasAdapter: false,
            isSoftwareAdapter: false,
            shaderF16: false,
            deviceMemoryGb,
            adapterLabel: null,
            probeError: false,
            hasSageProvider,
          },
          now(),
        );
      }

      let info: GpuAdapterInfoLike | undefined = adapter.info;
      if (!info && typeof adapter.requestAdapterInfo === 'function') {
        info = await adapter.requestAdapterInfo().catch(() => undefined);
      }
      const labelParts = [info?.vendor, info?.architecture, info?.device, info?.description]
        .filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
      const adapterLabel = labelParts.length > 0 ? labelParts.join(' · ') : null;
      const isSoftwareAdapter =
        adapter.isFallbackAdapter === true ||
        (adapterLabel !== null && SOFTWARE_ADAPTER_RE.test(adapterLabel));
      const shaderF16 =
        typeof adapter.features?.has === 'function'
          ? Boolean(adapter.features.has('shader-f16'))
          : false;

      return evaluateHardwareCapabilities(
        {
          hasWebGpu: true,
          hasAdapter: true,
          isSoftwareAdapter,
          shaderF16,
          deviceMemoryGb,
          adapterLabel,
          probeError: false,
          hasSageProvider,
        },
        now(),
      );
    } catch {
      return evaluateHardwareCapabilities(
        {
          hasWebGpu: true,
          hasAdapter: false,
          isSoftwareAdapter: false,
          shaderF16: false,
          deviceMemoryGb,
          adapterLabel: null,
          probeError: true,
          hasSageProvider,
        },
        now(),
      );
    }
  };

  if (!useCache) return run();
  inFlightProbe = run()
    .then((report) => {
      cachedReport = report;
      inFlightProbe = null;
      return report;
    })
    .catch((err) => {
      inFlightProbe = null;
      throw err;
    });
  return inFlightProbe;
}
