/**
 * atlas-three-city-scene-runtime — Standalone Solavis-Only Three.js runtime for a
 * compiled `CityBlueprintV1` 3D city scene. Renders a dedicated >=512x512 carved city
 * terrain, animated depth-shaded water, clipped streets, plazas, masonry walls, quay
 * embankments, water-spanning bridges, real textured Meshy landmarks/lots, and park trees.
 *
 * Strictly Solavis-Only (`../../solavis-engine` barrel only).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-scene-runtime.ts
 */

import * as THREE from 'three';
import {
  compileCityBlueprintTo3d,
  type CompiledCity3dScene,
} from '../../../domains/world/city-blueprint';
import type { CityBlueprintV1 } from '../../../domains/world/city-blueprint';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import { resolveCompiledCityAssetSet } from '../../../domains/world/terra-cona';
import {
  SolavisCsmController,
  SolavisDynamicResolutionController,
  createSolavisGroundBounceEnvTarget,
  createSolavisHdriIblController,
  createSolavisRenderer,
  stepSolavisClampedDelta,
  type SolavisEngine,
  type SolavisHdriIblController,
  type SolavisQualityTier,
} from '../../solavis-engine';
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import { syncNatureShaderUniforms } from './atlas-three-nature-kit';
import {
  City3dAssetCache,
  mountCompiledCityAssets,
  type MountedCity3dAssets,
} from './atlas-three-city-scene-assets';
import {
  buildCompiledCityTerrainGroup,
  type CompiledCityTerrainResult,
} from './atlas-three-city-scene-terrain';
import type { TerraConaBuildingPickHit } from './atlas-three-terra-cona-types';

export type City3dCameraPreset = 'overview' | 'bridge' | 'center';

export type City3dProjectedPin = {
  readonly id: string;
  readonly pin: number;
  readonly name: string;
  readonly role: string;
  readonly district: string;
  readonly gmOnly: boolean;
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
};

export type City3dRuntimeStats = {
  readonly slug: string;
  readonly name: string;
  readonly resolution: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly lakeCells: number;
  readonly canalCells: number;
  readonly islandCells: number;
  readonly streets: number;
  readonly plazas: number;
  readonly bridgesCompiled: number;
  readonly bridgesPlaced: number;
  readonly landmarksCompiled: number;
  readonly landmarksPlaced: number;
  readonly lotsCompiled: number;
  readonly lotsPlaced: number;
  readonly treesPlaced: number;
  readonly missingAssets: readonly string[];
  readonly ready: boolean;
};

export type City3dRuntimeOptions = {
  readonly canvas: HTMLCanvasElement;
  readonly presetId?: AtlasGraphicsPresetId;
  readonly onProjectedPins?: (pins: readonly City3dProjectedPin[]) => void;
  readonly onPickBuilding?: (hit: TerraConaBuildingPickHit | null) => void;
  readonly onStats?: (stats: City3dRuntimeStats) => void;
};

const TIER_BY_PRESET: Readonly<Record<AtlasGraphicsPresetId, SolavisQualityTier>> = {
  high: 'high',
  balanced: 'balanced',
  lite: 'lite',
};

const BUDGET_BY_PRESET: Readonly<Record<AtlasGraphicsPresetId, { terrain: number; lots: number; innerR: number }>> = {
  high: { terrain: 512, lots: 3200, innerR: 1100 },
  balanced: { terrain: 320, lots: 2400, innerR: 760 },
  lite: { terrain: 224, lots: 900, innerR: 400 },
};

export class AtlasThreeCitySceneRuntime {
  private readonly engine: SolavisEngine;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunVector = new THREE.Vector3(1100, 1450, 880).normalize();
  private csm: SolavisCsmController;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly ibl: SolavisHdriIblController;
  private readonly dynRes: SolavisDynamicResolutionController;
  private readonly pbrMapCache = new AtlasThreePbrMapCache(4);
  private readonly assetCache = new City3dAssetCache();
  private readonly raycaster = new THREE.Raycaster();
  private readonly ptrNdc = new THREE.Vector2();
  private readonly projVec = new THREE.Vector3();

