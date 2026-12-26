/**
 * Shared types, color tokens, geometry, sanitization, and snapshot helpers for LoreCanvas.
 * Location: src/app/lorekeeper/workspace/lore-canvas-types.ts
 */
import type { LoreCanvasEdge, LoreCanvasNode } from '../../../domains/lorekeeper';

export type CanvasTool =
  | 'select'
  | 'pan'
  | 'text'
  | 'sticky'
  | 'connect'
  | 'frame'
  | 'draw'
  | 'entity';

export type CanvasPoint = { readonly x: number; readonly y: number };

export type CanvasSnapshot = {
  readonly nodes: LoreCanvasNode[];
  readonly edges: LoreCanvasEdge[];
};

export const STICKY_COLORS = [
  { id: 'gold', bg: 'rgba(219, 160, 56, 0.16)', frameBg: 'rgba(219, 160, 56, 0.06)', border: '#DBA038' },
  { id: 'petrol', bg: 'rgba(9, 125, 146, 0.18)', frameBg: 'rgba(9, 125, 146, 0.06)', border: '#097D92' },
  { id: 'crimson', bg: 'rgba(212, 78, 74, 0.16)', frameBg: 'rgba(212, 78, 74, 0.06)', border: '#D44E4A' },
  { id: 'sage', bg: 'rgba(62, 168, 114, 0.16)', frameBg: 'rgba(62, 168, 114, 0.06)', border: '#3EA872' },
  { id: 'slate', bg: 'rgba(100, 116, 139, 0.18)', frameBg: 'rgba(100, 116, 139, 0.06)', border: '#64748B' },
] as const;

export const STROKE_COLORS = [
  { id: 'petrol', hex: '#097D92' },
  { id: 'gold', hex: '#C48828' },
  { id: 'crimson', hex: '#C43E35' },
  { id: 'slate', hex: '#475569' },
] as const;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const MAX_DRAW_POINTS = 1000;

export function safeStrokeColor(raw: unknown): string {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw) ? raw : '#097D92';
}

export function safeStrokeWidth(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.max(1, Math.min(24, raw))
    : 2.5;
}

export function getNodeColorSpec(colorId: unknown) {
  return STICKY_COLORS.find((c) => c.id === colorId) ?? STICKY_COLORS[0];
}

export function getNodeMinSize(visualKind: string): { minW: number; minH: number } {
  if (visualKind === 'frame') return { minW: 240, minH: 160 };
  if (visualKind === 'drawing') return { minW: 40, minH: 40 };
  return { minW: 170, minH: 92 };
}

export function autoNodePosition(
  index: number,
  pan: CanvasPoint,
  zoom: number,
): CanvasPoint {
  const safeZoom = Math.max(0.2, zoom);
  const col = index % 3;
  const row = Math.floor(index / 3) % 6;
  return {
    x: Math.round((36 - pan.x) / safeZoom + col * 240),
    y: Math.round((36 - pan.y) / safeZoom + row * 176),
  };
}

export function nodeCenter(n: LoreCanvasNode): CanvasPoint {
  const { minW, minH } = getNodeMinSize(visualNodeKind(n));
  return {
    x: n.x + Math.max(n.width, minW) / 2,
    y: n.y + Math.max(n.height, minH) / 2,
  };
}

export function buildEdgeBezierPath(from: LoreCanvasNode, to: LoreCanvasNode): {
  d: string;
  midX: number;
  midY: number;
} {
  const a = nodeCenter(from);
  const b = nodeCenter(to);
  const dx = b.x - a.x;
  return {
    d: `M ${a.x} ${a.y} C ${a.x + dx * 0.45} ${a.y}, ${b.x - dx * 0.45} ${b.y}, ${b.x} ${b.y}`,
    midX: (a.x + b.x) / 2,
    midY: (a.y + b.y) / 2,
  };
}

export function parseDrawingPoints(meta: Record<string, unknown>): CanvasPoint[] {
  const raw = meta.points;
  if (!Array.isArray(raw)) return [];
  const out: CanvasPoint[] = [];
  for (const pt of raw) {
    if (out.length >= MAX_DRAW_POINTS) break;
    if (
      pt &&
      typeof pt === 'object' &&
      typeof (pt as { x?: unknown }).x === 'number' &&
      Number.isFinite((pt as { x: number }).x) &&
      typeof (pt as { y?: unknown }).y === 'number' &&
      Number.isFinite((pt as { y: number }).y)
    ) {
      out.push({ x: (pt as { x: number }).x, y: (pt as { y: number }).y });
    }
  }
  return out;
}

export function pointsToSvgPolyline(points: readonly CanvasPoint[]): string {
  return points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ');
}

export function cloneSnapshot(
  nodes: readonly LoreCanvasNode[],
  edges: readonly LoreCanvasEdge[],
): CanvasSnapshot {
  return {
    nodes: nodes.map((n) => ({ ...n, meta: { ...n.meta } })),
    edges: edges.map((e) => ({ ...e })),
  };
}

/** Map SQLite-persisted node kind + meta.nodeType to UI visual subtype. */
export function visualNodeKind(node: LoreCanvasNode): string {
  const nt = node.meta.nodeType;
  if (typeof nt === 'string' && nt.length > 0) return nt;
  if (node.kind === 'note') return 'sticky';
  if (node.kind === 'group') return 'frame';
  if (node.kind === 'image' && Array.isArray(node.meta.points)) return 'drawing';
  return node.kind;
}

/** Map UI visual/entity kind to SQLite lore_canvas_nodes.kind allowlist. */
export function toDbCanvasNodeKind(kind: string): string {
  if (kind === 'sticky') return 'note';
  if (kind === 'frame') return 'group';
  if (kind === 'drawing') return 'image';
  if (kind === 'world_place') return 'link';
  if (kind === 'lore_quest') return 'quest';
  if (
    kind === 'text' ||
    kind === 'note' ||
    kind === 'lore_article' ||
    kind === 'character' ||
    kind === 'npc' ||
    kind === 'quest' ||
    kind === 'event' ||
    kind === 'image' ||
    kind === 'link' ||
    kind === 'group'
  ) {
    return kind;
  }
  return 'text';
}
