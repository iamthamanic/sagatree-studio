/**
 * Shared Canvas2D object & prefab renderer for 2D Draufsicht and Split 2D+3D view.
 * Matches Three.js 3D coordinates, -angleRad yaw convention, stair +Z ascent, and prefab proportions.
 */
import {
  ATLAS_TOKEN_DEFAULT_COLORS,
  getAtlasPrefabById,
  resolveAtlasPrefabFootprint2d,
  resolveAtlasPrefabInstanceParams,
  wallPointAt,
  type AtlasFogOfWarState,
  type AtlasPrefabInstanceRef,
  type UnifiedCanvasDoor,
  type UnifiedCanvasStampType,
  type UnifiedCanvasToken,
  type UnifiedCanvasWall,
} from '../../../../domains/world/atlas';

export interface AtlasCanvas2dObjectLike {
  readonly type: UnifiedCanvasStampType;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly angle?: number;
  readonly prefab?: AtlasPrefabInstanceRef;
  readonly secret?: boolean;
}

export function drawAtlasCanvasObject2d(
  ctx: CanvasRenderingContext2D,
  obj: AtlasCanvas2dObjectLike,
): void {
  const prefabDef = obj.prefab ? getAtlasPrefabById(obj.prefab.prefabId) : null;
  const resolved = obj.prefab ? resolveAtlasPrefabInstanceParams(obj.prefab) : null;
  const footprint = obj.prefab ? resolveAtlasPrefabFootprint2d(obj.prefab, obj.size) : null;

  const u = Math.max(0.15, obj.size);
  const wScale = resolved?.widthScale ?? 1;
  const angleRad = ((obj.angle ?? 0) * Math.PI) / 180;
  const fillAccent = resolved?.variant?.previewAccentHex ?? prefabDef?.previewPrimaryHex;

  ctx.save();
  ctx.translate(obj.x, obj.y);
  // Three.js rotates +angle around +Y in X/Z plane (+X right, +Z down), which is CCW (-angleRad in Canvas2D).
  if (angleRad !== 0) ctx.rotate(-angleRad);

  if (footprint && prefabDef) {
    const hw = footprint.width * 0.5;
    const hd = footprint.depth * 0.5;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(1.5, 2 * u);

    if (footprint.shape === 'gate') {
      const tw = footprint.width * 0.24;
      ctx.fillStyle = fillAccent ?? '#94a3b8';
      ctx.fillRect(-footprint.width * 0.36 - tw * 0.5, -tw * 0.5, tw, tw);
      ctx.strokeRect(-footprint.width * 0.36 - tw * 0.5, -tw * 0.5, tw, tw);
      ctx.fillRect(footprint.width * 0.36 - tw * 0.5, -tw * 0.5, tw, tw);
      ctx.strokeRect(footprint.width * 0.36 - tw * 0.5, -tw * 0.5, tw, tw);
      ctx.fillRect(-footprint.width * 0.3, -tw * 0.35, footprint.width * 0.6, tw * 0.7);
    } else if (footprint.shape === 'circle') {
      if (prefabDef.previewKind === 'lamp') {
        const g = ctx.createRadialGradient(0, 0, 1, 0, 0, Math.max(16, hw * 2));
        g.addColorStop(0, '#f7d28a99');
        g.addColorStop(1, '#eb924100');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(16, hw * 2), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = fillAccent ?? (prefabDef.previewKind === 'tower' ? '#cbd5e1' : '#2d6a4f');
      ctx.beginPath();
      ctx.arc(0, 0, hw, 0, Math.PI * 2);
      ctx.fill();
      if (prefabDef.previewKind === 'tower' || prefabDef.previewKind === 'barrel') {
        ctx.stroke();
      }
    } else if (footprint.shape === 'triangle') {
      ctx.fillStyle = fillAccent ?? '#77827f';
      ctx.beginPath();
      ctx.moveTo(0, -hd);
      ctx.lineTo(hw, hd * 0.85);
      ctx.lineTo(-hw, hd * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (footprint.shape === 'stairs') {
      ctx.fillStyle = '#5c3c24';
      ctx.fillRect(-hw, -hd, footprint.width, footprint.depth);
      ctx.fillStyle = fillAccent ?? '#b48356';
      const stepCount = 6;
      const stepPitch = (footprint.depth * 0.86) / stepCount;
      for (let i = 0; i < stepCount; i += 1) {
        ctx.fillRect(
          -hw * 0.8,
          -hd * 0.86 + i * stepPitch,
          footprint.width * 0.8,
          stepPitch * 0.65,
        );
      }
      // 3D stairs ascend toward +Z (positive Y in Canvas2D top-down)
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = Math.max(1.5, 2.2 * u);
      ctx.beginPath();
      ctx.moveTo(0, -hd * 0.65);
      ctx.lineTo(0, hd * 0.65);
      ctx.lineTo(-hw * 0.45, hd * 0.3);
      ctx.moveTo(0, hd * 0.65);
      ctx.lineTo(hw * 0.45, hd * 0.3);
      ctx.stroke();
    } else if (footprint.shape === 'pillar') {
      ctx.fillStyle = fillAccent ?? '#94a3b8';
      ctx.fillRect(-hw, -hd, footprint.width, footprint.depth);
      ctx.strokeRect(-hw, -hd, footprint.width, footprint.depth);
    } else {
      ctx.fillStyle = fillAccent ?? (prefabDef.previewKind === 'house' ? '#e8b679' : '#ae774c');
      ctx.fillRect(-hw, -hd, footprint.width, footprint.depth);
      ctx.strokeRect(-hw, -hd, footprint.width, footprint.depth);
      if (prefabDef.previewKind === 'bed') {
        ctx.fillStyle = '#ddc7aa';
        ctx.fillRect(-hw * 0.8, -hd * 0.8, footprint.width * 0.8, footprint.depth * 0.32);
      }
    }

    if (obj.secret === true) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(1.8, 2.2 * u);
      ctx.strokeRect(-hw - 3, -hd - 3, footprint.width + 6, footprint.depth + 6);
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  // Legacy canonical non-prefab stamp fallback (exact size & silhouette, fixed -angleRad + +Z stairs)
  ctx.scale(u, u);
  ctx.fillStyle = '#3d6c47';
  ctx.strokeStyle = '#284633';
  ctx.lineWidth = 3;
  let outlineHalfW = 36;
  let outlineHalfH = 36;

  if (obj.type === 'baum' || obj.type === 'tanne') {
    ctx.beginPath();
    ctx.arc(0, 0, 40 * wScale, 0, Math.PI * 2);
    ctx.fill();
    outlineHalfW = 40 * wScale;
    outlineHalfH = 40 * wScale;
  } else if (obj.type === 'haus') {
    ctx.fillStyle = '#d7c6a5';
    ctx.fillRect(-40, -30, 80, 60);
    ctx.fillStyle = '#794c3c';
    ctx.beginPath();
    ctx.moveTo(-45, -30);
    ctx.lineTo(0, -50);
    ctx.lineTo(45, -30);
    ctx.closePath();
    ctx.fill();
    outlineHalfW = 45;
    outlineHalfH = 45;
  } else if (obj.type === 'turm') {
    ctx.fillStyle = '#9ea6a8';
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();
    outlineHalfW = 28;
    outlineHalfH = 28;
  } else if (obj.type === 'tisch') {
    ctx.fillStyle = '#6e422b';
    ctx.fillRect(-40, -24, 80, 48);
    ctx.fillStyle = '#ae774c';
    ctx.fillRect(-34, -18, 68, 36);
    outlineHalfW = 40;
    outlineHalfH = 24;
  } else if (obj.type === 'stuhl') {
    ctx.fillStyle = '#805336';
    ctx.fillRect(-22, -22, 44, 44);
    outlineHalfW = 22;
    outlineHalfH = 22;
  } else if (obj.type === 'fass') {
    ctx.fillStyle = '#a97b49';
    ctx.beginPath();
    ctx.ellipse(0, 0, 28, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    outlineHalfW = 28;
    outlineHalfH = 34;
  } else if (obj.type === 'bett') {
    ctx.fillStyle = '#5b3427';
    ctx.fillRect(-40, -30, 80, 60);
    ctx.fillStyle = '#ddc7aa';
    ctx.fillRect(-32, -24, 64, 18);
    outlineHalfW = 40;
    outlineHalfH = 30;
  } else if (obj.type === 'lampe') {
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 50);
    g.addColorStop(0, '#f7d28a99');
    g.addColorStop(1, '#eb924100');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 50, 0, Math.PI * 2);
    ctx.fill();
    outlineHalfW = 25;
    outlineHalfH = 25;
  } else if (obj.type === 'teppich') {
    ctx.fillStyle = '#854b42';
    ctx.fillRect(-40, -24, 80, 48);
    outlineHalfW = 40;
    outlineHalfH = 24;
  } else if (obj.type === 'treppe') {
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(-24, -36, 48, 72);
    ctx.fillStyle = '#b48356';
    for (let i = 0; i < 6; i += 1) {
      ctx.fillRect(-19, -31 + i * 11, 38, 7);
    }
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(0, 24);
    ctx.lineTo(-8, 14);
    ctx.moveTo(0, 24);
    ctx.lineTo(8, 14);
    ctx.stroke();
    outlineHalfW = 24;
    outlineHalfH = 36;
  } else if (obj.type === 'kiste') {
    ctx.fillStyle = '#7c4d2b';
    ctx.fillRect(-26, -17, 52, 34);
    ctx.strokeStyle = '#d9a441';
    ctx.lineWidth = 2;
    ctx.strokeRect(-26, -17, 52, 34);
    outlineHalfW = 26;
    outlineHalfH = 17;
  } else {
    ctx.fillStyle = '#77827f';
    ctx.beginPath();
    ctx.moveTo(-30, -10);
    ctx.lineTo(0, -35);
    ctx.lineTo(30, -10);
    ctx.lineTo(20, 30);
    ctx.lineTo(-25, 25);
    ctx.closePath();
    ctx.fill();
  }

  if (obj.secret === true) {
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.strokeRect(
      -outlineHalfW - 4,
      -outlineHalfH - 4,
      (outlineHalfW + 4) * 2,
      (outlineHalfH + 4) * 2,
    );
  }
  ctx.restore();
}

export function drawAtlasCanvasDoor2d(
  ctx: CanvasRenderingContext2D,
  wall: UnifiedCanvasWall,
  door: UnifiedCanvasDoor,
  selected: boolean,
): void {
  const [dx, dy] = wallPointAt(wall, door.t);
  const wdx = wall.x2 - wall.x1;
  const wdy = wall.y2 - wall.y1;
  const wLen = Math.hypot(wdx, wdy) || 1;
  const angle = Math.atan2(wdy, wdx);
  const span = Math.max(door.width, Math.max(wall.width * 1.4, 8));
  const thick = Math.max(wall.width * 1.25, 4);
  const state = door.doorState ?? 'closed';

  ctx.save();
  ctx.translate(dx, dy);
  ctx.rotate(angle);
  if (door.openingKind === 'window') {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-span * 0.5, -thick * 0.35, span, thick * 0.7);
  } else if (state === 'open') {
    // Draw threshold dashed line + swung open door leaf at ~82 degrees
    ctx.strokeStyle = selected ? '#06b6d4' : '#cbd5e1';
    ctx.lineWidth = Math.max(1.5, thick * 0.25);
    ctx.beginPath();
    ctx.moveTo(-span * 0.5, 0);
    ctx.arc(-span * 0.5, 0, span, 0, -(82 * Math.PI) / 180, true);
    ctx.stroke();

    ctx.save();
    ctx.translate(-span * 0.5, 0);
    ctx.rotate(-(82 * Math.PI) / 180);
    ctx.fillStyle = selected ? '#06b6d4' : '#eab308';
    ctx.fillRect(0, -thick * 0.35, span, thick * 0.7);
    ctx.restore();
  } else {
    ctx.fillStyle = selected ? '#06b6d4' : state === 'locked' ? '#92400e' : '#d97706';
    ctx.fillRect(-span * 0.5, -thick * 0.5, span, thick);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(1, thick * 0.2);
    ctx.strokeRect(-span * 0.5, -thick * 0.5, span, thick);
    if (state === 'locked') {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2.5, thick * 0.38), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (door.secret === true) {
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = Math.max(1.5, wLen > 0 ? 2 : 2);
    ctx.strokeRect(-span * 0.62, -thick * 0.75, span * 1.24, thick * 1.5);
  }
  ctx.restore();
}

export function drawAtlasCanvasToken2d(
  ctx: CanvasRenderingContext2D,
  token: UnifiedCanvasToken,
  selected: boolean,
): void {
  const r = Math.max(6, token.radius);
  const fill = token.colorHex ?? ATLAS_TOKEN_DEFAULT_COLORS[token.kind];
  const angleRad = ((token.angle ?? 0) * Math.PI) / 180;
  const initials = token.label.trim().slice(0, 2).toUpperCase() || 'T';

  ctx.save();
  ctx.translate(token.x, token.y);
  if (angleRad !== 0) ctx.rotate(-angleRad);

  if (selected) {
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (token.secret === true) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Directional facing chevron (+Z in 3D = +Y in Canvas2D top-down)
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(0, r + 6);
  ctx.lineTo(-r * 0.28, r * 0.72);
  ctx.lineTo(r * 0.28, r * 0.72);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  if (angleRad !== 0) ctx.rotate(angleRad);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${Math.max(8, Math.round(r * 0.85))}px "Darker Grotesque", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, 0, 1);
  ctx.restore();
}

const FOG_MASK_SIZE = 768;
let fogMaskCanvas: HTMLCanvasElement | null = null;

function getFogMaskCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!fogMaskCanvas) {
    const c = document.createElement('canvas');
    c.width = FOG_MASK_SIZE;
    c.height = FOG_MASK_SIZE;
    fogMaskCanvas = c;
  }
  return fogMaskCanvas;
}

export function drawAtlasCanvasFog2d(
  ctx: CanvasRenderingContext2D,
  fogOfWar: AtlasFogOfWarState | undefined,
  bounds: { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number },
  activeFloorLevel: number | null,
  isPlayerView: boolean,
): void {
  if (!fogOfWar || !fogOfWar.enabled || !fogOfWar.defaultHidden) return;
  const activeFl = activeFloorLevel === null ? 0 : Math.round(activeFloorLevel);
  const w = Math.max(1, bounds.maxX - bounds.minX);
  const h = Math.max(1, bounds.maxY - bounds.minY);
  const fogFill = isPlayerView ? 'rgba(6, 10, 18, 0.94)' : 'rgba(15, 23, 42, 0.42)';

  const mask = getFogMaskCanvas();
  const mctx = mask?.getContext('2d') ?? null;
  if (!mask || !mctx) {
    ctx.save();
    ctx.fillStyle = fogFill;
    ctx.fillRect(bounds.minX, bounds.minY, w, h);
    ctx.restore();
    return;
  }

  mctx.globalCompositeOperation = 'source-over';
  mctx.clearRect(0, 0, FOG_MASK_SIZE, FOG_MASK_SIZE);
  mctx.fillStyle = fogFill;
  mctx.fillRect(0, 0, FOG_MASK_SIZE, FOG_MASK_SIZE);

  // Union cutout via destination-out so overlapping reveal zones never re-darken each other.
  mctx.globalCompositeOperation = 'destination-out';
  mctx.fillStyle = 'rgba(0, 0, 0, 1)';
  for (const z of fogOfWar.revealedZones) {
    if ((z.floorLevel ?? 0) !== activeFl) continue;
    if (z.shape === 'circle' && z.radius && z.radius > 0) {
      const px = ((z.x - bounds.minX) / w) * FOG_MASK_SIZE;
      const py = ((z.y - bounds.minY) / h) * FOG_MASK_SIZE;
      const rx = (z.radius / w) * FOG_MASK_SIZE;
      const ry = (z.radius / h) * FOG_MASK_SIZE;
      mctx.save();
      mctx.translate(px, py);
      mctx.scale(rx, ry);
      mctx.beginPath();
      mctx.arc(0, 0, 1, 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();
    } else if (z.shape === 'rect' && z.w && z.h) {
      const px = ((z.x - bounds.minX) / w) * FOG_MASK_SIZE;
      const py = ((z.y - bounds.minY) / h) * FOG_MASK_SIZE;
      const pw = (z.w / w) * FOG_MASK_SIZE;
      const ph = (z.h / h) * FOG_MASK_SIZE;
      mctx.fillRect(px, py, pw, ph);
    } else if (z.shape === 'polygon' && z.points && z.points.length >= 3) {
      mctx.beginPath();
      z.points.forEach((pt, idx) => {
        const px = ((pt[0] - bounds.minX) / w) * FOG_MASK_SIZE;
        const py = ((pt[1] - bounds.minY) / h) * FOG_MASK_SIZE;
        if (idx === 0) mctx.moveTo(px, py);
        else mctx.lineTo(px, py);
      });
      mctx.closePath();
      mctx.fill();
    }
  }
  mctx.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.drawImage(mask, bounds.minX, bounds.minY, w, h);
  ctx.restore();
}
