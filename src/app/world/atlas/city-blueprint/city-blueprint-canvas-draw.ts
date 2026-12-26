/**
 * city-blueprint-canvas-draw — Pure Canvas2D drawing routines for CityBlueprintV1
 * (grid, parks, trees, cliffs, lakes/islands, canals, plazas, streets, bridges,
 * walls/towers/gates, lots, districts, landmarks, screen-space labels/pins, scale bar).
 * Location: src/app/world/atlas/city-blueprint/city-blueprint-canvas-draw.ts
 */
import type {
  CityBlueprintPark,
  CityBlueprintPoint2D,
  CityBlueprintV1,
} from '../../../../domains/world/city-blueprint';
import {
  CITY_BLUEPRINT_PALETTES,
  CITY_BLUEPRINT_ZONE_DARK_COLORS,
  type CityBlueprintLayerFlags,
  type CityBlueprintMapTheme,
} from './city-blueprint-palette';

export type ParkTree = { readonly x: number; readonly y: number; readonly r: number; readonly t: number };

function pointInPoly(x: number, y: number, poly: readonly CityBlueprintPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function buildParkTrees(bp: CityBlueprintV1, pk: CityBlueprintPark): ParkTree[] {
  let seed = (pk.name || 'p').length * 131 + (bp.number ?? 7) * 31 || 11;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of pk.points) {
    if (pt[0] < minX) minX = pt[0];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[1] > maxY) maxY = pt[1];
  }
  const s = (bp.bounds.width || 1000) / 1000;
  const count = Math.min(180, Math.max(8, Math.round(((maxX - minX) * (maxY - minY)) / (1800 * s * s))));
  const trees: ParkTree[] = [];
  for (let i = 0; i < count * 2 && trees.length < count; i += 1) {
    const tx = minX + rand() * (maxX - minX);
    const ty = minY + rand() * (maxY - minY);
    if (pointInPoly(tx, ty, pk.points)) {
      trees.push({ x: tx, y: ty, r: (3.8 + rand() * 5.8) * s, t: rand() });
    }
  }
  return trees;
}

function tracePoly(ctx: CanvasRenderingContext2D, pts: readonly CityBlueprintPoint2D[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
}

function traceLine(ctx: CanvasRenderingContext2D, pts: readonly CityBlueprintPoint2D[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i]![0], pts[i]![1]);
}

function shortLabel(name: string): string {
  return name.length > 26 ? `${name.slice(0, 24)}…` : name;
}

