/**
 * AtlasSplit2dCanvas — Synchronized 2D cartography pane for Split 2D + 3D workstation mode.
 * Location: src/app/world/atlas/unified/AtlasSplit2dCanvas.tsx
 *
 * Renders the exact canonical `UnifiedCanvasDoc` in crisp cartographic 2D alongside
 * the live Three.js 3D viewport (no Three.js imports; pure Canvas2D).
 */
import { useEffect, useRef, useState } from 'react';
import { MapPin } from '@phosphor-icons/react';
import {
  DEFAULT_ATLAS_BOUNDS,
  type AtlasMapPin,
  type AtlasMapScale,
  type UnifiedCanvasDoc,
  type WorldAtlasBounds,
} from '../../../../domains/world/atlas';
import {
  drawAtlasCanvasDoor2d,
  drawAtlasCanvasFog2d,
  drawAtlasCanvasObject2d,
  drawAtlasCanvasToken2d,
} from './atlas-2d-object-draw';

const MATERIAL_FILL: Readonly<Record<string, string>> = {
  wasser: '#1d586c',
  gras: '#5b8a57',
  erde: '#9e835c',
  sand: '#d8c598',
  stein: '#7e8682',
  pflaster: '#a59e8d',
  holz: '#8f6440',
  moos: '#4e7b59',
  schnee: '#e4edf2',
};

const MATERIAL_STROKE: Readonly<Record<string, string>> = {
  wasser: '#3d8fa1',
  gras: '#3c6139',
  erde: '#735d3e',
  sand: '#b59f6e',
  stein: '#575f5c',
  pflaster: '#6e685a',
  holz: '#5c3d22',
};

export type AtlasSplit2dCanvasProps = {
  readonly doc: UnifiedCanvasDoc;
  readonly mapScale: AtlasMapScale;
  readonly mapBounds?: WorldAtlasBounds;
  readonly mapPins: readonly AtlasMapPin[];
  readonly activePlaceId: string | null;
  readonly activeFloorLevel?: number | null;
  readonly isPlayerView?: boolean;
  readonly onSelectPin?: (pin: AtlasMapPin) => void;
};

