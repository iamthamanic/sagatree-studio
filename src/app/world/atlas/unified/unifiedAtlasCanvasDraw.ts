/**
 * unifiedAtlasCanvasDraw — 2D canvas rendering routine extracted from
 * UnifiedAtlasEditor.tsx (demo art, Terra Cona basemap/tiles, heightfield,
 * rooms/strokes/walls/doors/objects/tokens, fog, grid, labels, and pins).
 */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  DEFAULT_ATLAS_BOUNDS,
  atlasMapPinVisible,
  atlasPrototypeApplyLod,
  atlasPrototypeContentVisible,
  atlasSpanFromScale,
  atlasZoomCaption,
  filterDocForActiveFloor,
  getAtlasTerrainBiomeSpec,
  isSettlementGeneratedFeatureId,
  shouldRenderReferenceImageLayer,
  type AtlasMapPin,
  type AtlasMapScale,
  type AtlasRoadPreviewResult,
  type UnifiedCanvasDoc,
  type WorldAtlasBounds,
} from '../../../../domains/world/atlas';
import { drawRoadPreviewOverlay2d } from './unifiedAtlasRoadSplineOps';
import { atlasOpacity, type AtlasCamera } from '../../../../domains/world/map';
import {
  resolveAtlasLodFromPlaces,
  type AtlasPlaceNavItem,
} from '../../../../domains/world/places';
import {
  CITY_RECT,
  INN_RECT,
  MATERIAL_COLORS,
  NORTH_RECT,
  REGION_RECT,
  WORLD_RECT,
  pointInRect,
} from './eldoria-scene';
import { getEldoriaArt } from './procedural-eldoria';
import {
  TERRA_CONA_TILE_CACHE_MAX,
  TERRA_CONA_TILE_MAX_INFLIGHT,
  TERRA_CONA_TILE_PRELOAD_PAD_TILES,
  computeTerraConaLabelPresentation,
  computeTerraConaOverlayWeights,
  listVisibleTerraConaTiles,
  shouldLoadTerraConaTiles,
  shouldPrefetchTerraConaTiles,
  terraConaTileDrawOpacity,
  terraConaTileScreenPx,
  type TerraConaTileLayerSpec,
} from '../../../../domains/world/terra-cona';
import {
  drawAtlasCanvasDoor2d,
  drawAtlasCanvasFog2d,
  drawAtlasCanvasObject2d,
  drawAtlasCanvasToken2d,
} from './atlas-2d-object-draw';
import {
  PRODUCT_SCALE_LABEL,
  PRODUCT_WORLD_RECT,
  STAGE_LABEL,
  stageAt,
} from './unifiedAtlasTypes';

export type UnifiedAtlasPinScreen = {
  readonly id: string;
  readonly label: string;
  readonly left: number;
  readonly top: number;
  readonly selected: boolean;
};

