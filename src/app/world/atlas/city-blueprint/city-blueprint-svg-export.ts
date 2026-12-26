/**
 * city-blueprint-svg-export — Pure SVG handout generator with Zero-Spoiler redaction
 * and ODbL-1.0 OpenStreetMap attribution.
 * Location: src/app/world/atlas/city-blueprint/city-blueprint-svg-export.ts
 */

import {
  projectCityBlueprintForViewer,
  type CityBlueprintLot,
  type CityBlueprintPoint2D,
  type CityBlueprintV1,
} from '../../../../domains/world/city-blueprint';
import {
  CITY_BLUEPRINT_PALETTES,
  CITY_BLUEPRINT_ZONE_DARK_COLORS,
  DEFAULT_CITY_BLUEPRINT_LAYERS,
  type CityBlueprintLayerFlags,
  type CityBlueprintMapTheme,
} from './city-blueprint-palette';

export type CityBlueprintSvgExportOptions = {
  readonly theme: CityBlueprintMapTheme;
  readonly isPlayerView: boolean;
  readonly layers?: Partial<CityBlueprintLayerFlags>;
};

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ptsAttr(points: readonly CityBlueprintPoint2D[]): string {
  return points.map((pt) => `${pt[0]},${pt[1]}`).join(' ');
}

function resolveLotFill(
  lot: CityBlueprintLot,
  bp: CityBlueprintV1,
  theme: CityBlueprintMapTheme,
  pinManual: string,
): string {
  if (lot.manual) return pinManual;
  const zp = bp.zonePalettes ?? {};
  const cp = bp.palette;
  if (theme === 'parchment') {
    if (lot.role === 'civic') return cp.civic || '#B8A98E';
    if (lot.role === 'market') return cp.market || '#CA8A47';
    if (lot.styleZone && zp[lot.styleZone]) return zp[lot.styleZone]!;
    return cp.res || '#C4956A';
  }
  if (lot.styleZone && CITY_BLUEPRINT_ZONE_DARK_COLORS[lot.styleZone]) {
    return CITY_BLUEPRINT_ZONE_DARK_COLORS[lot.styleZone]!;
  }
  if (lot.role === 'civic') return '#273A4F';
  if (lot.role === 'market') return '#352F23';
  return '#1E2E42';
}

function shortLabel(name: string): string {
  return name.length > 26 ? `${name.slice(0, 24)}…` : name;
}