export function AtlasSplit2dCanvas({
  doc,
  mapScale,
  mapBounds,
  mapPins,
  activePlaceId,
  activeFloorLevel = null,
  isPlayerView = false,
  onSelectPin,
}: AtlasSplit2dCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 480, height: 480 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(120, Math.floor(entry.contentRect.width));
      const h = Math.max(120, Math.floor(entry.contentRect.height));
      setSize({ width: w, height: h });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute uniform fit transform from persisted map bounds to canvas pixels.
  const bounds = mapBounds ?? DEFAULT_ATLAS_BOUNDS;
  const spanX = Math.max(1e-3, bounds.maxX - bounds.minX);
  const spanY = Math.max(1e-3, bounds.maxY - bounds.minY);
  const pad = 20;
  const scale = Math.min((size.width - pad * 2) / spanX, (size.height - pad * 2) / spanY);
  const offX = (size.width - spanX * scale) / 2 - bounds.minX * scale;
  const offY = (size.height - spanY * scale) / 2 - bounds.minY * scale;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.floor(size.width * dpr));
    canvas.height = Math.max(1, Math.floor(size.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background sea / interior slate
    const bg = ctx.createRadialGradient(
      size.width * 0.5,
      size.height * 0.5,
      size.width * 0.08,
      size.width * 0.5,
      size.height * 0.5,
      size.width * 0.72,
    );
    if (mapScale === 'interior') {
      bg.addColorStop(0, '#1e293b');
      bg.addColorStop(1, '#0f172a');
    } else {
      bg.addColorStop(0, '#225f73');
      bg.addColorStop(1, '#123847');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size.width, size.height);

    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    // Subtle cartographic grid lines across persisted bounds
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1 / Math.max(0.05, scale);
    const gridStep = Math.max(100, Math.pow(10, Math.floor(Math.log10(Math.max(spanX, spanY) / 10))));
    const startX = Math.floor(bounds.minX / gridStep) * gridStep;
    const startY = Math.floor(bounds.minY / gridStep) * gridStep;
    for (let gx = startX; gx <= bounds.maxX; gx += gridStep) {
      ctx.beginPath();
      ctx.moveTo(gx, bounds.minY);
      ctx.lineTo(gx, bounds.maxY);
      ctx.stroke();
    }
    for (let gy = startY; gy <= bounds.maxY; gy += gridStep) {
      ctx.beginPath();
      ctx.moveTo(bounds.minX, gy);
      ctx.lineTo(bounds.maxX, gy);
      ctx.stroke();
    }

    // 1) Rooms / Landmasses / Lakes
    for (const room of doc.rooms) {
      if (room.id === 'w.ocean' || room.id === 'g.ocean') {
        if (mapScale === 'settlement') {
          ctx.fillStyle = '#4e764d';
          ctx.fillRect(room.x, room.y, room.w, room.h);
        }
        continue;
      }
      ctx.beginPath();
      if (room.points && room.points.length >= 3) {
        room.points.forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
      } else {
        ctx.rect(room.x, room.y, room.w, room.h);
      }
      ctx.fillStyle = MATERIAL_FILL[room.material] ?? '#5b8a57';
      ctx.fill();
      ctx.strokeStyle = MATERIAL_STROKE[room.material] ?? 'rgba(15,23,42,0.45)';
      ctx.lineWidth = Math.max(1.5, 2 / Math.max(0.1, scale));
      ctx.stroke();
    }

    // 2) Smooth heightfield contours (when present)
    if (doc.heightfield && doc.layers.terrain !== false) {
      const hf = doc.heightfield;
      for (let r = 0; r + 1 < hf.rows; r += 1) {
        for (let c = 0; c + 1 < hf.cols; c += 1) {
          const h = hf.heights[r * hf.cols + c] ?? 0;
          if (h <= 1) continue;
          const x = hf.originX + c * hf.cellSize;
          const y = hf.originZ + r * hf.cellSize;
          ctx.fillStyle =
            h > 20
              ? 'rgba(226, 232, 240, 0.36)'
              : h > 10
                ? 'rgba(148, 163, 184, 0.24)'
                : 'rgba(134, 239, 172, 0.16)';
          ctx.fillRect(x, y, hf.cellSize + 0.5, hf.cellSize + 0.5);
        }
      }
    }

    // 3) Rivers, mountain ridges, and roads
    if (doc.layers.roads !== false) {
      for (const stroke of doc.strokes) {
        if (stroke.points.length < 2) continue;
        ctx.beginPath();
        stroke.points.forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(3, stroke.width);
        ctx.strokeStyle = MATERIAL_FILL[stroke.material] ?? '#a59e8d';
        ctx.stroke();
      }
    }

    // 4) Walls & Interactive Doors
    for (const wall of doc.walls) {
      ctx.beginPath();
      ctx.moveTo(wall.x1, wall.y1);
      ctx.lineTo(wall.x2, wall.y2);
      ctx.lineCap = 'square';
      ctx.lineWidth = Math.max(4, wall.width);
      ctx.strokeStyle = '#cbd5e1';
      ctx.stroke();
    }
    for (const door of doc.doors ?? []) {
      const wall = doc.walls.find((w) => w.id === door.wallId);
      if (!wall) continue;
      drawAtlasCanvasDoor2d(ctx, wall, door, false);
    }

    // 5) Canonical Objects, Prefab Instances & Play Tokens (rotation + footprint + secret parity with 3D)
    if (doc.layers.objects !== false) {
      for (const obj of doc.objects) {
        drawAtlasCanvasObject2d(ctx, obj);
      }
      for (const token of doc.tokens ?? []) {
        drawAtlasCanvasToken2d(ctx, token, false);
      }
    }

    // 6) Authoritative Fog-of-War veil
    drawAtlasCanvasFog2d(ctx, doc.fogOfWar, bounds, activeFloorLevel, isPlayerView);

    ctx.restore();
  }, [activeFloorLevel, bounds, doc, isPlayerView, mapScale, offX, offY, scale, size.height, size.width, spanX, spanY]);

  return (
    <div
      ref={wrapRef}
      className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-r border-border bg-[#0f172a]"
      data-atlas-split-2d
    >
      <div className="z-[2] flex items-center justify-between border-b border-border bg-card/95 px-3 py-1.5 text-xs">
        <span className="font-semibold text-foreground">2D-Kartografie (Live-Sync)</span>
        <span className="font-mono text-[10px] text-muted-foreground">
          {doc.rooms.length} Flächen · {doc.objects.length} Objekte · {doc.tokens?.length ?? 0} Tokens
        </span>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          aria-label="Synchronisierte 2D-Kartenansicht"
        />
        {(() => {
          type Rect = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
          const placed: Rect[] = [];
          const overlaps = (a: Rect, b: Rect, pad = 2) =>
            !(a.right + pad < b.left || a.left - pad > b.right || a.bottom + pad < b.top || a.top - pad > b.bottom);
          const sorted = [...mapPins].sort((a, b) => {
            const aActive = a.id === activePlaceId ? 0 : 1;
            const bActive = b.id === activePlaceId ? 0 : 1;
            return aActive - bActive;
          });
          const nudges: readonly (readonly [number, number])[] = [
            [0, 0],
            [0, -28],
            [0, 26],
            [36, -12],
            [-36, -12],
          ];
          return sorted.map((pin) => {
            const left = offX + pin.x * scale;
            const top = offY + pin.y * scale;
            const active = activePlaceId === pin.id;
            const estW = Math.min(140, 28 + pin.label.length * 6.5);
            const estH = 26;
            let chosen: readonly [number, number] | null = null;
            for (const [dx, dy] of nudges) {
              const cx = left + dx;
              const cy = top + dy;
              const rect: Rect = {
                left: cx - estW / 2,
                right: cx + estW / 2,
                top: cy - estH,
                bottom: cy,
              };
              if (active || !placed.some((p) => overlaps(rect, p))) {
                placed.push(rect);
                chosen = [dx, dy];
                break;
              }
            }
            if (!chosen) {
              const dotRect: Rect = { left: left - 7, right: left + 7, top: top - 7, bottom: top + 7 };
              placed.push(dotRect);
              return (
                <button
                  key={pin.id}
                  type="button"
                  style={{ left, top }}
                  title={pin.label}
                  aria-label={pin.label}
                  className="absolute z-[2] flex size-3.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-background bg-primary shadow transition-transform hover:scale-125 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  onClick={() => onSelectPin?.(pin)}
                />
              );
            }
            const [dx, dy] = chosen;
            return (
              <button
                key={pin.id}
                type="button"
                style={{ left: left + dx, top: top + dy }}
                className={`absolute z-[3] flex min-h-7 max-w-[8.75rem] -translate-x-1/2 -translate-y-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold shadow backdrop-blur transition-colors ${
                  active
                    ? 'z-[4] border-primary bg-primary text-primary-foreground'
                    : 'border-primary/60 bg-card/90 text-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                }`}
                onClick={() => onSelectPin?.(pin)}
              >
                <MapPin className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{pin.label}</span>
              </button>
            );
          });
        })()}
      </div>
    </div>
  );
}