  private presetId: AtlasGraphicsPresetId;
  private lastBlueprint: CityBlueprintV1 | null = null;
  private lastIsPlayerView = true;
  private terrainResult: CompiledCityTerrainResult | null = null;
  private mountedAssets: MountedCity3dAssets | null = null;
  private compiled: CompiledCity3dScene | null = null;
  private loadSeq = 0;
  private ready = false;
  private disposed = false;
  private rafId = 0;
  private startMs = performance.now();
  private lastFrameMs = performance.now();
  private lastRenderMs = 0;
  private renderDirty = true;
  private lastPinMs = 0;

  // Orbit camera state
  private target = new THREE.Vector3(0, 3, 0);
  private distance = 1950;
  private yaw = 0;
  private pitch = 1.18; // ~68° top-down match with 2D blueprint
  private desiredTarget = new THREE.Vector3(0, 3, 0);
  private desiredDistance = 1950;
  private desiredYaw = 0;
  private desiredPitch = 1.18;

  // Input state
  private dragMode: 'none' | 'pan' | 'orbit' = 'none';
  private dragMoved = false;
  private lastPtrX = 0;
  private lastPtrY = 0;
  private readonly pressedKeys = new Set<string>();
  private readonly onProjectedPins?: (pins: readonly City3dProjectedPin[]) => void;
  private readonly onPickBuilding?: (hit: TerraConaBuildingPickHit | null) => void;
  private readonly onStats?: (stats: City3dRuntimeStats) => void;

  constructor(options: City3dRuntimeOptions) {
    this.presetId = options.presetId ?? 'balanced';
    this.onProjectedPins = options.onProjectedPins;
    this.onPickBuilding = options.onPickBuilding;
    this.onStats = options.onStats;

    const tier = TIER_BY_PRESET[this.presetId];
    this.engine = createSolavisRenderer({
      canvas: options.canvas,
      qualityTier: tier,
      toneMappingExposure: 1.04,
      preserveDrawingBuffer: true,
    });
    this.renderer = this.engine.renderer;
    this.scene.background = new THREE.Color('#7ca3c4');
    this.scene.fog = new THREE.FogExp2('#9ab6cb', 0.00018);

    this.camera = new THREE.PerspectiveCamera(44, 1, 12, 16000);
    this.hemiLight = new THREE.HemisphereLight('#d6e8ff', '#6c6252', 0.92);
    this.scene.add(this.hemiLight);

    this.csm = new SolavisCsmController({
      camera: this.camera,
      parent: this.scene,
      qualityTier: tier,
      isSoftwareWebGl: this.engine.isSoftwareWebGl(),
      lightDirection: this.sunVector.clone().negate(),
      lightColor: '#fff2da',
      lightIntensity: 2.45,
      maxFar: 3200,
      followExtent: 1600,
      shadowMapSize: tier === 'high' ? 2048 : 1024,
      cascades: tier === 'high' ? 3 : tier === 'balanced' ? 2 : 1,
    });
    for (const light of this.csm.getLights()) {
      light.castShadow = !this.engine.isSoftwareWebGl() && tier !== 'lite';
    }

    const fallbackTarget = createSolavisGroundBounceEnvTarget(this.renderer, {
      skyZenith: '#5f94c9',
      skyHorizon: '#cadbe8',
      biomeTintHex: '#7b8868',
      timeOfDay: 'day',
      sunDirection: [0.55, 0.72, 0.42],
    });
    this.scene.environment = fallbackTarget.texture;
    this.ibl = createSolavisHdriIblController({
      hdriUrl: '/assets/atlas/env/puresky_1k.hdr',
      fallbackEnvMap: fallbackTarget.texture,
      fallbackEnvTarget: fallbackTarget,
    });
    this.ibl.loadHdri(this.renderer, this.scene);

    this.dynRes = new SolavisDynamicResolutionController(this.renderer, {
      qualityTier: tier,
      minScale: 0.7,
      targetFrameTimeMs: 20,
      isSoftwareWebGl: this.engine.isSoftwareWebGl(),
    });

    this.bindEvents(options.canvas);
    this.resize(options.canvas.clientWidth || 1280, options.canvas.clientHeight || 720);
    this.startLoop();
  }

