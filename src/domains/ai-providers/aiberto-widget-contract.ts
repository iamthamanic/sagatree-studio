/**
 * aiberto-widget-contract — strict, XSS-safe structured reply blocks & validators (AIB-T1).
 * Location: src/domains/ai-providers/aiberto-widget-contract.ts
 *
 * Pure domain module: no React, no DOM/window, no HTTP.
 * Fail-closed validation drops malformed, oversized, or unsafe payloads.
 */

import { getVisualRuleGuideById } from '../rulebook/knowledge';
import {
  validateBuildCheckBlock,
  validateInteractiveRollConfig,
  validateVisualRuleGuideBlock,
  type BuildCheckBlock,
  type InteractiveRollConfig,
  type VisualRuleGuideBlock,
} from './aiberto-novice-widgets';

export const AIBERTO_STANDARD_DCS = Object.freeze([8, 12, 15, 18] as const);
export const AIBERTO_WIDGET_MAX_ROWS = 50;
export const AIBERTO_WIDGET_MAX_SERIES = 6;
export const AIBERTO_WIDGET_MAX_COLUMNS = 10;
export const AIBERTO_WIDGET_MAX_ACTIONS = 8;
export const AIBERTO_WIDGET_MAX_TEXT_CHARS = 4_000;
export const AIBERTO_WIDGET_MAX_LABEL_CHARS = 180;
export const AIBERTO_DYNAMIC_WIDGET_MAX_BLOCKS = 4;
export const AIBERTO_DYNAMIC_WIDGET_MAX_JSON_BYTES = 16_384;
export const AIBERTO_DYNAMIC_WIDGET_TYPES = Object.freeze(['chart', 'table', 'comparison'] as const);

export type AibertoChartType = 'bar' | 'radar' | 'line';
export type AibertoChartColorToken = 'cyan' | 'gold' | 'muted';

export type AibertoRollModifier = {
  readonly label: string;
  readonly value: number;
};

export type AibertoDcProbability = {
  readonly dc: number;
  readonly label: string;
  readonly probabilityPct: number;
};

export type AibertoChartSeries = {
  readonly dataKey: string;
  readonly label: string;
  readonly colorToken?: AibertoChartColorToken;
};

export type AibertoTableColumn = {
  readonly key: string;
  readonly label: string;
  readonly align?: 'left' | 'right';
};

export type AibertoComparisonRow = {
  readonly label: string;
  readonly values: readonly string[];
};

export type AibertoQuickAction = {
  readonly id: string;
  readonly label: string;
  readonly kind: 'navigate' | 'open-section' | 'prompt';
  readonly target: string;
};

export type AibertoReplyBlock =
  | {
      readonly type: 'markdown';
      readonly text: string;
    }
  | {
      readonly type: 'roll-calculator';
      readonly title: string;
      readonly skillName: string;
      readonly formula: string;
      readonly totalBonus: number;
      readonly modifiers: readonly AibertoRollModifier[];
      readonly dcProbabilities: readonly AibertoDcProbability[];
      readonly quickRoll?: { readonly die: number; readonly bonus: number };
      readonly note?: string;
      readonly interactive?: InteractiveRollConfig;
    }
  | VisualRuleGuideBlock
  | BuildCheckBlock
  | {
      readonly type: 'chart';
      readonly chartType: AibertoChartType;
      readonly title: string;
      readonly subtitle?: string;
      readonly xKey: string;
      readonly series: readonly AibertoChartSeries[];
      readonly data: readonly Readonly<Record<string, string | number>>[];
      readonly unit?: string;
    }
  | {
      readonly type: 'table';
      readonly title: string;
      readonly columns: readonly AibertoTableColumn[];
      readonly rows: readonly Readonly<Record<string, string | number>>[];
    }
  | {
      readonly type: 'comparison';
      readonly title: string;
      readonly columns: readonly string[];
      readonly rows: readonly AibertoComparisonRow[];
    }
  | {
      readonly type: 'rule-card';
      readonly sectionId: string;
      readonly title: string;
      readonly number?: string | null;
      readonly excerpt: string;
      readonly citationId: string;
    }
  | {
      readonly type: 'quick-actions';
      readonly title?: string;
      readonly actions: readonly AibertoQuickAction[];
    }
  | {
      readonly type: 'upgrade-card';
      readonly requiredTier: 'scholar' | 'sage';
      readonly title: string;
      readonly explanation: string;
      readonly ctaLabel: string;
    };

