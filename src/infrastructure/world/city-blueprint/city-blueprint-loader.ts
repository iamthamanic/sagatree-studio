/**
 * city-blueprint-loader — Lazy, abort-safe in-memory LRU loader for CityBlueprintV1 JSON presets.
 * Location: src/infrastructure/world/city-blueprint/city-blueprint-loader.ts
 *
 * Zero React, zero Three.js, zero src/app/ imports.
 * Fail-closed Zero-Spoiler projection: `isPlayerView` defaults to `true` unless explicitly `false`.
 */

import {
  decodeCityBlueprintCompact,
  isCityBlueprintWire,
  projectCityBlueprintForViewer,
  projectCityBlueprintIndexForViewer,
  projectCityBlueprintSettlementsIndexForViewer,
  type CityBlueprintCatalogIndex,
  type CityBlueprintSettlementsCatalogIndex,
  type CityBlueprintV1,
} from '../../../domains/world/city-blueprint';

export const DEFAULT_CITY_BLUEPRINT_BASE_URL = '/assets/city-blueprints' as const;
export const DEFAULT_CITY_BLUEPRINT_CACHE_MAX = 24 as const;

export type CityBlueprintLoadOptions = {
  readonly signal?: AbortSignal;
  readonly isPlayerView?: boolean;
};

type InflightEntry<T> = {
  readonly controller: AbortController;
  readonly promise: Promise<T>;
  waiters: number;
};