  setPreset(presetId: AtlasGraphicsPresetId): void {
    if (presetId === this.presetId) return;
    this.presetId = presetId;
    const tier = TIER_BY_PRESET[presetId];
    this.engine.setQualityTier(tier);
    this.dynRes.setQualityTier(tier);
    this.csm.dispose();
    this.csm = new SolavisCsmController({
      camera: this.camera,
      parent: this.scene,
      qualityTier: tier,
      isSoftwareWebGl: this.engine.isSoftwareWebGl(),
      lightDirection: this.sunVector.clone().negate(),
      lightColor: '#fff2da',
      lightIntensity: 2.45,
      maxFar: 3200,
      followExtent: 1600,
      shadowMapSize: tier === 'high' ? 2048 : 1024,
      cascades: tier === 'high' ? 3 : tier === 'balanced' ? 2 : 1,
    });
    for (const light of this.csm.getLights()) {
      light.castShadow = !this.engine.isSoftwareWebGl() && tier !== 'lite';
    }
    this.renderDirty = true;
    if (this.lastBlueprint) {
      void this.loadBlueprint(this.lastBlueprint, this.lastIsPlayerView);
    }
  }

  async loadBlueprint(bp: CityBlueprintV1, isPlayerView: boolean): Promise<void> {
    this.lastBlueprint = bp;
    this.lastIsPlayerView = isPlayerView;
    const seq = ++this.loadSeq;
    this.ready = false;
    this.renderDirty = true;
    this.onProjectedPins?.([]);
    const budget = BUDGET_BY_PRESET[this.presetId];
    const isSoftware = this.engine.isSoftwareWebGl();
    const maxLots = isSoftware ? Math.min(1200, budget.lots) : budget.lots;
    const compiled = compileCityBlueprintTo3d(bp, {
      resolution: 512,
      isPlayerView,
      maxLots,
    });
    this.compiled = compiled;
    this.clearSceneLayers();

    // Pass projected `compiled` (NEVER raw `bp`) so gmOnly assets never leak into style inference.
    const assetSet = resolveCompiledCityAssetSet(compiled);
    this.terrainResult = buildCompiledCityTerrainGroup({
      compiled,
      stylePack: assetSet.realm.stylePack,
      wallStyle: assetSet.wallStyle,
      maxTerrainMeshRes: isSoftware ? Math.min(192, budget.terrain) : budget.terrain,
      pbrMapCache: this.pbrMapCache,
    });
    this.scene.add(this.terrainResult.group);
    this.setCameraPreset('overview', true);
    this.renderDirty = true;
    this.emitStats();

    const mounted = await mountCompiledCityAssets({
      compiled,
      assetCache: this.assetCache,
      pbrMapCache: this.pbrMapCache,
      maxLots,
      lodGameInnerRadiusM: isSoftware ? 320 : budget.innerR,
      isCancelled: () => this.disposed || seq !== this.loadSeq,
    });
    if (this.disposed || seq !== this.loadSeq) {
      mounted.dispose();
      return;
    }
    this.mountedAssets = mounted;
    this.scene.add(mounted.group);
    this.ready = true;
    this.renderDirty = true;
    this.emitStats();
  }

  setCameraPreset(preset: City3dCameraPreset, instant = false): void {
    const c = this.compiled;
    if (!c) return;
    if (preset === 'overview') {
      const span = Math.max(c.heightfield.widthM, c.heightfield.heightM);
      this.desiredTarget.set(0, c.heightfield.baseUrbanY, 0);
      this.desiredDistance = span * 1.32;
      this.desiredYaw = 0;
      this.desiredPitch = 1.28; // High bird's-eye closely matching 2D North-up orientation
    } else if (preset === 'bridge' && c.bridges.length > 0) {
      const b = c.bridges[0]!;
      this.desiredTarget.set(b.wx, c.heightfield.waterLevel + 4, b.wz);
      this.desiredDistance = Math.max(150, b.lenM * 2.15);
      this.desiredYaw = b.rotY + 0.55;
      this.desiredPitch = 0.44;
    } else if (c.landmarks.length > 0) {
      const lm = c.landmarks[0]!;
      this.desiredTarget.set(lm.wx, lm.groundY + 14, lm.wz);
      this.desiredDistance = 260;
      this.desiredYaw = 0.65;
      this.desiredPitch = 0.46;
    }
    if (instant) {
      this.target.copy(this.desiredTarget);
      this.distance = this.desiredDistance;
      this.yaw = this.desiredYaw;
      this.pitch = this.desiredPitch;
      this.applyCamera();
    }
    this.renderDirty = true;
  }