/** Canonical client navigate allowlist mirrored from AIB-06 navigate-allowlist.ts. */
const STATIC_NAVIGATE_PATHS = new Set<string>([
  '/',
  '/library',
  '/library/player-characters',
  '/library/npc-creatures',
  '/library/sagas',
  '/library/worlds',
  '/library/items',
  '/library/looks',
  '/character-editor',
  '/sagas',
  '/settings/profile',
  '/settings/ai',
  '/settings/providers',
  '/download',
]);

function hasControlChar(value: string, allowMultilineWhitespace = false): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (allowMultilineWhitespace && (code === 0x09 || code === 0x0a || code === 0x0d)) continue;
    if (
      code <= 0x1f ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    ) {
      return true;
    }
  }
  return false;
}

export function normalizeAibertoNavigateTarget(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > 200) return null;
  if (
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) ||
    value.startsWith('//') ||
    value.includes('..') ||
    value.includes('\\') ||
    /%2e/i.test(value) ||
    hasControlChar(value)
  ) {
    return null;
  }
  const clean = value.split('#')[0]?.split('?')[0]?.trim() ?? '';
  if (!clean) return null;
  const normalized = clean.length > 1 && clean.endsWith('/') ? clean.slice(0, -1) : clean;
  if (STATIC_NAVIGATE_PATHS.has(normalized)) return normalized;
  if (/^\/characters\/CH-[A-Z0-9]+$/i.test(normalized)) return normalized;
  if (/^\/sagas\/SA-[A-Z0-9]+(?:\/overview)?$/i.test(normalized)) return normalized;
  return null;
}

export function isAllowlistedAibertoNavigateTarget(raw: string): boolean {
  return normalizeAibertoNavigateTarget(raw) !== null;
}

const UNSAFE_HTML_RE =
  /<\s*\/?\s*(?:script|iframe|object|embed|svg|math|template|style|img|a|audio|video|details|marquee|input|link|meta|base|form)\b|javascript\s*:|vbscript\s*:|livescript\s*:|data\s*:\s*(?:text\/html|image\/svg\+xml|application\/xhtml\+xml)|\bon[a-z]+\s*=/i;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeString(value: unknown, maxLen: number, allowMultilineWhitespace = false): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > maxLen) return false;
  if (hasControlChar(value, allowMultilineWhitespace)) return false;
  if (UNSAFE_HTML_RE.test(value)) return false;
  return true;
}