export function drawCityBlueprintFrame(params: {
  readonly ctx: CanvasRenderingContext2D;
  readonly bp: CityBlueprintV1;
  readonly theme: CityBlueprintMapTheme;
  readonly layers: CityBlueprintLayerFlags;
  readonly selectedId: string | null;
  readonly dpr: number;
  readonly w: number;
  readonly h: number;
  readonly pxPerUnit: number;
  readonly ox: number;
  readonly oy: number;
  readonly parkTreesCache: Map<string, ParkTree[]>;
}): void {
  const { ctx, bp, theme, layers, selectedId, dpr, w, h, pxPerUnit, ox, oy, parkTreesCache } = params;
  const S = bp.bounds.width || 1000;
  const sf = S / 1000;
  const p = CITY_BLUEPRINT_PALETTES[theme];
  const cp = bp.palette;
  const zp = bp.zonePalettes ?? {};

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = p.outerBg;
  ctx.fillRect(0, 0, w, h);
  ctx.translate(ox, oy);
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, S, S);
  ctx.clip();
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = p.frame;
  ctx.globalAlpha = theme === 'parchment' ? 0.1 : 0.16;
  ctx.lineWidth = Math.max(0.5, 0.9 / pxPerUnit);
  const gStep = S >= 1800 ? 200 : 100;
  ctx.beginPath();
  for (let i = gStep; i < S; i += gStep) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, S);
    ctx.moveTo(0, i);
    ctx.lineTo(S, i);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (layers.parks) {
    for (const pk of bp.parks) {
      tracePoly(ctx, pk.points);
      ctx.fillStyle =
        theme === 'parchment'
          ? pk.kind === 'autumn-forest'
            ? '#BFA670'
            : pk.kind === 'palm-belt'
              ? '#B4C28E'
              : cp.park || p.parkFill
          : '#12221C';
      ctx.globalAlpha = theme === 'parchment' ? 0.78 : 0.96;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = p.parkStroke;
      ctx.lineWidth = 1.2 * sf;
      ctx.stroke();

      const key = `${bp.slug}:${pk.id || pk.name || ''}`;
      let trees = parkTreesCache.get(key);
      if (!trees) {
        trees = buildParkTrees(bp, pk);
        parkTreesCache.set(key, trees);
      }
      for (const tr of trees) {
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
        if (theme === 'parchment') {
          ctx.fillStyle =
            pk.kind === 'autumn-forest'
              ? tr.t < 0.34 ? '#B95D3A' : tr.t < 0.66 ? '#D18D3C' : '#4E6E47'
              : tr.t < 0.5 ? '#7C9A5E' : '#9BB072';
          ctx.globalAlpha = 0.64;
        } else {
          ctx.fillStyle = tr.t < 0.5 ? '#203E31' : '#3E3422';
          ctx.globalAlpha = 0.85;
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  if (layers.walls) {
    for (const cl of bp.cliffs) {
      tracePoly(ctx, cl.points);
      ctx.fillStyle = p.cliff;
      ctx.fill();
      ctx.strokeStyle = p.cliffStroke;
      ctx.lineWidth = 2.4 * sf;
      ctx.stroke();
    }
  }

  if (layers.water) {
    for (const lk of bp.water.lakes) {
      tracePoly(ctx, lk.points);
      ctx.fillStyle = p.water;
      ctx.fill();
      ctx.strokeStyle = p.waterEdge;
      ctx.lineWidth = 2.4 * sf;
      ctx.stroke();
      for (const isl of lk.islands ?? []) {
        tracePoly(ctx, isl.points);
        ctx.fillStyle = p.island;
        ctx.fill();
        ctx.strokeStyle = p.waterEdge;
        ctx.lineWidth = 1.8 * sf;
        ctx.stroke();
      }
    }
    for (const c of bp.water.canals) {
      traceLine(ctx, c.points);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = p.waterEdge;
      ctx.lineWidth = c.width + 2.4 * sf;
      ctx.stroke();
      ctx.strokeStyle = c.name.toLowerCase().includes('mole') ? p.cliff : p.water;
      ctx.lineWidth = c.width;
      ctx.stroke();
    }
  }

  for (const pl of bp.plazas) {
    ctx.save();
    ctx.translate(pl.cx, pl.cy);
    ctx.rotate((pl.rot * Math.PI) / 180);
    ctx.beginPath();
    ctx.ellipse(0, 0, pl.rx, pl.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = p.plaza;
    ctx.fill();
    ctx.strokeStyle = p.plazaStroke;
    ctx.lineWidth = 1.2 * sf;
    ctx.stroke();
    ctx.restore();
  }

  if (layers.streets) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const st of bp.streets) {
      traceLine(ctx, st.points);
      ctx.strokeStyle = p.streetCasing;
      ctx.lineWidth = st.width + 1.6 * sf;
      ctx.stroke();
    }
    for (const st of bp.streets) {
      traceLine(ctx, st.points);
      ctx.strokeStyle = st.kind === 'boulevard' ? p.streetBlvd : st.kind === 'avenue' ? p.streetMajor : p.streetMinor;
      ctx.lineWidth = st.width;
      ctx.stroke();
    }
  }

  for (const br of bp.bridges) {
    ctx.save();
    ctx.translate(br.x, br.y);
    ctx.rotate((br.rot * Math.PI) / 180);
    ctx.fillStyle = p.bridge;
    ctx.strokeStyle = p.bridgeStroke;
    ctx.lineWidth = 1.4 * sf;
    ctx.fillRect(-br.len * 0.5, -br.width * 0.5, br.len, br.width);
    ctx.strokeRect(-br.len * 0.5, -br.width * 0.5, br.len, br.width);
    ctx.restore();
  }

  if (layers.walls) {
    for (const wa of bp.walls) {
      traceLine(ctx, wa.points);
      ctx.strokeStyle = p.wall;
      ctx.lineWidth = 5 * sf;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      for (const [tx, ty] of wa.towers ?? []) {
        ctx.beginPath();
        ctx.arc(tx, ty, 5 * sf, 0, Math.PI * 2);
        ctx.fillStyle = p.wall;
        ctx.fill();
        ctx.strokeStyle = p.bg;
        ctx.lineWidth = 1.1 * sf;
        ctx.stroke();
      }
      for (const gt of wa.gates ?? []) {
        const gs = 5.2 * sf;
        ctx.fillStyle = cp.lm || '#8C3B30';
        ctx.fillRect(gt.x - gs, gt.y - gs, gs * 2, gs * 2);
      }
    }
  }

  if (layers.lots) {
    const showRidges = pxPerUnit > 0.28;
    const lw = Math.max(0.45, 0.72 * sf);
    for (const lot of bp.lots) {
      const fill = lot.manual
        ? p.pinManual
        : theme === 'parchment'
          ? lot.role === 'civic'
            ? cp.civic
            : lot.role === 'market'
              ? cp.market
              : (lot.styleZone && zp[lot.styleZone]) || cp.res
          : (lot.styleZone && CITY_BLUEPRINT_ZONE_DARK_COLORS[lot.styleZone]) ||
            (lot.role === 'civic' ? '#273A4F' : lot.role === 'market' ? '#352F23' : '#1E2E42');
      const sel = selectedId === lot.id;
      ctx.save();
      ctx.translate(lot.x, lot.y);
      ctx.rotate((lot.rot * Math.PI) / 180);
      ctx.fillStyle = fill;
      ctx.fillRect(-lot.w * 0.5, -lot.d * 0.5, lot.w, lot.d);
      ctx.strokeStyle = sel ? '#DBA038' : p.lotStroke;
      ctx.lineWidth = sel ? 2.4 / pxPerUnit : lw;
      ctx.strokeRect(-lot.w * 0.5, -lot.d * 0.5, lot.w, lot.d);
      if (showRidges) {
        ctx.strokeStyle = p.lotRidge;
        ctx.lineWidth = 0.65 * sf;
        ctx.globalAlpha = 0.62;
        ctx.beginPath();
        ctx.moveTo(-lot.w * 0.5 + 1.5, 0);
        ctx.lineTo(lot.w * 0.5 - 1.5, 0);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
  }

  if (layers.districts) {
    ctx.font = `800 ${Math.round(16 * sf)}px "Darker Grotesque", sans-serif`;
    ctx.fillStyle = p.districtText;
    ctx.globalAlpha = theme === 'parchment' ? 0.42 : 0.58;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const d of bp.districts) ctx.fillText(d.name.toUpperCase(), d.x, d.y);
    ctx.globalAlpha = 1;
  }

  for (const lm of bp.landmarks) {
    const sel = selectedId === lm.id;
    ctx.save();
    ctx.translate(lm.x, lm.y);
    ctx.rotate((lm.rot * Math.PI) / 180);
    ctx.fillStyle = lm.gmOnly ? p.pinSecret : lm.manual ? p.pinManual : theme === 'parchment' ? cp.lm : '#097D92';
    ctx.strokeStyle = sel ? '#DBA038' : p.landmarkStroke;
    ctx.lineWidth = (sel ? 3.2 : 1.7) * sf;
    ctx.fillRect(-lm.w * 0.5, -lm.d * 0.5, lm.w, lm.d);
    ctx.strokeRect(-lm.w * 0.5, -lm.d * 0.5, lm.w, lm.d);
    if (lm.shape === 'dome' || lm.shape === 'spire') {
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(lm.w, lm.d) * 0.34, 0, Math.PI * 2);
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 1.5 * sf;
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const placed: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  for (const lm of bp.landmarks) {
    const sx = ox + lm.x * pxPerUnit;
    const sy = oy + lm.y * pxPerUnit;
    if (sx < -60 || sx > w + 60 || sy < -60 || sy > h + 60) continue;
    const sel = selectedId === lm.id;
    if (layers.labels) {
      const txt = shortLabel(lm.name);
      ctx.font = '700 11px "Darker Grotesque", sans-serif';
      const pw = ctx.measureText(txt).width + 11;
      const ph = 16;
      const lx = Math.max(pw * 0.5 + 6, Math.min(w - pw * 0.5 - 6, sx));
      let ly = sy - 18;
      for (const cy of [sy - 18, sy + 18, sy - 34, sy + 34]) {
        if (cy < 14 || cy > h - 14) continue;
        const box = { x0: lx - pw * 0.5 - 2, x1: lx + pw * 0.5 + 2, y0: cy - 8, y1: cy + 8 };
        if (!placed.some((b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1))) {
          ly = cy;
          placed.push(box);
          break;
        }
      }
      ctx.fillStyle = p.labelBg;
      ctx.strokeStyle = sel ? '#DBA038' : lm.gmOnly ? p.pinSecret : p.labelBorder;
      ctx.lineWidth = sel ? 1.8 : 0.9;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(lx - pw * 0.5, ly - ph * 0.5, pw, ph, 4);
      else ctx.rect(lx - pw * 0.5, ly - ph * 0.5, pw, ph);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = p.labelText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, lx, ly + 0.5);
    }
    ctx.beginPath();
    ctx.arc(sx, sy, sel ? 11.5 : 9, 0, Math.PI * 2);
    ctx.fillStyle = lm.gmOnly ? p.pinSecret : lm.manual ? p.pinManual : p.pinBg;
    ctx.fill();
    ctx.strokeStyle = sel ? '#DBA038' : '#FFFFFF';
    ctx.lineWidth = sel ? 2.4 : 1.4;
    ctx.stroke();
    ctx.fillStyle = lm.manual && !lm.gmOnly ? '#06090F' : '#FFFFFF';
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(lm.pin), sx, sy + 0.5);
  }

  ctx.strokeStyle = p.frame;
  ctx.lineWidth = 1.6;
  const fx = Math.max(2, ox);
  const fy = Math.max(2, oy);
  ctx.strokeRect(fx, fy, Math.max(0, Math.min(w - 2, ox + S * pxPerUnit) - fx), Math.max(0, Math.min(h - 2, oy + S * pxPerUnit) - fy));

  const mPerUnit = S >= 1800 ? 2.0 : S >= 1100 ? 1.4 : 1.1;
  const pxPerMeter = pxPerUnit / mPerUnit;
  const candidates = [5, 10, 25, 50, 100, 200, 250, 500, 1000, 2000];
  let barM = candidates[0]!;
  for (const c of candidates) {
    if (c * pxPerMeter <= 130) barM = c;
  }
  const rawBarPx = barM * pxPerMeter;
  const barPx = Math.max(44, Math.min(130, rawBarPx));
  const labelM = rawBarPx >= 44 && rawBarPx <= 130 ? barM : Math.max(1, Math.round(barPx / Math.max(1e-6, pxPerMeter)));
  ctx.fillStyle = p.labelBg;
  ctx.fillRect(9, h - 34, barPx + 14, 22);
  ctx.fillStyle = p.compass;
  ctx.fillRect(14, h - 22, barPx * 0.5, 4);
  ctx.strokeStyle = p.compass;
  ctx.lineWidth = 1;
  ctx.strokeRect(14, h - 22, barPx, 4);
  ctx.font = '600 9.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`0 — ${labelM} m`, 14, h - 27);
  ctx.restore();
}