  setCameraAngles(params: {
    readonly targetX?: number;
    readonly targetY?: number;
    readonly targetZ?: number;
    readonly distance?: number;
    readonly yaw?: number;
    readonly pitch?: number;
  }): void {
    if (typeof params.targetX === 'number') { this.target.x = params.targetX; this.desiredTarget.x = params.targetX; }
    if (typeof params.targetY === 'number') { this.target.y = params.targetY; this.desiredTarget.y = params.targetY; }
    if (typeof params.targetZ === 'number') { this.target.z = params.targetZ; this.desiredTarget.z = params.targetZ; }
    if (typeof params.distance === 'number') {
      const d = Math.max(60, Math.min(4800, params.distance));
      this.distance = d;
      this.desiredDistance = d;
    }
    if (typeof params.yaw === 'number') { this.yaw = params.yaw; this.desiredYaw = params.yaw; }
    if (typeof params.pitch === 'number') {
      const p = Math.max(0.22, Math.min(1.48, params.pitch));
      this.pitch = p;
      this.desiredPitch = p;
    }
    this.applyCamera();
    this.renderDirty = true;
  }

  focusBlueprintPoint(bx: number, by: number, distance = 220, pitch = 0.52): void {
    const c = this.compiled;
    if (!c) return;
    const wx = (bx - c.boundsWidthCu * 0.5) * c.heightfield.metersPerCu;
    const wz = (by - c.boundsHeightCu * 0.5) * c.heightfield.metersPerCu;
    const wy = c.heightfield.sampleHeight(wx, wz);
    this.desiredTarget.set(wx, Math.max(c.heightfield.waterLevel, wy) + 6, wz);
    this.desiredDistance = Math.max(60, Math.min(3500, distance));
    this.desiredPitch = Math.max(0.22, Math.min(1.48, pitch));
    this.renderDirty = true;
  }

  getStats(): City3dRuntimeStats | null {
    const c = this.compiled;
    if (!c) return null;
    return {
      slug: c.slug,
      name: c.name,
      resolution: c.heightfield.resolution,
      widthM: c.heightfield.widthM,
      heightM: c.heightfield.heightM,
      lakeCells: c.heightfield.lakeCells,
      canalCells: c.heightfield.canalCells,
      islandCells: c.heightfield.islandCells,
      streets: c.streets.length,
      plazas: c.plazas.length,
      bridgesCompiled: c.bridges.length,
      bridgesPlaced: this.mountedAssets?.bridgesPlaced ?? 0,
      landmarksCompiled: c.landmarks.length,
      landmarksPlaced: this.mountedAssets?.landmarksPlaced ?? 0,
      lotsCompiled: c.lots.length,
      lotsPlaced: this.mountedAssets?.lotsPlaced ?? 0,
      treesPlaced: this.mountedAssets?.treesPlaced ?? 0,
      missingAssets: this.mountedAssets?.missingAssets ?? [],
      ready: this.ready,
    };
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderDirty = true;
    // Repaint synchronously so Split/resize never shows a cleared blank WebGL frame.
    if (this.compiled && !this.engine.isContextLost()) {
      this.applyCamera();
      this.renderer.render(this.scene, this.camera);
      this.renderDirty = false;
      this.lastRenderMs = performance.now();
      this.projectPins(this.lastRenderMs);
    }
  }

  private clearSceneLayers(): void {
    if (this.mountedAssets) {
      this.scene.remove(this.mountedAssets.group);
      this.mountedAssets.dispose();
      this.mountedAssets = null;
    }
    if (this.terrainResult) {
      this.scene.remove(this.terrainResult.group);
      this.terrainResult.dispose();
      this.terrainResult = null;
    }
  }

  private emitStats(): void {
    const s = this.getStats();
    if (s) this.onStats?.(s);
  }