function isSafeNonEmptyString(value: unknown, maxLen: number): value is string {
  return isSafeString(value, maxLen) && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSafeKey(value: unknown): value is string {
  return (
    isSafeNonEmptyString(value, 64) &&
    !DANGEROUS_KEYS.has(value) &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

const MAX_BOUNDED_MODIFIER = 1_000;

function isBoundedNumber(value: unknown): value is number {
  return isFiniteNumber(value) && Math.abs(value) <= MAX_BOUNDED_MODIFIER;
}

function isSafeSectionId(value: unknown): value is string {
  return isSafeNonEmptyString(value, 128) && /^[a-zA-Z0-9_.:-]+$/.test(value);
}

/**
 * Exact d20 roll-over success probability: P(d20 + totalBonus >= dc), in integer percent [0..100].
 * Note: SagaTree §2.1 base check succeeds when d20 + modifiers >= target DC.
 */
export function computeD20SuccessProbabilityPct(totalBonus: number, dc: number): number {
  if (!Number.isFinite(totalBonus) || !Number.isFinite(dc)) return 0;
  const neededDie = Math.ceil(dc - totalBonus);
  const winningFaces = Math.max(0, Math.min(20, 21 - neededDie));
  return Math.round((winningFaces / 20) * 100);
}

export function buildStandardDcProbabilities(
  totalBonus: number,
  locale: 'de' | 'en' = 'de',
): readonly AibertoDcProbability[] {
  const prefix = locale === 'en' ? 'DC' : 'SG';
  return AIBERTO_STANDARD_DCS.map((dc) => ({
    dc,
    label: `${prefix} ${dc}`,
    probabilityPct: computeD20SuccessProbabilityPct(totalBonus, dc),
  }));
}

function validateRecordRow(
  raw: unknown,
  allowedKeys: ReadonlySet<string>,
): Record<string, string | number> | null {
  if (!isRecord(raw)) return null;
  const out = Object.create(null) as Record<string, string | number>;
  let hasAny = false;
  for (const key of allowedKeys) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const val = raw[key];
    if (isFiniteNumber(val)) {
      out[key] = val;
      hasAny = true;
    } else if (isSafeString(val, AIBERTO_WIDGET_MAX_LABEL_CHARS)) {
      out[key] = val;
      hasAny = true;
    } else {
      return null;
    }
  }
  return hasAny ? out : null;
}

/**
 * Strictly validate an unknown candidate into a safe `AibertoReplyBlock`.
 * Returns `null` on any schema, numeric, length, or XSS/URL policy violation (fail-closed).
 */
export function validateAibertoReplyBlock(raw: unknown): AibertoReplyBlock | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') return null;

  switch (raw.type) {
    case 'markdown': {
      if (!isSafeString(raw.text, AIBERTO_WIDGET_MAX_TEXT_CHARS, true)) return null;
      return { type: 'markdown', text: raw.text };
    }

    case 'roll-calculator': {
      if (
        !isSafeNonEmptyString(raw.title, AIBERTO_WIDGET_MAX_LABEL_CHARS) ||
        !isSafeNonEmptyString(raw.skillName, AIBERTO_WIDGET_MAX_LABEL_CHARS) ||
        !isSafeNonEmptyString(raw.formula, AIBERTO_WIDGET_MAX_LABEL_CHARS) ||
        !isBoundedNumber(raw.totalBonus) ||
        !Array.isArray(raw.modifiers) ||
        raw.modifiers.length > AIBERTO_WIDGET_MAX_ROWS ||
        !Array.isArray(raw.dcProbabilities) ||
        raw.dcProbabilities.length === 0 ||
        raw.dcProbabilities.length > AIBERTO_WIDGET_MAX_ROWS
      ) {
        return null;
      }
      const modifiers: AibertoRollModifier[] = [];
      for (const item of raw.modifiers) {
        if (!isRecord(item) || !isSafeNonEmptyString(item.label, 80) || !isBoundedNumber(item.value)) {
          return null;
        }
        modifiers.push({ label: item.label, value: item.value });
      }
      const dcProbabilities: AibertoDcProbability[] = [];
      for (const item of raw.dcProbabilities) {
        if (
          !isRecord(item) ||
          !isBoundedNumber(item.dc) ||
          !isSafeNonEmptyString(item.label, 40) ||
          !isFiniteNumber(item.probabilityPct) ||
          item.probabilityPct < 0 ||
          item.probabilityPct > 100
        ) {
          return null;
        }
        dcProbabilities.push({
          dc: item.dc,
          label: item.label,
          probabilityPct: item.probabilityPct,
        });
      }
      let quickRoll: { readonly die: number; readonly bonus: number } | undefined;
      if (raw.quickRoll !== undefined) {
        if (
          !isRecord(raw.quickRoll) ||
          !isFiniteNumber(raw.quickRoll.die) ||
          !Number.isInteger(raw.quickRoll.die) ||
          raw.quickRoll.die < 2 ||
          raw.quickRoll.die > 100 ||
          !isBoundedNumber(raw.quickRoll.bonus)
        ) {
          return null;
        }
        quickRoll = { die: raw.quickRoll.die, bonus: raw.quickRoll.bonus };
      }
      const note =
        raw.note === undefined
          ? undefined
          : isSafeString(raw.note, 300)
            ? raw.note
            : null;
      if (note === null) return null;
      let interactive: InteractiveRollConfig | undefined;
      if (raw.interactive !== undefined) {
        const validated = validateInteractiveRollConfig(raw.interactive);
        if (!validated) return null;
        interactive = validated;
      }
      return {
        type: 'roll-calculator',
        title: raw.title,
        skillName: raw.skillName,
        formula: raw.formula,
        totalBonus: raw.totalBonus,
        modifiers,
        dcProbabilities,
        ...(quickRoll ? { quickRoll } : {}),
        ...(note !== undefined ? { note } : {}),
        ...(interactive ? { interactive } : {}),
      };
    }

    case 'visual-rule-guide':
      return validateVisualRuleGuideBlock(raw, getVisualRuleGuideById);

    case 'build-check':
      return validateBuildCheckBlock(raw);

    case 'chart': {
      if (raw.chartType !== 'bar' && raw.chartType !== 'radar' && raw.chartType !== 'line') {
        return null;
      }
      if (
        !isSafeNonEmptyString(raw.title, AIBERTO_WIDGET_MAX_LABEL_CHARS) ||
        !isSafeKey(raw.xKey) ||
        !Array.isArray(raw.series) ||
        raw.series.length === 0 ||
        raw.series.length > AIBERTO_WIDGET_MAX_SERIES ||
        !Array.isArray(raw.data) ||
        raw.data.length === 0 ||
        raw.data.length > AIBERTO_WIDGET_MAX_ROWS
      ) {
        return null;
      }
      const subtitle =
        raw.subtitle === undefined
          ? undefined
          : isSafeString(raw.subtitle, 240)
            ? raw.subtitle
            : null;
      if (subtitle === null) return null;
      const unit =
        raw.unit === undefined ? undefined : isSafeString(raw.unit, 24) ? raw.unit : null;
      if (unit === null) return null;

      const series: AibertoChartSeries[] = [];
      const allowedKeys = new Set<string>([raw.xKey]);
      const seenSeriesKeys = new Set<string>();
      for (const s of raw.series) {
        if (
          !isRecord(s) ||
          !isSafeKey(s.dataKey) ||
          seenSeriesKeys.has(s.dataKey) ||
          !isSafeNonEmptyString(s.label, 80)
        ) {
          return null;
        }
        seenSeriesKeys.add(s.dataKey);
        let colorToken: AibertoChartColorToken | undefined;
        if (s.colorToken !== undefined) {
          if (s.colorToken !== 'cyan' && s.colorToken !== 'gold' && s.colorToken !== 'muted') {
            return null;
          }
          colorToken = s.colorToken;
        }
        allowedKeys.add(s.dataKey);
        series.push({
          dataKey: s.dataKey,
          label: s.label,
          ...(colorToken ? { colorToken } : {}),
        });
      }

      const data: Record<string, string | number>[] = [];
      for (const row of raw.data) {
        const cleanRow = validateRecordRow(row, allowedKeys);
        if (!cleanRow || !Object.prototype.hasOwnProperty.call(cleanRow, raw.xKey)) {
          return null;
        }
        // Every series dataKey must be a finite number on every row (avoid broken Recharts axes).
        if (!series.every((s) => isFiniteNumber(cleanRow[s.dataKey]))) return null;
        data.push(cleanRow);
      }

      return {
        type: 'chart',
        chartType: raw.chartType,
        title: raw.title,
        ...(subtitle !== undefined ? { subtitle } : {}),
        xKey: raw.xKey,
        series,
        data,
        ...(unit !== undefined ? { unit } : {}),
      };
    }

    case 'table': {
      if (
        !isSafeNonEmptyString(raw.title, AIBERTO_WIDGET_MAX_LABEL_CHARS) ||
        !Array.isArray(raw.columns) ||
        raw.columns.length === 0 ||
        raw.columns.length > AIBERTO_WIDGET_MAX_COLUMNS ||
        !Array.isArray(raw.rows) ||
        raw.rows.length > AIBERTO_WIDGET_MAX_ROWS
      ) {
        return null;
      }
      const columns: AibertoTableColumn[] = [];
      const allowedKeys = new Set<string>();
      for (const col of raw.columns) {
        if (!isRecord(col) || !isSafeKey(col.key) || !isSafeNonEmptyString(col.label, 80)) {
          return null;
        }
        if (allowedKeys.has(col.key)) return null;
        let align: 'left' | 'right' | undefined;
        if (col.align !== undefined) {
          if (col.align !== 'left' && col.align !== 'right') return null;
          align = col.align;
        }
        allowedKeys.add(col.key);
        columns.push({ key: col.key, label: col.label, ...(align ? { align } : {}) });
      }
      const rows: Record<string, string | number>[] = [];
      for (const r of raw.rows) {
        const cleanRow = validateRecordRow(r, allowedKeys);
        if (!cleanRow) return null;
        rows.push(cleanRow);
      }
      return { type: 'table', title: raw.title, columns, rows };
    }

    case 'comparison': {
      if (
        !isSafeNonEmptyString(raw.title, AIBERTO_WIDGET_MAX_LABEL_CHARS) ||
        !Array.isArray(raw.columns) ||
        raw.columns.length < 2 ||
        raw.columns.length > AIBERTO_WIDGET_MAX_COLUMNS ||
        !Array.isArray(raw.rows) ||
        raw.rows.length === 0 ||
        raw.rows.length > AIBERTO_WIDGET_MAX_ROWS
      ) {
        return null;
      }
      const columns: string[] = [];
      for (const col of raw.columns) {
        if (!isSafeNonEmptyString(col, 80)) return null;
        columns.push(col);
      }
      const rows: AibertoComparisonRow[] = [];
      for (const row of raw.rows) {
        if (
          !isRecord(row) ||
          !isSafeNonEmptyString(row.label, AIBERTO_WIDGET_MAX_LABEL_CHARS) ||
          !Array.isArray(row.values) ||
          row.values.length !== columns.length
        ) {
          return null;
        }
        const values: string[] = [];
        for (const val of row.values) {
          if (isFiniteNumber(val)) {
            values.push(String(val));
          } else if (isSafeString(val, AIBERTO_WIDGET_MAX_LABEL_CHARS)) {
            values.push(val);
          } else {
            return null;
          }
        }
        rows.push({ label: row.label, values });
      }
      return { type: 'comparison', title: raw.title, columns, rows };
    }

    case 'rule-card': {
      if (
        !isSafeSectionId(raw.sectionId) ||
        !isSafeNonEmptyString(raw.title, AIBERTO_WIDGET_MAX_LABEL_CHARS) ||
        !isSafeString(raw.excerpt, 1_200) ||
        !isSafeSectionId(raw.citationId)
      ) {
        return null;
      }
      let numberVal: string | null;
      if (raw.number === undefined || raw.number === null) {
        numberVal = null;
      } else if (isSafeString(raw.number, 32)) {
        numberVal = raw.number;
      } else {
        return null;
      }
      return {
        type: 'rule-card',
        sectionId: raw.sectionId,
        title: raw.title,
        number: numberVal,
        excerpt: raw.excerpt,
        citationId: raw.citationId,
      };
    }

    case 'quick-actions': {
      if (!Array.isArray(raw.actions) || raw.actions.length === 0 || raw.actions.length > AIBERTO_WIDGET_MAX_ACTIONS) {
        return null;
      }
      const title =
        raw.title === undefined
          ? undefined
          : isSafeString(raw.title, AIBERTO_WIDGET_MAX_LABEL_CHARS)
            ? raw.title
            : null;
      if (title === null) return null;
      const actions: AibertoQuickAction[] = [];
      for (const act of raw.actions) {
        if (
          !isRecord(act) ||
          !isSafeKey(act.id) ||
          !isSafeNonEmptyString(act.label, 80) ||
          !isSafeNonEmptyString(act.target, 240)
        ) {
          return null;
        }
        let safeTarget = act.target;
        if (act.kind === 'navigate') {
          const normalized = normalizeAibertoNavigateTarget(act.target);
          if (!normalized) return null;
          safeTarget = normalized;
        } else if (act.kind === 'open-section') {
          if (!isSafeSectionId(act.target)) return null;
        } else if (act.kind === 'prompt') {
          // Prompt target already checked via isSafeNonEmptyString.
        } else {
          return null;
        }
        actions.push({
          id: act.id,
          label: act.label,
          kind: act.kind,
          target: safeTarget,
        });
      }
      return {
        type: 'quick-actions',
        ...(title !== undefined ? { title } : {}),
        actions,
      };
    }

    case 'upgrade-card': {
      if (
        (raw.requiredTier !== 'scholar' && raw.requiredTier !== 'sage') ||
        !isSafeNonEmptyString(raw.title, AIBERTO_WIDGET_MAX_LABEL_CHARS) ||
        !isSafeNonEmptyString(raw.explanation, 600) ||
        !isSafeNonEmptyString(raw.ctaLabel, 80)
      ) {
        return null;
      }
      return {
        type: 'upgrade-card',
        requiredTier: raw.requiredTier,
        title: raw.title,
        explanation: raw.explanation,
        ctaLabel: raw.ctaLabel,
      };
    }

    default:
      return null;
  }
}

export function validateAibertoReplyBlocks(raw: unknown): AibertoReplyBlock[] {
  if (!Array.isArray(raw)) return [];
  const valid: AibertoReplyBlock[] = [];
  for (const item of raw) {
    const parsed = validateAibertoReplyBlock(item);
    if (parsed) valid.push(parsed);
  }
  return valid;
}

const DYNAMIC_WIDGET_TYPES = new Set<string>(AIBERTO_DYNAMIC_WIDGET_TYPES);
const MAX_WIDGET_SCAN_CHARS = 128_000;
const WIDGET_FENCE_OPEN_RE = /^```aiberto-widget[ \t]*$/i;
const WIDGET_FENCE_CLOSE_RE = /^```[ \t]*$/;

function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).byteLength;
  }
  return value.length * 2;
}