export function buildCityBlueprintSvg(
  rawBlueprint: CityBlueprintV1,
  opts: CityBlueprintSvgExportOptions,
): string {
  // Zero-Spoiler invariant: always redact before serializing anything to SVG.
  const bp = projectCityBlueprintForViewer(rawBlueprint, { isPlayerView: opts.isPlayerView });
  const layers: CityBlueprintLayerFlags = { ...DEFAULT_CITY_BLUEPRINT_LAYERS, ...opts.layers };
  const p = CITY_BLUEPRINT_PALETTES[opts.theme];
  const cp = bp.palette;
  const W = bp.bounds.width || 1000;
  const H = bp.bounds.height || 1000;
  const sf = W / 1000;
  const footH = Math.round(34 * sf);

  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H + footH}" width="${W}" height="${H + footH}" role="img" aria-label="${escapeXml(bp.name)}">`,
    `<title>${escapeXml(bp.name)}${opts.isPlayerView ? '' : ' (GM)'}</title>`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="${p.bg}"/>`,
  ];

  if (layers.parks) {
    for (const pk of bp.parks) {
      const fill =
        opts.theme === 'parchment'
          ? pk.kind === 'autumn-forest'
            ? '#BFA670'
            : pk.kind === 'palm-belt'
              ? '#B4C28E'
              : cp.park || p.parkFill
          : '#12221C';
      out.push(
        `<polygon points="${ptsAttr(pk.points)}" fill="${fill}" fill-opacity="${opts.theme === 'parchment' ? '0.78' : '0.95'}" stroke="${p.parkStroke}" stroke-width="${(1.2 * sf).toFixed(2)}"/>`,
      );
    }
  }

  if (layers.walls) {
    for (const cl of bp.cliffs) {
      out.push(
        `<polygon points="${ptsAttr(cl.points)}" fill="${p.cliff}" stroke="${p.cliffStroke}" stroke-width="${(2.2 * sf).toFixed(2)}"/>`,
      );
    }
  }

  if (layers.water) {
    for (const lk of bp.water.lakes) {
      out.push(
        `<polygon points="${ptsAttr(lk.points)}" fill="${p.water}" stroke="${p.waterEdge}" stroke-width="${(2.2 * sf).toFixed(2)}"/>`,
      );
      for (const isl of lk.islands ?? []) {
        out.push(
          `<polygon points="${ptsAttr(isl.points)}" fill="${p.island}" stroke="${p.waterEdge}" stroke-width="${(1.6 * sf).toFixed(2)}"/>`,
        );
      }
    }
    for (const cn of bp.water.canals) {
      const stroke = cn.name.toLowerCase().includes('mole') ? p.cliff : p.water;
      out.push(
        `<polyline points="${ptsAttr(cn.points)}" fill="none" stroke="${p.waterEdge}" stroke-width="${(cn.width + 2.2 * sf).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`,
        `<polyline points="${ptsAttr(cn.points)}" fill="none" stroke="${stroke}" stroke-width="${cn.width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
  }

  for (const pl of bp.plazas) {
    out.push(
      `<ellipse cx="0" cy="0" rx="${pl.rx}" ry="${pl.ry}" transform="translate(${pl.cx} ${pl.cy}) rotate(${pl.rot})" fill="${p.plaza}" stroke="${p.plazaStroke}" stroke-width="${(1.1 * sf).toFixed(2)}"/>`,
    );
  }

  if (layers.streets) {
    for (const st of bp.streets) {
      out.push(
        `<polyline points="${ptsAttr(st.points)}" fill="none" stroke="${p.streetCasing}" stroke-width="${(st.width + 1.5 * sf).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
    for (const st of bp.streets) {
      const fill = st.kind === 'boulevard' ? p.streetBlvd : st.kind === 'avenue' ? p.streetMajor : p.streetMinor;
      out.push(
        `<polyline points="${ptsAttr(st.points)}" fill="none" stroke="${fill}" stroke-width="${st.width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
  }

  for (const br of bp.bridges) {
    out.push(
      `<rect x="${(-br.len * 0.5).toFixed(1)}" y="${(-br.width * 0.5).toFixed(1)}" width="${br.len.toFixed(1)}" height="${br.width.toFixed(1)}" transform="translate(${br.x} ${br.y}) rotate(${br.rot})" fill="${p.bridge}" stroke="${p.bridgeStroke}" stroke-width="${(1.3 * sf).toFixed(2)}"/>`,
    );
  }

  if (layers.walls) {
    for (const wa of bp.walls) {
      out.push(
        `<polyline points="${ptsAttr(wa.points)}" fill="none" stroke="${p.wall}" stroke-width="${(4.6 * sf).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
      for (const [tx, ty] of wa.towers ?? []) {
        out.push(
          `<circle cx="${tx}" cy="${ty}" r="${(4.6 * sf).toFixed(2)}" fill="${p.wall}" stroke="${p.bg}" stroke-width="${(1.0 * sf).toFixed(2)}"/>`,
        );
      }
      for (const gt of wa.gates ?? []) {
        const gs = 4.8 * sf;
        out.push(
          `<rect x="${(gt.x - gs).toFixed(1)}" y="${(gt.y - gs).toFixed(1)}" width="${(gs * 2).toFixed(1)}" height="${(gs * 2).toFixed(1)}" fill="${cp.lm || '#8C3B30'}"/>`,
        );
      }
    }
  }

  if (layers.lots) {
    const strokeW = Math.max(0.45, 0.7 * sf).toFixed(2);
    for (const lot of bp.lots) {
      const fill = resolveLotFill(lot, bp, opts.theme, p.pinManual);
      out.push(
        `<rect x="${(-lot.w * 0.5).toFixed(1)}" y="${(-lot.d * 0.5).toFixed(1)}" width="${lot.w.toFixed(1)}" height="${lot.d.toFixed(1)}" transform="translate(${lot.x} ${lot.y}) rotate(${lot.rot})" fill="${fill}" stroke="${p.lotStroke}" stroke-width="${strokeW}"/>`,
      );
    }
  }

  if (layers.districts) {
    const fs = Math.round(16 * sf);
    for (const d of bp.districts) {
      out.push(
        `<text x="${d.x}" y="${d.y}" text-anchor="middle" dominant-baseline="middle" fill="${p.districtText}" fill-opacity="${opts.theme === 'parchment' ? '0.45' : '0.62'}" font-family="Darker Grotesque, system-ui, sans-serif" font-weight="800" font-size="${fs}">${escapeXml(d.name.toUpperCase())}</text>`,
      );
    }
  }

  const labelFs = Math.round(10.5 * sf);
  const pinR = (9.5 * sf).toFixed(1);
  for (const lm of bp.landmarks) {
    const fill = lm.gmOnly ? p.pinSecret : lm.manual ? p.pinManual : opts.theme === 'parchment' ? (cp.lm || '#8C3B30') : p.pinBg;
    out.push(
      `<rect x="${(-lm.w * 0.5).toFixed(1)}" y="${(-lm.d * 0.5).toFixed(1)}" width="${lm.w.toFixed(1)}" height="${lm.d.toFixed(1)}" transform="translate(${lm.x} ${lm.y}) rotate(${lm.rot})" fill="${fill}" stroke="${p.landmarkStroke}" stroke-width="${(1.6 * sf).toFixed(2)}"/>`,
    );
    const pinFill = lm.gmOnly ? p.pinSecret : lm.manual ? p.pinManual : p.pinBg;
    const textFill = lm.manual && !lm.gmOnly ? '#06090F' : '#FFFFFF';
    out.push(
      `<circle cx="${lm.x}" cy="${lm.y}" r="${pinR}" fill="${pinFill}" stroke="#FFFFFF" stroke-width="${(1.4 * sf).toFixed(2)}"/>`,
      `<text x="${lm.x}" y="${lm.y}" text-anchor="middle" dominant-baseline="central" fill="${textFill}" font-family="JetBrains Mono, monospace" font-weight="700" font-size="${Math.round(9 * sf)}">${lm.pin}</text>`,
    );
    if (layers.labels) {
      out.push(
        `<text x="${lm.x}" y="${(lm.y - 14 * sf).toFixed(1)}" text-anchor="middle" fill="${p.labelText}" stroke="${opts.theme === 'parchment' ? '#F5ECD6' : '#060B14'}" stroke-width="${(2.6 * sf).toFixed(2)}" paint-order="stroke" font-family="Darker Grotesque, system-ui, sans-serif" font-weight="700" font-size="${labelFs}">${escapeXml(shortLabel(lm.name))}</text>`,
      );
    }
  }

  const barM = W >= 1800 ? 500 : W >= 1100 ? 250 : 100;
  const footFs = Math.round(12 * sf);
  out.push(
    `<rect x="0" y="${H}" width="${W}" height="${footH}" fill="${p.outerBg}"/>`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="${p.frame}" stroke-width="${(2 * sf).toFixed(2)}"/>`,
    `<text x="${Math.round(16 * sf)}" y="${H + Math.round(footH * 0.56)}" dominant-baseline="middle" fill="${p.compass}" font-family="JetBrains Mono, monospace" font-size="${footFs}">${escapeXml(bp.name)} · 0—${barM} m · © OpenStreetMap contributors (ODbL-1.0) · SagaTree CityBlueprintV1</text>`,
    `</svg>`,
  );
  return out.join('\n');
}

export function downloadCityBlueprintSvg(
  bp: CityBlueprintV1,
  opts: CityBlueprintSvgExportOptions,
): string {
  const svg = buildCityBlueprintSvg(bp, opts);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${bp.slug}-${opts.theme}-${opts.isPlayerView ? 'player' : 'gm'}.svg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return svg;
}