  private applyCamera(): void {
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    this.camera.position.set(
      this.target.x + sy * cp * this.distance,
      this.target.y + sp * this.distance,
      this.target.z + cy * cp * this.distance,
    );
    this.camera.lookAt(this.target);
  }

  private projectPins(nowMs: number): void {
    if (!this.onProjectedPins || !this.compiled || nowMs - this.lastPinMs < 60) return;
    this.lastPinMs = nowMs;
    const w = this.renderer.domElement.clientWidth || 1;
    const h = this.renderer.domElement.clientHeight || 1;
    const out: City3dProjectedPin[] = [];
    for (const lm of this.compiled.landmarks) {
      this.projVec.set(lm.wx, lm.groundY + 26, lm.wz).project(this.camera);
      const visible =
        this.projVec.z >= -1 &&
        this.projVec.z <= 1 &&
        this.projVec.x >= -1.04 &&
        this.projVec.x <= 1.04 &&
        this.projVec.y >= -1.04 &&
        this.projVec.y <= 1.04;
      out.push({
        id: lm.id,
        pin: lm.pin,
        name: lm.name,
        role: lm.role,
        district: lm.district,
        gmOnly: lm.gmOnly,
        x: (this.projVec.x * 0.5 + 0.5) * w,
        y: (-this.projVec.y * 0.5 + 0.5) * h,
        visible,
      });
    }
    this.onProjectedPins(out);
  }