/**
 * Strips complete and trailing unclosed ```aiberto-widget fenced blocks in linear time
 * for safe live streaming & abort cleanup.
 */
export function stripStreamingWidgetFences(rawText: string): {
  readonly displayText: string;
  readonly pendingWidget: boolean;
} {
  if (!rawText) return { displayText: '', pendingWidget: false };
  const input = rawText.length > MAX_WIDGET_SCAN_CHARS ? rawText.slice(0, MAX_WIDGET_SCAN_CHARS) : rawText;
  const lines = input.split(/\r?\n/);
  const out: string[] = [];
  let inFence = false;

  for (const line of lines) {
    if (!inFence) {
      if (WIDGET_FENCE_OPEN_RE.test(line.trim())) {
        inFence = true;
        continue;
      }
      out.push(line);
    } else if (WIDGET_FENCE_CLOSE_RE.test(line.trim())) {
      inFence = false;
    }
  }

  return {
    displayText: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    pendingWidget: inFence,
  };
}

/**
 * Extracts and strictly validates presentation-only `ui.render_widget` fenced JSON blocks
 * from Sage model output in linear time. Fails closed: invalid JSON, oversized payloads,
 * disallowed block types, unclosed fences, and XSS/HTML strings are dropped without throwing.
 */
export function extractDynamicWidgetsFromText(rawText: string): {
  readonly cleanText: string;
  readonly blocks: AibertoReplyBlock[];
  readonly droppedCount: number;
} {
  if (!rawText) return { cleanText: '', blocks: [], droppedCount: 0 };
  const input = rawText.length > MAX_WIDGET_SCAN_CHARS ? rawText.slice(0, MAX_WIDGET_SCAN_CHARS) : rawText;
  const lines = input.split(/\r?\n/);
  const proseLines: string[] = [];
  const blocks: AibertoReplyBlock[] = [];
  let droppedCount = 0;
  let inFence = false;
  let fenceLines: string[] = [];

  const processFence = (rawJson: string) => {
    if (blocks.length >= AIBERTO_DYNAMIC_WIDGET_MAX_BLOCKS) {
      droppedCount += 1;
      return;
    }
    const trimmed = rawJson.trim();
    if (
      !trimmed ||
      trimmed.length > AIBERTO_DYNAMIC_WIDGET_MAX_JSON_BYTES ||
      utf8ByteLength(trimmed) > AIBERTO_DYNAMIC_WIDGET_MAX_JSON_BYTES
    ) {
      droppedCount += 1;
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      droppedCount += 1;
      return;
    }
    let candidate: unknown = parsed;
    if (isRecord(parsed) && parsed.tool !== undefined) {
      if (parsed.tool !== 'ui.render_widget') {
        droppedCount += 1;
        return;
      }
      const envKeys = Object.keys(parsed);
      if (envKeys.some((k) => k !== 'tool' && k !== 'widget')) {
        droppedCount += 1;
        return;
      }
      candidate = parsed.widget;
    }
    if (
      !isRecord(candidate) ||
      candidate.tool !== undefined ||
      typeof candidate.type !== 'string' ||
      !DYNAMIC_WIDGET_TYPES.has(candidate.type)
    ) {
      droppedCount += 1;
      return;
    }
    const valid = validateAibertoReplyBlock(candidate);
    if (!valid) {
      droppedCount += 1;
      return;
    }
    blocks.push(valid);
  };

  for (const line of lines) {
    if (!inFence) {
      if (WIDGET_FENCE_OPEN_RE.test(line.trim())) {
        inFence = true;
        fenceLines = [];
        continue;
      }
      proseLines.push(line);
    } else if (WIDGET_FENCE_CLOSE_RE.test(line.trim())) {
      inFence = false;
      processFence(fenceLines.join('\n'));
      fenceLines = [];
    } else {
      fenceLines.push(line);
    }
  }

  // Fail closed on unclosed trailing widget fence (never leak raw JSON).
  if (inFence) {
    droppedCount += 1;
  }

  const cleanText = proseLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { cleanText, blocks, droppedCount };
}