function createAbortError(message = 'CityBlueprint load aborted'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function normalizeRelFile(relFile: string): string {
  return relFile
    .trim()
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
}

function isSafeRelFile(relFile: string): boolean {
  if (!relFile || relFile.includes('..') || relFile.includes('\\')) return false;
  return /^[a-z0-9/_-]+\.json$/i.test(relFile);
}

function joinUrl(baseUrl: string, relPath: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanRel = normalizeRelFile(relPath);
  return `${cleanBase}/${cleanRel}`;
}

export class CityBlueprintLoader {
  private readonly baseUrl: string;
  private readonly maxCacheEntries: number;
  private catalogIndexCache: CityBlueprintCatalogIndex | null = null;
  private settlementsIndexCache: CityBlueprintSettlementsCatalogIndex | null = null;
  private readonly blueprintCache = new Map<string, CityBlueprintV1>();
  private editedBlueprints = new Map<string, CityBlueprintV1>();
  private editOverrideRevision = 0;
  private readonly inflightBlueprints = new Map<string, InflightEntry<CityBlueprintV1>>();
  private inflightCatalog: InflightEntry<CityBlueprintCatalogIndex> | null = null;
  private inflightSettlements: InflightEntry<CityBlueprintSettlementsCatalogIndex> | null = null;

  constructor(options?: { readonly baseUrl?: string; readonly maxCacheEntries?: number }) {
    this.baseUrl = options?.baseUrl ?? DEFAULT_CITY_BLUEPRINT_BASE_URL;
    this.maxCacheEntries = Math.max(1, options?.maxCacheEntries ?? DEFAULT_CITY_BLUEPRINT_CACHE_MAX);
  }

  private wrapSharedPromise<T>(
    entry: InflightEntry<T>,
    signal: AbortSignal | undefined,
    onAllAborted: () => void,
  ): Promise<T> {
    if (!signal) {
      entry.waiters += 1;
      return entry.promise.finally(() => {
        entry.waiters = Math.max(0, entry.waiters - 1);
      });
    }
    if (signal.aborted) {
      return Promise.reject(createAbortError());
    }
    entry.waiters += 1;
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const cleanup = (): void => {
        signal.removeEventListener('abort', onAbort);
        entry.waiters = Math.max(0, entry.waiters - 1);
      };
      const onAbort = (): void => {
        if (settled) return;
        settled = true;
        cleanup();
        if (entry.waiters === 0) {
          onAllAborted();
          entry.controller.abort();
        }
        reject(createAbortError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      entry.promise.then(
        (value) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(value);
        },
        (error: unknown) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(error);
        },
      );
    });
  }

  private touchCache(key: string, value: CityBlueprintV1): void {
    this.blueprintCache.delete(key);
    this.blueprintCache.set(key, value);
    while (this.blueprintCache.size > this.maxCacheEntries) {
      const oldestKey = this.blueprintCache.keys().next().value;
      if (oldestKey === undefined) break;
      this.blueprintCache.delete(oldestKey);
    }
  }

  private async fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
    const response = await fetch(url, { signal, credentials: 'same-origin' });
    if (!response.ok) {
      throw new Error(`Failed to fetch CityBlueprint asset (${response.status}): ${url}`);
    }
    return response.json();
  }

  async loadCatalogIndex(opts?: CityBlueprintLoadOptions): Promise<CityBlueprintCatalogIndex> {
    const isPlayerView = opts?.isPlayerView ?? true;
    if (this.catalogIndexCache) {
      return projectCityBlueprintIndexForViewer(this.catalogIndexCache, { isPlayerView });
    }
    if (!this.inflightCatalog) {
      const controller = new AbortController();
      const promise = this.fetchJson(joinUrl(this.baseUrl, 'index.json'), controller.signal)
        .then((raw) => {
          const parsed = raw as CityBlueprintCatalogIndex;
          if (!parsed || parsed.schemaVersion !== 'CityBlueprintV1' || !Array.isArray(parsed.cities)) {
            throw new Error('Invalid CityBlueprint catalog index payload');
          }
          this.catalogIndexCache = parsed;
          return parsed;
        })
        .finally(() => {
          if (this.inflightCatalog?.controller === controller) {
            this.inflightCatalog = null;
          }
        });
      this.inflightCatalog = { controller, promise, waiters: 0 };
    }
    const rawIndex = await this.wrapSharedPromise(this.inflightCatalog, opts?.signal, () => {
      this.inflightCatalog = null;
    });
    return projectCityBlueprintIndexForViewer(rawIndex, { isPlayerView });
  }

  async loadSettlementsIndex(
    opts?: CityBlueprintLoadOptions,
  ): Promise<CityBlueprintSettlementsCatalogIndex> {
    const isPlayerView = opts?.isPlayerView ?? true;
    if (this.settlementsIndexCache) {
      return projectCityBlueprintSettlementsIndexForViewer(this.settlementsIndexCache, {
        isPlayerView,
      });
    }
    if (!this.inflightSettlements) {
      const controller = new AbortController();
      const promise = this.fetchJson(
        joinUrl(this.baseUrl, 'settlements-index.json'),
        controller.signal,
      )
        .then((raw) => {
          const parsed = raw as CityBlueprintSettlementsCatalogIndex;
          if (
            !parsed ||
            parsed.schemaVersion !== 'CityBlueprintV1' ||
            !Array.isArray(parsed.settlements)
          ) {
            throw new Error('Invalid CityBlueprint settlements index payload');
          }
          this.settlementsIndexCache = parsed;
          return parsed;
        })
        .finally(() => {
          if (this.inflightSettlements?.controller === controller) {
            this.inflightSettlements = null;
          }
        });
      this.inflightSettlements = { controller, promise, waiters: 0 };
    }
    const rawIndex = await this.wrapSharedPromise(this.inflightSettlements, opts?.signal, () => {
      this.inflightSettlements = null;
    });
    return projectCityBlueprintSettlementsIndexForViewer(rawIndex, { isPlayerView });
  }

  setEditedBlueprints(edits: Readonly<Record<string, CityBlueprintV1>>): void {
    const entries = Object.entries(edits);
    let same = entries.length === this.editedBlueprints.size;
    if (same) {
      for (const [slug, bp] of entries) {
        if (this.editedBlueprints.get(slug) !== bp) { same = false; break; }
      }
    }
    if (same) return;
    this.editedBlueprints = new Map(entries);
    this.editOverrideRevision += 1;
  }

  getEditedBlueprint(
    slug: string,
    opts: { readonly isPlayerView: boolean },
  ): CityBlueprintV1 | null {
    const edited = this.editedBlueprints.get(slug);
    if (!edited) return null;
    return projectCityBlueprintForViewer(edited, { isPlayerView: opts.isPlayerView });
  }

  getEditOverrideRevision(): number {
    return this.editOverrideRevision;
  }

  getCachedBlueprint(
    relFile: string,
    opts: { readonly isPlayerView: boolean },
  ): CityBlueprintV1 | null {
    const key = normalizeRelFile(relFile);
    const cached = this.blueprintCache.get(key);
    if (!cached) return null;
    this.touchCache(key, cached);
    return projectCityBlueprintForViewer(cached, { isPlayerView: opts.isPlayerView });
  }

  async loadBlueprintByFile(
    relFile: string,
    opts?: CityBlueprintLoadOptions,
  ): Promise<CityBlueprintV1> {
    const isPlayerView = opts?.isPlayerView ?? true;
    const key = normalizeRelFile(relFile);
    if (!isSafeRelFile(key)) {
      throw new Error(`Unsafe CityBlueprint asset path: ${relFile}`);
    }
    const cached = this.blueprintCache.get(key);
    if (cached) {
      this.touchCache(key, cached);
      return projectCityBlueprintForViewer(cached, { isPlayerView });
    }
    let entry = this.inflightBlueprints.get(key);
    if (!entry) {
      const controller = new AbortController();
      const promise = this.fetchJson(joinUrl(this.baseUrl, key), controller.signal)
        .then((raw) => {
          if (!isCityBlueprintWire(raw)) {
            throw new Error(`Invalid CityBlueprintV1 payload: ${key}`);
          }
          const decoded = decodeCityBlueprintCompact(raw);
          this.touchCache(key, decoded);
          return decoded;
        })
        .finally(() => {
          if (this.inflightBlueprints.get(key)?.controller === controller) {
            this.inflightBlueprints.delete(key);
          }
        });
      entry = { controller, promise, waiters: 0 };
      this.inflightBlueprints.set(key, entry);
    }
    const full = await this.wrapSharedPromise(entry, opts?.signal, () => {
      if (this.inflightBlueprints.get(key) === entry) {
        this.inflightBlueprints.delete(key);
      }
    });
    return projectCityBlueprintForViewer(full, { isPlayerView });
  }

  async loadBlueprintBySlug(
    slug: string,
    opts?: CityBlueprintLoadOptions,
  ): Promise<CityBlueprintV1> {
    const isPlayerView = opts?.isPlayerView ?? true;
    const catalog = await this.loadCatalogIndex({ signal: opts?.signal, isPlayerView: false });
    const capital = catalog.cities.find((c) => c.slug === slug);
    if (capital) {
      return this.loadBlueprintByFile(capital.file, { signal: opts?.signal, isPlayerView });
    }
    const settlements = await this.loadSettlementsIndex({
      signal: opts?.signal,
      isPlayerView: false,
    });
    const settlement = settlements.settlements.find((s) => s.slug === slug);
    if (settlement) {
      return this.loadBlueprintByFile(settlement.file, { signal: opts?.signal, isPlayerView });
    }
    throw new Error(`Unknown CityBlueprintV1 slug: ${slug}`);
  }

  getCacheSize(): number {
    return this.blueprintCache.size;
  }

  clearCache(): void {
    this.inflightCatalog?.controller.abort();
    this.inflightCatalog = null;
    this.inflightSettlements?.controller.abort();
    this.inflightSettlements = null;
    for (const entry of this.inflightBlueprints.values()) {
      entry.controller.abort();
    }
    this.inflightBlueprints.clear();
    this.blueprintCache.clear();
    if (this.editedBlueprints.size > 0) {
      this.editedBlueprints.clear();
      this.editOverrideRevision += 1;
    }
    this.catalogIndexCache = null;
    this.settlementsIndexCache = null;
  }
}

export const cityBlueprintLoader = new CityBlueprintLoader();