  private startLoop(): void {
    const tick = (nowMs: number): void => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      const rawDt = Math.max(0.001, (nowMs - this.lastFrameMs) * 0.001);
      this.lastFrameMs = nowMs;
      const elapsedSec = (nowMs - this.startMs) * 0.001;

      stepSolavisClampedDelta(rawDt, (dt) => {
        const moveSpeed = this.distance * 0.65 * dt;
        const forwardX = -Math.sin(this.yaw);
        const forwardZ = -Math.cos(this.yaw);
        const rightX = Math.cos(this.yaw);
        const rightZ = -Math.sin(this.yaw);
        if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) {
          this.desiredTarget.x += forwardX * moveSpeed;
          this.desiredTarget.z += forwardZ * moveSpeed;
        }
        if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) {
          this.desiredTarget.x -= forwardX * moveSpeed;
          this.desiredTarget.z -= forwardZ * moveSpeed;
        }
        if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) {
          this.desiredTarget.x -= rightX * moveSpeed;
          this.desiredTarget.z -= rightZ * moveSpeed;
        }
        if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) {
          this.desiredTarget.x += rightX * moveSpeed;
          this.desiredTarget.z += rightZ * moveSpeed;
        }
      });

      const dt = Math.min(0.1, rawDt);
      const cameraMoving =
        this.dragMode !== 'none' ||
        this.pressedKeys.size > 0 ||
        this.target.distanceToSquared(this.desiredTarget) > 0.04 ||
        Math.abs(this.distance - this.desiredDistance) > 0.25 ||
        Math.abs(this.yaw - this.desiredYaw) > 0.004 ||
        Math.abs(this.pitch - this.desiredPitch) > 0.004;

      if (this.engine.isSoftwareWebGl() && !this.renderDirty && !cameraMoving && nowMs - this.lastRenderMs < 1500) {
        return;
      }

      const damp = 1 - Math.exp(-dt * 9);
      this.target.lerp(this.desiredTarget, damp);
      if (this.compiled) {
        const hw = this.compiled.heightfield.widthM * 0.65;
        const hh = this.compiled.heightfield.heightM * 0.65;
        this.desiredTarget.x = Math.max(-hw, Math.min(hw, this.desiredTarget.x));
        this.desiredTarget.z = Math.max(-hh, Math.min(hh, this.desiredTarget.z));
        this.target.x = Math.max(-hw, Math.min(hw, this.target.x));
        this.target.z = Math.max(-hh, Math.min(hh, this.target.z));
      }
      this.distance += (this.desiredDistance - this.distance) * damp;
      this.yaw += (this.desiredYaw - this.yaw) * damp;
      this.pitch += (this.desiredPitch - this.pitch) * damp;
      this.applyCamera();

      this.csm.update(this.target);
      this.terrainResult?.updateWater(elapsedSec);
      syncNatureShaderUniforms(elapsedSec, this.sunVector, 0xfff2da, 0.14);

      if (!this.engine.isSoftwareWebGl()) {
        this.dynRes.recordFrame(dt * 1000);
      }
      this.renderer.render(this.scene, this.camera);
      this.renderDirty = false;
      this.lastRenderMs = performance.now();
      this.projectPins(this.lastRenderMs);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private bindEvents(canvas: HTMLCanvasElement): void {
    const onPointerDown = (e: PointerEvent): void => {
      this.dragMoved = false;
      this.lastPtrX = e.clientX;
      this.lastPtrY = e.clientY;
      this.dragMode = e.button === 2 || e.shiftKey || e.altKey ? 'orbit' : 'pan';
      canvas.setPointerCapture?.(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent): void => {
      if (this.dragMode === 'none') return;
      const dx = e.clientX - this.lastPtrX;
      const dy = e.clientY - this.lastPtrY;
      this.lastPtrX = e.clientX;
      this.lastPtrY = e.clientY;
      if (Math.hypot(dx, dy) > 1.5) this.dragMoved = true;
      if (this.dragMode === 'orbit') {
        this.desiredYaw -= dx * 0.006;
        this.desiredPitch = Math.max(0.22, Math.min(1.48, this.desiredPitch + dy * 0.005));
      } else {
        const panScale = this.distance * 0.0014;
        const rx = Math.cos(this.yaw);
        const rz = -Math.sin(this.yaw);
        const fx = -Math.sin(this.yaw);
        const fz = -Math.cos(this.yaw);
        this.desiredTarget.x -= rx * dx * panScale - fx * dy * panScale;
        this.desiredTarget.z -= rz * dx * panScale - fz * dy * panScale;
      }
      this.renderDirty = true;
    };
    const onPointerUp = (e: PointerEvent): void => {
      if (!this.dragMoved && this.dragMode === 'pan') this.pickAt(canvas, e.clientX, e.clientY);
      this.dragMode = 'none';
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };
    const onPointerCancel = (e: PointerEvent): void => {
      this.dragMode = 'none';
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };
    const onBlur = (): void => {
      this.dragMode = 'none';
      this.pressedKeys.clear();
    };
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const factor = Math.exp(Math.sign(e.deltaY) * Math.min(0.25, Math.abs(e.deltaY) * 0.002));
      this.desiredDistance = Math.max(60, Math.min(4800, this.desiredDistance * factor));
      this.renderDirty = true;
    };
    const onCtxMenu = (e: MouseEvent): void => e.preventDefault();
    const NAV_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!NAV_KEYS.has(e.code) || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        t?.isContentEditable ||
        t?.closest?.('[role="dialog"], [data-city-blueprint-modal], [data-city-blueprint-panel]') ||
        document.querySelector('[role="dialog"], [data-city-blueprint-modal]')
      ) {
        return;
      }
      this.pressedKeys.add(e.code);
      this.renderDirty = true;
    };
    const onKeyUp = (e: KeyboardEvent): void => { this.pressedKeys.delete(e.code); };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('lostpointercapture', onPointerCancel);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onCtxMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    this.cleanupListeners = () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('lostpointercapture', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onCtxMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }

  private cleanupListeners: () => void = () => {};

  private pickAt(canvas: HTMLCanvasElement, clientX: number, clientY: number): void {
    if (!this.onPickBuilding || !this.mountedAssets || this.mountedAssets.pickableMeshes.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    this.ptrNdc.set(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1);
    this.raycaster.setFromCamera(this.ptrNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.mountedAssets.pickableMeshes, false);
    if (hits.length === 0) { this.onPickBuilding(null); return; }
    const first = hits[0]!;
    const list = first.object.userData.city3dHits as readonly TerraConaBuildingPickHit[] | undefined;
    const hit = list && typeof first.instanceId === 'number' ? list[first.instanceId] ?? null : null;
    this.onPickBuilding(hit);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadSeq += 1;
    cancelAnimationFrame(this.rafId);
    this.cleanupListeners();
    this.clearSceneLayers();
    this.assetCache.dispose();
    this.pbrMapCache.dispose();
    this.csm.dispose();
    this.ibl.dispose(this.scene);
    this.dynRes.dispose();
    this.engine.dispose();
  }
}