export type DrawUnifiedAtlasCanvasParams = {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly cam: AtlasCamera;
  readonly fitScale: number;
  readonly lodAwareDisplayDoc: UnifiedCanvasDoc;
  readonly workingDoc: UnifiedCanvasDoc;
  readonly activeFloorLevel: number | null;
  readonly mapScale: AtlasMapScale;
  readonly mapBounds?: WorldAtlasBounds;
  readonly playerView: boolean;
  readonly selectedId: string | null;
  readonly areaDraft: readonly (readonly [number, number])[];
  readonly roadPreviewRef?: MutableRefObject<AtlasRoadPreviewResult | null>;
  readonly roadPreviewWidthRef?: MutableRefObject<number>;
  readonly marqueeLive: { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null;
  readonly placePin: { readonly x: number; readonly y: number } | null;
  readonly dungeonPreviewActive: boolean;
  readonly basemapReady: boolean;
  readonly basemapImage: HTMLImageElement | null;
  readonly basemapTileSpec: TerraConaTileLayerSpec | null;
  readonly basemapTileCacheRef: MutableRefObject<Map<string, HTMLImageElement>>;
  readonly basemapTileFailedAtRef: MutableRefObject<Map<string, number>>;
  readonly basemapTileInflightRef: MutableRefObject<Set<string>>;
  readonly scheduleBasemapTileRetry: (delayMs: number) => void;
  readonly setBasemapTileEpoch: Dispatch<SetStateAction<number>>;
  readonly refImgEl: HTMLImageElement | null;
  readonly atlasLabels?: readonly {
    readonly id: string;
    readonly text: string;
    readonly x: number;
    readonly y: number;
    readonly kind?: string;
    readonly rank?: number;
  }[] | null;
  readonly mapPins?: readonly AtlasMapPin[] | null;
  readonly activePlaceId?: string | null;
  readonly placeNav: readonly AtlasPlaceNavItem[];
  readonly setLevel: Dispatch<SetStateAction<string>>;
  readonly setCrumb: Dispatch<SetStateAction<string>>;
  readonly setZoomPct: Dispatch<SetStateAction<string>>;
  readonly setPinScreen: Dispatch<SetStateAction<UnifiedAtlasPinScreen[]>>;
};

export function drawUnifiedAtlasCanvas2d(params: DrawUnifiedAtlasCanvasParams): void {
  const {
    canvas,
    viewport,
    cam,
    fitScale,
    lodAwareDisplayDoc,
    workingDoc,
    activeFloorLevel,
    mapScale,
    mapBounds,
    playerView,
    selectedId,
    areaDraft,
    roadPreviewRef,
    roadPreviewWidthRef,
    marqueeLive,
    placePin,
    dungeonPreviewActive,
    basemapReady,
    basemapImage,
    basemapTileSpec,
    basemapTileCacheRef,
    basemapTileFailedAtRef,
    basemapTileInflightRef,
    scheduleBasemapTileRetry,
    setBasemapTileEpoch,
    refImgEl,
    atlasLabels,
    mapPins,
    activePlaceId,
    placeNav,
    setLevel,
    setCrumb,
    setZoomPct,
    setPinScreen,
  } = params;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const { width, height } = viewport;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const scale = cam.pixelsPerUnit;
  const renderDoc =
    activeFloorLevel !== null
      ? filterDocForActiveFloor(lodAwareDisplayDoc, activeFloorLevel, 'active-only')
      : lodAwareDisplayDoc;
  const layers = renderDoc.layers;
  const isDemo = renderDoc.demoSeed !== false;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#08212c');
  bg.addColorStop(1, '#244d52');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.translate(width / 2 - cam.center.x * scale, height / 2 - cam.center.y * scale);
  ctx.scale(scale, scale);

  let cf = 0;
  let iface = 0;
  if (isDemo) {
    const art = getEldoriaArt();
    if (layers.terrain) {
      ctx.drawImage(art.world, 0, 0, WORLD_RECT.width, WORLD_RECT.height);
    } else {
      ctx.fillStyle = '#2f5760';
      ctx.fillRect(0, 0, WORLD_RECT.width, WORLD_RECT.height);
    }
    const nf = atlasOpacity(scale * NORTH_RECT.width, 360, 600);
    const rf = atlasOpacity(scale * REGION_RECT.width, 410, 680);
    cf = atlasOpacity(scale * CITY_RECT.width, 380, 670);
    iface = atlasOpacity(scale * INN_RECT.width, 270, 530);
    if (layers.region) {
      ctx.save();
      ctx.globalAlpha = 0.22 + nf * 0.4;
      ctx.strokeStyle = '#a5a06b';
      ctx.lineWidth = 3;
      ctx.setLineDash([9, 9]);
      ctx.strokeRect(NORTH_RECT.x, NORTH_RECT.y, NORTH_RECT.width, NORTH_RECT.height);
      ctx.restore();
      if (rf > 0.01) {
        ctx.save();
        ctx.globalAlpha = rf;
        ctx.drawImage(art.region, REGION_RECT.x, REGION_RECT.y, REGION_RECT.width, REGION_RECT.height);
        ctx.restore();
      }
    }
    if (layers.city && cf > 0.01) {
      ctx.save();
      ctx.globalAlpha = cf;
      ctx.drawImage(art.city, CITY_RECT.x, CITY_RECT.y, CITY_RECT.width, CITY_RECT.height);
      ctx.restore();
    }
    if (layers.interior && iface > 0.01) {
      ctx.save();
      ctx.globalAlpha = iface;
      ctx.drawImage(art.interior, INN_RECT.x, INN_RECT.y, INN_RECT.width, INN_RECT.height);
      ctx.restore();
    }
    if (layers.roads) {
      ctx.save();
      ctx.strokeStyle = '#d5c5a8bf';
      ctx.lineWidth = 4;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.moveTo(841, 539);
      ctx.quadraticCurveTo(907, 512, 956, 469);
      ctx.stroke();
      ctx.restore();
    }
  } else if (layers.terrain) {
    const basemap = basemapReady ? basemapImage : null;
    if (basemap) {
      ctx.drawImage(basemap, PRODUCT_WORLD_RECT.x, PRODUCT_WORLD_RECT.y, PRODUCT_WORLD_RECT.width, PRODUCT_WORLD_RECT.height);
    } else {
      ctx.fillStyle = mapScale === 'world' ? '#1a5f8a' : mapScale === 'interior' ? '#1d2529' : '#2f4034';
      ctx.fillRect(PRODUCT_WORLD_RECT.x, PRODUCT_WORLD_RECT.y, PRODUCT_WORLD_RECT.width, PRODUCT_WORLD_RECT.height);
    }
    const tileSpec = basemapTileSpec;
    if (tileSpec && shouldPrefetchTerraConaTiles(scale, PRODUCT_WORLD_RECT.width, tileSpec.cols)) {
      const halfW = width / (2 * scale);
      const halfH = height / (2 * scale);
      const tileW = PRODUCT_WORLD_RECT.width / tileSpec.cols;
      const tileH = PRODUCT_WORLD_RECT.height / tileSpec.rows;
      const pad = Math.max(tileW, tileH) * TERRA_CONA_TILE_PRELOAD_PAD_TILES;
      const visible = listVisibleTerraConaTiles({
        spec: tileSpec,
        worldX: PRODUCT_WORLD_RECT.x,
        worldY: PRODUCT_WORLD_RECT.y,
        worldW: PRODUCT_WORLD_RECT.width,
        worldH: PRODUCT_WORLD_RECT.height,
        minX: cam.center.x - halfW - pad,
        minY: cam.center.y - halfH - pad,
        maxX: cam.center.x + halfW + pad,
        maxY: cam.center.y + halfH + pad,
      });
      const screenPx = terraConaTileScreenPx(scale, PRODUCT_WORLD_RECT.width, tileSpec.cols);
      const drawOpacity = shouldLoadTerraConaTiles(scale, PRODUCT_WORLD_RECT.width, tileSpec.cols)
        ? terraConaTileDrawOpacity(screenPx)
        : 0;
      const cache = basemapTileCacheRef.current;
      const failedAtMap = basemapTileFailedAtRef.current;
      const inflight = basemapTileInflightRef.current;
      const nowMs = Date.now();
      const TERRA_CONA_TILE_RETRY_MS = 30_000;
      for (const tile of visible) {
        const ready = cache.get(tile.id);
        if (ready && ready.complete && ready.naturalWidth > 0) {
          if (drawOpacity > 0.02) {
            ctx.save();
            ctx.globalAlpha = drawOpacity;
            ctx.drawImage(ready, tile.x, tile.y, tile.w, tile.h);
            ctx.restore();
          }
          continue;
        }
        const failedAt = failedAtMap.get(tile.id);
        if (failedAt !== undefined) {
          const remainingMs = TERRA_CONA_TILE_RETRY_MS - (nowMs - failedAt);
          if (remainingMs > 0) {
            scheduleBasemapTileRetry(remainingMs + 50);
            continue;
          }
          failedAtMap.delete(tile.id);
        }
        if (inflight.has(tile.id) || cache.has(tile.id)) continue;
        if (inflight.size >= TERRA_CONA_TILE_MAX_INFLIGHT) continue;
        inflight.add(tile.id);
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          inflight.delete(tile.id);
          failedAtMap.delete(tile.id);
          cache.set(tile.id, img);
          if (cache.size > TERRA_CONA_TILE_CACHE_MAX) {
            const drop = cache.keys().next().value;
            if (typeof drop === 'string') cache.delete(drop);
          }
          setBasemapTileEpoch((n) => n + 1);
        };
        img.onerror = () => {
          inflight.delete(tile.id);
          failedAtMap.set(tile.id, Date.now());
          scheduleBasemapTileRetry(TERRA_CONA_TILE_RETRY_MS + 50);
          setBasemapTileEpoch((n) => n + 1);
        };
        img.src = tile.url;
      }
    }
  }

  const hf = renderDoc.heightfield;
  if (hf && Array.isArray(hf.heights) && hf.cols >= 2 && hf.rows >= 2 && layers.terrain) {
    const water = hf.waterLevel;
    for (let row = 0; row < hf.rows; row++) {
      for (let col = 0; col < hf.cols; col++) {
        const idx = row * hf.cols + col;
        const h = hf.heights[idx] ?? 0;
        const biomeCode = hf.biomeMask?.[idx] ?? 0;
        const biomeWeight = hf.biomeWeights?.[idx] ?? 0;
        const x = hf.originX + col * hf.cellSize;
        const y = hf.originZ + row * hf.cellSize;
        if (biomeCode > 0 && biomeWeight > 0) {
          const spec = getAtlasTerrainBiomeSpec(biomeCode);
          const alpha = Math.max(0.22, Math.min(0.84, (biomeWeight / 100) * 0.78));
          ctx.fillStyle = `rgba(${spec.rgb[0]},${spec.rgb[1]},${spec.rgb[2]},${alpha.toFixed(2)})`;
          ctx.fillRect(x, y, hf.cellSize + 0.5, hf.cellSize + 0.5);
          continue;
        }
        if (Math.abs(h) < 1e-3 && h >= water) continue;
        if (h < water) ctx.fillStyle = 'rgba(26,95,138,0.35)';
        else if (h < water + 2) ctx.fillStyle = 'rgba(111,154,104,0.45)';
        else if (h < 8) ctx.fillStyle = 'rgba(82,123,85,0.55)';
        else ctx.fillStyle = 'rgba(128,144,138,0.65)';
        ctx.fillRect(x, y, hf.cellSize + 0.5, hf.cellSize + 0.5);
      }
    }
  }

  const protoLod =
    !isDemo && mapScale === 'world'
      ? atlasPrototypeApplyLod(scale, height, {
          terrain: layers.terrain,
          region: layers.region,
          city: layers.city,
          interior: layers.interior,
          objects: layers.objects,
          grid: layers.grid,
        })
      : null;
  const areaVisible = (id: string): boolean =>
    !protoLod || id.startsWith('w.') || atlasPrototypeContentVisible(id, protoLod);

  const productLandColor = (material: string): string => {
    switch (material) {
      case 'wasser': return '#1a5f8a';
      case 'gras': return '#6f9a68';
      case 'erde': return '#c4896a';
      case 'sand': return '#d4c28a';
      case 'stein': return '#a39bb0';
      case 'holz': return '#5d8a55';
      case 'pflaster': return '#b0a898';
      default: return MATERIAL_COLORS[material] ?? '#6f9a68';
    }
  };

  const hasBasemap = !isDemo && basemapReady && basemapImage != null;
  const cartographySpan = atlasSpanFromScale(scale, height);
  const terraOverlay = hasBasemap ? computeTerraConaOverlayWeights(cartographySpan) : null;

  const refLayer = renderDoc.referenceImage;
  if (
    refImgEl &&
    refImgEl.complete &&
    refImgEl.naturalWidth > 0 &&
    shouldRenderReferenceImageLayer({ layer: refLayer, isPlayerView: playerView, isSatelliteTopDown: false }) &&
    refLayer
  ) {
    const aspect = refImgEl.naturalWidth / Math.max(1, refImgEl.naturalHeight);
    const baseSize = 600 * refLayer.scale;
    const drawW = aspect >= 1 ? baseSize : baseSize * aspect;
    const drawH = aspect >= 1 ? baseSize / aspect : baseSize;
    ctx.save();
    ctx.globalAlpha = refLayer.opacity;
    ctx.translate(refLayer.x, refLayer.y);
    ctx.rotate((refLayer.rotationDeg * Math.PI) / 180);
    ctx.drawImage(refImgEl, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  if (layers.drawings) {
    for (const r of renderDoc.rooms) {
      if (!areaVisible(r.id)) continue;
      if (!isDemo && r.id === 'w.ocean') continue;
      const isPreview = dungeonPreviewActive && r.id.startsWith('droom-');
      const isTerraState = r.id.startsWith('w.tc.state.');
      ctx.fillStyle = isDemo ? (MATERIAL_COLORS[r.material] ?? MATERIAL_COLORS.holz) : productLandColor(r.material);
      if (isPreview) ctx.globalAlpha = 0.72;
      else if (terraOverlay && isTerraState) ctx.globalAlpha = terraOverlay.stateFillAlpha;
      if (r.points && r.points.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(r.points[0][0], r.points[0][1]);
        for (let i = 1; i < r.points.length; i += 1) ctx.lineTo(r.points[i][0], r.points[i][1]);
        ctx.closePath();
        ctx.fill();
        if (isDemo) {
          ctx.strokeStyle = '#514a41';
          ctx.lineWidth = Math.min(r.w, r.h) * 0.08;
          ctx.stroke();
        } else if (!isSettlementGeneratedFeatureId(r.id) && r.material !== 'wasser') {
          ctx.strokeStyle = isPreview
            ? 'rgba(6,182,212,0.85)'
            : terraOverlay && isTerraState
              ? `rgba(15,23,42,${terraOverlay.stateBorderAlpha})`
              : 'rgba(255,255,255,0.12)';
          ctx.lineWidth = (terraOverlay && isTerraState ? terraOverlay.stateBorderWidth : 3) / Math.max(0.2, scale);
          ctx.stroke();
        }
      } else {
        ctx.fillRect(r.x, r.y, r.w, r.h);
        if (isDemo) {
          ctx.strokeStyle = '#514a41';
          ctx.lineWidth = Math.min(r.w, r.h) * 0.08;
          ctx.strokeRect(r.x, r.y, r.w, r.h);
        } else if (!isSettlementGeneratedFeatureId(r.id) && r.material !== 'wasser') {
          ctx.strokeStyle = isPreview ? 'rgba(6,182,212,0.85)' : 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 3 / Math.max(0.2, scale);
          ctx.strokeRect(r.x, r.y, r.w, r.h);
        }
      }
      if (isPreview || (terraOverlay && isTerraState)) ctx.globalAlpha = 1;
    }
    if (!isDemo && areaDraft.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(6,182,212,0.95)';
      ctx.fillStyle = 'rgba(6,182,212,0.18)';
      ctx.lineWidth = 2 / Math.max(0.2, scale);
      ctx.setLineDash([6 / scale, 4 / scale]);
      ctx.beginPath();
      ctx.moveTo(areaDraft[0][0], areaDraft[0][1]);
      for (let i = 1; i < areaDraft.length; i += 1) ctx.lineTo(areaDraft[i][0], areaDraft[i][1]);
      if (areaDraft.length >= 3) {
        ctx.closePath();
        ctx.fill();
      }
      ctx.stroke();
      ctx.setLineDash([]);
      for (const [ax, ay] of areaDraft) {
        ctx.fillStyle = '#06b6d4';
        ctx.beginPath();
        ctx.arc(ax, ay, 4 / Math.max(0.2, scale), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const s of renderDoc.strokes) {
      if (s.points.length === 0 || !areaVisible(s.id)) continue;
      const isTerraRiver = s.id.startsWith('w.tc.river.');
      const isTerraRoad = s.id.startsWith('w.tc.road.');
      if (terraOverlay && isTerraRiver && terraOverlay.riverAlpha < 0.04) continue;
      if (terraOverlay && isTerraRoad && terraOverlay.roadAlpha < 0.04) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (terraOverlay && isTerraRiver) ctx.globalAlpha = terraOverlay.riverAlpha;
      else if (terraOverlay && isTerraRoad) ctx.globalAlpha = terraOverlay.roadAlpha;
      ctx.strokeStyle = isDemo
        ? (MATERIAL_COLORS[s.material] ?? MATERIAL_COLORS.gras)
        : s.material === 'wasser'
          ? '#3a8ab0'
          : productLandColor(s.material);
      const widthScale =
        terraOverlay && isTerraRiver
          ? terraOverlay.riverWidthScale
          : terraOverlay && isTerraRoad
            ? terraOverlay.roadWidthScale
            : 1;
      ctx.lineWidth = s.width * widthScale;
      ctx.beginPath();
      ctx.moveTo(s.points[0][0], s.points[0][1]);
      for (let i = 1; i < s.points.length; i += 1) ctx.lineTo(s.points[i][0], s.points[i][1]);
      ctx.stroke();
      ctx.restore();
    }
    if (roadPreviewRef?.current) {
      drawRoadPreviewOverlay2d(ctx, roadPreviewRef.current, roadPreviewWidthRef?.current ?? 8, scale);
    }
    for (const w of renderDoc.walls) {
      if (protoLod && !protoLod.mapDungeon && !protoLod.mapCity) continue;
      ctx.strokeStyle = '#34383a';
      ctx.lineWidth = w.width * 1.7;
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();
      ctx.strokeStyle = '#b4b6aa';
      ctx.lineWidth = w.width;
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();
    }
    for (const d of renderDoc.doors ?? []) {
      if (protoLod && !protoLod.mapDungeon && !protoLod.mapCity) continue;
      const wall = renderDoc.walls.find((w) => w.id === d.wallId);
      if (!wall) continue;
      drawAtlasCanvasDoor2d(ctx, wall, d, selectedId === d.id);
    }
  }

  if (layers.objects) {
    for (const o of renderDoc.objects) {
      if (isDemo) {
        const inInn = pointInRect(o, INN_RECT);
        const inCity = pointInRect(o, CITY_RECT);
        if ((inInn && iface < 0.34) || (!inInn && inCity && cf < 0.28)) continue;
      } else if (protoLod && !atlasPrototypeContentVisible(o.id, protoLod)) {
        continue;
      } else if (
        protoLod &&
        !(protoLod.stampsWorld || protoLod.stampsRegion || protoLod.stampsCity || protoLod.stampsDungeon || protoLod.stampsRoom)
      ) {
        continue;
      }
      const isTerraCapital = o.id.startsWith('w.tc.capital.');
      const isTerraBurg = o.id.startsWith('w.tc.burg.');
      if (terraOverlay && isTerraCapital && terraOverlay.capitalStampAlpha < 0.04) continue;
      if (terraOverlay && isTerraBurg && terraOverlay.burgStampAlpha < 0.04) continue;
      if (terraOverlay && (isTerraCapital || isTerraBurg)) {
        ctx.save();
        ctx.globalAlpha = isTerraCapital ? terraOverlay.capitalStampAlpha : terraOverlay.burgStampAlpha;
        drawAtlasCanvasObject2d(ctx, o);
        ctx.restore();
        continue;
      }
      drawAtlasCanvasObject2d(ctx, o);
    }
    for (const tk of renderDoc.tokens ?? []) {
      drawAtlasCanvasToken2d(ctx, tk, selectedId === tk.id);
    }
  }

  drawAtlasCanvasFog2d(ctx, renderDoc.fogOfWar, mapBounds ?? DEFAULT_ATLAS_BOUNDS, activeFloorLevel, playerView);

  if (!isDemo && (protoLod ? protoLod.grid : layers.grid)) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#54665c';
    ctx.lineWidth = 1 / Math.max(0.2, scale);
    const step = Math.max(4, 12 / scale);
    const cx = cam.center.x;
    const cy = cam.center.y;
    const halfW = width / (2 * scale);
    const halfH = height / (2 * scale);
    const x0 = Math.floor((cx - halfW) / step) * step;
    const y0 = Math.floor((cy - halfH) / step) * step;
    for (let x = x0; x < cx + halfW; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, cy - halfH);
      ctx.lineTo(x, cy + halfH);
      ctx.stroke();
    }
    for (let y = y0; y < cy + halfH; y += step) {
      ctx.beginPath();
      ctx.moveTo(cx - halfW, y);
      ctx.lineTo(cx + halfW, y);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (isDemo && layers.grid && iface > 0.2) {
    ctx.save();
    ctx.globalAlpha = iface * 0.5;
    ctx.strokeStyle = '#ebf0dd';
    ctx.lineWidth = 0.013;
    const step = 0.72;
    for (let x = INN_RECT.x; x < INN_RECT.x + INN_RECT.width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, INN_RECT.y);
      ctx.lineTo(x, INN_RECT.y + INN_RECT.height);
      ctx.stroke();
    }
    for (let y = INN_RECT.y; y < INN_RECT.y + INN_RECT.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(INN_RECT.x, y);
      ctx.lineTo(INN_RECT.x + INN_RECT.width, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (selectedId) {
    const o = workingDoc.objects.find((x) => x.id === selectedId);
    if (o) {
      ctx.strokeStyle = '#25e3ef';
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([8 / scale, 5 / scale]);
      ctx.beginPath();
      ctx.arc(o.x, o.y, Math.max(o.size * 0.78, 6 / scale), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if (marqueeLive) {
    ctx.save();
    ctx.strokeStyle = '#06b6d4';
    ctx.fillStyle = 'rgba(6,182,212,0.12)';
    ctx.lineWidth = 2 / scale;
    ctx.setLineDash([6 / scale, 4 / scale]);
    ctx.fillRect(marqueeLive.x, marqueeLive.y, marqueeLive.w, marqueeLive.h);
    ctx.strokeRect(marqueeLive.x, marqueeLive.y, marqueeLive.w, marqueeLive.h);
    ctx.restore();
  }
  if (placePin) {
    ctx.save();
    const r = 10 / scale;
    ctx.fillStyle = '#06b6d4';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2 / scale;
    ctx.beginPath();
    ctx.arc(placePin.x, placePin.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(placePin.x, placePin.y);
    ctx.lineTo(placePin.x, placePin.y - r * 2.4);
    ctx.stroke();
    ctx.restore();
  }

  if (!isDemo && atlasLabels && atlasLabels.length > 0 && layers.region) {
    const span = cartographySpan;
    for (const label of atlasLabels) {
      if (!label?.text || !Number.isFinite(label.x) || !Number.isFinite(label.y)) continue;
      const kind = label.kind || 'burg';
      const isState = kind === 'state';
      const isProvince = kind === 'province';
      const isCapital = kind === 'capital';
      const isGeography = kind === 'geography';
      const presentation = computeTerraConaLabelPresentation({
        kind,
        span,
        rank: typeof label.rank === 'number' ? label.rank : null,
      });
      if (!presentation.visible || !presentation.showText) continue;
      const fontPx = (isState ? 14 : isProvince || isGeography ? 11 : isCapital ? 10 : 9) / Math.max(0.35, scale);
      ctx.save();
      ctx.globalAlpha = presentation.opacity;
      ctx.font = `${isState ? 700 : 600} ${fontPx}px "Darker Grotesque", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = (isState ? 3.2 : 2.2) / Math.max(0.35, scale);
      ctx.strokeStyle = 'rgba(15,23,42,0.72)';
      ctx.fillStyle = isState ? '#f8fafc' : isProvince ? '#e2e8f0' : isCapital ? '#fef3c7' : isGeography ? '#bae6fd' : '#fde68a';
      ctx.strokeText(label.text, label.x, label.y);
      ctx.fillText(label.text, label.x, label.y);
      ctx.restore();
    }
  }

  if (!isDemo) {
    const scaleLabel = PRODUCT_SCALE_LABEL[mapScale];
    setLevel(scaleLabel.tag);
    const placeLod = resolveAtlasLodFromPlaces(cam.center, scale, placeNav);
    setCrumb(placeLod?.crumb && placeLod.level !== 'WELT' ? placeLod.crumb : scaleLabel.crumb);
    const span = atlasSpanFromScale(scale, height);
    const stackAt = new Map<string, number>();
    const nextPins: UnifiedAtlasPinScreen[] = [];
    for (const pin of mapPins ?? []) {
      if (atlasLabels && atlasLabels.length > 0) {
        if (pin.kind === 'country' || pin.kind === 'continent') continue;
        if (pin.kind === 'place' && span > 280) continue;
      }
      if (!atlasMapPinVisible(pin, mapScale, span)) continue;
      const left = Math.round((pin.x - cam.center.x) * scale + width / 2);
      const top = Math.round((pin.y - cam.center.y) * scale + height / 2);
      if (left < -60 || top < -30 || left > width + 60 || top > height + 30) continue;
      const key = `${Math.round(pin.x)}:${Math.round(pin.y)}`;
      const stack = stackAt.get(key) ?? 0;
      stackAt.set(key, stack + 1);
      nextPins.push({ id: pin.id, label: pin.label, left, top: top - stack * 28, selected: pin.id === activePlaceId });
    }
    setPinScreen((prev) =>
      prev.length === nextPins.length &&
      prev.every((p, i) => {
        const n = nextPins[i];
        return !!n && p.id === n.id && p.label === n.label && p.left === n.left && p.top === n.top && p.selected === n.selected;
      })
        ? prev
        : nextPins,
    );
    setZoomPct(atlasZoomCaption(Math.round((scale / fitScale) * 100), null));
  } else {
    setPinScreen((prev) => (prev.length === 0 ? prev : []));
    const lod = resolveAtlasLodFromPlaces(cam.center, scale, placeNav);
    if (lod) {
      setLevel(lod.level);
      setCrumb(lod.crumb);
    } else {
      const [lv, cr] = STAGE_LABEL[stageAt(cam, scale)];
      setLevel(lv);
      setCrumb(cr);
    }
    setZoomPct(atlasZoomCaption(Math.round((scale / fitScale) * 100), null));
  }
}
