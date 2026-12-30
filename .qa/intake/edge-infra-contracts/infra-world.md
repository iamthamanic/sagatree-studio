# Infrastructure contract: world

**Status: SPEC; current branch source verified.** Implementation issue: **#812**.

Source baseline: `3c6c97bdeac822b8c4d1489ec4b1ef5825d6f248`. **Live backend verified: false. Successor parity verified: false.** Required acceptance tests below are specifications, not executed test results. No architecture gate is approved by this contract.

Exact AST snapshot: [infra-world.json](source-contracts/infra-world.json) (SHA-256 `8de8d493f8c9caf2e81331d7788cac42c7f6c2079666866b990f0b0a2e4f3c01`). The snapshot includes complete source declarations and operation expressions; no list is truncated.

## Facade behavior and authorization boundary

World profiles and17 world/atlas/place RPCs, item/NPC definition reads, world-atlas image storage and world-map-pins uploads. Class-field this.tableName resolves to world_profiles.

Owner/editor read differs from saga-player reveal projection; preserve p_saga_public_id,p_player_view and no private catalog/map/layer/title exposure.

The adapter establishes request/filter behavior. Server permission and rollback guarantees require the linked effective SQL/RLS contracts and backend fixtures; a source-only adapter review does not prove a live RLS policy.

## Complete backend inventory

RPCs (0): none.

Tables (0): none.

Storage buckets (0): none.

Edge invokes (0): none.

Realtime call sites: 0. Direct fetch sites: 1. Explicit auth/helper sites: 0.

## Complete implementation dependencies

| Kind | Contract dependency | Implementation issue | Additional policy/group |
|---|---|---|---|
| infra | `media` | #805 |  |

## Acceptance and negative tests (required, not executed)

- Create world/node/maps; edit/rename/reparent/duplicate/archive/delete with consequence preview and reload into DB-backed tree.
- Player sees only explicitly revealed map/place projection for the selected saga; owner without GM privileges follows actual per-RPC policy.
- Map pin upload uses storage bucket (not a table); every17 RPC dependency and profile CRUD transport ready before facade cutover.

## Observed source defects and explicit successor decisions

None in the reviewed source.

## All backend calls, arguments, filters and result handling

### fetch: url

`src/infrastructure/world/city-blueprint/city-blueprint-loader.ts:133` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, { signal, credentials: 'same-origin' })
```

Enclosing operation: `src/infrastructure/world/city-blueprint/city-blueprint-loader.ts:132`; complete request/default/result/error logic is in the declarations below and the snapshot.

## Complete public declarations and facade operation contracts

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-camera.ts:10

```ts
export type R01bCameraMode = 'ortho-topdown' | 'diorama-oblique' | 'perspective';
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-camera.ts:12

```ts
export type R01bView = {
  readonly mode: R01bCameraMode;
  /** Canvas x (world x). */
  readonly x: number;
  /** Canvas y (world z). */
  readonly z: number;
  /** Half view height in world units (custom runtime `cameraState.span`). */
  readonly span: number;
  readonly yawRad: number;
  readonly pitchRad: number;
};
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-camera.ts:24

```ts
export type R01bCameraRig = {
  readonly eye: readonly [number, number, number];
  readonly at: readonly [number, number, number];
  readonly up: readonly [number, number, number];
  /** Eye → focus distance used by the custom runtime (`d`). */
  readonly distance: number;
  readonly near: number;
  readonly far: number;
  readonly perspective: boolean;
  readonly fovYDeg: number;
  /** Ortho half extents (only meaningful when `perspective` is false). */
  readonly halfHeight: number;
  readonly halfWidth: number;
};
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-camera.ts:44

```ts
export function r01bClampPitch(mode: R01bCameraMode, pitch: number): number {
  if (mode === 'ortho-topdown') return Math.PI / 2;
  if (mode === 'diorama-oblique') return clamp(pitch, 0.61, 1.22);
  return clamp(pitch, 0.35, 1.35);
}
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-camera.ts:51

```ts
export function r01bCameraRig(view: R01bView, aspect: number): R01bCameraRig {
  const safeAspect = Math.max(0.2, aspect);
  const pitch = r01bClampPitch(view.mode, view.pitchRad);
  const forward: readonly [number, number] = [Math.sin(view.yawRad), Math.cos(view.yawRad)];
  const perspective = view.mode === 'perspective';
  const distance = view.span * (perspective ? 2.4 : 3.0);
  const at: readonly [number, number, number] = [view.x, 0, view.z];
  const topdown = view.mode === 'ortho-topdown';
  const eye: readonly [number, number, number] = topdown
    ? [view.x, distance + 5, view.z]
    : [
        view.x + forward[0] * Math.cos(pitch) * distance,
        Math.sin(pitch) * distance + 5,
        view.z + forward[1] * Math.cos(pitch) * distance,
      ];
  const up: readonly [number, number, number] = topdown ? [-forward[0], 0, -forward[1]] : [0, 1, 0];
  return {
    eye,
    at,
    up,
    distance,
    near: perspective ? Math.max(0.2, distance * 0.02) : 0.1,
    far: Math.max(8000, distance * 4 + 200),
    perspective,
    fovYDeg: 50,
    halfHeight: view.span,
    halfWidth: view.span * safeAspect,
  };
}
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-camera.ts:82

```ts
export function r01bFogBand(
  rig: R01bCameraRig,
  look: 'outdoor' | 'indoor',
): { readonly near: number; readonly far: number } {
  const d = rig.distance;
  // V8 ratios (city 18..40 @ d=22, crypt 13..32): fog starts behind the focus point.
  return look === 'indoor' ? { near: d * 0.95, far: d * 2.6 } : { near: d * 0.9, far: d * 3.2 };
}
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-harness.ts:15

```ts
export type R01bHarnessFrameStats = {
  readonly p50: number;
  readonly p95: number;
  readonly frames: number;
  /** Raw rAF deltas (ms) so callers can use the same percentile rule as ATL3-V01. */
  readonly deltas: readonly number[];
};
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-harness.ts:23

```ts
export type R01bHarnessApi = {
  readonly create: (opts: {
    readonly canvasId: string;
    readonly quality: R01bQuality;
    readonly atlas: R01bPbrAtlas;
  }) => Promise<{ readonly coldLoadMs: number; readonly textureDecodeMs: number }>;
  readonly setDoc: (raw: unknown, mapScale: R01bMapScale, look: R01bLook) => { readonly ok: boolean; readonly ids: number };
  readonly first: (view: R01bView) => { readonly shaderCompileMs: number; readonly firstFrameMs: number; readonly sceneBuildMs: number };
  readonly render: (view: R01bView) => R01bRenderInfo;
  readonly frames: (view: R01bView, count: number) => Promise<R01bHarnessFrameStats>;
  readonly ids: () => string[];
  readonly centroidOf: (id: string) => [number, number, number] | null;
  readonly pick: (px: number, py: number) => string | null;
  readonly project: (x: number, y: number, z: number) => [number, number];
  readonly contextLossRoundTrip: (view: R01bView) => Promise<{ readonly lost: boolean; readonly restored: boolean; readonly restoreMs: number; readonly info: R01bRenderInfo }>;
  readonly heapMb: () => number | null;
  /** Edge case "Ladefehler": a corrupt PBR texture must reject (no hang, no partial scene). */
  readonly loadErrorProbe: (atlas: R01bPbrAtlas) => Promise<{ readonly rejected: boolean; readonly ms: number; readonly message: string }>;
  readonly dispose: () => void;
};
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts:26

```ts
export type R01bQuality = 'high' | 'balanced';
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts:27

```ts
export type R01bPbrTextureSet = { readonly map: string; readonly normal: string; readonly rough: string };
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts:28

```ts
export type R01bPbrAtlas = Readonly<Record<R01bPbrKind, R01bPbrTextureSet>>;
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts:30

```ts
export type R01bRenderInfo = {
  readonly calls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
  readonly programs: number;
};
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts:38

```ts
export type R01bLoadTimings = {
  readonly textureDecodeMs: number;
  readonly sceneBuildMs: number;
  readonly shaderCompileMs: number;
  readonly firstFrameMs: number;
};
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts:134

```ts
export class R01bThreePoc {
  private readonly solavisEngine: SolavisEngine;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly root = new THREE.Group();
  private readonly hemi = new THREE.HemisphereLight();
  private readonly sun = new THREE.DirectionalLight();
  private readonly fill = new THREE.DirectionalLight();
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = new THREE.PerspectiveCamera();
  private readonly pbr = new Map<R01bPbrKind, { map: THREE.Texture; normal: THREE.Texture; rough: THREE.Texture }>();
  private readonly materials = new Map<R01bSurfaceKey, THREE.MeshStandardMaterial>();
  private readonly water: THREE.ShaderMaterial;
  private readonly halo: THREE.SpriteMaterial;
  private readonly pickables: THREE.Mesh[] = [];
  private plan: R01bScenePlan | null = null;
  private doc: UnifiedCanvasDoc | null = null;
  private rig: R01bCameraRig | null = null;
  private sceneKey = '';
  private lastSceneBuildMs = 0;
  private contextLost = false;
  readonly timings: { textureDecodeMs: number; sceneBuildMs: number; shaderCompileMs: number; firstFrameMs: number } = {
    textureDecodeMs: 0, sceneBuildMs: 0, shaderCompileMs: 0, firstFrameMs: 0,
  };

  constructor(readonly canvas: HTMLCanvasElement, readonly quality: R01bQuality) {
    this.solavisEngine = createSolavisRenderer({
      canvas,
      qualityTier: quality === 'high' ? 'high' : 'balanced',
      antialias: quality === 'high',
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
      maxPixelRatio: quality === 'high' ? 1.65 : 1,
      shadowMapEnabled: true,
      shadowMapType: THREE.PCFShadowMap,
    });
    this.renderer = this.solavisEngine.renderer;
    this.sun.castShadow = true;
    const size = quality === 'high' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.radius = quality === 'high' ? 3 : 1.5;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target, this.root);
    this.water = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uTile: { value: 38 },
        uDeep: { value: new THREE.Color() },
        uShallow: { value: new THREE.Color() },
        uSky: { value: new THREE.Color() },
        uSunDir: { value: SUN_DIR.clone() },
        uFogColor: { value: new THREE.Color() },
        uFogNear: { value: 1e6 },
        uFogFar: { value: 2e6 },
      },
    });
    this.halo = new THREE.SpriteMaterial({
      map: torchHaloTexture(),
      color: 0xffb36b,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    canvas.addEventListener('webglcontextlost', () => { this.contextLost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.contextLost = false; });
  }

  get isContextLost(): boolean {
    return this.contextLost;
  }

  async loadAtlas(atlas: R01bPbrAtlas): Promise<void> {
    const t0 = performance.now();
    const loader = new THREE.TextureLoader();
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    await Promise.all(
      R01B_PBR_KINDS.map(async (kind) => {
        const set = atlas[kind];
        const [map, normal, rough] = await Promise.all([
          loadTexture(loader, set.map, true, aniso),
          loadTexture(loader, set.normal, false, aniso),
          loadTexture(loader, set.rough, false, aniso),
        ]);
        this.pbr.set(kind, { map, normal, rough });
      }),
    );
    this.timings.textureDecodeMs = performance.now() - t0;
  }

  private material(key: R01bSurfaceKey): THREE.MeshStandardMaterial {
    const hit = this.materials.get(key);
    if (hit) return hit;
    const spec = R01B_SURFACES[key];
    const m = new THREE.MeshStandardMaterial({ color: spec.color, roughness: spec.roughness, metalness: 'metalness' in spec ? spec.metalness : 0 });
    const tex = spec.pbr ? this.pbr.get(spec.pbr) : undefined;
    if (tex) {
      m.map = tex.map;
      m.normalMap = tex.normal;
      m.roughnessMap = tex.rough;
      m.normalScale.set(spec.normalScale, spec.normalScale);
    }
    if ('emissive' in spec) {
      m.emissive = new THREE.Color(spec.emissive);
      m.emissiveIntensity = 2.2;
      m.toneMapped = false;
    }
    this.materials.set(key, m);
    return m;
  }

  /** Read-only: swap the canonical doc (e.g. after a 2D edit captured from the product). */
  setDoc(doc: UnifiedCanvasDoc, mapScale: R01bMapScale, look: R01bLook): void {
    this.doc = doc;
    this.sceneKey = '';
    this.plan = null;
    this.mapScale = mapScale;
    this.look = look;
  }
  private mapScale: R01bMapScale = 'settlement';
  private look: R01bLook = 'outdoor';

  private clearRoot(): void {
    for (const child of [...this.root.children]) {
      this.root.remove(child);
      if (child instanceof THREE.Mesh) child.geometry.dispose();
      if (child instanceof THREE.PointLight) child.dispose();
      // Sprites share one material/texture (disposed in dispose()).
    }
    this.pickables.length = 0;
  }

  /** (Re)build meshes when doc / LOD stride changes — mirrors the runtime fingerprint rebuild. */
  private ensureScene(view: R01bView): void {
    const doc = this.doc;
    if (!doc) throw new Error('R01B PoC: no doc');
    const span = view.span;
    const lodKey = span >= 280 ? 'far' : span >= 90 ? 'mid' : 'near';
    const key = `${lodKey}|${this.mapScale}|${this.look}|${this.quality}`;
    if (key === this.sceneKey && this.plan) return;
    const t0 = performance.now();
    this.clearRoot();
    const plan = buildR01bScenePlan(doc, { mapScale: this.mapScale, look: this.look, span, fullDetail: this.quality === 'high' });
    for (const [key2, builder] of plan.builders) {
      if (builder.triangleCount === 0) continue;
      const mesh = new THREE.Mesh(builder.build(), this.material(key2));
      const flat = key2.startsWith('sheet') || key2.startsWith('floor');
      mesh.castShadow = !flat;
      mesh.receiveShadow = true;
      mesh.userData.triIds = builder.triIds;
      mesh.name = `r01b:${key2}`;
      this.root.add(mesh);
      this.pickables.push(mesh);
    }
    if (plan.water.triangleCount > 0) {
      const mesh = new THREE.Mesh(plan.water.build(), this.water);
      mesh.userData.triIds = plan.water.triIds;
      mesh.name = 'r01b:water';
      mesh.renderOrder = 2;
      this.root.add(mesh);
      this.pickables.push(mesh);
    }
    if (plan.terrain) {
      const mats = plan.terrain.groups.map((g) => this.material(g.surface));
      plan.terrain.groups.forEach((g, i) => plan.terrain?.geometry.addGroup(g.start, g.count, i));
      const mesh = new THREE.Mesh(plan.terrain.geometry, mats);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = 'r01b:terrain';
      this.root.add(mesh);
    }
    if (plan.doorInstances.matrices.length) {
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.material('wood-dark'), plan.doorInstances.matrices.length);
      plan.doorInstances.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.userData.instanceIds = plan.doorInstances.ids;
      inst.name = 'r01b:doors';
      this.root.add(inst);
      this.pickables.push(inst);
    }
    const torchColor = new THREE.Color(0xffa858);
    for (const t of plan.torches) {
      const light = new THREE.PointLight(torchColor, 1.65 * (t.radius / 4) ** 2 * (this.look === 'indoor' ? 1 : 0.35), t.radius, 2);
      light.position.copy(t.position);
      light.name = `r01b:torch:${t.id}`;
      this.root.add(light);
      const sprite = new THREE.Sprite(this.halo);
      sprite.position.copy(t.position);
      sprite.scale.setScalar(t.radius * 0.32);
      sprite.renderOrder = 3;
      sprite.name = `r01b:halo:${t.id}`;
      this.root.add(sprite);
    }
    this.plan = plan;
    this.sceneKey = key;
    this.lastSceneBuildMs = performance.now() - t0;
    this.timings.sceneBuildMs = this.lastSceneBuildMs;
  }

  private applyView(view: R01bView): void {
    const w = this.canvas.clientWidth || this.canvas.width, h = this.canvas.clientHeight || this.canvas.height;
    this.renderer.setSize(w, h, false);
    const aspect = w / Math.max(1, h);
    const rig = r01bCameraRig(view, aspect);
    this.rig = rig;
    if (rig.perspective) {
      const cam = this.camera instanceof THREE.PerspectiveCamera ? this.camera : new THREE.PerspectiveCamera();
      cam.fov = rig.fovYDeg;
      cam.aspect = aspect;
      cam.near = rig.near;
      cam.far = rig.far;
      this.camera = cam;
    } else {
      const cam = this.camera instanceof THREE.OrthographicCamera ? this.camera : new THREE.OrthographicCamera();
      cam.left = -rig.halfWidth;
      cam.right = rig.halfWidth;
      cam.top = rig.halfHeight;
      cam.bottom = -rig.halfHeight;
      cam.near = rig.near;
      cam.far = rig.far;
      this.camera = cam;
    }
    this.camera.position.set(rig.eye[0], rig.eye[1], rig.eye[2]);
    this.camera.up.set(rig.up[0], rig.up[1], rig.up[2]);
    this.camera.lookAt(rig.at[0], rig.at[1], rig.at[2]);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);

    const look = LOOKS[this.look];
    const at = new THREE.Vector3(rig.at[0], rig.at[1], rig.at[2]);
    this.scene.background = new THREE.Color(look.background);
    const band = r01bFogBand(rig, this.look);
    this.scene.fog = new THREE.Fog(look.background, band.near, band.far);
    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemi;
    this.sun.color.set(look.sun);
    this.sun.intensity = look.sunI;
    this.fill.color.set(look.fill);
    this.fill.intensity = look.fillI;
    this.renderer.toneMappingExposure = look.exposure;
    // Shadow frustum fitted to the visible ground (perspective sees further than ortho).
    const ext = view.span * aspect * (rig.perspective ? 2.2 : 1.35);
    const reach = rig.distance * 1.5 + 600;
    this.sun.position.copy(at).addScaledVector(SUN_DIR, reach);
    this.sun.target.position.copy(at);
    this.fill.position.copy(at).addScaledVector(FILL_DIR, reach);
    this.fill.target.position.copy(at);
    const sc = this.sun.shadow.camera;
    sc.left = -ext;
    sc.right = ext;
    sc.top = ext;
    sc.bottom = -ext;
    sc.near = 1;
    sc.far = reach * 2 + 400;
    sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = ((ext * 2) / this.sun.shadow.mapSize.x) * 1.2;
    this.sun.target.updateMatrixWorld();
    this.fill.target.updateMatrixWorld();

    const u = this.water.uniforms;
    u.uDeep.value.set(look.deep);
    u.uShallow.value.set(look.shallow);
    u.uSky.value.set(look.sky);
    u.uFogColor.value.set(look.background);
    u.uFogNear.value = band.near;
    u.uFogFar.value = band.far;
  }

  /** Render one frame. Returns ms spent in scene build (0 when cached). */
  render(view: R01bView, timeSec = 0): number {
    const before = this.sceneKey;
    this.ensureScene(view);
    this.applyView(view);
    this.water.uniforms.uTime.value = timeSec;
    this.renderer.render(this.scene, this.camera);
    return before === this.sceneKey ? 0 : this.lastSceneBuildMs;
  }

  /** First render incl. explicit shader compile timing (cold-load evidence). */
  firstRender(view: R01bView): void {
    const t0 = performance.now();
    this.ensureScene(view);
    this.applyView(view);
    const c0 = performance.now();
    this.renderer.compile(this.scene, this.camera);
    this.timings.shaderCompileMs = performance.now() - c0;
    this.renderer.render(this.scene, this.camera);
    const gl = this.renderer.getContext();
    gl.finish();
    this.timings.firstFrameMs = performance.now() - t0;
  }

  info(): R01bRenderInfo {
    const i = this.renderer.info;
    return {
      calls: i.render.calls,
      triangles: i.render.triangles,
      geometries: i.memory.geometries,
      textures: i.memory.textures,
      programs: i.programs?.length ?? 0,
    };
  }

  /** Canonical ids present in the Three scene (2D↔3D id stability evidence). */
  ids(): string[] {
    return [...(this.plan?.ids ?? [])].sort();
  }

  /** Position of an id's first triangle centroid / instance (edit-path evidence). */
  centroidOf(id: string): [number, number, number] | null {
    for (const mesh of this.pickables) {
      const triIds: unknown = mesh.userData.triIds;
      if (!Array.isArray(triIds)) continue;
      const pos = mesh.geometry.getAttribute('position');
      let sx = 0, sy = 0, sz = 0, n = 0;
      triIds.forEach((t, tri) => {
        if (t !== id) return;
        for (let k = 0; k < 3; k += 1) {
          sx += pos.getX(tri * 3 + k);
          sy += pos.getY(tri * 3 + k);
          sz += pos.getZ(tri * 3 + k);
          n += 1;
        }
      });
      if (n) return [sx / n, sy / n, sz / n];
    }
    return null;
  }

  /** Raycast pick at canvas pixel → canonical id (camera/picking parity evidence). */
  pick(px: number, py: number): string | null {
    const w = this.canvas.clientWidth || this.canvas.width, h = this.canvas.clientHeight || this.canvas.height;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((px / w) * 2 - 1, 1 - (py / h) * 2), this.camera);
    for (const hit of ray.intersectObjects(this.pickables, false)) {
      const obj = hit.object;
      const instanceIds: unknown = obj.userData.instanceIds;
      if (Array.isArray(instanceIds) && typeof hit.instanceId === 'number') {
        const v: unknown = instanceIds[hit.instanceId];
        if (typeof v === 'string') return v;
      }
      const triIds: unknown = obj.userData.triIds;
      if (Array.isArray(triIds) && typeof hit.faceIndex === 'number') {
        const v: unknown = triIds[hit.faceIndex];
        if (typeof v === 'string' && !v.startsWith('__')) return v;
      }
    }
    return null;
  }

  /** Project world point to canvas pixels with the current camera. */
  project(x: number, y: number, z: number): [number, number] {
    const w = this.canvas.clientWidth || this.canvas.width, h = this.canvas.clientHeight || this.canvas.height;
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return [(v.x * 0.5 + 0.5) * w, (0.5 - v.y * 0.5) * h];
  }

  forceContextLoss(): void {
    this.renderer.forceContextLoss();
  }

  forceContextRestore(): void {
    this.renderer.forceContextRestore();
  }

  dispose(): void {
    this.clearRoot();
    for (const m of this.materials.values()) m.dispose();
    this.materials.clear();
    for (const t of this.pbr.values()) {
      t.map.dispose();
      t.normal.dispose();
      t.rough.dispose();
    }
    this.pbr.clear();
    this.water.dispose();
    this.halo.map?.dispose();
    this.halo.dispose();
    this.solavisEngine.dispose({ forceContextLoss: false });
  }

  get currentRig(): R01bCameraRig | null {
    return this.rig;
  }
}
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:19

```ts
export type R01bMapScale = 'world' | 'settlement' | 'interior';
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:20

```ts
export type R01bLook = 'outdoor' | 'indoor';
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:21

```ts
export const R01B_PBR_KINDS = [
  'grass', 'dirt', 'moss', 'rock', 'wall', 'wood', 'roof', 'cobble', 'plaster', 'gravel',
] as const;
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:24

```ts
export type R01bPbrKind = (typeof R01B_PBR_KINDS)[number];
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:38

```ts
export const R01B_SURFACES = {
  'terrain-grass': { pbr: 'grass', color: '#ffffff', roughness: 0.97, normalScale: 0.63, tile: 70 },
  'terrain-shore': { pbr: 'gravel', color: '#e5d9c1', roughness: 0.93, normalScale: 0.51, tile: 50 },
  'terrain-bed': { pbr: 'gravel', color: '#75938a', roughness: 0.87, normalScale: 0.56, tile: 50 },
  'terrain-cliff': { pbr: 'rock', color: '#a9b2a0', roughness: 0.94, normalScale: 0.77, tile: 60 },
  'sheet-outdoor': { pbr: 'grass', color: '#c9d6b5', roughness: 0.97, normalScale: 0.5, tile: 70 },
  'sheet-indoor': { pbr: 'rock', color: '#4d565a', roughness: 0.96, normalScale: 0.7, tile: 60 },
  'floor-cobble': { pbr: 'cobble', color: '#d2c9b2', roughness: 0.9, normalScale: 0.68, tile: 34 },
  'floor-stone': { pbr: 'cobble', color: '#a8a59a', roughness: 0.92, normalScale: 0.72, tile: 30 },
  'floor-wood': { pbr: 'wood', color: '#d3a77b', roughness: 0.86, normalScale: 0.56, tile: 30 },
  'floor-dirt': { pbr: 'dirt', color: '#c6b18a', roughness: 0.98, normalScale: 0.58, tile: 40 },
  'floor-gravel': { pbr: 'gravel', color: '#e5d9c1', roughness: 0.93, normalScale: 0.51, tile: 40 },
  'floor-grass': { pbr: 'grass', color: '#ffffff', roughness: 0.97, normalScale: 0.63, tile: 60 },
  'floor-moss': { pbr: 'moss', color: '#a1c3a1', roughness: 0.94, normalScale: 0.56, tile: 40 },
  wall: { pbr: 'wall', color: '#ddd6bf', roughness: 0.94, normalScale: 0.58, tile: 26 },
  'wall-indoor': { pbr: 'wall', color: '#b8b19e', roughness: 0.95, normalScale: 0.66, tile: 22 },
  plaster: { pbr: 'plaster', color: '#f0dfbf', roughness: 0.97, normalScale: 0.33, tile: 22 },
  roof: { pbr: 'roof', color: '#f4c0a7', roughness: 0.85, normalScale: 0.81, tile: 18 },
  wood: { pbr: 'wood', color: '#d3a77b', roughness: 0.86, normalScale: 0.56, tile: 16 },
  'wood-dark': { pbr: 'wood', color: '#8d6a4b', roughness: 0.88, normalScale: 0.6, tile: 14 },
  rock: { pbr: 'rock', color: '#a9b2a0', roughness: 0.94, normalScale: 0.77, tile: 28 },
  leaf: { pbr: 'moss', color: '#8fbf8a', roughness: 0.94, normalScale: 0.56, tile: 18 },
  'leaf-pine': { pbr: 'moss', color: '#6f9f86', roughness: 0.94, normalScale: 0.56, tile: 18 },
  window: { pbr: null, color: '#2a3a48', roughness: 0.25, normalScale: 0, tile: 1, metalness: 0.1 },
  flame: { pbr: null, color: '#ffb35c', roughness: 1, normalScale: 0, tile: 1, emissive: '#ffa858' },
} as const satisfies Record<string, SurfaceSpec>;
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:64

```ts
export type R01bSurfaceKey = keyof typeof R01B_SURFACES;
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:67

```ts
export function r01bFloorSurface(material: string | undefined, scale: R01bMapScale): R01bSurfaceKey | 'water' {
  const m = (material ?? '').toLowerCase();
  if (m === 'wasser' || m === 'water') return 'water';
  if (m === 'holz' || m === 'wood') return 'floor-wood';
  if (m === 'pflaster' || m === 'paving') return 'floor-cobble';
  if (m === 'stein' || m === 'stone') return scale === 'interior' ? 'floor-stone' : 'floor-cobble';
  if (m === 'erde' || m === 'earth') return 'floor-dirt';
  if (m === 'sand') return 'floor-gravel';
  if (m === 'moos' || m === 'moss') return 'floor-moss';
  return 'floor-grass';
}
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:80

```ts
export class R01bGeoBuilder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly triIds: string[] = [];

  constructor(private readonly tile: number) {}

  get triangleCount(): number {
    return this.triIds.length;
  }

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, id: string, normal?: THREE.Vector3): void {
    const n = normal ?? new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (const p of [a, b, c]) {
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(n.x, n.y, n.z);
      if (ay >= ax && ay >= az) this.uvs.push(p.x / this.tile, p.z / this.tile);
      else if (az >= ax) this.uvs.push(p.x / this.tile, p.y / this.tile);
      else this.uvs.push(p.z / this.tile, p.y / this.tile);
    }
    this.triIds.push(id);
  }

  /** Append a (possibly indexed) Three geometry transformed by `matrix`. */
  geometry(source: THREE.BufferGeometry, matrix: THREE.Matrix4, id: string): void {
    const g = source.index ? source.toNonIndexed() : source.clone();
    g.applyMatrix4(matrix);
    const pos = g.getAttribute('position');
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, i);
      const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
      const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
      this.tri(a, b, c, id);
    }
    g.dispose();
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.computeBoundingSphere();
    return g;
  }
}
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:141

```ts
export type R01bScenePlan = {
  readonly builders: Map<R01bSurfaceKey, R01bGeoBuilder>;
  readonly water: R01bGeoBuilder;
  readonly terrain: {
    readonly geometry: THREE.BufferGeometry;
    readonly groups: readonly { readonly surface: R01bSurfaceKey; readonly start: number; readonly count: number }[];
    readonly stride: number;
  } | null;
  /** Door jambs + lintels as instances of one unit box (InstancedMesh). */
  readonly doorInstances: { readonly matrices: THREE.Matrix4[]; readonly ids: string[] };
  readonly torches: readonly { readonly id: string; readonly position: THREE.Vector3; readonly radius: number }[];
  readonly ids: ReadonlySet<string>;
  readonly planFingerprint: string;
  readonly look: R01bLook;
  readonly mapScale: R01bMapScale;
};
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:159

```ts
export function r01bTerrainStride(span: number, cols: number, rows: number): number {
  const preferred = span >= 280 ? 4 : span >= 90 ? 2 : 1;
  const maxTris = preferred >= 4 ? 800 : preferred >= 2 ? 2500 : 8000;
  let stride = Math.max(1, preferred);
  const estimate = (s: number): number => Math.ceil((cols - 1) / s) * Math.ceil((rows - 1) / s) * 2;
  while (estimate(stride) > maxTris && stride < Math.max(cols, rows)) stride += 1;
  return stride;
}
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:382

```ts
export type R01bSceneOptions = {
  readonly mapScale: R01bMapScale;
  readonly look: R01bLook;
  /** Camera span — drives the terrain LOD stride exactly like the custom runtime. */
  readonly span: number;
  readonly fullDetail: boolean;
};
```

### src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts:391

```ts
export function buildR01bScenePlan(doc: UnifiedCanvasDoc, opts: R01bSceneOptions): R01bScenePlan {
  const plan = buildAtlasProductGeometryPlan(doc, { mapScale: opts.mapScale });
  const builders = new Map<R01bSurfaceKey, R01bGeoBuilder>();
  const get = (k: R01bSurfaceKey): R01bGeoBuilder => {
    let b = builders.get(k);
    if (!b) {
      b = new R01bGeoBuilder(R01B_SURFACES[k].tile);
      builders.set(k, b);
    }
    return b;
  };
  const water = new R01bGeoBuilder(60);
  const ids = new Set<string>();
  const torches: { id: string; position: THREE.Vector3; radius: number }[] = [];
  const doorInstances: { matrices: THREE.Matrix4[]; ids: string[] } = { matrices: [], ids: [] };
  const up = new THREE.Vector3(0, 1, 0);

  // Sheet (non-world product maps) at y −0.5 — PRODUCT_FRAME 1000×1000.
  if (opts.mapScale !== 'world') {
    const b = get(opts.look === 'indoor' ? 'sheet-indoor' : 'sheet-outdoor');
    const y = -0.5;
    const p = (x: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    b.tri(p(0, 0), p(0, 1000), p(1000, 1000), '__sheet', up);
    b.tri(p(0, 0), p(1000, 1000), p(1000, 0), '__sheet', up);
  }

  const rooms = plan.primitives.filter((q): q is Extract<AtlasProductGeometryPrimitive, { kind: 'area' | 'room' }> => q.kind === 'area' || q.kind === 'room');
  const dyR = Math.min(0.075, 0.3 / Math.max(1, rooms.length));
  const roomMaterial = new Map(doc.rooms.map((r) => [r.id, r.material] as const));
  rooms.forEach((rm, i) => {
    const y = -0.48 + i * dyR;
    const surface = r01bFloorSurface(roomMaterial.get(rm.id), opts.mapScale);
    const b = surface === 'water' ? water : get(surface);
    for (const [ia, ib, ic] of rm.triangles) {
      const a = rm.points[ia], c = rm.points[ib], d = rm.points[ic];
      if (!a || !c || !d) continue;
      const va = new THREE.Vector3(a[0], y, a[1]), vb = new THREE.Vector3(c[0], y, c[1]), vc = new THREE.Vector3(d[0], y, d[1]);
      // Canvas winding varies — always emit an upward-facing triangle.
      const n = new THREE.Vector3().subVectors(vb, va).cross(new THREE.Vector3().subVectors(vc, va));
      if (n.y >= 0) b.tri(va, vb, vc, rm.id, up);
      else b.tri(va, vc, vb, rm.id, up);
    }
    ids.add(rm.id);
  });

  const paths = plan.primitives.filter((q): q is Extract<AtlasProductGeometryPrimitive, { kind: 'path' }> => q.kind === 'path');
  const dyS = Math.min(0.03, 0.11 / Math.max(1, paths.length));
  const strokeMaterial = new Map(doc.strokes.map((s) => [s.id, s.material] as const));
  paths.forEach((pt, i) => {
    const surface = r01bFloorSurface(strokeMaterial.get(pt.id), opts.mapScale);
    ribbon(surface === 'water' ? water : get(surface), pt.points, pt.width, -0.16 + i * dyS, pt.id);
    ids.add(pt.id);
  });

  const wallH = opts.mapScale === 'interior' ? 22 : opts.mapScale === 'settlement' ? 8 : 3;
  const doorsByWall = new Map<string, Extract<AtlasProductGeometryPrimitive, { kind: 'door' }>[]>();
  for (const q of plan.primitives) {
    if (q.kind !== 'door') continue;
    const list = doorsByWall.get(q.wallId) ?? [];
    list.push(q);
    doorsByWall.set(q.wallId, list);
  }
  const wallKey: R01bSurfaceKey = opts.look === 'indoor' ? 'wall-indoor' : 'wall';
  for (const q of plan.primitives) {
    if (q.kind !== 'wall') continue;
    ids.add(q.id);
    const dx = q.end[0] - q.start[0], dz = q.end[1] - q.start[1], length = Math.hypot(dx, dz);
    if (length < 0.02) continue;
    const thick = Math.max(0.3, q.width || wallH * 0.15);
    const gaps = (doorsByWall.get(q.id) ?? [])
      .map((d) => {
        const halfT = Math.min(0.49, Math.max(0.4, d.width || 1.2) / 2 / length);
        const t = Math.min(1, Math.max(0, d.t || 0.5));
        return [Math.max(0, t - halfT), Math.min(1, t + halfT)] as [number, number];
      })
      .sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const g of gaps) {
      const last = merged[merged.length - 1];
      if (!last || g[0] > last[1] + 1e-4) merged.push([g[0], g[1]]);
      else last[1] = Math.max(last[1], g[1]);
    }
    let cursor = 0;
    const at = (t: number): readonly [number, number] => [q.start[0] + dx * t, q.start[1] + dz * t];
    for (const [g0, g1] of merged) {
      if (g0 - cursor > 1e-3) wallBox(get(wallKey), at(cursor), at(g0), thick, -0.02, wallH, q.id);
      cursor = g1;
    }
    if (1 - cursor > 1e-3) wallBox(get(wallKey), at(cursor), q.end, thick, -0.02, wallH, q.id);
  }

  // Doors: jambs + lintel (same dimensions as productDoorInto) → one InstancedMesh.
  for (const q of plan.primitives) {
    if (q.kind !== 'door') continue;
    ids.add(q.id);
    const width = Math.max(0.4, q.width || 1.2), openH = Math.max(1.2, wallH * 0.82), lintelH = Math.max(0.25, wallH - openH);
    const [tx, tz] = q.tangent, [x, z] = q.position;
    const half = width / 2, jamb = Math.max(0.18, width * 0.08), thick = Math.max(0.25, width * 0.12);
    const rot = Math.atan2(-tz, tx);
    for (const side of [-1, 1]) {
      const cx = x + tx * side * (half - jamb / 2), cz = z + tz * side * (half - jamb / 2);
      doorInstances.matrices.push(boxMatrix(cx, -0.02 + openH / 2, cz, jamb, openH, thick * 2, rot).clone());
      doorInstances.ids.push(q.id);
    }
    doorInstances.matrices.push(boxMatrix(x, -0.02 + openH + lintelH / 2, z, width, lintelH, thick * 2, rot).clone());
    doorInstances.ids.push(q.id);
  }

  for (const q of plan.primitives) {
    if (q.kind !== 'prop' && q.kind !== 'building_footprint') continue;
    ids.add(q.id);
    propInto(get, q, torches, opts.fullDetail);
  }

  const hf = doc.heightfield ?? null;
  const terrain = hf ? buildTerrain(hf, opts.span) : null;
  if (hf && terrain) {
    // Water plane at shore level over the heightfield chunk (runtime parity).
    const y = hf.waterLevel - 0.02, x0 = hf.originX, z0 = hf.originZ;
    const x1 = x0 + hf.cols * hf.cellSize, z1 = z0 + hf.rows * hf.cellSize;
    water.tri(new THREE.Vector3(x0, y, z0), new THREE.Vector3(x0, y, z1), new THREE.Vector3(x1, y, z1), '__terrain-water', up);
    water.tri(new THREE.Vector3(x0, y, z0), new THREE.Vector3(x1, y, z1), new THREE.Vector3(x1, y, z0), '__terrain-water', up);
  }

  return {
    builders,
    water,
    terrain,
    doorInstances,
    torches,
    ids,
    planFingerprint: plan.contentFingerprint,
    look: opts.look,
    mapScale: opts.mapScale,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-atmosphere.ts:23

```ts
export type AtlasThreeRainStats = {
  readonly active: boolean;
  readonly particleCount: number;
  readonly seed: number;
  readonly disposedCount: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-atmosphere.ts:30

```ts
export class AtlasThreeRainSystem {
  private readonly scene: THREE.Scene;
  private lines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> | null = null;
  private drops: RainDropMeta[] = [];
  private activeCount = 0;
  private activeSeed = 0;
  private disposedCount = 0;
  private lastSpecKey = '';
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  getStats(): AtlasThreeRainStats {
    return {
      active: Boolean(this.lines && this.activeCount > 0),
      particleCount: this.activeCount,
      seed: this.activeSeed,
      disposedCount: this.disposedCount,
    };
  }

  /**
   * Synchronize GPU rain geometry against resolved deterministic atmosphere spec.
   * Rebuilds only when count/seed/weather changes; disposes immediately when count is 0.
   */
  sync(spec: AtlasAtmosphereRenderSpec): void {
    if (this.disposed) return;
    if (
      !Number.isFinite(spec.rainParticleCount) ||
      spec.rainParticleCount <= 0 ||
      !spec.enableAnimatedRain
    ) {
      if (this.lines) this.releaseGpuResources();
      this.activeCount = 0;
      this.lastSpecKey = '';
      return;
    }

    const count = Math.floor(spec.rainParticleCount);
    const rainColor =
      spec.timeOfDay === 'night'
        ? '#a5c4e6'
        : spec.timeOfDay === 'evening'
          ? '#e7d5c9'
          : '#cfe8f5';
    const specKey = `${count}:${spec.effectiveSeed}:${spec.weather}:${spec.rainStreakLength.toFixed(2)}:${spec.rainOpacity.toFixed(2)}`;
    if (specKey === this.lastSpecKey && this.lines) {
      this.lines.material.color.set(rainColor);
      return;
    }

    this.releaseGpuResources();
    this.lastSpecKey = specKey;
    this.activeSeed = spec.effectiveSeed;
    this.activeCount = count;

    const rng = createAtmospherePrng(spec.effectiveSeed);
    const positions = new Float32Array(this.activeCount * 2 * 3);
    const drops: RainDropMeta[] = new Array(this.activeCount);

    for (let i = 0; i < this.activeCount; i += 1) {
      const bx = rng() - 0.5;
      const by = rng();
      const bz = rng() - 0.5;
      const speedScale = 0.8 + rng() * 0.45;
      drops[i] = { baseX: bx, baseY: by, baseZ: bz, speedScale };
      const idx = i * 6;
      positions[idx] = bx;
      positions[idx + 1] = by;
      positions[idx + 2] = bz;
      positions[idx + 3] = bx;
      positions[idx + 4] = by;
      positions[idx + 5] = bz;
    }
    this.drops = drops;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({
      color: rainColor,
      transparent: true,
      opacity: Number.isFinite(spec.rainOpacity) ? spec.rainOpacity : 0.42,
      depthWrite: false,
      fog: true,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.name = 'atlas-atmosphere-rain';
    lines.frustumCulled = false;
    lines.raycast = () => undefined;
    lines.renderOrder = 25;
    this.lines = lines;
    this.scene.add(lines);
  }

  /**
   * Advance rain streaks inside a camera-centered volume sized to `viewSpan`.
   * Zero allocations per frame.
   */
  update(
    elapsedSec: number,
    center: THREE.Vector3,
    viewSpan: number,
    spec: AtlasAtmosphereRenderSpec,
  ): void {
    if (this.disposed || !this.lines || this.activeCount === 0) return;
    if (
      !Number.isFinite(elapsedSec) ||
      !Number.isFinite(center.x) ||
      !Number.isFinite(center.y) ||
      !Number.isFinite(center.z) ||
      !Number.isFinite(viewSpan) ||
      !Number.isFinite(spec.rainStreakLength) ||
      !Number.isFinite(spec.rainFallSpeed) ||
      !Number.isFinite(spec.rainWindSlantX) ||
      !Number.isFinite(spec.rainWindSlantZ)
    ) {
      return;
    }
    const posAttr = this.lines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const radius = Math.max(18, Math.min(280, viewSpan * 2.1));
    const height = Math.max(24, Math.min(180, viewSpan * 1.45));
    const baseY = center.y - 2;
    const streak = Math.max(0.5, height * 0.045 * spec.rainStreakLength);
    const sx = spec.rainWindSlantX * streak;
    const sz = spec.rainWindSlantZ * streak;
    const driftSpeed = spec.rainFallSpeed * 0.82;

    for (let i = 0; i < this.activeCount; i += 1) {
      const drop = this.drops[i]!;
      const fallPhase = (drop.baseY - elapsedSec * driftSpeed * drop.speedScale) % 1;
      const yFrac = fallPhase < 0 ? fallPhase + 1 : fallPhase;
      const x = center.x + drop.baseX * radius;
      const y = baseY + yFrac * height;
      const z = center.z + drop.baseZ * radius;
      const idx = i * 6;
      arr[idx] = x;
      arr[idx + 1] = y + streak;
      arr[idx + 2] = z;
      arr[idx + 3] = x + sx;
      arr[idx + 4] = y;
      arr[idx + 5] = z + sz;
    }
    posAttr.needsUpdate = true;
  }

  handleContextLost(): void {
    this.releaseGpuResources();
    this.lastSpecKey = '';
  }

  releaseGpuResources(): void {
    if (!this.lines) {
      this.activeCount = 0;
      this.lastSpecKey = '';
      return;
    }
    this.scene.remove(this.lines);
    this.lines.geometry.dispose();
    this.lines.material.dispose();
    this.lines = null;
    this.drops = [];
    this.activeCount = 0;
    this.lastSpecKey = '';
    this.disposedCount += 1;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseGpuResources();
    this.activeCount = 0;
    this.lastSpecKey = '';
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera-ops.ts:16

```ts
export type AtlasThreeZoomAnchor = {
  readonly anchorWorld: AtlasThreeWorldPoint3;
  readonly targetNdcX: number;
  readonly targetNdcY: number;
  readonly screenPx: number;
  readonly screenPy: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-camera-ops.ts:24

```ts
export function pickAtlasThreeWorldPointAtScreen(params: {
  readonly px: number;
  readonly py: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly raycaster: THREE.Raycaster;
  readonly camera: THREE.Camera;
  readonly groundPlane: THREE.Plane;
  readonly hasWorldMaps: boolean;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly activePickables: THREE.Object3D[];
}): {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly hitKind: 'surface' | 'terrain' | 'plane';
} | null {
  const {
    px,
    py,
    clientWidth,
    clientHeight,
    raycaster,
    camera,
    groundPlane,
    hasWorldMaps,
    multiMap,
    activePickables,
  } = params;
  const w = Math.max(1, clientWidth || 1);
  const h = Math.max(1, clientHeight || 1);
  const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);

  if (hasWorldMaps) {
    const targets: THREE.Object3D[] = [
      ...multiMap.getAllPickables(),
      ...multiMap.worldTerrain.getChunkMeshes(),
    ];
    if (targets.length > 0) {
      const hits = raycaster.intersectObjects(targets, false);
      for (const hit of hits) {
        const name = hit.object.name || '';
        if (name.includes('ocean') || name.includes('water')) continue;
        const terrainHit = name.startsWith('atlas3:terrain-chunk:');
        if (terrainHit && !multiMap.worldTerrain.isTerrainHitVisible(hit.object, hit.point)) {
          continue;
        }
        return {
          x: hit.point.x,
          y: hit.point.y,
          z: hit.point.z,
          hitKind: terrainHit ? 'terrain' : 'surface',
        };
      }
    }
  } else if (activePickables.length > 0) {
    const hits = raycaster.intersectObjects(activePickables, false);
    for (const hit of hits) {
      if (hit.object.name === 'atlas3:water') continue;
      return { x: hit.point.x, y: hit.point.y, z: hit.point.z, hitKind: 'surface' };
    }
  }

  const out = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, out)) return null;
  const sampledY = hasWorldMaps ? multiMap.getActiveEditorElevationY(out.x, out.z) : out.y;
  return { x: out.x, y: sampledY, z: out.z, hitKind: 'plane' };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera-ops.ts:94

```ts
export function solveAtlasThreeZoomByFactor(params: {
  readonly factor: number;
  readonly px: number;
  readonly py: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly targetView: AtlasThreeCameraView;
  readonly currentZoomAnchor: AtlasThreeZoomAnchor | null;
  readonly hasWorldMaps: boolean;
  readonly terraConaEnabled: boolean;
  readonly mapScale: string;
  readonly manualPitchOverride: boolean;
  readonly pickWorldPoint: (px: number, py: number) => AtlasThreeWorldPoint3 | null;
  readonly sampleFocusElevation?: (wx: number, wz: number) => number;
}): {
  readonly nextTargetView: AtlasThreeCameraView;
  readonly nextZoomAnchor: AtlasThreeZoomAnchor | null;
} {
  const {
    factor,
    px,
    py,
    clientWidth,
    clientHeight,
    targetView,
    currentZoomAnchor,
    hasWorldMaps,
    terraConaEnabled,
    mapScale,
    manualPitchOverride,
    pickWorldPoint,
    sampleFocusElevation,
  } = params;
  const w = Math.max(1, clientWidth || 1280);
  const h = Math.max(1, clientHeight || 800);
  const aspect = w / h;
  const ndcX = (px / w) * 2 - 1;
  const ndcY = -(py / h) * 2 + 1;

  let anchorWorld: AtlasThreeWorldPoint3 | null = null;
  if (
    currentZoomAnchor &&
    Math.hypot(px - currentZoomAnchor.screenPx, py - currentZoomAnchor.screenPy) <= 4
  ) {
    anchorWorld = currentZoomAnchor.anchorWorld;
  } else {
    const picked = pickWorldPoint(px, py);
    if (picked) {
      anchorWorld = { x: picked.x, y: picked.y, z: picked.z };
    }
  }

  const minSpan = hasWorldMaps ? 0.08 : 16;
  const maxSpan = terraConaEnabled && mapScale === 'world' ? 3600 : 2400;
  const safeFactor = Math.max(0.45, Math.min(2.2, Number.isFinite(factor) ? factor : 1));
  const nextSpan = Math.max(minSpan, Math.min(maxSpan, targetView.span * safeFactor));

  const nextPitch =
    targetView.mode === 'ortho-topdown'
      ? Math.PI / 2
      : manualPitchOverride
        ? targetView.pitchRad
        : autoAtlasThreePitchForSpan(targetView.mode, nextSpan);

  let nextX = targetView.x;
  let nextZ = targetView.z;
  let nextY = targetView.y ?? 0;
  let nextZoomAnchor: AtlasThreeZoomAnchor | null = currentZoomAnchor;

  if (anchorWorld) {
    const candidate: AtlasThreeCameraView = {
      ...targetView,
      span: nextSpan,
      pitchRad: nextPitch,
    };
    const solved = solveAnchoredCameraFocus({
      view: candidate,
      anchorWorld,
      targetNdcX: ndcX,
      targetNdcY: ndcY,
      aspect,
      sampleFocusElevation,
    });
    nextX = solved.x;
    nextZ = solved.z;
    nextY = solved.y;
    nextZoomAnchor = {
      anchorWorld,
      targetNdcX: ndcX,
      targetNdcY: ndcY,
      screenPx: px,
      screenPy: py,
    };
  }

  return {
    nextTargetView: {
      ...targetView,
      x: nextX,
      z: nextZ,
      y: nextY,
      span: nextSpan,
      pitchRad: nextPitch,
    },
    nextZoomAnchor,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera-ops.ts:202

```ts
export function projectAtlasThreePins(params: {
  readonly pins: readonly AtlasMapPin[];
  readonly w: number;
  readonly h: number;
  readonly camera: THREE.Camera;
  readonly viewSpan: number;
  readonly isWorldMode: boolean;
  readonly multiMap: AtlasThreeMultiMapGraph;
}): { readonly projected: AtlasThreeProjectedPin[]; readonly key: string } {
  const { pins, w, h, camera, viewSpan, isWorldMode, multiMap } = params;
  const projected: AtlasThreeProjectedPin[] = [];
  const v = new THREE.Vector3();
  const terrainSrc = isWorldMode ? multiMap.worldTerrain.getSource() : null;
  const pinLift = isWorldMode ? Math.min(7.5, Math.max(0.05, viewSpan * 0.032)) : 14;
  const denom = Math.max(1e-6, viewSpan * 2);

  for (const pin of pins) {
    let pinY = pinLift;
    if (terrainSrc) {
      const groundY = multiMap.worldTerrain.sampleElevation(pin.x, pin.y);
      pinY = (Number.isFinite(groundY) ? Math.max(terrainSrc.waterLevel, groundY) : 0) + pinLift;
    }
    v.set(pin.x, pinY, pin.y).project(camera);
    const visible = v.z >= -1 && v.z <= 1;
    const left = Math.round(((v.x + 1) * 0.5) * w);
    const top = Math.round(((1 - v.y) * 0.5) * h);
    const projectedSpanPx =
      typeof pin.worldSpan === 'number' && Number.isFinite(pin.worldSpan) && pin.worldSpan > 0
        ? Math.round(((pin.worldSpan / denom) * h) * 10) / 10
        : undefined;
    projected.push({
      id: pin.id,
      label: pin.label,
      kind: pin.kind ?? 'place',
      left,
      top,
      visible: visible && left >= -80 && left <= w + 80 && top >= -40 && top <= h + 40,
      ...(projectedSpanPx !== undefined ? { projectedSpanPx } : {}),
    });
  }
  const key = projected
    .map((p) => `${p.id}:${p.left},${p.top},${p.visible ? 1 : 0},${p.projectedSpanPx ?? ''}`)
    .join('|');
  return { projected, key };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:12

```ts
export type AtlasThreeCameraMode = 'ortho-topdown' | 'diorama-oblique' | 'perspective';
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:14

```ts
export type AtlasThreeCameraView = {
  readonly mode: AtlasThreeCameraMode;
  readonly x: number;
  readonly z: number;
  /** Optional target elevation Y (world units, defaults to 0). */
  readonly y?: number;
  readonly span: number;
  readonly yawRad: number;
  readonly pitchRad: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:25

```ts
export type AtlasThreeWorldPoint3 = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:31

```ts
export type AtlasThreeCameraRig = {
  readonly eye: readonly [number, number, number];
  readonly at: readonly [number, number, number];
  readonly up: readonly [number, number, number];
  readonly distance: number;
  readonly near: number;
  readonly far: number;
  readonly perspective: boolean;
  readonly fovYDeg: number;
  readonly halfHeight: number;
  readonly halfWidth: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:53

```ts
export function clampAtlasThreePitch(mode: AtlasThreeCameraMode, pitch: number): number {
  if (mode === 'ortho-topdown') return Math.PI / 2;
  if (mode === 'diorama-oblique') return clamp(pitch, 0.52, 1.38);
  return clamp(pitch, 0.34, 1.42);
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:59

```ts
export function defaultAtlasThreePitch(mode: AtlasThreeCameraMode): number {
  if (mode === 'ortho-topdown') return Math.PI / 2;
  if (mode === 'diorama-oblique') return 0.96;
  return 0.82;
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:75

```ts
export function autoAtlasThreePitchForSpan(
  mode: AtlasThreeCameraMode,
  span: number,
): number {
  if (mode === 'ortho-topdown') return Math.PI / 2;
  const safeSpan = clamp(span, 0.08, 5200);
  const logSpan = Math.log(safeSpan);

  // Broad macro curve: settlement (~4 wu) -> scaled Terra Cona world (~1200 wu)
  const macroT = smoothstep(Math.log(3.2), Math.log(1200), logSpan);
  // Interior readability lift: building/room (~1.6 wu -> 0.14 wu) gently raises camera angle
  const interiorT = 1 - smoothstep(Math.log(0.16), Math.log(2.2), logSpan);

  if (mode === 'perspective') {
    const base = 0.68 + macroT * 0.38; // ~39° at village -> ~61° at planet
    const interiorLift = interiorT * 0.24; // rises smoothly to ~53° inside rooms
    return clampAtlasThreePitch(mode, base + interiorLift);
  }

  // diorama-oblique
  const base = 0.78 + macroT * 0.40; // ~44.7° at village -> ~67.6° at planet
  const interiorLift = interiorT * 0.24; // rises smoothly to ~58.5° inside cutaway rooms
  return clampAtlasThreePitch(mode, base + interiorLift);
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:108

```ts
export function computeVisibleGroundSpanWu(
  view: Pick<AtlasThreeCameraView, 'mode' | 'span' | 'pitchRad'> & {
    readonly x?: number;
    readonly z?: number;
    readonly y?: number;
    readonly yawRad?: number;
  },
  aspect = 16 / 10,
): number {
  const safeSpan = clamp(Number.isFinite(view.span) ? view.span : 660, 0.05, 5200);
  const pitch = clampAtlasThreePitch(view.mode, Number.isFinite(view.pitchRad) ? view.pitchRad : autoAtlasThreePitchForSpan(view.mode, safeSpan));
  if (view.mode === 'ortho-topdown') {
    return safeSpan * 2;
  }
  if (view.mode === 'diorama-oblique') {
    return (safeSpan * 2) / Math.max(0.25, Math.sin(pitch));
  }
  // Perspective: measure real central ground span via rig unprojection onto the focus plane
  const fullView: AtlasThreeCameraView = {
    mode: 'perspective',
    x: view.x ?? 0,
    z: view.z ?? 0,
    y: view.y ?? 0,
    span: safeSpan,
    yawRad: view.yawRad ?? 0,
    pitchRad: pitch,
  };
  const rig = buildAtlasThreeCameraRig(fullView, aspect);
  const planeY = fullView.y ?? 0;
  const nearPt = unprojectNdcToPlaneWithRig(rig, 0, -0.5, planeY);
  const farPt = unprojectNdcToPlaneWithRig(rig, 0, 0.5, planeY);
  if (nearPt && farPt) {
    const centralSpan = Math.hypot(farPt.x - nearPt.x, farPt.z - nearPt.z) * 2;
    if (Number.isFinite(centralSpan) && centralSpan > 0) {
      return centralSpan;
    }
  }
  return (safeSpan * 2) / Math.max(0.25, Math.sin(pitch));
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:205

```ts
export function formatAtlasTruthfulScaleHud(
  span: number,
  options?: {
    readonly isWorldSceneGraph?: boolean;
    readonly metersPerUnit?: number | null;
    readonly mode?: AtlasThreeCameraMode;
    readonly pitchRad?: number;
    readonly aspect?: number;
  },
): {
  readonly shortLabel: string;
  readonly zoomLevel: number;
  readonly visibleGroundWu: number;
  readonly visibleMeters: number | null;
  readonly calibrated: boolean;
  readonly detailTitleDe: string;
} {
  const safeSpan = clamp(Number.isFinite(span) ? span : 430, 0.05, 3600);
  const isWorld = options?.isWorldSceneGraph ?? true;
  const mode: AtlasThreeCameraMode = options?.mode ?? 'ortho-topdown';
  const pitchRad =
    options?.pitchRad !== undefined && Number.isFinite(options.pitchRad)
      ? options.pitchRad
      : autoAtlasThreePitchForSpan(mode, safeSpan);
  const zoomLevel = Math.round(clamp(1 + Math.log2(1024 / safeSpan), 1, 15) * 10) / 10;
  const visibleGroundWu = computeVisibleGroundSpanWu(
    { mode, span: safeSpan, pitchRad },
    options?.aspect ?? 16 / 10,
  );
  const mpu =
    typeof options?.metersPerUnit === 'number' &&
    Number.isFinite(options.metersPerUnit) &&
    options.metersPerUnit > 0
      ? options.metersPerUnit
      : null;

  if (mpu !== null) {
    const visibleMeters = visibleGroundWu * mpu;
    const { shortLabel, scaleText } = formatCalibratedMetersDe(visibleMeters);
    const scopeLabel = isWorld ? `Weltmaßstab Z${zoomLevel.toFixed(1)}` : 'Kartenmaßstab';
    return {
      shortLabel,
      zoomLevel,
      visibleGroundWu,
      visibleMeters,
      calibrated: true,
      detailTitleDe: `${scopeLabel} · ${scaleText} (${mpu} m/WE · Klick zentriert)`,
    };
  }

  // Uncalibrated: NEVER invent meters/kilometers!
  const { shortLabel, scaleText } = formatUncalibratedUnitsDe(visibleGroundWu);
  const scopeLabel = isWorld ? `Unkalibriert Z${zoomLevel.toFixed(1)}` : 'Einzelkarte (unkalibriert)';
  return {
    shortLabel,
    zoomLevel,
    visibleGroundWu,
    visibleMeters: null,
    calibrated: false,
    detailTitleDe: `${scopeLabel} · ${scaleText} (Klick zentriert)`,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:268

```ts
export function buildAtlasThreeCameraRig(
  view: AtlasThreeCameraView,
  aspect: number,
): AtlasThreeCameraRig {
  const safeAspect = Math.max(0.2, aspect);
  const pitch = clampAtlasThreePitch(view.mode, view.pitchRad);
  const forward: readonly [number, number] = [Math.sin(view.yawRad), Math.cos(view.yawRad)];
  const perspective = view.mode === 'perspective';
  // Perspective distance calibrated so vertical visible ground height at target matches `2 * span`
  // (fovY = 46° => tan(23°) = 0.4244748 => dist = span / tan(23°) ≈ 2.3558 * span)
  const fovYDeg = 46;
  const tanHalfFov = Math.tan((fovYDeg * Math.PI) / 360);
  const distance = perspective ? view.span / tanHalfFov : view.span * 3.0;
  const targetY = Number.isFinite(view.y) ? view.y! : 0;
  const at: readonly [number, number, number] = [view.x, targetY, view.z];
  const topdown = view.mode === 'ortho-topdown';
  // Pure geometric eye placement (zero non-linear eyeLift kink!) so pitch & projection stay 100% consistent
  const eye: readonly [number, number, number] = topdown
    ? [view.x, targetY + distance, view.z]
    : [
        view.x + forward[0] * Math.cos(pitch) * distance,
        targetY + Math.sin(pitch) * distance,
        view.z + forward[1] * Math.cos(pitch) * distance,
      ];
  const up: readonly [number, number, number] = topdown
    ? [-forward[0], 0, -forward[1]]
    : [0, 1, 0];

  return {
    eye,
    at,
    up,
    distance,
    near: perspective ? Math.max(0.002, distance * 0.008) : Math.max(0.002, distance * 0.004),
    far: Math.max(26000, distance * 8 + 4000),
    perspective,
    fovYDeg,
    halfHeight: view.span,
    halfWidth: view.span * safeAspect,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:348

```ts
export function projectWorldPointWithRig(
  rig: AtlasThreeCameraRig,
  point: AtlasThreeWorldPoint3,
): { readonly ndcX: number; readonly ndcY: number; readonly depth: number; readonly visible: boolean } {
  const { right, camUp, forward } = buildCameraBasis(rig);
  const rel: Vec3 = [point.x - rig.eye[0], point.y - rig.eye[1], point.z - rig.eye[2]];
  const cx = dot3(rel, right);
  const cy = dot3(rel, camUp);
  const cz = dot3(rel, forward); // positive in front of camera

  if (rig.perspective) {
    if (cz <= 1e-6) {
      return { ndcX: 0, ndcY: 0, depth: cz, visible: false };
    }
    const tanHalfFov = Math.tan((rig.fovYDeg * Math.PI) / 360);
    const aspect = rig.halfWidth / Math.max(1e-6, rig.halfHeight);
    const ndcX = cx / (cz * tanHalfFov * aspect);
    const ndcY = cy / (cz * tanHalfFov);
    return {
      ndcX,
      ndcY,
      depth: cz,
      visible: cz >= rig.near && cz <= rig.far && Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1,
    };
  }

  const ndcX = cx / Math.max(1e-6, rig.halfWidth);
  const ndcY = cy / Math.max(1e-6, rig.halfHeight);
  return {
    ndcX,
    ndcY,
    depth: cz,
    visible: cz >= rig.near && cz <= rig.far && Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:388

```ts
export function unprojectNdcToPlaneWithRig(
  rig: AtlasThreeCameraRig,
  ndcX: number,
  ndcY: number,
  planeY: number,
): { readonly x: number; readonly z: number } | null {
  const { right, camUp, forward } = buildCameraBasis(rig);
  if (rig.perspective) {
    const tanHalfFov = Math.tan((rig.fovYDeg * Math.PI) / 360);
    const aspect = rig.halfWidth / Math.max(1e-6, rig.halfHeight);
    const dx = ndcX * tanHalfFov * aspect;
    const dy = ndcY * tanHalfFov;
    const dir: Vec3 = [
      forward[0] + right[0] * dx + camUp[0] * dy,
      forward[1] + right[1] * dx + camUp[1] * dy,
      forward[2] + right[2] * dx + camUp[2] * dy,
    ];
    if (Math.abs(dir[1]) < 1e-7) return null;
    const t = (planeY - rig.eye[1]) / dir[1];
    if (t <= 0) return null;
    return {
      x: rig.eye[0] + dir[0] * t,
      z: rig.eye[2] + dir[2] * t,
    };
  }

  // Orthographic ray originates on the near/eye plane offset by (ndcX * halfWidth, ndcY * halfHeight)
  const ox = rig.eye[0] + right[0] * (ndcX * rig.halfWidth) + camUp[0] * (ndcY * rig.halfHeight);
  const oy = rig.eye[1] + right[1] * (ndcX * rig.halfWidth) + camUp[1] * (ndcY * rig.halfHeight);
  const oz = rig.eye[2] + right[2] * (ndcX * rig.halfWidth) + camUp[2] * (ndcY * rig.halfHeight);
  if (Math.abs(forward[1]) < 1e-7) return null;
  const t = (planeY - oy) / forward[1];
  return {
    x: ox + forward[0] * t,
    z: oz + forward[2] * t,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:435

```ts
export function solveAnchoredCameraFocus(input: {
  readonly view: AtlasThreeCameraView;
  readonly anchorWorld: AtlasThreeWorldPoint3;
  readonly targetNdcX: number;
  readonly targetNdcY: number;
  readonly aspect: number;
  readonly sampleFocusElevation?: (x: number, z: number) => number;
}): { readonly x: number; readonly z: number; readonly y: number } {
  const { view, anchorWorld, targetNdcX, targetNdcY, aspect, sampleFocusElevation } = input;
  const pitch = clampAtlasThreePitch(view.mode, view.pitchRad);
  const probeRig = buildAtlasThreeCameraRig(view, aspect);
  // Guarantee the camera eye stays safely above an elevated 3D anchor (e.g. mountain peak / roof)
  // at tight zoom spans so perspective rays never invert behind the camera.
  const minFyForAnchor = anchorWorld.y - Math.sin(pitch) * probeRig.distance * 0.5;
  const resolveFy = (x: number, z: number): number => {
    const raw = sampleFocusElevation
      ? sampleFocusElevation(x, z)
      : Number.isFinite(view.y)
        ? view.y!
        : 0;
    return Math.max(raw, minFyForAnchor);
  };

  let fx = view.x;
  let fz = view.z;
  let fy = resolveFy(fx, fz);

  for (let iter = 0; iter < 6; iter += 1) {
    const rig = buildAtlasThreeCameraRig({ ...view, x: fx, z: fz, y: fy }, aspect);
    const hit = unprojectNdcToPlaneWithRig(rig, targetNdcX, targetNdcY, anchorWorld.y);
    if (!hit) break;
    const dx = anchorWorld.x - hit.x;
    const dz = anchorWorld.z - hit.z;
    fx += dx;
    fz += dz;
    const nextFy = resolveFy(fx, fz);
    const dy = Math.abs(nextFy - fy);
    fy = nextFy;
    if (Math.hypot(dx, dz) < 1e-5 && dy < 1e-5) break;
  }

  return { x: fx, z: fz, y: fy };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:479

```ts
export function buildAtlasThreeFogBand(
  rig: AtlasThreeCameraRig,
  look: 'outdoor' | 'indoor',
  mode: AtlasThreeCameraMode = 'diorama-oblique',
): { readonly near: number; readonly far: number; readonly expDensity: number } {
  const aspect = rig.halfHeight > 0 ? rig.halfWidth / rig.halfHeight : 16 / 10;
  const profile = resolveAtlasSatelliteRenderProfile({
    mode,
    span: rig.halfHeight,
    aspect,
    distance: rig.distance,
    indoor: look === 'indoor',
  });
  return {
    near: profile.fogNear,
    far: profile.fogFar,
    expDensity: profile.fogExpDensity,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:500

```ts
export function interpolateAtlasThreeView(
  from: AtlasThreeCameraView,
  to: AtlasThreeCameraView,
  t: number,
): AtlasThreeCameraView {
  const k = clamp(t, 0, 1);
  const e = k * k * (3 - 2 * k);
  const logFrom = Math.log(Math.max(0.05, from.span));
  const logTo = Math.log(Math.max(0.05, to.span));
  const yFrom = Number.isFinite(from.y) ? from.y! : 0;
  const yTo = Number.isFinite(to.y) ? to.y! : 0;
  return {
    mode: to.mode,
    x: from.x + (to.x - from.x) * e,
    z: from.z + (to.z - from.z) * e,
    y: yFrom + (yTo - yFrom) * e,
    span: Math.exp(logFrom + (logTo - logFrom) * e),
    yawRad: from.yawRad + (to.yawRad - from.yawRad) * e,
    pitchRad: from.pitchRad + (to.pitchRad - from.pitchRad) * e,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-camera.ts:528

```ts
export function dampAtlasThreeView(
  current: AtlasThreeCameraView,
  target: AtlasThreeCameraView,
  dtSeconds: number,
  speed = 12,
  anchor?: {
    readonly anchorWorld: AtlasThreeWorldPoint3;
    readonly targetNdcX: number;
    readonly targetNdcY: number;
    readonly aspect: number;
    readonly sampleFocusElevation?: (x: number, z: number) => number;
  } | null,
): { readonly next: AtlasThreeCameraView; readonly settled: boolean } {
  const alpha = 1 - Math.exp(-Math.max(0.001, Math.min(0.1, dtSeconds)) * speed);
  const logCur = Math.log(Math.max(0.05, current.span));
  const logTgt = Math.log(Math.max(0.05, target.span));
  const nspan = Math.exp(logCur + (logTgt - logCur) * alpha);
  const nyaw = current.yawRad + (target.yawRad - current.yawRad) * alpha;
  const npitch = current.pitchRad + (target.pitchRad - current.pitchRad) * alpha;

  const epsSpan = Math.min(0.04, target.span * 0.0015);
  const angleSettled =
    Math.abs(nyaw - target.yawRad) < 0.0004 &&
    Math.abs(npitch - target.pitchRad) < 0.0004 &&
    Math.abs(nspan - target.span) < epsSpan;

  if (anchor) {
    const baseView: AtlasThreeCameraView = angleSettled
      ? { ...target }
      : {
          mode: target.mode,
          x: current.x + (target.x - current.x) * alpha,
          z: current.z + (target.z - current.z) * alpha,
          y: current.y,
          span: nspan,
          yawRad: nyaw,
          pitchRad: npitch,
        };
    const solved = solveAnchoredCameraFocus({
      view: baseView,
      anchorWorld: anchor.anchorWorld,
      targetNdcX: anchor.targetNdcX,
      targetNdcY: anchor.targetNdcY,
      aspect: anchor.aspect,
      sampleFocusElevation: anchor.sampleFocusElevation,
    });
    return {
      next: {
        ...baseView,
        x: solved.x,
        z: solved.z,
        y: solved.y,
      },
      settled: angleSettled,
    };
  }

  const nx = current.x + (target.x - current.x) * alpha;
  const nz = current.z + (target.z - current.z) * alpha;
  const curY = Number.isFinite(current.y) ? current.y! : 0;
  const tgtY = Number.isFinite(target.y) ? target.y! : 0;
  const ny = curY + (tgtY - curY) * alpha;

  const epsPos = Math.min(0.04, target.span * 0.002);
  const settled =
    angleSettled &&
    Math.abs(nx - target.x) < epsPos &&
    Math.abs(nz - target.z) < epsPos &&
    Math.abs(ny - tgtY) < 0.001;

  return {
    next: settled
      ? { ...target }
      : {
          mode: target.mode,
          x: nx,
          z: nz,
          y: ny,
          span: nspan,
          yawRad: nyaw,
          pitchRad: npitch,
        },
    settled,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts:44

```ts
export type AtlasThreeCityBlueprintStats = {
  readonly activeSlug: string | null;
  readonly activePlaceName: string | null;
  readonly activeTier: TerraConaBlueprintPlaceTier | null;
  readonly loadedLots: number;
  readonly loadedLandmarks: number;
  readonly worldSettlementNodes: number;
  readonly disposedCount: number;
  readonly isPlayerView: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts:92

```ts
export class AtlasThreeCityBlueprintLayer {
  readonly group = new THREE.Group();
  private readonly materials: AtlasThreeCityBlueprintMaterialKit;
  private readonly loader: CityBlueprintLoader;
  private readonly glbProvider: CityBlueprintGlbProvider | null;
  private worldNodesGroup: THREE.Group | null = null;
  private worldPickMeshes: THREE.InstancedMesh[] = [];
  private worldNodesKey = '';
  private worldSettlementInstances = 0;
  private worldNodesToken = 0;
  private activeDetailGroup: THREE.Group | null = null;
  private detailPickMeshes: THREE.InstancedMesh[] = [];
  private allDetailItems: ResolvedRenderItem[] = [];
  private activeSlug: string | null = null;
  private activePlace: TerraConaBlueprintPlace | null = null;
  private activeAnchor: { x: number; z: number; radius: number } | null = null;
  private activeBlueprint: CityBlueprintV1 | null = null;
  private activeCanonicalDiameter = 0;
  private activeSettlementTransform: {
    readonly capital: string;
    readonly worldAnchorX: number;
    readonly worldAnchorZ: number;
    readonly canvasAnchorX: number;
    readonly canvasAnchorZ: number;
    readonly cityScale: number;
  } | null = null;
  private activeLoadKey: string | null = null;
  private activeLoadController: AbortController | null = null;
  private activeLoadToken = 0;
  private loadedLots = 0;
  private loadedLandmarks = 0;
  private mountedInstances = 0;
  private mountedRoadCount = 0;
  private mountedTreeCount = 0;
  private worldSettlementNodes = 0;
  private disposedCount = 0;
  private lastPlayerView = true;
  private lastSampleGroundY: ((wx: number, wz: number) => number) | null = null;
  private disposed = false;

  constructor(
    loader?: CityBlueprintLoader,
    glbProvider?: CityBlueprintGlbProvider,
    pbrMapCache?: AtlasThreePbrMapCache,
  ) {
    this.loader = loader ?? cityBlueprintLoader;
    this.glbProvider = glbProvider ?? null;
    this.materials = new AtlasThreeCityBlueprintMaterialKit(pbrMapCache);
    this.group.name = 'atlas3:city-blueprint-layer';
  }

  private resolveTargetPlace(input: AtlasThreeTerraConaSyncInput): TerraConaBlueprintPlace | null {
    if (input.activeBlueprintSlug) {
      return terraConaBlueprintPlaceBySlug(input.activeBlueprintSlug) ?? null;
    }
    if (input.mapScale === 'settlement' && input.settlementCapital) {
      return terraConaCapitalBlueprintByCapitalName(input.settlementCapital) ?? null;
    }
    if (input.mapScale === 'world' && input.span <= 300) {
      const places = listTerraConaBlueprintPlaces();
      let best: TerraConaBlueprintPlace | null = null;
      let bestScore = Infinity;
      for (const place of places) {
        if (place.tier !== 'capital' && input.span > 145) continue;
        const dx = place.x - input.cameraX;
        const dz = place.z - input.cameraZ;
        const dist = Math.hypot(dx, dz);
        if (dist > (place.tier === 'capital' ? 85 : 42)) continue;
        // Prefer capitals inside their full metropolitan radius so edge lots don't flip to neighboring towns.
        const score = place.tier === 'capital' && dist <= Math.max(46, place.worldRadiusWu * 1.15) ? dist * 0.45 : dist;
        if (score < bestScore) {
          bestScore = score;
          best = place;
        }
      }
      return best;
    }
    return null;
  }

  private clearDetail(): void {
    this.activeLoadController?.abort();
    this.activeLoadController = null;
    if (this.activeDetailGroup) {
      this.group.remove(this.activeDetailGroup);
      disposeBlueprintObjectGroup(this.activeDetailGroup);
      this.activeDetailGroup = null;
      this.disposedCount += 1;
    }
    this.detailPickMeshes = [];
    this.allDetailItems = [];
    this.activeSlug = null;
    this.activePlace = null;
    this.activeAnchor = null;
    this.activeBlueprint = null;
    this.activeCanonicalDiameter = 0;
    this.activeSettlementTransform = null;
    this.activeLoadKey = null;
    this.loadedLots = 0;
    this.loadedLandmarks = 0;
    this.mountedInstances = 0;
    this.mountedRoadCount = 0;
    this.mountedTreeCount = 0;
  }

  private clearWorldNodes(): void {
    this.worldNodesToken += 1;
    if (this.worldNodesGroup) {
      this.group.remove(this.worldNodesGroup);
      disposeBlueprintObjectGroup(this.worldNodesGroup);
      this.worldNodesGroup = null;
      this.disposedCount += 1;
    }
    this.worldPickMeshes = [];
    this.worldNodesKey = '';
    this.worldSettlementNodes = 0;
    this.worldSettlementInstances = 0;
  }

  clear(): void {
    this.clearDetail();
    this.clearWorldNodes();
  }

  async sync(input: AtlasThreeTerraConaSyncInput): Promise<boolean> {
    if (this.disposed) return false;
    const isPlayerView = input.isPlayerView ?? true;
    const viewerChanged = isPlayerView !== this.lastPlayerView;
    const sampleY = input.sampleGroundY ?? (() => 1);
    this.lastSampleGroundY = sampleY;
    this.lastPlayerView = isPlayerView;

    if (!input.enabled || (input.mapStyle === 'political' && input.mapScale === 'world' && input.span >= 140)) {
      const had = this.worldNodesGroup !== null || this.activeDetailGroup !== null;
      this.clear();
      return had;
    }

    let changed = false;

    // 1) Resolve active city detail target first so world settlement clusters can exclude it
    const editsFp = `${fingerprintTerraConaGeometryEdits(input.buildingEdits)}:${fingerprintTerraConaBuildingEdits(input.buildingEdits)}`;
    const resolvedTarget = this.resolveTargetPlace(input);
    const keepActive =
      !resolvedTarget &&
      input.mapScale === 'world' &&
      input.span < (this.activePlace?.tier === 'capital' ? 340 : 175) &&
      this.activeDetailGroup !== null &&
      this.activePlace !== null &&
      !input.activeBlueprintSlug;
    const target = resolvedTarget ?? (keepActive ? this.activePlace : null);

    // 2) World-level 184 secondary settlements (real Meshy clusters in browser; headless non-cube fallback in Node)
    if (input.mapScale === 'world') {
      const totalSecondary = listTerraConaBlueprintPlaces().filter((p) => p.tier !== 'capital').length;
      if (!this.glbProvider) {
        if (!this.worldNodesGroup) {
          this.worldNodesGroup = buildWorldBlueprintNodesGroup(this.materials, sampleY);
          this.worldPickMeshes = [];
          this.worldNodesGroup.traverse((obj) => {
            if (obj instanceof THREE.InstancedMesh && Array.isArray(obj.userData.terraConaInstances)) {
              this.worldPickMeshes.push(obj);
            }
          });
          this.worldSettlementNodes = totalSecondary;
          this.group.add(this.worldNodesGroup);
          changed = true;
        }
      } else {
        const key = `${Math.round(input.cameraX / 36)}:${Math.round(input.cameraZ / 36)}:${Math.round(input.span / 32)}:${target?.slug ?? ''}:${isPlayerView ? 'pl' : 'gm'}:${editsFp}:${input.terrainRevisionKey ?? ''}`;
        if (key !== this.worldNodesKey) {
          const token = ++this.worldNodesToken;
          const built = await buildWorldMeshySettlementsGroup({
            cameraX: input.cameraX,
            cameraZ: input.cameraZ,
            span: input.span,
            sampleY,
            materials: this.materials,
            glbProvider: this.glbProvider,
            excludeSlug: target?.slug ?? null,
            overrides: input.buildingEdits?.overrides,
            isPlayerView,
          });
          if (!this.disposed && token === this.worldNodesToken) {
            if (this.worldNodesGroup) {
              this.group.remove(this.worldNodesGroup);
              disposeBlueprintObjectGroup(this.worldNodesGroup);
              this.disposedCount += 1;
            }
            this.worldNodesGroup = built.group;
            this.worldPickMeshes = built.pickableMeshes;
            this.worldSettlementInstances = built.instanceCount;
            this.worldSettlementNodes = totalSecondary;
            this.worldNodesKey = built.hadMissingAsset ? '' : key;
            this.group.add(built.group);
            changed = true;
          } else {
            disposeBlueprintObjectGroup(built.group);
          }
        }
      }
    } else if (this.worldNodesGroup) {
      this.clearWorldNodes();
      changed = true;
    }

    // 3) Lazy city-detail CityBlueprintV1 loading on zoom-in or explicit selection
    if (!target) {
      if (this.activeDetailGroup || viewerChanged) {
        this.clearDetail();
        changed = true;
      }
      return changed;
    }

    const loadKey = `${target.slug}:${input.mapScale}:${input.presetId}:${isPlayerView ? 'player' : 'gm'}:${editsFp}:${input.terrainRevisionKey ?? ''}`;
    if (!viewerChanged && loadKey === this.activeLoadKey && this.activeDetailGroup) {
      return changed;
    }

    this.clearDetail();
    const token = ++this.activeLoadToken;
    const controller = new AbortController();
    this.activeLoadController = controller;
    this.activeLoadKey = loadKey;

    try {
      const bp = await this.loader.loadBlueprintByFile(target.blueprintFile, {
        signal: controller.signal,
        isPlayerView,
      });
      if (this.disposed || token !== this.activeLoadToken || controller.signal.aborted) {
        return changed;
      }
      const isSettlementMode = input.mapScale === 'settlement';
      const canonicalDiameter =
        target.tier === 'capital'
          ? Math.max(58, target.worldRadiusWu * 2.15)
          : target.tier === 'medium'
            ? 26
            : 16;
      const anchorX = isSettlementMode ? 500 : target.x;
      const anchorZ = isSettlementMode ? 500 : target.z;
      const worldDiameter = isSettlementMode
        ? target.tier === 'capital'
          ? 240
          : 150
        : canonicalDiameter;
      const overrides: Readonly<Record<string, TerraConaBuildingOverride>> | undefined =
        input.buildingEdits?.overrides;

      // Single canonical placement source across both world and settlement views.
      const settlementTransform = isSettlementMode
        ? {
            worldAnchorX: target.x,
            worldAnchorZ: target.z,
            canvasAnchorX: 500,
            canvasAnchorZ: 500,
            cityScale: worldDiameter / canonicalDiameter,
          }
        : null;

      const prebuiltPlan = planCityBlueprintMeshyAssets({
        bp,
        place: target,
        anchorX,
        anchorZ,
        worldDiameter,
        presetId: input.presetId,
        overrides,
        isPlayerView,
        settlementTransform,
        sampleY,
      });

      let hadMissingAsset = false;
      if (this.glbProvider && prebuiltPlan.preloadPairs.length > 0) {
        const loadedResults = await Promise.all(
          prebuiltPlan.preloadPairs.map((pair) => this.glbProvider!.loadAsset(pair.assetId, pair.lod)),
        );
        if (this.disposed || token !== this.activeLoadToken || controller.signal.aborted) {
          return changed;
        }
        hadMissingAsset = loadedResults.some((res) => res === null);
      }

      const built = buildCityBlueprintDetailGroup({
        bp,
        place: target,
        anchorX,
        anchorZ,
        worldDiameter,
        sampleY,
        materials: this.materials,
        isPlayerView,
        overrides,
        presetId: input.presetId,
        glbProvider: this.glbProvider ?? undefined,
        prebuiltPlan,
      });
      this.activeDetailGroup = built.group;
      this.detailPickMeshes = built.pickableMeshes;
      this.allDetailItems = built.allItems;
      this.activeSlug = target.slug;
      this.activePlace = target;
      this.activeAnchor = { x: anchorX, z: anchorZ, radius: worldDiameter * 0.5 };
      this.activeBlueprint = bp;
      this.activeCanonicalDiameter = canonicalDiameter;
      this.activeSettlementTransform = settlementTransform
        ? { capital: target.capitalName, ...settlementTransform }
        : null;
      this.loadedLots = built.lotCount;
      this.loadedLandmarks = built.landmarkCount;
      this.mountedInstances = built.mountedInstances;
      this.mountedRoadCount = built.roadCount;
      this.mountedTreeCount = built.treeCount;
      // Keep incomplete detail loads retryable when a transient GLB request failed.
      if (hadMissingAsset && this.activeLoadKey === loadKey) this.activeLoadKey = null;
      this.group.add(built.group);
      this.group.updateMatrixWorld(true);
      return true;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return changed;
      if (this.activeLoadKey === loadKey) this.activeLoadKey = null;
      return changed;
    } finally {
      if (this.activeLoadController === controller) {
        this.activeLoadController = null;
      }
    }
  }

  handleContextRestored(): void {
    if (!this.disposed) this.materials.handleContextRestored();
  }

  private sampleItemGroundY(item: ResolvedRenderItem, isDetailItem: boolean, fallbackY: number): number {
    if (!this.lastSampleGroundY) return fallbackY;
    const sx = isDetailItem && this.activeAnchor ? this.activeAnchor.x + item.localX : item.worldX;
    const sz = isDetailItem && this.activeAnchor ? this.activeAnchor.z + item.localZ : item.worldZ;
    return this.lastSampleGroundY(sx, sz);
  }

  pickBuildingWithDistance(
    raycaster: THREE.Raycaster,
  ): { readonly hit: TerraConaBuildingPickHit; readonly distance: number } | null {
    if (this.disposed) return null;
    const detailSet = new Set<THREE.Object3D>(this.detailPickMeshes);
    const meshes = [...this.detailPickMeshes, ...this.worldPickMeshes];
    if (meshes.length === 0) return null;
    const hits = raycaster.intersectObjects(meshes, false);
    for (const hit of hits) {
      const obj = hit.object;
      if (!(obj instanceof THREE.InstancedMesh) || hit.instanceId === undefined) continue;
      const meta = obj.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      const item = meta?.[hit.instanceId];
      if (!item) continue;
      const y = this.sampleItemGroundY(item, detailSet.has(obj), hit.point.y);
      return { hit: toPickHit(item, y), distance: hit.distance };
    }
    return null;
  }

  pickBuilding(raycaster: THREE.Raycaster): TerraConaBuildingPickHit | null {
    return this.pickBuildingWithDistance(raycaster)?.hit ?? null;
  }

  listRenderedBuildings(capital?: string): readonly TerraConaBuildingPickHit[] {
    if (this.disposed) return [];
    const seen = new Set<string>();
    const out: TerraConaBuildingPickHit[] = [];
    for (const mesh of this.detailPickMeshes) {
      const meta = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!meta) continue;
      for (const item of meta) {
        if (capital && item.capital !== capital) continue;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        const y = this.sampleItemGroundY(item, true, 1);
        out.push(toPickHit(item, y));
      }
    }
    return out;
  }

  getBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    if (this.disposed) return null;
    // Check live mounted meshes FIRST so syncTerraConaPickMetadata() updates are reflected immediately.
    for (const mesh of this.detailPickMeshes) {
      const meta = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!meta) continue;
      for (const item of meta) {
        if (item.id === buildingId) {
          return toPickHit(item, this.sampleItemGroundY(item, true, 1));
        }
      }
    }
    for (const mesh of this.worldPickMeshes) {
      const meta = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!meta) continue;
      for (const item of meta) {
        if (item.id === buildingId) {
          return toPickHit(item, this.sampleItemGroundY(item, false, 1));
        }
      }
    }
    for (const item of this.allDetailItems) {
      if (item.id === buildingId) {
        return toPickHit(item, this.sampleItemGroundY(item, true, 1));
      }
    }
    return null;
  }

  getActiveCapitalName(): string | null {
    return this.activePlace?.tier === 'capital' ? this.activePlace.capitalName : null;
  }

  getActiveAnchor(): { readonly x: number; readonly z: number; readonly radius: number } | null {
    return this.activeAnchor;
  }

  getActiveSettlementTransform() {
    return this.activeSettlementTransform;
  }

  snapWorldPointToActiveStreet(worldX: number, worldZ: number): {
    readonly x: number;
    readonly z: number;
    readonly rotationRad: number;
    readonly snapped: boolean;
    readonly streetName: string;
  } | null {
    const bp = this.activeBlueprint;
    const place = this.activePlace;
    const diam = this.activeCanonicalDiameter;
    if (!bp || !place || diam <= 0) return null;
    const bw = Math.max(1, bp.bounds.width);
    const bh = Math.max(1, bp.bounds.height);
    const bx = ((worldX - place.x) / diam + 0.5) * bw;
    const by = ((worldZ - place.z) / diam + 0.5) * bh;
    const snap = snapBuildingToNearestStreet(bp, bx, by, { snapMaxDistance: 65 });
    const snapped = snap.streetId !== null && snap.distance <= 65;
    const sx = place.x + (snap.snappedX / bw - 0.5) * diam;
    const sz = place.z + (snap.snappedY / bh - 0.5) * diam;
    return {
      x: snapped ? sx : worldX,
      z: snapped ? sz : worldZ,
      rotationRad: (-snap.angleDeg * Math.PI) / 180,
      snapped,
      streetName: snap.streetName,
    };
  }

  getMountedInstanceCount(): number {
    return this.mountedInstances + this.worldSettlementInstances;
  }

  getMountedRoadCount(): number {
    return this.mountedRoadCount;
  }

  getMountedTreeCount(): number {
    return this.mountedTreeCount;
  }

  getStats(): AtlasThreeCityBlueprintStats {
    return {
      activeSlug: this.activeSlug,
      activePlaceName: this.activePlace?.name ?? null,
      activeTier: this.activePlace?.tier ?? null,
      loadedLots: this.loadedLots,
      loadedLandmarks: this.loadedLandmarks,
      worldSettlementNodes: this.worldSettlementNodes,
      disposedCount: this.disposedCount,
      isPlayerView: this.lastPlayerView,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.activeLoadToken += 1;
    this.clear();
    this.materials.dispose();
    this.lastSampleGroundY = null;
    this.group.clear();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts:60

```ts
export class AtlasThreeCityBlueprintMaterialKit {
  readonly unitCylinderGeo = new THREE.CylinderGeometry(0.46, 0.54, 1, 10);
  readonly unitPlinthGeo = createChamferedPlinthGeometry();
  readonly unitTreeTrunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1, 6);
  readonly unitTreeCrownGeo = buildCityTreeCrownGeometry();
  readonly contactShadowGeo = new THREE.PlaneGeometry(1, 1);
  /** Non-cube hexagonal prism used ONLY in headless Node tests when no GLB loader is attached. */
  readonly headlessProxyGeo = new THREE.CylinderGeometry(0.42, 0.48, 1, 6);

  private cobbleFallbackTex: THREE.CanvasTexture | null | undefined = undefined;
  private contactShadowTex: THREE.CanvasTexture | null | undefined = undefined;
  private readonly wallMaterials = new Map<BlueprintWallStyle, THREE.MeshStandardMaterial>();
  private readonly parkMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly plinthMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly streetMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly plazaMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly canalMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly pbrMapCache: AtlasThreePbrMapCache | null;
  private disposed = false;

  readonly streetMat: THREE.MeshStandardMaterial;
  readonly plazaMat: THREE.MeshStandardMaterial;
  readonly waterMat = new THREE.MeshStandardMaterial({
    color: 0x1d637d,
    roughness: 0.22,
    metalness: 0.24,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  readonly parkMat = new THREE.MeshStandardMaterial({
    color: 0x567441,
    roughness: 0.98,
    metalness: 0.0,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  readonly treeTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x5b402c,
    roughness: 0.95,
    metalness: 0.0,
  });
  readonly treeCrownMat = createFoliageMaterial('broadleaf', 0x6b9857);
  readonly contactShadowMat: THREE.MeshBasicMaterial;
  readonly headlessProxyMat = new THREE.MeshStandardMaterial({
    color: 0x8f8778,
    roughness: 0.9,
    metalness: 0.04,
  });

  constructor(pbrMapCache?: AtlasThreePbrMapCache) {
    this.pbrMapCache = pbrMapCache ?? null;
    this.contactShadowGeo.rotateX(-Math.PI * 0.5);

    const cobble = this.pbrMapCache?.loadSet('cobble') ?? null;
    if (cobble) {
      this.streetMat = new THREE.MeshStandardMaterial({
        map: cobble.diff,
        normalMap: cobble.nor,
        roughnessMap: cobble.rough,
        normalScale: new THREE.Vector2(0.85, 0.85),
        color: 0xd9cfc0,
        roughness: 0.92,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      this.plazaMat = new THREE.MeshStandardMaterial({
        map: cobble.diff,
        normalMap: cobble.nor,
        roughnessMap: cobble.rough,
        normalScale: new THREE.Vector2(0.65, 0.65),
        color: 0xe6dccb,
        roughness: 0.9,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    } else {
      const fb = this.ensureCobbleFallback();
      this.streetMat = new THREE.MeshStandardMaterial({
        map: fb ?? null,
        color: fb ? 0xd4c8b5 : 0x8f826e,
        roughness: 0.93,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      this.plazaMat = new THREE.MeshStandardMaterial({
        map: fb ?? null,
        color: fb ? 0xe5dac7 : 0xa69881,
        roughness: 0.9,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    }

    const shadowTex = this.ensureContactShadowTex();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex ?? null,
      color: 0x050809,
      transparent: true,
      opacity: shadowTex ? 0.58 : 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
  }

  private ensureCobbleFallback(): THREE.CanvasTexture | null {
    if (this.cobbleFallbackTex === undefined) {
      this.cobbleFallbackTex = createCobblestoneTexture();
    }
    return this.cobbleFallbackTex;
  }

  private ensureContactShadowTex(): THREE.CanvasTexture | null {
    if (this.contactShadowTex === undefined) {
      this.contactShadowTex = createSoftContactShadowTexture();
    }
    return this.contactShadowTex;
  }

  getWallMaterial(style: BlueprintWallStyle): THREE.MeshStandardMaterial {
    const cached = this.wallMaterials.get(style);
    if (cached) return cached;
    const rock = this.pbrMapCache?.loadSet('rock') ?? null;
    const mat = new THREE.MeshStandardMaterial({
      map: rock?.diff ?? null,
      normalMap: rock?.nor ?? null,
      roughnessMap: rock?.rough ?? null,
      normalScale: new THREE.Vector2(0.9, 0.9),
      color: WALL_STYLE_TINT[style],
      roughness: style === 'basalt' ? 0.86 : 0.92,
      metalness: style === 'basalt' ? 0.06 : 0.02,
      side: THREE.DoubleSide,
    });
    this.wallMaterials.set(style, mat);
    return mat;
  }

  getParkMaterial(stylePack: string): THREE.MeshStandardMaterial {
    const cached = this.parkMaterials.get(stylePack);
    if (cached) return cached;
    const mat = new THREE.MeshStandardMaterial({
      color: parkTintForStylePack(stylePack),
      roughness: 0.98,
      metalness: 0.0,
      transparent: true,
      opacity: stylePack === 'desert-gulf' ? 0.14 : 0.18,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.parkMaterials.set(stylePack, mat);
    return mat;
  }

  getPlinthMaterial(stylePack: string, capital?: string): THREE.MeshStandardMaterial {
    if (this.disposed) return this.headlessProxyMat;
    const key = capital ? `${stylePack}:${capital}` : stylePack;
    const cached = this.plinthMaterials.get(key);
    if (cached) return cached;
    const rock = this.pbrMapCache?.loadSet('rock') ?? null;
    const mat = new THREE.MeshStandardMaterial({
      map: rock?.diff ?? null,
      normalMap: rock?.nor ?? null,
      roughnessMap: rock?.rough ?? null,
      normalScale: new THREE.Vector2(0.7, 0.7),
      color: resolveCityPlinthColorHex(stylePack, capital),
      roughness: 0.94,
      metalness: 0.02,
    });
    this.plinthMaterials.set(key, mat);
    return mat;
  }

  getStreetMaterial(stylePack: string, capital?: string): THREE.MeshStandardMaterial {
    if (this.disposed) return this.streetMat;
    const key = capital ? `${stylePack}:${capital}` : stylePack;
    const cached = this.streetMaterials.get(key);
    if (cached) return cached;
    const mat = this.streetMat.clone();
    mat.color.setHex(resolveCityGroundTintHex(stylePack, capital));
    mat.color.multiplyScalar(1.06);
    this.streetMaterials.set(key, mat);
    return mat;
  }

  getPlazaMaterial(stylePack: string, capital?: string): THREE.MeshStandardMaterial {
    if (this.disposed) return this.plazaMat;
    const key = capital ? `${stylePack}:${capital}` : stylePack;
    const cached = this.plazaMaterials.get(key);
    if (cached) return cached;
    const mat = this.plazaMat.clone();
    mat.color.setHex(resolveCityGroundTintHex(stylePack, capital));
    mat.color.multiplyScalar(1.14);
    this.plazaMaterials.set(key, mat);
    return mat;
  }

  getCanalWaterMaterial(stylePack: string): THREE.MeshStandardMaterial {
    if (this.disposed) return this.waterMat;
    const cached = this.canalMaterials.get(stylePack);
    if (cached) return cached;
    const color =
      stylePack === 'orkland'
        ? 0x263234
        : stylePack === 'steppe-slavic' || stylePack === 'desert-gulf' || stylePack === 'west-africa'
          ? 0x2a5763
          : 0x1b566c;
    const mat = this.waterMat.clone();
    mat.color.setHex(color);
    mat.opacity = stylePack === 'orkland' ? 0.68 : 0.76;
    this.canalMaterials.set(stylePack, mat);
    return mat;
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    if (this.cobbleFallbackTex) this.cobbleFallbackTex.needsUpdate = true;
    if (this.contactShadowTex) this.contactShadowTex.needsUpdate = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unitCylinderGeo.dispose();
    this.unitPlinthGeo.dispose();
    this.unitTreeTrunkGeo.dispose();
    this.unitTreeCrownGeo.dispose();
    this.contactShadowGeo.dispose();
    this.headlessProxyGeo.dispose();
    this.cobbleFallbackTex?.dispose();
    this.contactShadowTex?.dispose();
    for (const m of this.wallMaterials.values()) m.dispose();
    this.wallMaterials.clear();
    for (const m of this.parkMaterials.values()) m.dispose();
    this.parkMaterials.clear();
    for (const m of this.plinthMaterials.values()) m.dispose();
    this.plinthMaterials.clear();
    for (const m of this.streetMaterials.values()) m.dispose();
    this.streetMaterials.clear();
    for (const m of this.plazaMaterials.values()) m.dispose();
    this.plazaMaterials.clear();
    for (const m of this.canalMaterials.values()) m.dispose();
    this.canalMaterials.clear();
    this.streetMat.dispose();
    this.plazaMat.dispose();
    this.waterMat.dispose();
    this.parkMat.dispose();
    this.treeTrunkMat.dispose();
    this.treeCrownMat.dispose();
    this.contactShadowMat.dispose();
    this.headlessProxyMat.dispose();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts:42

```ts
export function blueprintToWorld(
  bx: number,
  by: number,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
): { readonly wx: number; readonly wz: number } {
  const w = Math.max(1, bp.bounds.width);
  const h = Math.max(1, bp.bounds.height);
  return {
    wx: anchorX + (bx / w - 0.5) * worldDiameter,
    wz: anchorZ + (by / h - 0.5) * worldDiameter,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts:229

```ts
export function buildWorldBlueprintNodesGroup(
  materials: AtlasThreeCityBlueprintMaterialKit,
  sampleY: (wx: number, wz: number) => number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'atlas3:city-bp-world-nodes';
  const settlements = listTerraConaBlueprintPlaces().filter((p) => p.tier !== 'capital');
  if (settlements.length === 0) return group;

  const mesh = new THREE.InstancedMesh(materials.headlessProxyGeo, materials.headlessProxyMat, settlements.length);
  mesh.name = 'atlas3:city-bp-nodes-headless';
  mesh.userData.isBlueprintSharedGeo = true;
  const dummy = new THREE.Object3D();
  const pickMeta: ResolvedRenderItem[] = [];
  settlements.forEach((place, idx) => {
    const realm = realmForPlace(place);
    const centerId = makeCityBlueprintBuildingId(place.slug, 'center');
    const assetId = resolveBlueprintLandmarkAssetId(realm, { id: centerId, role: 'landmark', name: place.name, glb: undefined }, idx);
    const meta = getTerraConaAssetPhysicalMeta(assetId);
    const s = place.tier === 'medium' ? 2.1 : 1.4;
    dummy.position.set(place.x, sampleY(place.x, place.z) + s * 0.5, place.z);
    dummy.rotation.set(0, (place.realmId * 0.7) % Math.PI, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
    pickMeta.push({
      id: makeCityBlueprintBuildingId(place.slug, 'center'),
      assetId,
      landmark: place.tier === 'medium',
      kind: 'secondary_town',
      siteName: place.name,
      customName: `${place.name} (${place.tier === 'medium' ? 'Mittelstadt' : 'Dorf'})`,
      worldX: place.x,
      worldZ: place.z,
      localX: place.x,
      localZ: place.z,
      rotationRad: 0,
      scale: 1,
      footprintRadius: place.worldRadiusWu * 0.4,
      isCustom: false,
      hasOverride: false,
      capital: place.capitalName,
      realm: place.realmName,
      widthM: meta.widthM,
      depthM: meta.depthM,
      heightM: meta.heightM,
      archetype: meta.archetype,
      roofStyle: meta.roofStyle,
      defaultBasement: meta.defaultBasement,
    });
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.userData.terraConaInstances = pickMeta;
  group.add(mesh);
  group.updateMatrixWorld(true);
  return group;
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts:288

```ts
export type BuiltCityBlueprintDetail = {
  readonly group: THREE.Group;
  readonly lotCount: number;
  readonly landmarkCount: number;
  readonly mountedInstances: number;
  readonly roadCount: number;
  readonly treeCount: number;
  readonly allItems: ResolvedRenderItem[];
  readonly pickableMeshes: THREE.InstancedMesh[];
};
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts:299

```ts
export function buildCityBlueprintDetailGroup(args: {
  readonly bp: CityBlueprintV1;
  readonly place: TerraConaBlueprintPlace;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly materials: AtlasThreeCityBlueprintMaterialKit;
  readonly isPlayerView: boolean;
  readonly overrides?: Readonly<Record<string, TerraConaBuildingOverride>>;
  readonly presetId?: AtlasGraphicsPresetId;
  readonly glbProvider?: CityBlueprintGlbProvider;
  readonly prebuiltPlan?: CityBlueprintMeshyPlan;
}): BuiltCityBlueprintDetail {
  const { bp, place, anchorX, anchorZ, worldDiameter, sampleY, materials, isPlayerView, overrides, glbProvider } = args;
  const group = new THREE.Group();
  group.name = `atlas3:city-bp-detail:${place.slug}`;
  group.position.set(anchorX, 0, anchorZ);

  const realm = realmForPlace(place);
  const infra = resolveBlueprintInfraAssets(realm);
  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
  const dummy = new THREE.Object3D();

  // 1) Soft biome-tinted park ground washes (zero neon flat wedges on sand/grass!)
  const parkMat = materials.getParkMaterial(realm.stylePack);
  for (const park of bp.parks) {
    const geo = buildPolygonGeometry(park.points, bp, anchorX, anchorZ, worldDiameter, sampleY, 0.03);
    if (geo) {
      const m = new THREE.Mesh(geo, parkMat);
      m.name = `atlas3:city-bp-park:${place.slug}:${park.id}`;
      m.receiveShadow = true;
      group.add(m);
    }
  }

  // 2) Merged terrain-conforming canals (culture-tuned water, 1 draw call per city)
  if (bp.water.canals.length > 0) {
    const canalGeo = buildMergedTerrainConformingRibbons({
      ribbons: convertBlueprintPolylineRibbons(bp.water.canals, bp, anchorX, anchorZ, worldDiameter, 0.68, 0.35),
      anchorX,
      anchorZ,
      sampleY,
      centerYOffset: 0.045,
      curbYOffset: 0.03,
      skirtDrop: 0.16,
    });
    if (canalGeo) {
      const m = new THREE.Mesh(canalGeo, materials.getCanalWaterMaterial(realm.stylePack));
      m.name = `atlas3:city-bp-canal:${place.slug}:merged`;
      group.add(m);
    }
  }

  // 3) Tessellated terrain-conforming plazas, merged streets & overland gate connectors
  const plazaMat = materials.getPlazaMaterial(realm.stylePack, place.capitalName);
  const streetMat = materials.getStreetMaterial(realm.stylePack, place.capitalName);
  for (const plaza of bp.plazas) {
    const geo = buildTerrainConformingPlazaGeometry({ plaza, bp, anchorX, anchorZ, worldDiameter, sampleY });
    const m = new THREE.Mesh(geo, plazaMat);
    m.receiveShadow = true;
    m.name = `atlas3:city-bp-plaza:${place.slug}:${plaza.id}`;
    group.add(m);
  }
  if (bp.streets.length > 0) {
    const streetGeo = buildMergedTerrainConformingRibbons({
      ribbons: convertBlueprintPolylineRibbons(bp.streets, bp, anchorX, anchorZ, worldDiameter, 1.0, 0.24),
      anchorX,
      anchorZ,
      sampleY,
      centerYOffset: 0.082,
      curbYOffset: 0.068,
      skirtDrop: 0.2,
      clipWaterY: TERRA_CONA_RELIEF_WATER_LEVEL + 0.05,
    });
    if (streetGeo) {
      const m = new THREE.Mesh(streetGeo, streetMat);
      m.receiveShadow = true;
      m.name = `atlas3:city-bp-street:${place.slug}:merged`;
      group.add(m);
    }
  }
  const connectorGeo = buildGateToOverlandConnectors({ bp, anchorX, anchorZ, worldDiameter, sampleY });
  if (connectorGeo) {
    const m = new THREE.Mesh(connectorGeo, streetMat);
    m.receiveShadow = true;
    m.name = `atlas3:city-bp-street:${place.slug}:connectors`;
    group.add(m);
  }

  // 4) Extruded 3D PBR City Walls (+Y battlement cap + masonry flanks + round stone bastion towers)
  const wallMat = materials.getWallMaterial(infra.wallStyle);
  const wallHeight = Math.max(0.85, Math.min(1.75, worldDiameter * 0.021));
  const wallWidth = Math.max(0.32, 5.8 * unitPerCu);
  const towerPts: CityBlueprintPoint2D[] = [];
  for (const wall of bp.walls) {
    const topGeo = buildRibbonGeometry(wall.points, wallWidth, bp, anchorX, anchorZ, worldDiameter, sampleY, wallHeight - 0.15, TERRA_CONA_RELIEF_WATER_LEVEL + 0.06);
    if (topGeo) {
      const m = new THREE.Mesh(topGeo, wallMat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.name = `atlas3:city-bp-wall:${place.slug}:${wall.id}`;
      group.add(m);
    }
    const sideGeo = buildExtrudedWallMasonryGeometry(wall.points, wallWidth, wallHeight, bp, anchorX, anchorZ, worldDiameter, sampleY);
    if (sideGeo) {
      const m = new THREE.Mesh(sideGeo, wallMat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.name = `atlas3:city-bp-wall-masonry:${place.slug}:${wall.id}`;
      group.add(m);
    }
    if (wall.towers) towerPts.push(...wall.towers);
  }
  if (towerPts.length > 0) {
    const dryTowers = towerPts.filter((pt) => {
      const p = blueprintToWorld(pt[0], pt[1], bp, anchorX, anchorZ, worldDiameter);
      return sampleY(p.wx, p.wz) > TERRA_CONA_RELIEF_WATER_LEVEL + 0.08;
    });
    if (dryTowers.length > 0) {
      const towers = new THREE.InstancedMesh(materials.unitCylinderGeo, wallMat, dryTowers.length);
      towers.userData.isBlueprintSharedGeo = true;
      towers.castShadow = true;
      towers.receiveShadow = true;
      towers.name = `atlas3:city-bp-towers:${place.slug}`;
      dryTowers.forEach((pt, idx) => {
        const p = blueprintToWorld(pt[0], pt[1], bp, anchorX, anchorZ, worldDiameter);
        const th = wallHeight * 1.65;
        dummy.position.set(p.wx - anchorX, sampleY(p.wx, p.wz) + th * 0.45, p.wz - anchorZ);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(wallWidth * 1.75, th, wallWidth * 1.75);
        dummy.updateMatrix();
        towers.setMatrixAt(idx, dummy.matrix);
      });
      towers.instanceMatrix.needsUpdate = true;
      towers.computeBoundingSphere();
      group.add(towers);
    }
  }

  const plan =
    args.prebuiltPlan ??
    planCityBlueprintMeshyAssets({
      bp,
      place,
      anchorX,
      anchorZ,
      worldDiameter,
      presetId: args.presetId ?? 'balanced',
      overrides,
      isPlayerView,
      sampleY,
    });

  // 5) Browser path: 100% real Meshy GLBs + contact shadows + biome trees
  if (glbProvider) {
    const mounted = mountCityBlueprintMeshyDetail({
      group,
      plan,
      bp,
      place,
      anchorX,
      anchorZ,
      worldDiameter,
      sampleY,
      materials,
      glbProvider,
    });
    group.updateMatrixWorld(true);
    return {
      group,
      lotCount: plan.visibleLotCount,
      landmarkCount: plan.visibleLandmarkCount,
      mountedInstances: mounted.mountedInstances,
      roadCount: bp.streets.length,
      treeCount: mounted.treeCount,
      allItems: plan.allItems,
      pickableMeshes: mounted.pickableMeshes,
    };
  }

  // 6) Headless Node test path (no GLB loader attached): non-cube 6-sided hit proxy ONLY
  const proxyMesh = new THREE.InstancedMesh(materials.headlessProxyGeo, materials.headlessProxyMat, Math.max(1, plan.allItems.length));
  proxyMesh.name = `atlas3:city-bp-headless-proxy:${place.slug}`;
  proxyMesh.userData.isBlueprintSharedGeo = true;
  plan.allItems.forEach((item, idx) => {
    const r = Math.max(0.25, item.footprintRadius);
    const h = item.landmark ? 1.8 : 0.7;
    const gx = anchorX + item.localX;
    const gz = anchorZ + item.localZ;
    dummy.position.set(item.localX, sampleY(gx, gz) + h * 0.5, item.localZ);
    dummy.rotation.set(0, item.rotationRad, 0);
    dummy.scale.set(r, h, r);
    dummy.updateMatrix();
    proxyMesh.setMatrixAt(idx, dummy.matrix);
  });
  proxyMesh.instanceMatrix.needsUpdate = true;
  proxyMesh.computeBoundingSphere();
  proxyMesh.userData.terraConaInstances = plan.allItems;
  group.add(proxyMesh);
  group.updateMatrixWorld(true);

  return {
    group,
    lotCount: plan.visibleLotCount,
    landmarkCount: plan.visibleLandmarkCount,
    mountedInstances: plan.allItems.length,
    roadCount: bp.streets.length,
    treeCount: 0,
    allItems: plan.allItems,
    pickableMeshes: plan.allItems.length > 0 ? [proxyMesh] : [],
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts:513

```ts
export function disposeBlueprintObjectGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      obj.dispose();
    } else if (
      obj instanceof THREE.Mesh &&
      obj.userData.isBlueprintSharedGeo !== true &&
      typeof obj.userData.terraConaCacheKey !== 'string'
    ) {
      obj.geometry.dispose();
    }
  });
  group.clear();
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts:53

```ts
export type CityBlueprintTreeResources = {
  readonly trunkGeo: THREE.BufferGeometry;
  readonly trunkMat: THREE.MeshStandardMaterial;
  readonly shadowGeo: THREE.BufferGeometry;
  readonly shadowMat: THREE.MeshBasicMaterial;
  readonly crownGeo: THREE.BufferGeometry;
  readonly crownMat: THREE.MeshStandardMaterial;
};
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts:62

```ts
export type CityBlueprintGlbProvider = {
  readonly loadAsset: (assetId: string, lod: 'game' | 'lod1') => Promise<LoadedAsset | null>;
  readonly getCachedAsset: (assetId: string, lod: 'game' | 'lod1') => LoadedAsset | null;
  readonly ensureTreeResources: (kind: TerraConaTreeKind) => CityBlueprintTreeResources;
};
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts:68

```ts
export type PlannedBlueprintAssetPair = {
  readonly assetId: string;
  readonly lod: 'game' | 'lod1';
};
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts:84

```ts
export type CityBlueprintMeshyPlan = {
  readonly realm: TerraConaRealm;
  readonly allItems: ResolvedRenderItem[];
  readonly visibleLotCount: number;
  readonly visibleLandmarkCount: number;
  readonly mountedLandmarks: RenderEntry[];
  readonly mountedLots: RenderEntry[];
  readonly bridges: Array<{ assetId: string; wx: number; wz: number; rotRad: number; scale: number; deckY?: number }>;
  readonly gates: Array<{ assetId: string; wx: number; wz: number; rotRad: number; scale: number }>;
  readonly quays: Array<{ assetId: string; wx: number; wz: number; rotRad: number; scale: number }>;
  readonly preloadPairs: PlannedBlueprintAssetPair[];
};
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts:142

```ts
export type BlueprintSettlementTransform = {
  readonly worldAnchorX: number;
  readonly worldAnchorZ: number;
  readonly canvasAnchorX: number;
  readonly canvasAnchorZ: number;
  readonly cityScale: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts:174

```ts
export function planCityBlueprintMeshyAssets(args: {
  readonly bp: CityBlueprintV1;
  readonly place: TerraConaBlueprintPlace;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly overrides?: Readonly<Record<string, TerraConaBuildingOverride>>;
  readonly isPlayerView: boolean;
  readonly settlementTransform?: BlueprintSettlementTransform | null;
  readonly sampleY?: (wx: number, wz: number) => number;
}): CityBlueprintMeshyPlan {
  const { bp, place, anchorX, anchorZ, worldDiameter: rawWorldDiameter, presetId, overrides, isPlayerView, settlementTransform } = args;
  const worldDiameter = Number.isFinite(rawWorldDiameter) && rawWorldDiameter > 0 ? rawWorldDiameter : 62;
  const sampleY = args.sampleY ?? sampleTerraConaReliefElevation;
  const realm = realmForPlace(place); const infra = resolveBlueprintInfraAssets(realm);
  const tr = settlementTransform ?? null;
  const evalAnchorX = tr ? tr.worldAnchorX : anchorX; const evalAnchorZ = tr ? tr.worldAnchorZ : anchorZ;
  const evalDiam = tr ? worldDiameter / tr.cityScale : worldDiameter;
  const evalUnitPerCu = evalDiam / Math.max(1, bp.bounds.width);
  const toCanvas = (ewx: number, ewz: number): readonly [number, number] =>
    tr ? [tr.canvasAnchorX + (ewx - tr.worldAnchorX) * tr.cityScale, tr.canvasAnchorZ + (ewz - tr.worldAnchorZ) * tr.cityScale] : [ewx, ewz];
  const exclusionIndex = buildCityPlacementExclusionIndex({ bp, anchorX: evalAnchorX, anchorZ: evalAnchorZ, worldDiameter: evalDiam });
  const cityHouseScale = Math.max(0.86, Math.min(1.08, evalDiam / 62));

  const allItems: ResolvedRenderItem[] = [];
  const mountedLandmarks: RenderEntry[] = [];
  const mountedLots: RenderEntry[] = [];
  const pairSet = new Set<string>();
  const preloadPairs: PlannedBlueprintAssetPair[] = [];
  const addPair = (assetId: string, lod: 'game' | 'lod1'): void => {
    const key = `${assetId}:${lod}`;
    if (pairSet.has(key)) return;
    pairSet.add(key);
    preloadPairs.push({ assetId, lod });
  };

  // Landmarks (Zero-Spoiler double guard; legacyId uses raw unfiltered index so Player View never shifts)
  let visibleLandmarkCount = 0;
  const occupied: Array<{ x: number; z: number; r: number }> = [];
  bp.landmarks.forEach((lm, rawIdx) => {
    if (isPlayerView && (lm.gmOnly === true || lm.role === 'secret')) return;
    visibleLandmarkCount += 1;
    const bpId = makeCityBlueprintBuildingId(place.slug, lm.id);
    const legacyId = place.tier === 'capital' ? `${place.capitalName}:${rawIdx}` : null;
    const hasLegacyOv = Boolean(legacyId && overrides && Object.hasOwn(overrides, legacyId));
    const hasBpOv = Boolean(overrides && Object.hasOwn(overrides, bpId));
    const id = hasLegacyOv && !hasBpOv ? legacyId! : bpId;
    const ov = hasBpOv ? overrides![bpId] : hasLegacyOv ? overrides![legacyId!] : undefined;
    if (ov?.deleted === true) return;
    const p = toWorld(lm.x, lm.y, bp, evalAnchorX, evalAnchorZ, evalDiam);
    const hasExplicitPos = ov?.x !== undefined || ov?.z !== undefined;
    const { wx, wz } = resolveOverrideCoords(p, ov, null);
    const assetId = ov?.assetId ?? resolveBlueprintLandmarkAssetId(realm, lm, rawIdx);
    const lw = Math.max(0.45, lm.w * evalUnitPerCu); const ld = Math.max(0.45, lm.d * evalUnitPerCu);
    const rotRad = ov?.rotationRad !== undefined ? ov.rotationRad : -lm.rot * DEG2RAD;
    const scale = typeof ov?.scale === 'number' && Number.isFinite(ov.scale) && ov.scale > 0 ? ov.scale : 1;
    const targetScale = Math.max(1.15, Math.min(3.1, Math.max(lw, ld) * 0.62)) * scale;
    const dryLm = hasExplicitPos ? { wx, wz } : findDryLandmarkSpot({
      index: exclusionIndex, rawX: wx, rawZ: wz, rotRad, halfW: lw * 0.42, halfD: ld * 0.42,
      sampleY, dryMinY: DRY_LAND_MIN_Y, waterMarginWu: CITY_WATER_MARGIN_WU * 0.85,
      streetClearanceWu: 0.08, maxSlope: CITY_MAX_FOOTPRINT_SLOPE + 0.12,
    });
    const mwx = dryLm ? dryLm.wx : wx; const mwz = dryLm ? dryLm.wz : wz;
    const [mcx, mcz] = toCanvas(mwx, mwz);
    const item = buildItemWithMeta({
      id, assetId, landmark: true, kind: place.tier === 'capital' ? 'capital_building' : 'secondary_town',
      ...(place.tier === 'capital' ? {} : { siteName: place.name }),
      customName: ov?.customName ?? lm.name,
      ...(isPlayerView ? {} : { gmNote: ov?.gmNote ?? lm.note }),
      worldX: mwx, worldZ: mwz, localX: mcx - anchorX, localZ: mcz - anchorZ,
      rotationRad: rotRad, scale, ...(ov?.scaleX !== undefined ? { scaleX: ov.scaleX } : {}), ...(ov?.scaleZ !== undefined ? { scaleZ: ov.scaleZ } : {}), footprintRadius: Math.max(lw, ld) * 0.55,
      isCustom: lm.manual === true, hasOverride: Boolean(ov), capital: place.capitalName, realm: place.realmName,
      ...(isPlayerView ? {} : lm.gmOnly ? { interiorSecretForPlayers: true } : {}),
      ...(ov?.interiorUpperFloors !== undefined ? { interiorUpperFloors: ov.interiorUpperFloors } : {}),
      ...(ov?.interiorHasCellar !== undefined ? { interiorHasCellar: ov.interiorHasCellar } : {}),
      ...(ov?.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: ov.interiorHasSecretDungeon } : {}),
      ...(ov?.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: ov.interiorDungeonTheme } : {}),
      ...(ov?.interiorSeedOffset !== undefined ? { interiorSeedOffset: ov.interiorSeedOffset } : {}),
      ...(ov?.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: ov.interiorSecretForPlayers } : {}),
    });
    allItems.push(item);
    if (dryLm) {
      mountedLandmarks.push({
        item, lod: 'game', tintHex: resolveBlueprintInstanceTintHex(realm, lm.role, undefined, true, id),
        castShadow: true, targetScale, baseCustomName: lm.name,
        ...(isPlayerView ? {} : { baseGmNote: lm.note }),
        ...(!isPlayerView && lm.gmOnly ? { baseSecretForPlayers: true } : {}),
      });
      addPair(assetId, 'game');
      occupied.push({ x: mwx, z: mwz, r: Math.max(1.5, targetScale * 1.08) });
    }
  });

  // Lots: strict water/canal/lake/slope/street/plaza exclusion + street-parallel dense wall-to-wall OBB packing
  const lotCap = presetId === 'high' ? 540 : presetId === 'lite' ? 140 : 340;
  const gameLotCap = presetId === 'high' ? 128 : presetId === 'lite' ? 24 : 72;
  const placedOBBs: OrientedFootprint2D[] = [];
  const canPlaceOBB = (x: number, z: number, obb: OrientedFootprint2D): boolean => {
    for (const o of occupied) {
      const dx = x - o.x; const dz = z - o.z;
      if (dx * dx + dz * dz < o.r * o.r) return false;
    }
    for (const p of placedOBBs) {
      if (footprintsOverlapOBB(obb, p, 0.72, 0.80)) return false;
    }
    return true;
  };

  let visibleLotCount = 0;
  const candidateLots: Array<{ item: ResolvedRenderItem; distSq: number; idx: number; styleZone?: string; role: string; targetScale: number; baseCustomName?: string; baseGmNote?: string; baseSecretForPlayers?: boolean; obb: OrientedFootprint2D | null; edgeKind: 'street' | 'canal' | 'free'; edgeDist: number; forcePos: boolean }> = [];
  bp.lots.forEach((lot, idx) => {
    if (isPlayerView && lot.gmOnly === true) return;
    const id = makeCityBlueprintBuildingId(place.slug, lot.id);
    const ov = overrides && Object.hasOwn(overrides, id) ? overrides[id] : undefined;
    if (ov?.deleted === true) return;
    visibleLotCount += 1;
    const p = toWorld(lot.x, lot.y, bp, evalAnchorX, evalAnchorZ, evalDiam);
    const hasExplicitPos = ov?.x !== undefined || ov?.z !== undefined;
    const hasExplicitRot = ov?.rotationRad !== undefined;
    const { wx, wz } = resolveOverrideCoords(p, ov, null);
    const assetId = ov?.assetId ?? resolveBlueprintLotAssetId(realm, lot, idx);
    const scale = typeof ov?.scale === 'number' && Number.isFinite(ov.scale) && ov.scale > 0 ? ov.scale : 1;
    const rawFloors = Number.isFinite(lot.floors) ? (lot.floors as number) : 2;
    const floorFactor = 0.92 + (Math.max(1, Math.min(5, rawFloors)) - 2) * 0.045;
    const targetScale = Math.max(0.80, Math.min(1.18, cityHouseScale * floorFactor)) * scale;
    const halfW = Math.max(0.45, targetScale * 0.95); const halfD = Math.max(0.45, targetScale * 0.82);
    const fallbackRot = hasExplicitRot ? ov!.rotationRad! : -lot.rot * DEG2RAD;
    const placed = hasExplicitPos ? { wx, wz, rotRad: fallbackRot, edgeKind: 'free' as const, edgeKey: 'ov', distAlongEdge: 0, edgeDist: 0 }
      : placeAndAlignResidentialLot({
          index: exclusionIndex, rawX: wx, rawZ: wz, fallbackRotRad: fallbackRot, halfW, halfD,
          sampleY, dryMinY: DRY_LAND_MIN_Y, waterMarginWu: CITY_WATER_MARGIN_WU,
          streetClearanceWu: CITY_STREET_CLEARANCE_WU, maxSlope: CITY_MAX_FOOTPRINT_SLOPE,
        });
    const mwx = placed ? placed.wx : wx; const mwz = placed ? placed.wz : wz;
    const rotRad = hasExplicitRot ? ov!.rotationRad! : (placed ? placed.rotRad : fallbackRot);
    const [mcx, mcz] = toCanvas(mwx, mwz);
    const lx = mcx - anchorX; const lz = mcz - anchorZ;
    const item = buildItemWithMeta({
      id, assetId, landmark: false, kind: place.tier === 'capital' ? 'capital_building' : 'secondary_town',
      ...(place.tier === 'capital' ? {} : { siteName: place.name }),
      customName: ov?.customName ?? lot.name ?? `${lot.district} · ${lot.id}`,
      ...(isPlayerView ? {} : ov?.gmNote || lot.note ? { gmNote: ov?.gmNote ?? lot.note } : {}),
      worldX: mwx, worldZ: mwz, localX: lx, localZ: lz, rotationRad: rotRad, scale, ...(ov?.scaleX !== undefined ? { scaleX: ov.scaleX } : {}), ...(ov?.scaleZ !== undefined ? { scaleZ: ov.scaleZ } : {}),
      footprintRadius: Math.max(halfW, halfD),
      isCustom: lot.manual === true, hasOverride: Boolean(ov), capital: place.capitalName, realm: place.realmName,
      ...(isPlayerView ? {} : lot.gmOnly ? { interiorSecretForPlayers: true } : {}),
      ...(ov?.interiorUpperFloors !== undefined ? { interiorUpperFloors: ov.interiorUpperFloors } : {}),
      ...(ov?.interiorHasCellar !== undefined ? { interiorHasCellar: ov.interiorHasCellar } : {}),
      ...(ov?.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: ov.interiorHasSecretDungeon } : {}),
      ...(ov?.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: ov.interiorDungeonTheme } : {}),
      ...(ov?.interiorSeedOffset !== undefined ? { interiorSeedOffset: ov.interiorSeedOffset } : {}),
      ...(ov?.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: ov.interiorSecretForPlayers } : {}),
    });
    allItems.push(item);
    candidateLots.push({
      item, distSq: lx * lx + lz * lz, idx, styleZone: lot.styleZone, role: lot.role, targetScale,
      baseCustomName: lot.name ?? `${lot.district} · ${lot.id}`,
      ...(isPlayerView || !lot.note ? {} : { baseGmNote: lot.note }),
      ...(!isPlayerView && lot.gmOnly ? { baseSecretForPlayers: true } : {}),
      obb: placed ? { wx: mwx, wz: mwz, rotRad, halfW, halfD } : null,
      edgeKind: placed ? placed.edgeKind : 'free',
      edgeDist: placed ? placed.edgeDist : Infinity,
      forcePos: hasExplicitPos || lot.manual === true,
    });
  });

  // Pack street-/canal-front lots tightly wall-to-wall from city core outward (explicit position/manual always first).
  const forcedLots = candidateLots.filter((c) => c.forcePos);
  const restLots = candidateLots
    .filter((c) => !c.forcePos && c.obb !== null)
    .sort((a, b) => {
      const aFront = a.edgeKind !== 'free' ? 0 : 1;
      const bFront = b.edgeKind !== 'free' ? 0 : 1;
      if (aFront !== bFront) return aFront - bFront;
      return a.distSq - b.distSq;
    });
  const chosenLots: Array<{ c: typeof candidateLots[number]; forced: boolean }> = [];
  for (const c of forcedLots) {
    if (c.obb) placedOBBs.push(c.obb);
    chosenLots.push({ c, forced: true });
  }
  for (const c of restLots) {
    if (chosenLots.length >= lotCap) break;
    if (!c.obb || !canPlaceOBB(c.obb.wx, c.obb.wz, c.obb)) continue;
    placedOBBs.push(c.obb);
    chosenLots.push({ c, forced: false });
  }
  const gamePickSet = new Set(
    chosenLots.filter((x) => !x.forced).sort((a, b) => a.c.distSq - b.c.distSq).slice(0, gameLotCap).map((x) => x.c.item.id),
  );
  for (const { c, forced } of chosenLots) {
    const useGame = forced || gamePickSet.has(c.item.id);
    const lod: 'game' | 'lod1' = useGame ? 'game' : 'lod1';
    mountedLots.push({
      item: c.item, lod,
      tintHex: resolveBlueprintInstanceTintHex(realm, c.role, c.styleZone, false, c.item.id),
      castShadow: false, targetScale: c.targetScale,
      baseCustomName: c.baseCustomName, baseGmNote: c.baseGmNote, baseSecretForPlayers: c.baseSecretForPlayers,
    });
    addPair(c.item.assetId, lod);
  }

  // Bridges strictly over rendered water (wet midpoint + dry abutments), dry gates & dry canal quays
  const bridges: CityBlueprintMeshyPlan['bridges'] = [];
  for (const br of bp.bridges.slice(0, 18)) {
    const valid = validateBridgeOverRenderedWater({
      bridge: br, bp, anchorX: evalAnchorX, anchorZ: evalAnchorZ, worldDiameter: evalDiam, index: exclusionIndex,
      sampleY, waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    });
    if (!valid) continue;
    const [bwx, bwz] = toCanvas(valid.wx, valid.wz);
    addPair(infra.bridgeAssetId, 'lod1');
    bridges.push({
      assetId: infra.bridgeAssetId, wx: bwx, wz: bwz, rotRad: valid.rotRad,
      scale: Math.max(0.55, Math.min(1.45, valid.spanWu * 0.34)), deckY: valid.deckY,
    });
  }

  const gates: CityBlueprintMeshyPlan['gates'] = [];
  for (const wall of bp.walls) {
    for (const gt of wall.gates ?? []) {
      const p = toWorld(gt.x, gt.y, bp, evalAnchorX, evalAnchorZ, evalDiam);
      const gy = sampleY(p.wx, p.wz);
      if (!(Number.isFinite(gy) && gy > DRY_LAND_MIN_Y)) continue;
      if (mountedLandmarks.some((lm) => lm.item.assetId === infra.gateAssetId && Math.hypot(lm.item.worldX - p.wx, lm.item.worldZ - p.wz) < 4.8)) continue;
      const [gwx, gwz] = toCanvas(p.wx, p.wz);
      addPair(infra.gateAssetId, 'game');
      gates.push({ assetId: infra.gateAssetId, wx: gwx, wz: gwz, rotRad: -((gt.rot ?? 0) * DEG2RAD), scale: 0.92 });
    }
  }

  const quays: CityBlueprintMeshyPlan['quays'] = [];
  for (const canal of bp.water.canals.slice(0, 3)) {
    const step = Math.max(1, Math.floor(canal.points.length / 4));
    for (let i = 0; i < canal.points.length - 1 && quays.length < 14; i += step) {
      const a = toWorld(canal.points[i]![0], canal.points[i]![1], bp, evalAnchorX, evalAnchorZ, evalDiam);
      const b = toWorld(canal.points[i + 1]![0], canal.points[i + 1]![1], bp, evalAnchorX, evalAnchorZ, evalDiam);
      const tx = b.wx - a.wx; const tz = b.wz - a.wz;
      const len = Math.hypot(tx, tz) || 1;
      const offset = Math.max(0.8, canal.width * evalUnitPerCu * 0.62);
      const qx = a.wx + (-tz / len) * offset; const qz = a.wz + (tx / len) * offset;
      const qy = sampleY(qx, qz);
      if (!(Number.isFinite(qy) && qy > DRY_LAND_MIN_Y)) continue;
      const [qwx, qwz] = toCanvas(qx, qz);
      addPair(infra.quayAssetId, 'lod1');
      quays.push({ assetId: infra.quayAssetId, wx: qwx, wz: qwz, rotRad: Math.atan2(-tz, tx), scale: 0.62 });
    }
  }

  return {
    realm,
    allItems,
    visibleLotCount,
    visibleLandmarkCount,
    mountedLandmarks,
    mountedLots,
    bridges,
    gates,
    quays,
    preloadPairs,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts:450

```ts
export function mountCityBlueprintMeshyDetail(args: {
  readonly group: THREE.Group;
  readonly plan: CityBlueprintMeshyPlan;
  readonly bp: CityBlueprintV1;
  readonly place: TerraConaBlueprintPlace;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly materials: AtlasThreeCityBlueprintMaterialKit;
  readonly glbProvider: CityBlueprintGlbProvider;
}): { readonly pickableMeshes: THREE.InstancedMesh[]; readonly mountedInstances: number; readonly treeCount: number } {
  const { group, plan, bp, place, anchorX, anchorZ, worldDiameter, sampleY, materials, glbProvider } = args;
  const pickableMeshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D(); const color = new THREE.Color();
  const shadowMatrices: THREE.Matrix4[] = []; const plinths: PlinthPlacement[] = [];
  let mountedInstances = 0;

  const mountEntries = (entries: readonly RenderEntry[], tag: string): void => {
    const dryEntries = entries.filter((e) => {
      if (e.item.hasOverride || e.item.isCustom) return true;
      const sy = sampleY(anchorX + e.item.localX, anchorZ + e.item.localZ);
      return Number.isFinite(sy) && sy > DRY_LAND_MIN_Y;
    });
    const grouped = new Map<string, RenderEntry[]>();
    for (const e of dryEntries) {
      const k = `${e.item.assetId}:${e.lod}:${e.castShadow ? 's' : 'n'}`;
      const list = grouped.get(k) ?? [];
      list.push(e);
      grouped.set(k, list);
    }
    for (const [, list] of grouped) {
      const first = list[0]!;
      const loaded = glbProvider.getCachedAsset(first.item.assetId, first.lod);
      if (!loaded) continue;
      for (const part of loaded.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = first.castShadow;
        inst.receiveShadow = true;
        inst.frustumCulled = true;
        inst.name = `atlas3:city-bp-meshy:${place.slug}:${tag}:${first.lod}:${first.item.assetId}`; if (tag === 'lot' && first.lod === 'game' && !first.castShadow) inst.userData.atlasShadowRole = 'city-fabric';
        inst.userData.terraConaAssetId = first.item.assetId;
        inst.userData.terraConaCacheKey = `${first.item.assetId}:${first.lod}`;
        inst.userData.terraConaAssetRadius = loaded.maxHorizRadius;
        inst.userData.terraConaInstances = list.map((e) => e.item);
        inst.userData.terraConaBaseDefaults = list.map((e) => ({
          customName: e.baseCustomName,
          gmNote: e.baseGmNote,
          secretForPlayers: e.baseSecretForPlayers,
        }));
        list.forEach((entry, idx) => {
          const lx = entry.item.localX;
          const lz = entry.item.localZ;
          const sx = entry.item.scaleX ?? 1; const sz = entry.item.scaleZ ?? 1;
          const gy = groundBuildingY(anchorX + lx, anchorZ + lz, entry.item.footprintRadius * Math.max(sx, sz), sampleY);
          dummy.position.set(lx, gy, lz);
          dummy.rotation.set(0, entry.item.rotationRad, 0);
          dummy.scale.set(entry.targetScale * sx, entry.targetScale, entry.targetScale * sz);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
          color.setHex(entry.tintHex);
          inst.setColorAt(idx, color);
          if (part === loaded.parts[0]) {
            const sr = Math.max(1.2, loaded.maxHorizRadius * entry.targetScale * 2.1);
            dummy.position.set(lx, gy + 0.04, lz); dummy.rotation.set(0, entry.item.rotationRad, 0); dummy.scale.set(sr * sx, 1, sr * sz); dummy.updateMatrix();
            shadowMatrices.push(dummy.matrix.clone());
            if (!OPEN_ARCH_NO_PLINTH.has(entry.item.assetId)) {
              plinths.push({ x: lx, y: gy, z: lz, rotationRad: entry.item.rotationRad, radiusWu: Math.max(0.45, loaded.maxHorizRadius * entry.targetScale * 0.86), depthWu: entry.item.landmark ? 2.4 : 2.0, scaleX: sx, scaleZ: sz });
            }
          }
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        group.add(inst);
        pickableMeshes.push(inst);
      }
      mountedInstances += list.length;
    }
  };

  mountEntries(plan.mountedLandmarks, 'lm');
  mountEntries(plan.mountedLots, 'lot');

  // Infra GLBs (bridges, gates, quays)
  const mountInfra = (items: ReadonlyArray<{ assetId: string; wx: number; wz: number; rotRad: number; scale: number; deckY?: number }>, lod: 'game' | 'lod1', tag: string): void => {
    const byAsset = new Map<string, typeof items[number][]>();
    for (const it of items) {
      const l = byAsset.get(it.assetId) ?? [];
      l.push(it);
      byAsset.set(it.assetId, l);
    }
    for (const [assetId, list] of byAsset) {
      const loaded = glbProvider.getCachedAsset(assetId, lod);
      if (!loaded) continue;
      for (const part of loaded.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = tag === 'gate';
        inst.receiveShadow = true;
        inst.name = `atlas3:city-bp-infra:${place.slug}:${tag}:${assetId}`;
        inst.userData.terraConaAssetId = assetId;
        inst.userData.terraConaCacheKey = `${assetId}:${lod}`;
        list.forEach((it, idx) => {
          const gy = tag === 'bridge' && typeof it.deckY === 'number' ? it.deckY : sampleY(it.wx, it.wz) + (tag === 'bridge' ? 0.08 : 0.02);
          dummy.position.set(it.wx - anchorX, gy, it.wz - anchorZ);
          dummy.rotation.set(0, it.rotRad, 0);
          dummy.scale.setScalar(it.scale);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        group.add(inst);
      }
      mountedInstances += list.length;
    }
  };

  mountInfra(plan.bridges, 'lod1', 'bridge');
  mountInfra(plan.gates, 'game', 'gate');
  mountInfra(plan.quays, 'lod1', 'quay');

  // Soft instanced contact shadows (#1429 #4)
  if (shadowMatrices.length > 0) {
    const shadows = new THREE.InstancedMesh(materials.contactShadowGeo, materials.contactShadowMat, shadowMatrices.length);
    shadows.userData.isBlueprintSharedGeo = true; shadows.renderOrder = 1;
    shadows.name = `atlas3:city-bp-contact-shadows:${place.slug}`; shadows.userData.atlasShadowRole = 'building-shadow-blob';
    shadowMatrices.forEach((mat, i) => shadows.setMatrixAt(i, mat));
    shadows.instanceMatrix.needsUpdate = true; shadows.computeBoundingSphere(); group.add(shadows);
  }
  mountCityFoundationPlinths({ group, name: `atlas3:city-bp-plinths:${place.slug}`, plinthGeo: materials.unitPlinthGeo, plinthMat: materials.getPlinthMaterial(plan.realm.stylePack, plan.realm.capital), placements: plinths });

  // Biome-matched alpha-foliage park trees (cherry in Shima Bay, autumn+pine in Dornell, palms in Al-Dakar, etc.)
  const treesByKind = new Map<TerraConaTreeKind, Array<{ x: number; y: number; z: number; s: number; rot: number }>>();
  let treeCount = 0;
  for (const park of bp.parks) {
    if (treeCount >= MAX_PARK_TREES_MESHY || park.points.length < 3) break;
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const [px, py] of park.points) {
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
    }
    const step = Math.max(20, (maxX - minX) * 0.14);
    for (let gx = minX; gx <= maxX && treeCount < MAX_PARK_TREES_MESHY; gx += step) {
      for (let gy = minY; gy <= maxY && treeCount < MAX_PARK_TREES_MESHY; gy += step) {
        if (!pointInPoly(gx, gy, park.points)) continue;
        const p = toWorld(gx, gy, bp, anchorX, anchorZ, worldDiameter);
        const py = sampleY(p.wx, p.wz);
        if (py <= DRY_LAND_MIN_Y) continue;
        const kind = resolveBlueprintParkTreeKind(plan.realm, treeCount);
        const list = treesByKind.get(kind) ?? [];
        list.push({ x: p.wx - anchorX, y: py, z: p.wz - anchorZ, s: 0.78 + ((Math.round(gx + gy) % 5) * 0.1), rot: (gx * 0.37 + gy * 0.19) % (Math.PI * 2) });
        treesByKind.set(kind, list);
        treeCount += 1;
      }
    }
  }
  for (const [kind, list] of treesByKind) {
    const res = glbProvider.ensureTreeResources(kind);
    const trunks = new THREE.InstancedMesh(res.trunkGeo, res.trunkMat, list.length);
    const crowns = new THREE.InstancedMesh(res.crownGeo, res.crownMat, list.length);
    const blobs = new THREE.InstancedMesh(res.shadowGeo, res.shadowMat, list.length);
    trunks.userData.isBlueprintSharedGeo = crowns.userData.isBlueprintSharedGeo = blobs.userData.isBlueprintSharedGeo = true;
    trunks.receiveShadow = crowns.receiveShadow = true; blobs.renderOrder = 1;
    trunks.name = `atlas3:city-bp-trunks:${place.slug}:${kind}`; trunks.userData.atlasShadowRole = 'tree';
    crowns.name = `atlas3:city-bp-crowns:${place.slug}:${kind}`; crowns.userData.atlasShadowRole = 'tree';
    blobs.name = `atlas3:city-bp-tree-shadows:${place.slug}:${kind}`; blobs.userData.atlasShadowRole = 'tree-shadow-blob';
    list.forEach((tr, i) => {
      dummy.position.set(tr.x, tr.y - 0.06, tr.z); dummy.rotation.set(0, tr.rot, 0); dummy.scale.setScalar(tr.s); dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix); crowns.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tr.x, Math.max(0.08, tr.y + 0.06), tr.z); dummy.scale.setScalar(tr.s * 0.85); dummy.updateMatrix();
      blobs.setMatrixAt(i, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = crowns.instanceMatrix.needsUpdate = blobs.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere(); crowns.computeBoundingSphere(); blobs.computeBoundingSphere();
    group.add(trunks, crowns, blobs);
  }

  return { pickableMeshes, mountedInstances, treeCount };
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts:635

```ts
export async function buildWorldMeshySettlementsGroup(args: {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly span: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly materials: AtlasThreeCityBlueprintMaterialKit;
  readonly glbProvider: CityBlueprintGlbProvider;
  readonly excludeSlug?: string | null;
  readonly overrides?: Readonly<Record<string, TerraConaBuildingOverride>>;
  readonly isPlayerView?: boolean;
}): Promise<{
  readonly group: THREE.Group;
  readonly pickableMeshes: THREE.InstancedMesh[];
  readonly instanceCount: number;
  readonly hadMissingAsset: boolean;
}> {
  const { cameraX, cameraZ, span, sampleY, materials, glbProvider, excludeSlug, overrides, isPlayerView = true } = args;
  const reach = Math.max(125, span * 1.45);
  const reachSq = reach * reach;
  const visible = listTerraConaBlueprintPlaces().filter((p) => {
    if (p.slug === excludeSlug) return false;
    const dx = p.x - cameraX;
    const dz = p.z - cameraZ;
    return dx * dx + dz * dz <= reachSq;
  });

  const group = new THREE.Group();
  group.name = 'atlas3:city-bp-world-settlements';
  if (visible.length === 0) return { group, pickableMeshes: [], instanceCount: 0, hadMissingAsset: false };

  type ClusterEntry = { item: ResolvedRenderItem; scale: number; tintHex: number; baseCustomName: string };
  const byAsset = new Map<string, ClusterEntry[]>();
  const neededAssets = new Set<string>();
  const shadowMatrices: THREE.Matrix4[] = []; const plinths: PlinthPlacement[] = [];
  const dummy = new THREE.Object3D();

  for (const place of visible) {
    const realm = realmForPlace(place);
    const isCap = place.tier === 'capital';
    const assets = isCap
      ? [...realm.landmarkIds.slice(0, 1), ...resolveSettlementClusterAssets(realm, 'medium')]
      : resolveSettlementClusterAssets(realm, place.tier as 'medium' | 'small');
    const count = isCap ? 7 : place.tier === 'medium' ? 4 : 2;
    for (let i = 0; i < count; i += 1) {
      const id = makeCityBlueprintBuildingId(place.slug, `lm-${i + 1}`);
      const ov = overrides && Object.hasOwn(overrides, id) ? overrides[id] : undefined;
      if (ov?.deleted === true) continue;
      const assetId = ov?.assetId ?? assets[i % assets.length]!;
      neededAssets.add(assetId);
      const angle = (i / count) * Math.PI * 2 + (place.realmId * 0.45);
      const dist = i === 0 ? 0 : isCap ? 5.2 + (i % 2) * 2.8 : place.tier === 'medium' ? 2.4 : 1.7;
      const rawWx = place.x + Math.cos(angle) * dist;
      const rawWz = place.z + Math.sin(angle) * dist;
      const dryOffset = sampleY(rawWx, rawWz) > DRY_LAND_MIN_Y;
      const baseWx = dryOffset ? rawWx : place.x;
      const baseWz = dryOffset ? rawWz : place.z;
      const wx = ov?.x !== undefined ? ov.x : baseWx;
      const wz = ov?.z !== undefined ? ov.z : baseWz;
      const ovScale = typeof ov?.scale === 'number' && Number.isFinite(ov.scale) && ov.scale > 0 ? ov.scale : 1;
      const baseScale = i === 0 && isCap ? 1.55 : isCap ? 0.92 : i === 0 && place.tier === 'medium' ? 0.85 : 0.62;
      const scale = baseScale * ovScale;
      const rotRad = typeof ov?.rotationRad === 'number' && Number.isFinite(ov.rotationRad) ? ov.rotationRad : angle + Math.PI * 0.5;
      const baseCustomName =
        i === 0 ? `${place.name} (${isCap ? 'Hauptstadt' : place.tier === 'medium' ? 'Mittelstadt' : 'Dorf'})` : `${place.name} · Haus #${i}`;
      const item = buildItemWithMeta({
        id,
        assetId,
        landmark: i === 0 && (isCap || place.tier === 'medium'),
        kind: isCap ? 'capital_building' : 'secondary_town',
        siteName: place.name,
        customName: ov?.customName ?? baseCustomName,
        ...(isPlayerView ? {} : ov?.gmNote ? { gmNote: ov.gmNote } : {}),
        worldX: wx,
        worldZ: wz,
        localX: wx,
        localZ: wz,
        rotationRad: rotRad,
        scale: ovScale, ...(ov?.scaleX !== undefined ? { scaleX: ov.scaleX } : {}), ...(ov?.scaleZ !== undefined ? { scaleZ: ov.scaleZ } : {}),
        footprintRadius: 1.8 * scale,
        isCustom: false,
        hasOverride: Boolean(ov),
        capital: place.capitalName,
        realm: place.realmName,
        ...(ov?.interiorUpperFloors !== undefined ? { interiorUpperFloors: ov.interiorUpperFloors } : {}),
        ...(ov?.interiorHasCellar !== undefined ? { interiorHasCellar: ov.interiorHasCellar } : {}),
        ...(ov?.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: ov.interiorHasSecretDungeon } : {}),
        ...(ov?.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: ov.interiorDungeonTheme } : {}),
        ...(ov?.interiorSeedOffset !== undefined ? { interiorSeedOffset: ov.interiorSeedOffset } : {}),
        ...(ov?.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: ov.interiorSecretForPlayers } : {}),
      });
      const list = byAsset.get(assetId) ?? [];
      list.push({ item, scale, tintHex: resolveBlueprintInstanceTintHex(realm, 'residential', undefined, i === 0, item.id), baseCustomName });
      byAsset.set(assetId, list);
    }
  }

  const loadedResults = await Promise.all([...neededAssets].map((id) => glbProvider.loadAsset(id, 'lod1')));
  const hadMissingAsset = loadedResults.some((res) => res === null);

  const pickableMeshes: THREE.InstancedMesh[] = [];
  const color = new THREE.Color();
  let instanceCount = 0;
  for (const [assetId, list] of byAsset) {
    const loaded = glbProvider.getCachedAsset(assetId, 'lod1');
    if (!loaded) continue;
    for (const part of loaded.parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.name = `atlas3:city-bp-settlement-meshy:${assetId}`;
      inst.userData.terraConaAssetId = assetId;
      inst.userData.terraConaCacheKey = `${assetId}:lod1`;
      inst.userData.terraConaAssetRadius = loaded.maxHorizRadius;
      inst.userData.terraConaInstances = list.map((e) => e.item);
      inst.userData.terraConaBaseDefaults = list.map((e) => ({
        customName: e.baseCustomName,
        gmNote: undefined,
      }));
      list.forEach((e, idx) => {
        const gy = groundBuildingY(e.item.worldX, e.item.worldZ, e.item.footprintRadius, sampleY);
        dummy.position.set(e.item.worldX, gy, e.item.worldZ);
        dummy.rotation.set(0, e.item.rotationRad, 0);
        const sx = e.item.scaleX ?? 1; const sz = e.item.scaleZ ?? 1;
        dummy.scale.set(e.scale * sx, e.scale, e.scale * sz);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        color.setHex(e.tintHex);
        inst.setColorAt(idx, color);
        if (part === loaded.parts[0]) {
          const sr = Math.max(1.1, loaded.maxHorizRadius * e.scale * 2.1);
          dummy.position.set(e.item.worldX, gy + 0.04, e.item.worldZ); dummy.scale.set(sr * sx, 1, sr * sz); dummy.updateMatrix();
          shadowMatrices.push(dummy.matrix.clone());
          plinths.push({ x: e.item.worldX, y: gy, z: e.item.worldZ, rotationRad: e.item.rotationRad, radiusWu: Math.max(0.55, loaded.maxHorizRadius * e.scale * 1.1), depthWu: 1.9, scaleX: sx, scaleZ: sz, stylePack: REALM_BY_NAME_STYLE.get(e.item.realm) ?? 'euro-civic' });
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
      pickableMeshes.push(inst);
    }
    instanceCount += list.length;
  }

  if (shadowMatrices.length > 0) {
    const shadows = new THREE.InstancedMesh(materials.contactShadowGeo, materials.contactShadowMat, shadowMatrices.length);
    shadows.userData.isBlueprintSharedGeo = true; shadows.renderOrder = 1; shadows.name = 'atlas3:city-bp-settlement-shadows';
    shadowMatrices.forEach((m, i) => shadows.setMatrixAt(i, m));
    shadows.instanceMatrix.needsUpdate = true; shadows.computeBoundingSphere(); group.add(shadows);
  }
  const plinthsByStyle = new Map<string, PlinthPlacement[]>();
  for (const p of plinths) { const sp = p.stylePack ?? 'euro-civic'; const l = plinthsByStyle.get(sp) ?? []; l.push(p); plinthsByStyle.set(sp, l); }
  for (const [sp, list] of plinthsByStyle) {
    mountCityFoundationPlinths({ group, name: `atlas3:city-bp-settlement-plinths:${sp}`, plinthGeo: materials.unitPlinthGeo, plinthMat: materials.getPlinthMaterial(sp), placements: list });
  }

  group.updateMatrixWorld(true);
  return { group, pickableMeshes, instanceCount, hadMissingAsset };
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-palettes.ts:52

```ts
export function resolveCityGroundTintHex(stylePack: string, capital?: string): number {
  if (capital && Object.hasOwn(CAPITAL_CITY_GROUND_TINT, capital)) {
    return CAPITAL_CITY_GROUND_TINT[capital]!;
  }
  return STYLE_PACK_GROUND_TINT[stylePack] ?? 0x9c9484;
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-palettes.ts:59

```ts
export function resolveCityPlinthColorHex(stylePack: string, capital?: string): number {
  const base = resolveCityGroundTintHex(stylePack, capital);
  const r = Math.max(0, Math.round(((base >> 16) & 0xff) * 0.82));
  const g = Math.max(0, Math.round(((base >> 8) & 0xff) * 0.81));
  const b = Math.max(0, Math.round((base & 0xff) * 0.79));
  return (r << 16) | (g << 8) | b;
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-palettes.ts:128

```ts
export function applyUrbanCoreTerracing(
  source: AtlasWorldHeightfieldSource,
  wx: number,
  wz: number,
  rawHeight: number,
): number {
  const relief = source.baseRelief;
  if (!relief || !Number.isFinite(rawHeight)) return rawHeight;
  const wb = source.worldBounds;
  if (wb && (wx < wb.minX || wx > wb.maxX || wz < wb.minZ || wz > wb.maxZ)) return rawHeight;
  const cache = getCapitalTerraceCache(source);
  if (!cache || cache.anchors.length === 0) return rawHeight;
  if (wx < cache.minX || wx > cache.maxX || wz < cache.minZ || wz > cache.maxZ) return rawHeight;

  let wSum = 0;
  let ySum = 0;
  let maxW = 0;
  for (let i = 0; i < cache.anchors.length; i += 1) {
    const a = cache.anchors[i]!;
    const dx = wx - a.x;
    const dz = wz - a.z;
    const dSq = dx * dx + dz * dz;
    if (dSq >= a.rOuterSq) continue;
    const w = 1 - smoothstep01(a.rInner, a.rOuter, Math.sqrt(dSq));
    if (w > 0.0001) {
      wSum += w;
      ySum += w * a.baseY;
      if (w > maxW) maxW = w;
    }
  }
  if (wSum <= 0.0001) return rawHeight;

  const baseElev = relief.sampleElevation(wx, wz);
  if (!Number.isFinite(baseElev)) return rawHeight;
  const shoreFade = smoothstep01(source.waterLevel + 0.2, source.waterLevel + 2.6, baseElev);
  if (shoreFade <= 0.0001) return rawHeight;
  const targetY = ySum / wSum;
  const userDelta = rawHeight - baseElev;
  const blend = maxW * shoreFade * 0.56;
  const terracedBase = baseElev + (targetY - baseElev) * blend;
  return terracedBase + userDelta;
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts:71

```ts
export type TerrainRibbonSpec = {
  readonly worldPoints: ReadonlyArray<readonly [number, number]>;
  readonly widthWu: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts:80

```ts
export function buildMergedTerrainConformingRibbons(args: {
  readonly ribbons: readonly TerrainRibbonSpec[];
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly centerYOffset?: number;
  readonly curbYOffset?: number;
  readonly skirtDrop?: number;
  readonly maxSegWu?: number;
  readonly uvTileRate?: number;
  readonly clipWaterY?: number;
}): THREE.BufferGeometry | null {
  const {
    ribbons, anchorX, anchorZ, sampleY,
    centerYOffset = 0.082, curbYOffset = 0.068, skirtDrop = 0.2,
    maxSegWu = MAX_RIBBON_SEG_WU, uvTileRate = UV_TILE_RATE, clipWaterY,
  } = args;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const r of ribbons) {
    if (!Number.isFinite(r.widthWu) || r.widthWu <= 0) continue;
    const pts = subdivideWorldPolyline(r.worldPoints, maxSegWu);
    if (pts.length < 2) continue;
    const nPts = pts.length;
    const isClosed = nPts >= 3 && Math.hypot(pts[0]![0] - pts[nPts - 1]![0], pts[0]![1] - pts[nPts - 1]![1]) < 0.05;
    const halfW = Math.max(0.08, r.widthWu * 0.5);
    const skirtW = halfW + 0.14;
    const baseOffset = positions.length / 3;
    let accumLen = 0;
    let lastTx = 1;
    let lastTz = 0;
    const dryFlags: boolean[] = [];

    for (let i = 0; i < nPts; i += 1) {
      const curr = pts[i]!;
      if (i > 0) accumLen += Math.hypot(curr[0] - pts[i - 1]![0], curr[1] - pts[i - 1]![1]);
      const prevPt = i === 0 ? (isClosed ? pts[nPts - 2]! : curr) : pts[i - 1]!;
      const nextPt = i === nPts - 1 ? (isClosed ? pts[1]! : curr) : pts[i + 1]!;
      let tx = nextPt[0] - prevPt[0];
      let tz = nextPt[1] - prevPt[1];
      let len = Math.hypot(tx, tz);
      // Foldback/180° hairpin fallback so cross-section never collapses to zero width.
      if (len < 1e-4) {
        tx = curr[0] - prevPt[0]; tz = curr[1] - prevPt[1]; len = Math.hypot(tx, tz);
        if (len < 1e-4) { tx = nextPt[0] - curr[0]; tz = nextPt[1] - curr[1]; len = Math.hypot(tx, tz); }
        if (len < 1e-4) { tx = lastTx; tz = lastTz; len = 1; }
      }
      tx /= len; tz /= len; lastTx = tx; lastTz = tz;
      const nx = -tz; const nz = tx;

      const lx = curr[0] + nx * halfW; const lz = curr[1] + nz * halfW;
      const rx = curr[0] - nx * halfW; const rz = curr[1] - nz * halfW;
      const slx = curr[0] + nx * skirtW; const slz = curr[1] + nz * skirtW;
      const srx = curr[0] - nx * skirtW; const srz = curr[1] - nz * skirtW;
      const yC = sampleY(curr[0], curr[1]);
      const safeYC = Number.isFinite(yC) ? yC : 0;
      const safeYL = Number.isFinite(sampleY(lx, lz)) ? sampleY(lx, lz) : safeYC;
      const safeYR = Number.isFinite(sampleY(rx, rz)) ? sampleY(rx, rz) : safeYC;
      const safeYSL = Number.isFinite(sampleY(slx, slz)) ? sampleY(slx, slz) : safeYL;
      const safeYSR = Number.isFinite(sampleY(srx, srz)) ? sampleY(srx, srz) : safeYR;

      positions.push(
        slx - anchorX, safeYSL - skirtDrop, slz - anchorZ,
        lx - anchorX, safeYL + curbYOffset, lz - anchorZ,
        curr[0] - anchorX, safeYC + centerYOffset, curr[1] - anchorZ,
        rx - anchorX, safeYR + curbYOffset, rz - anchorZ,
        srx - anchorX, safeYSR - skirtDrop, srz - anchorZ,
      );
      normals.push(nx * 0.28, 0.96, nz * 0.28, 0, 1, 0, 0, 1, 0, 0, 1, 0, -nx * 0.28, 0.96, -nz * 0.28);
      const u = accumLen * uvTileRate;
      const vSpan = halfW * 2 * uvTileRate;
      uvs.push(u, -0.22 * uvTileRate, u, 0, u, vSpan * 0.5, u, vSpan, u, vSpan + 0.22 * uvTileRate);
      dryFlags.push(clipWaterY === undefined || (safeYC > clipWaterY && safeYL > clipWaterY && safeYR > clipWaterY));
      if (i > 0 && dryFlags[i - 1] && dryFlags[i]) {
        const a = baseOffset + (i - 1) * 5;
        const b = a + 5;
        for (let c = 0; c < 4; c += 1) {
          indices.push(a + c, b + c, a + c + 1, a + c + 1, b + c, b + c + 1);
        }
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts:177

```ts
export function convertBlueprintPolylineRibbons(
  lines: ReadonlyArray<{ readonly points: readonly CityBlueprintPoint2D[]; readonly width: number }>,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
  widthScale: number,
  minWidthWu: number,
): TerrainRibbonSpec[] {
  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
  const out: TerrainRibbonSpec[] = [];
  for (const line of lines) {
    if (line.points.length < 2) continue;
    const worldPoints = line.points.map((pt) => {
      const p = bpToWorld(pt[0], pt[1], bp, anchorX, anchorZ, worldDiameter);
      return [p.wx, p.wz] as const;
    });
    out.push({ worldPoints, widthWu: Math.max(minWidthWu, line.width * unitPerCu * widthScale) });
  }
  return out;
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts:200

```ts
export function buildTerrainConformingPlazaGeometry(args: {
  readonly plaza: CityBlueprintPlaza;
  readonly bp: CityBlueprintV1;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly yOffset?: number;
}): THREE.BufferGeometry {
  const { plaza, bp, anchorX, anchorZ, worldDiameter, sampleY, yOffset = 0.065 } = args;
  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
  const center = bpToWorld(plaza.cx, plaza.cy, bp, anchorX, anchorZ, worldDiameter);
  const rx = Math.max(0.45, plaza.rx * unitPerCu);
  const ry = Math.max(0.45, plaza.ry * unitPerCu);
  const rings = Math.max(4, Math.ceil(Math.max(rx, ry) / MAX_PLAZA_RING_WU));
  const segs = 28;
  const rotRad = -plaza.rot * DEG2RAD;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushVert = (dx: number, dz: number): void => {
    const lx = dx * cosR + dz * sinR;
    const lz = -dx * sinR + dz * cosR;
    const wx = center.wx + lx;
    const wz = center.wz + lz;
    const y = sampleY(wx, wz);
    positions.push(wx - anchorX, (Number.isFinite(y) ? y : 0) + yOffset, wz - anchorZ);
    normals.push(0, 1, 0);
    uvs.push(wx * UV_TILE_RATE, wz * UV_TILE_RATE);
  };

  pushVert(0, 0);
  for (let ri = 1; ri <= rings; ri += 1) {
    const f = ri / rings;
    for (let si = 0; si < segs; si += 1) {
      const a = (si / segs) * Math.PI * 2;
      pushVert(Math.cos(a) * rx * f, Math.sin(a) * ry * f);
    }
  }

  for (let si = 0; si < segs; si += 1) {
    const next = (si + 1) % segs;
    indices.push(0, 1 + next, 1 + si);
  }
  for (let ri = 1; ri < rings; ri += 1) {
    const inner = 1 + (ri - 1) * segs;
    const outer = inner + segs;
    for (let si = 0; si < segs; si += 1) {
      const next = (si + 1) % segs;
      indices.push(inner + si, inner + next, outer + si);
      indices.push(inner + next, outer + next, outer + si);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts:299

```ts
export function buildGateToOverlandConnectors(args: {
  readonly bp: CityBlueprintV1;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly sampleY: (wx: number, wz: number) => number;
}): THREE.BufferGeometry | null {
  const { bp, anchorX, anchorZ, worldDiameter, sampleY } = args;
  const network = getTerraConaWorldRoadNetwork();
  if (network.roads.length === 0) return null;

  const origins: Array<readonly [number, number]> = [];
  for (const wall of bp.walls) {
    for (const gt of wall.gates ?? []) {
      const p = bpToWorld(gt.x, gt.y, bp, anchorX, anchorZ, worldDiameter);
      origins.push([p.wx, p.wz]);
    }
  }

  // Always include up to 4 outermost cardinal street endpoints so gate-less cities connect cleanly.
  const dirs: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dz] of dirs) {
    let bestScore = -Infinity;
    let bestPt: readonly [number, number] | null = null;
    for (const st of bp.streets) {
      if (st.points.length < 2) continue;
      for (const endIdx of [0, st.points.length - 1]) {
        const ep = bpToWorld(st.points[endIdx]![0], st.points[endIdx]![1], bp, anchorX, anchorZ, worldDiameter);
        const score = (ep.wx - anchorX) * dx + (ep.wz - anchorZ) * dz;
        if (score > bestScore) {
          bestScore = score;
          bestPt = [ep.wx, ep.wz];
        }
      }
    }
    if (bestPt && !origins.some((o) => Math.hypot(o[0] - bestPt![0], o[1] - bestPt![1]) < 4.5)) {
      origins.push(bestPt);
    }
  }

  // Cap connector length strictly so cities never shoot ruler-straight bars across distant plains/rivers.
  const maxReach = Math.min(28, worldDiameter * 0.42);
  const minDryY = TERRA_CONA_RELIEF_WATER_LEVEL + 0.14;
  const ribbons: TerrainRibbonSpec[] = [];
  for (const origin of origins) {
    const hit = queryNearestWorldRoad(network, origin[0], origin[1]);
    if (!hit.road || hit.distance > maxReach || hit.distance < 0.5) continue;
    const target = closestPointOnRoad(hit.road.points, origin[0], origin[1]);
    if (!target) continue;
    const segLen = Math.hypot(target[0] - origin[0], target[1] - origin[1]);
    const steps = Math.max(8, Math.ceil(segLen / 2.0));
    let submerged = false;
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      const y = sampleY(origin[0] + (target[0] - origin[0]) * t, origin[1] + (target[1] - origin[1]) * t);
      if (!Number.isFinite(y) || y <= minDryY) {
        submerged = true;
        break;
      }
    }
    if (submerged) continue;
    ribbons.push({
      worldPoints: [origin, target],
      widthWu: Math.max(0.65, Math.min(1.45, hit.halfWidth * 1.35)),
    });
  }

  if (ribbons.length === 0) return null;
  return buildMergedTerrainConformingRibbons({
    ribbons, anchorX, anchorZ, sampleY,
    centerYOffset: 0.072, curbYOffset: 0.058, skirtDrop: 0.22,
  });
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts:377

```ts
export function alignLotRotationToStreet(
  lot: Pick<CityBlueprintLot, 'x' | 'y'>,
  streets: readonly CityBlueprintStreet[],
  fallbackRotRad: number,
  maxDistCu = 110,
): number {
  let bestDistSq = maxDistCu * maxDistCu;
  let bestDx = 0;
  let bestDy = 0;
  let found = false;

  for (let i = 0; i < streets.length; i += 1) {
    const pts = streets[i]!.points;
    for (let s = 0; s < pts.length - 1; s += 1) {
      const a = pts[s]!;
      const b = pts[s + 1]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-4) continue;
      const minX = a[0] < b[0] ? a[0] : b[0];
      const maxX = a[0] > b[0] ? a[0] : b[0];
      const minY = a[1] < b[1] ? a[1] : b[1];
      const maxY = a[1] > b[1] ? a[1] : b[1];
      if (lot.x < minX - maxDistCu || lot.x > maxX + maxDistCu || lot.y < minY - maxDistCu || lot.y > maxY + maxDistCu) continue;
      const t = Math.max(0, Math.min(1, ((lot.x - a[0]) * dx + (lot.y - a[1]) * dy) / lenSq));
      const ex = lot.x - (a[0] + dx * t);
      const ey = lot.y - (a[1] + dy * t);
      const dSq = ex * ex + ey * ey;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestDx = dx;
        bestDy = dy;
        found = true;
      }
    }
  }
  if (!found) return fallbackRotRad;

  const bestAngle = Math.atan2(-bestDy, bestDx);
  const diff = Math.atan2(Math.sin(fallbackRotRad - bestAngle), Math.cos(fallbackRotRad - bestAngle));
  return bestAngle + Math.round(diff / Math.PI) * Math.PI;
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts:425

```ts
export function createChamferedPlinthGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.76, 0.88, 1.0, 8, 1);
  geo.rotateY(Math.PI / 8);
  geo.translate(0, -0.5, 0);
  // Keep analytical CylinderGeometry normals (computeVertexNormals skews indexed seam normals).
  geo.computeBoundingSphere();
  return geo;
}
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts:434

```ts
export type PlinthPlacement = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly radiusWu: number;
  readonly depthWu: number;
  readonly scaleX?: number;
  readonly scaleZ?: number;
  readonly stylePack?: string;
};
```

### src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts:446

```ts
export function mountCityFoundationPlinths(args: {
  readonly group: THREE.Group;
  readonly name: string;
  readonly plinthGeo: THREE.BufferGeometry;
  readonly plinthMat: THREE.Material;
  readonly placements: readonly PlinthPlacement[];
}): THREE.InstancedMesh | null {
  const { group, name, plinthGeo, plinthMat, placements } = args;
  if (placements.length === 0) return null;
  const mesh = new THREE.InstancedMesh(plinthGeo, plinthMat, placements.length);
  mesh.name = name;
  mesh.userData.isBlueprintSharedGeo = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i]!;
    const r = Math.max(0.65, p.radiusWu * 1.18);
    const d = Math.max(1.8, p.depthWu);
    dummy.position.set(p.x, p.y - 0.01, p.z);
    dummy.rotation.set(0, p.rotationRad, 0);
    dummy.scale.set(r * (p.scaleX ?? 1), d, r * (p.scaleZ ?? 1));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:24

```ts
export type AtlasFantasyLightingPresetId = 'day' | 'golden_hour' | 'morning_mist' | 'moonlight';
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:26

```ts
export type AtlasFantasyLightingPreset = {
  readonly id: AtlasFantasyLightingPresetId;
  readonly labelDe: string;
  readonly labelEn: string;
  readonly grading: SolavisColorGradingParams;
};
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:33

```ts
export const ATLAS_FANTASY_LIGHTING_PRESETS: Readonly<
  Record<AtlasFantasyLightingPresetId, AtlasFantasyLightingPreset>
> = {
  day: { id: 'day', labelDe: 'Sonniger Tag', labelEn: 'Sunlit Day', grading: { enabled: true, contrast: 1.07, saturation: 1.12, warmth: 0.08, exposureBias: 0.02, shadowLift: 0.035, tiltShiftStrength: 0 } },
  golden_hour: { id: 'golden_hour', labelDe: 'Goldene Stunde', labelEn: 'Golden Hour', grading: { enabled: true, contrast: 1.08, saturation: 1.16, warmth: 0.18, exposureBias: 0.02, shadowLift: 0.042, tiltShiftStrength: 0 } },
  morning_mist: { id: 'morning_mist', labelDe: 'Morgennebel', labelEn: 'Morning Mist', grading: { enabled: true, contrast: 1.04, saturation: 1.06, warmth: 0.05, exposureBias: 0.03, shadowLift: 0.048, tiltShiftStrength: 0 } },
  moonlight: { id: 'moonlight', labelDe: 'Mondlicht', labelEn: 'Moonlight', grading: { enabled: true, contrast: 1.09, saturation: 1.06, warmth: -0.07, exposureBias: 0, shadowLift: 0.025, tiltShiftStrength: 0 } },
};
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:42

```ts
export function resolveAtlasColorGradingParams(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown?: boolean;
  readonly viewSpan?: number;
  readonly pitchRad?: number;
  readonly reducedMotion?: boolean;
  readonly weather?: 'clear' | 'rain' | 'storm';
  readonly fog?: 'clear' | 'mist' | 'dense';
}): SolavisColorGradingParams {
  if (params.presetId === 'lite' || params.indoor || params.political) {
    return { enabled: false, contrast: 1, saturation: 1, warmth: 0, exposureBias: 0, shadowLift: 0, tiltShiftStrength: 0 };
  }
  let base = ATLAS_FANTASY_LIGHTING_PRESETS.day.grading;
  if (params.lightingMode === 'evening') base = ATLAS_FANTASY_LIGHTING_PRESETS.golden_hour.grading;
  else if (params.lightingMode === 'night') base = ATLAS_FANTASY_LIGHTING_PRESETS.moonlight.grading;
  else if (params.fog === 'mist' || params.fog === 'dense') base = ATLAS_FANTASY_LIGHTING_PRESETS.morning_mist.grading;
  else if (params.weather === 'rain' || params.weather === 'storm') {
    base = { enabled: true, contrast: 1.05, saturation: 0.96, warmth: -0.03, exposureBias: -0.02, shadowLift: 0.04, tiltShiftStrength: 0 };
  }
  if (params.viewSpan === undefined) return base;
  const curves = evaluateAtlasViewCurves({
    presetId: params.presetId,
    viewSpan: params.viewSpan,
    pitchRad: params.pitchRad,
    political: params.political,
    topDown: params.topDown ?? false,
    indoor: params.indoor,
    reducedMotion: params.reducedMotion,
  });
  return applyViewCurvesToColorGrading(base, curves);
}
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:77

```ts
export type AtlasCloudShadowResolved = {
  readonly enabled: boolean;
  readonly intensity: number;
  readonly zoomFade: number;
  readonly tintHex: string;
};
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:84

```ts
export function resolveAtlasCloudShadowParams(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly viewSpan: number;
  readonly pitchRad?: number;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly weather?: 'clear' | 'rain' | 'storm';
}): AtlasCloudShadowResolved {
  const tintHex =
    params.lightingMode === 'evening'
      ? '#8d7c8a'
      : params.lightingMode === 'night'
        ? '#3b4f6b'
        : '#b8cae0';
  if (
    params.presetId === 'lite' ||
    params.indoor ||
    params.political ||
    params.topDown ||
    !Number.isFinite(params.viewSpan)
  ) {
    return { enabled: false, intensity: 0, zoomFade: 0, tintHex };
  }
  const curves = evaluateAtlasViewCurves({
    presetId: params.presetId,
    viewSpan: params.viewSpan,
    pitchRad: params.pitchRad,
    political: params.political,
    topDown: params.topDown,
    indoor: params.indoor,
  });
  const zoomFade = curves.cloudShadowFade;
  if (zoomFade <= 0.001) {
    return { enabled: false, intensity: 0, zoomFade: 0, tintHex };
  }
  const isStormy = params.weather === 'rain' || params.weather === 'storm';
  let intensity = params.presetId === 'high' ? 0.28 : 0.22;
  if (params.lightingMode === 'night') {
    intensity = params.presetId === 'high' ? 0.18 : 0.14;
  } else if (isStormy) {
    intensity = params.presetId === 'high' ? 0.38 : 0.30;
  }
  return { enabled: true, intensity, zoomFade, tintHex };
}
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:131

```ts
export type AtlasDynamicShadowPolicy = {
  readonly treeCastShadow: boolean;
  readonly treeShadowBlobsVisible: boolean;
  readonly cityFabricCastShadow: boolean;
  readonly buildingShadowBlobsVisible: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:138

```ts
export const ATLAS_TREE_SHADOW_BALANCED_MAX_SPAN = 260;
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:139

```ts
export const ATLAS_CITY_FABRIC_SHADOW_HIGH_MAX_SPAN = 140;
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:140

```ts
export const ATLAS_CITY_FABRIC_SHADOW_BALANCED_MAX_SPAN = 85;
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:142

```ts
export function resolveAtlasDynamicShadowPolicy(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly viewSpan: number;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly softwareWebGl: boolean;
}): AtlasDynamicShadowPolicy {
  const active =
    !params.political && !params.indoor && !params.softwareWebGl && Number.isFinite(params.viewSpan);
  const treeCastShadow =
    active &&
    (params.presetId === 'high' ||
      (params.presetId === 'balanced' && params.viewSpan <= ATLAS_TREE_SHADOW_BALANCED_MAX_SPAN));
  const cityFabricCastShadow =
    active &&
    ((params.presetId === 'high' && params.viewSpan <= ATLAS_CITY_FABRIC_SHADOW_HIGH_MAX_SPAN) ||
      (params.presetId === 'balanced' &&
        params.viewSpan <= ATLAS_CITY_FABRIC_SHADOW_BALANCED_MAX_SPAN));
  return {
    treeCastShadow,
    treeShadowBlobsVisible: !treeCastShadow,
    cityFabricCastShadow,
    buildingShadowBlobsVisible: !cityFabricCastShadow,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:174

```ts
export type AtlasThreeCsmCloudSyncParams = {
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly presetId: AtlasGraphicsPresetId;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly weather?: 'clear' | 'rain' | 'storm';
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly viewSpan: number;
  readonly pitchRad?: number;
  readonly shadowHalf: number;
  readonly focusX: number;
  readonly focusZ: number;
  readonly sunDir: THREE.Vector3;
  readonly sunColor: THREE.Color;
  readonly sunIntensity: number;
  readonly dtSec: number;
  readonly reducedMotion: boolean;
  readonly softwareWebGl: boolean;
  readonly waterMat?: THREE.ShaderMaterial | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts:197

```ts
export class AtlasThreeCsmAndCloudController {
  private readonly cloudShadows: SolavisCloudShadowController;
  private csm: SolavisCsmController | null = null;
  private csmSig = '';
  private lastCameraRef: THREE.Camera | null = null;
  private lastFollowMaxFar = -1;
  private lastProjectionKey = '';
  private patchedCsmMats = new WeakSet<THREE.Material>();
  private patchedCloudMats = new WeakSet<THREE.Material>();
  private readonly followTarget = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private lastCloudActive = false;
  private disposed = false;

  constructor() {
    this.cloudShadows = new SolavisCloudShadowController(
      {
        scale: 0.0014,
        speed: 0.012,
        intensity: 0,
        zoomFade: 0,
        softness: 1.05,
        shadowTint: '#b8cae0',
      },
      { textureOptions: { size: 128, coverage: 0.52, octaves: 4, seed: 1498 } },
    );
  }

  hasActiveCloudShadows(): boolean {
    return !this.disposed && this.lastCloudActive;
  }

  getCsmMode(): 'csm' | 'follow-fallback' | 'none' {
    return this.csm ? this.csm.getMode() : 'none';
  }

  private setCsmLightsEnabled(enabled: boolean): void {
    if (!this.csm) return;
    for (const light of this.csm.getLights()) {
      light.visible = enabled;
      light.castShadow = enabled;
    }
  }

  private ensureCsm(params: AtlasThreeCsmCloudSyncParams): void {
    const tier = mapTier(params.presetId);
    const isPerspective = params.camera instanceof THREE.PerspectiveCamera;
    const cameraChanged = this.lastCameraRef !== params.camera;
    const nextSig = `${tier}:${isPerspective ? 'persp' : 'ortho'}:${params.softwareWebGl ? 'sw' : 'hw'}`;
    if (this.csm && this.csmSig === nextSig && !cameraChanged) return;
    if (this.csm) {
      this.csm.dispose();
      this.csm = null;
      this.patchedCsmMats = new WeakSet();
      this.lastFollowMaxFar = -1;
      this.lastProjectionKey = '';
    }
    this.csmSig = nextSig;
    this.lastCameraRef = params.camera;
    this.rayDir.copy(params.sunDir).negate().normalize();
    const isHigh = tier === 'high';
    const isBalanced = tier === 'balanced';
    // Explicit texel-scaled bias & normalBias prevent acne on far cascades and low evening sun.
    const bias = isHigh ? -0.00075 : isBalanced ? -0.0011 : -0.0010;
    const normalBias = isHigh ? 0.14 : isBalanced ? 0.22 : 0.20;
    const maxFar = isHigh ? 900 : isBalanced ? 650 : Math.max(88, params.shadowHalf * 2.2);
    this.lastFollowMaxFar = maxFar;
    this.csm = new SolavisCsmController({
      camera: params.camera,
      parent: params.scene,
      qualityTier: tier,
      isSoftwareWebGl: params.softwareWebGl,
      lightDirection: this.rayDir,
      lightColor: params.sunColor,
      lightIntensity: params.sunIntensity,
      cascades: isHigh ? 3 : isBalanced ? 2 : 1,
      maxFar,
      shadowMapSize: isHigh ? 2048 : 1024,
      radius: isHigh ? 3 : isBalanced ? 2 : 1.5,
      bias,
      normalBias,
      fade: true,
    });
  }

  sync(params: AtlasThreeCsmCloudSyncParams): {
    readonly ownsSunLight: boolean;
    readonly shadowPolicy: AtlasDynamicShadowPolicy;
  } {
    if (this.disposed) {
      return {
        ownsSunLight: false,
        shadowPolicy: {
          treeCastShadow: false,
          treeShadowBlobsVisible: true,
          cityFabricCastShadow: false,
          buildingShadowBlobsVisible: true,
        },
      };
    }

    // 1) Political mode uses the single legacy sun (0 wasted CSM shadow passes, 0 3x washout).
    if (params.political) {
      this.setCsmLightsEnabled(false);
      this.lastCloudActive = false;
      this.cloudShadows.update(0, { intensity: 0, zoomFade: 0 });
      if (params.waterMat) this.syncWaterCloudUniforms(params.waterMat);
      const shadowPolicy = resolveAtlasDynamicShadowPolicy({
        presetId: params.presetId,
        viewSpan: params.viewSpan,
        political: true,
        indoor: params.indoor,
        softwareWebGl: params.softwareWebGl,
      });
      this.applyDynamicShadowCasting(params.scene, shadowPolicy);
      return { ownsSunLight: false, shadowPolicy };
    }

    // 2) Update CSM / texel-aligned follow-shadow controller
    this.ensureCsm(params);
    const csm = this.csm;
    if (csm) {
      this.setCsmLightsEnabled(true);
      this.rayDir.copy(params.sunDir).negate().normalize();
      csm.setLightDirection(this.rayDir);
      csm.setLightColor(params.sunColor);
      csm.setLightIntensity(params.sunIntensity);
      if (csm.getMode() === 'follow-fallback') {
        const nextMaxFar = Math.max(88, params.shadowHalf * 2.2);
        if (Math.abs(nextMaxFar - this.lastFollowMaxFar) > 2) {
          this.lastFollowMaxFar = nextMaxFar;
          csm.setShadowPreset({ maxFar: nextMaxFar });
        }
      } else if (params.camera instanceof THREE.PerspectiveCamera) {
        const projKey = `${params.camera.aspect.toFixed(3)}:${params.camera.fov.toFixed(1)}:${params.camera.near.toFixed(2)}:${params.camera.far.toFixed(0)}`;
        if (projKey !== this.lastProjectionKey) {
          this.lastProjectionKey = projKey;
          csm.updateFrustums();
        }
      }
      this.followTarget.set(params.focusX, 0, params.focusZ);
      csm.update(this.followTarget);
    }

    // 3) Update animated drifting cloud shadows
    const clouds = resolveAtlasCloudShadowParams({
      presetId: params.presetId,
      indoor: params.indoor,
      political: false,
      topDown: params.topDown,
      viewSpan: params.viewSpan,
      pitchRad: params.pitchRad,
      lightingMode: params.lightingMode,
      weather: params.weather,
    });
    this.lastCloudActive = clouds.enabled && clouds.intensity > 0.001 && clouds.zoomFade > 0.001;
    this.cloudShadows.update(params.reducedMotion || !clouds.enabled ? 0 : params.dtSec, {
      intensity: clouds.intensity,
      zoomFade: clouds.zoomFade,
      shadowTint: clouds.tintHex,
    });
    if (params.waterMat) {
      this.syncWaterCloudUniforms(params.waterMat);
    }

    // 4) Chain cloud shadows -> CSM onto scene MeshStandardMaterials (once per material per generation)
    if (csm) {
      this.patchSceneMaterials(params.scene, csm, params.presetId !== 'lite' && !params.indoor);
    }

    // 5) Toggle real tree & near-zoom city-fabric shadow casting vs 2D contact blobs
    const shadowPolicy = resolveAtlasDynamicShadowPolicy({
      presetId: params.presetId,
      viewSpan: params.viewSpan,
      political: false,
      indoor: params.indoor,
      softwareWebGl: params.softwareWebGl,
    });
    this.applyDynamicShadowCasting(params.scene, shadowPolicy);

    return { ownsSunLight: csm !== null, shadowPolicy };
  }

  syncWaterCloudUniforms(waterMat: THREE.ShaderMaterial): void {
    const u = waterMat.uniforms;
    const cu = this.cloudShadows.uniforms;
    if (u.uCloudShadowMap) u.uCloudShadowMap.value = cu.uCloudShadowMap.value;
    if (u.uHasCloudShadowMap) u.uHasCloudShadowMap.value = cu.uCloudShadowMap.value ? 1.0 : 0.0;
    if (u.uCloudShadowOffset) u.uCloudShadowOffset.value = cu.uCloudShadowOffset.value;
    if (u.uCloudShadowScale) u.uCloudShadowScale.value = cu.uCloudShadowScale.value;
    if (u.uCloudShadowIntensity) u.uCloudShadowIntensity.value = cu.uCloudShadowIntensity.value;
    if (u.uCloudShadowZoomFade) u.uCloudShadowZoomFade.value = cu.uCloudShadowZoomFade.value;
    if (u.uCloudShadowSoftness) u.uCloudShadowSoftness.value = cu.uCloudShadowSoftness.value;
    if (u.uCloudShadowTint) u.uCloudShadowTint.value = cu.uCloudShadowTint.value;
  }

  private patchSingleMaterial(
    mat: THREE.Material,
    isTerrain: boolean,
    csm: SolavisCsmController,
    allowClouds: boolean,
  ): void {
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;
    if (allowClouds && isTerrain && !this.patchedCloudMats.has(mat)) {
      this.cloudShadows.patchMaterial(mat);
      this.patchedCloudMats.add(mat);
    }
    if (csm.getMode() === 'csm' && !this.patchedCsmMats.has(mat)) {
      csm.setupMaterial(mat);
      this.patchedCsmMats.add(mat);
    }
  }

  private patchSceneMaterials(
    scene: THREE.Scene,
    csm: SolavisCsmController,
    allowClouds: boolean,
  ): void {
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || (!obj.receiveShadow && !obj.castShadow)) return;
      const isTerrain = obj.name.startsWith('atlas3:terrain-chunk:');
      if (Array.isArray(obj.material)) {
        for (const mat of obj.material) this.patchSingleMaterial(mat, isTerrain, csm, allowClouds);
      } else {
        this.patchSingleMaterial(obj.material, isTerrain, csm, allowClouds);
      }
    });
  }

  private applyDynamicShadowCasting(scene: THREE.Scene, policy: AtlasDynamicShadowPolicy): void {
    scene.traverse((obj) => {
      const role = obj.userData?.atlasShadowRole;
      if (!role) return;
      if (role === 'tree' && obj.castShadow !== policy.treeCastShadow) {
        obj.castShadow = policy.treeCastShadow;
      } else if (role === 'tree-shadow-blob' && obj.visible !== policy.treeShadowBlobsVisible) {
        obj.visible = policy.treeShadowBlobsVisible;
      } else if (role === 'city-fabric' && obj.castShadow !== policy.cityFabricCastShadow) {
        obj.castShadow = policy.cityFabricCastShadow;
      } else if (
        role === 'building-shadow-blob' &&
        obj.visible !== policy.buildingShadowBlobsVisible
      ) {
        obj.visible = policy.buildingShadowBlobsVisible;
      }
    });
  }

  handleContextLost(): void {
    this.lastFollowMaxFar = -1;
    this.lastProjectionKey = '';
  }

  handleContextRestored(): void {
    this.cloudShadows.getTexture().needsUpdate = true;
    this.lastFollowMaxFar = -1;
    this.lastProjectionKey = '';
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.csm?.dispose();
    this.csm = null;
    this.lastCameraRef = null;
    this.cloudShadows.dispose();
    this.patchedCsmMats = new WeakSet();
    this.patchedCloudMats = new WeakSet();
    this.lastCloudActive = false;
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-environment-rig.ts:22

```ts
export type AtlasThreeEnvironmentRig = {
  readonly skyDome: THREE.Mesh;
  readonly skyMat: THREE.ShaderMaterial;
  readonly infiniteOcean: THREE.Mesh;
  readonly waterMat: THREE.ShaderMaterial;
  readonly infiniteMeadow: THREE.Mesh;
  readonly meadowMat: THREE.ShaderMaterial;
  readonly gridMesh: THREE.Mesh;
  readonly gridMat: THREE.ShaderMaterial;
  readonly gizmoGroup: THREE.Group;
  readonly selectionRing: THREE.Mesh;
  readonly gizmoAxisX: THREE.Mesh;
  readonly gizmoAxisZ: THREE.Mesh;
  readonly placementGhostGroup: THREE.Group;
  readonly placementGhostRing: THREE.Mesh;
  readonly placementGhostFootprint: THREE.Mesh;
  readonly placementGhostArrow: THREE.Mesh;
  readonly terrainBrush: AtlasThreeTerrainBrushOverlay;
  readonly roadSplinePreview: AtlasThreeRoadSplinePreview;
  readonly committedSplineRoadsHost: THREE.Group;
  readonly zonePropPreview: AtlasThreeZonePropPreview;
  readonly committedStreetPropsHost: THREE.Group;
  readonly haloTex: THREE.CanvasTexture;
  readonly haloMat: THREE.SpriteMaterial;
  readonly aoTex: THREE.CanvasTexture;
  readonly aoMat: THREE.MeshBasicMaterial;
  readonly mistTex: THREE.CanvasTexture;
  readonly mistMat: THREE.SpriteMaterial;
};
```

### src/infrastructure/world/atlas-three/atlas-three-environment-rig.ts:52

```ts
export function createAtlasThreeEnvironmentRig(): AtlasThreeEnvironmentRig {
  // 1) Atmospheric Sky Dome (follows camera — seamless horizon!)
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#3e748c') },
      uHorizon: { value: new THREE.Color('#9ec2c6') },
      uSunGlow: { value: new THREE.Color('#fff1d1') },
      uSunDir: { value: new THREE.Vector3(-12, 16, 10).normalize() },
      uPostFxActive: { value: 0.0 },
    },
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(22000, 32, 16), skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;

  // 2) Infinite Ocean Plane (36,000×36,000, locked to camera X/Z every frame — ZERO square borders!)
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTile: { value: 28 },
      uDeep: { value: new THREE.Color('#0d3b54') },
      uShallow: { value: new THREE.Color('#1f8a96') },
      uSky: { value: new THREE.Color('#a8cfd4') },
      uHorizonColor: { value: new THREE.Color('#9ec2c6') },
      uZenithColor: { value: new THREE.Color('#3e748c') },
      uWaterQuality: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(-12, 16, 10).normalize() },
      uFogColor: { value: new THREE.Color('#9ec2c6') },
      uFocus: { value: new THREE.Vector2(775, 775) },
      uSpan: { value: 660 },
      uOpacity: { value: 1.0 },
      uTopDown: { value: 0.0 },
      uPolitical: { value: 0.0 },
      uPostFxActive: { value: 0.0 },
      uWorldHeightTex: { value: null },
      uHasWorldHeight: { value: 0.0 },
      uHeightMin: { value: -16.0 },
      uHeightMax: { value: 72.0 },
      uWaterLevel: { value: 0.0 },
      uWorldMin: { value: new THREE.Vector2(-1450, -1450) },
      uWorldExtent: { value: new THREE.Vector2(4450, 4450) },
      uCloudShadowMap: { value: null },
      uHasCloudShadowMap: { value: 0.0 },
      uCloudShadowOffset: { value: new THREE.Vector2(0, 0) },
      uCloudShadowScale: { value: 0.0014 },
      uCloudShadowIntensity: { value: 0.0 },
      uCloudShadowZoomFade: { value: 0.0 },
      uCloudShadowSoftness: { value: 1.05 },
      uCloudShadowTint: { value: new THREE.Color('#b8cae0') },
    },
  });
  const oceanGeo = new THREE.PlaneGeometry(36000, 36000, 1, 1);
  oceanGeo.rotateX(-Math.PI / 2);
  const infiniteOcean = new THREE.Mesh(oceanGeo, waterMat);
  infiniteOcean.frustumCulled = false;
  infiniteOcean.renderOrder = 1;

  // 3) Infinite Meadow / Cavern Horizon Plane (for settlement / interior scales — zero edges!)
  const meadowMat = new THREE.ShaderMaterial({
    vertexShader: MEADOW_VERTEX,
    fragmentShader: MEADOW_FRAGMENT,
    side: THREE.DoubleSide,
    uniforms: {
      uLight: { value: new THREE.Color('#8bb562') },
      uDark: { value: new THREE.Color('#5d874a') },
      uFogColor: { value: new THREE.Color('#9ec2c6') },
      uFocus: { value: new THREE.Vector2(775, 775) },
      uSpan: { value: 220 },
      uIndoor: { value: 0 },
      uTopDown: { value: 0.0 },
      uPostFxActive: { value: 0.0 },
    },
  });
  const meadowGeo = new THREE.PlaneGeometry(36000, 36000, 1, 1);
  meadowGeo.rotateX(-Math.PI / 2);
  const infiniteMeadow = new THREE.Mesh(meadowGeo, meadowMat);
  infiniteMeadow.frustumCulled = false;
  infiniteMeadow.receiveShadow = true;

  // 4) Interactive 3D Tactical Battle Grid (toggled via bottom taskbar ▦ button!)
  const gridMat = new THREE.ShaderMaterial({
    vertexShader: GRID_VERTEX,
    fragmentShader: GRID_FRAGMENT,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uStep: { value: 40 },
      uColor: { value: new THREE.Color('#06b6d4') },
      uFocus: { value: new THREE.Vector2(500, 500) },
      uSpan: { value: 220 },
      uPostFxActive: { value: 0.0 },
    },
  });
  const gridGeo = new THREE.PlaneGeometry(8000, 8000, 1, 1);
  gridGeo.rotateX(-Math.PI / 2);
  const gridMesh = new THREE.Mesh(gridGeo, gridMat);
  gridMesh.frustumCulled = false;
  gridMesh.renderOrder = 4;
  gridMesh.visible = false;

  // 5) 3D Selection Ring + Transform Gizmo handles (SagaTree Cyan + Gold)
  const gizmoGroup = new THREE.Group();
  const ringGeo = new THREE.RingGeometry(0.85, 1.0, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const selectionRing = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      side: THREE.DoubleSide,
      depthWrite: false,
      transparent: true,
      opacity: 0.94,
    }),
  );
  const axisGeoX = new THREE.BoxGeometry(1.0, 0.14, 0.14);
  axisGeoX.translate(0.5, 0, 0);
  const gizmoAxisX = new THREE.Mesh(
    axisGeoX,
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    }),
  );
  gizmoAxisX.renderOrder = 100;
  const axisGeoZ = new THREE.BoxGeometry(0.14, 0.14, 1.0);
  axisGeoZ.translate(0, 0, 0.5);
  const gizmoAxisZ = new THREE.Mesh(
    axisGeoZ,
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    }),
  );
  gizmoAxisZ.renderOrder = 100;
  gizmoGroup.add(selectionRing, gizmoAxisX, gizmoAxisZ);
  gizmoGroup.visible = false;

  // 5b) Translucent 3D Prefab Placement Ghost Preview (#1313)
  const placementGhostGroup = new THREE.Group();
  const ghostRingGeo = new THREE.RingGeometry(0.84, 1.0, 36);
  ghostRingGeo.rotateX(-Math.PI / 2);
  const placementGhostRing = new THREE.Mesh(
    ghostRingGeo,
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      side: THREE.DoubleSide,
      depthWrite: false,
      transparent: true,
      opacity: 0.72,
    }),
  );
  const ghostFootGeo = new THREE.BoxGeometry(1, 0.25, 1);
  ghostFootGeo.translate(0, 0.14, 0);
  const placementGhostFootprint = new THREE.Mesh(
    ghostFootGeo,
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      depthWrite: false,
      transparent: true,
      opacity: 0.24,
    }),
  );
  const ghostArrowGeo = new THREE.ConeGeometry(0.24, 0.52, 4);
  ghostArrowGeo.rotateX(Math.PI / 2);
  const placementGhostArrow = new THREE.Mesh(
    ghostArrowGeo,
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      depthWrite: false,
      transparent: true,
      opacity: 0.85,
    }),
  );
  placementGhostGroup.add(placementGhostRing, placementGhostFootprint, placementGhostArrow);
  placementGhostGroup.visible = false;

  // 6) Atmospheric sprite & contact-shadow textures
  const haloTex = createRadialSoftTexture(
    'rgba(255,240,198,1)',
    'rgba(255,178,94,0.52)',
    'rgba(255,140,60,0)',
  );
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xffb86c,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const aoTex = createRadialSoftTexture(
    'rgba(10,18,14,0.52)',
    'rgba(10,18,14,0.22)',
    'rgba(10,18,14,0)',
  );
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mistTex = createRadialSoftTexture(
    'rgba(232,242,244,0.38)',
    'rgba(220,235,238,0.16)',
    'rgba(210,228,232,0)',
  );
  const mistMat = new THREE.SpriteMaterial({
    map: mistTex,
    transparent: true,
    depthWrite: false,
    fog: true,
  });

  const committedSplineRoadsHost = new THREE.Group();
  committedSplineRoadsHost.name = 'atlas3:committed-spline-roads-host';
  const committedStreetPropsHost = new THREE.Group();
  committedStreetPropsHost.name = 'atlas3:committed-street-props-host';

  return {
    skyDome,
    skyMat,
    infiniteOcean,
    waterMat,
    infiniteMeadow,
    meadowMat,
    gridMesh,
    gridMat,
    gizmoGroup,
    selectionRing,
    gizmoAxisX,
    gizmoAxisZ,
    placementGhostGroup,
    placementGhostRing,
    placementGhostFootprint,
    placementGhostArrow,
    terrainBrush: new AtlasThreeTerrainBrushOverlay(),
    roadSplinePreview: new AtlasThreeRoadSplinePreview(),
    committedSplineRoadsHost,
    zonePropPreview: new AtlasThreeZonePropPreview(),
    committedStreetPropsHost,
    haloTex,
    haloMat,
    aoTex,
    aoMat,
    mistTex,
    mistMat,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-environment-rig.ts:318

```ts
export function disposeAtlasThreeEnvironmentRig(rig: AtlasThreeEnvironmentRig): void {
  rig.skyDome.geometry.dispose();
  rig.skyMat.dispose();
  rig.infiniteOcean.geometry.dispose();
  rig.waterMat.dispose();
  rig.infiniteMeadow.geometry.dispose();
  rig.meadowMat.dispose();
  rig.gridMesh.geometry.dispose();
  rig.gridMat.dispose();
  rig.haloTex.dispose();
  rig.haloMat.dispose();
  rig.aoTex.dispose();
  rig.aoMat.dispose();
  rig.mistTex.dispose();
  rig.mistMat.dispose();
  rig.selectionRing.geometry.dispose();
  (rig.selectionRing.material as THREE.Material).dispose();
  rig.gizmoAxisX.geometry.dispose();
  (rig.gizmoAxisX.material as THREE.Material).dispose();
  rig.gizmoAxisZ.geometry.dispose();
  (rig.gizmoAxisZ.material as THREE.Material).dispose();
  rig.placementGhostRing.geometry.dispose();
  (rig.placementGhostRing.material as THREE.Material).dispose();
  rig.placementGhostFootprint.geometry.dispose();
  (rig.placementGhostFootprint.material as THREE.Material).dispose();
  rig.placementGhostArrow.geometry.dispose();
  (rig.placementGhostArrow.material as THREE.Material).dispose();
  rig.terrainBrush.dispose();
  rig.roadSplinePreview.dispose();
  rig.zonePropPreview.dispose();
  for (const child of [...rig.committedSplineRoadsHost.children]) {
    rig.committedSplineRoadsHost.remove(child);
    if (child instanceof THREE.Group) disposeCommittedSplineRoadExtrasGroup(child);
  }
  rig.committedSplineRoadsHost.userData.sig = '';
  for (const child of [...rig.committedStreetPropsHost.children]) {
    rig.committedStreetPropsHost.remove(child);
    if (child instanceof THREE.Group) disposeCommittedStreetPropsGroup(child);
  }
  rig.committedStreetPropsHost.userData.sig = '';
}
```

### src/infrastructure/world/atlas-three/atlas-three-gizmo.ts:13

```ts
export type UpdateSelectionGizmoParams = {
  readonly gizmoGroup: THREE.Group;
  readonly selectionRing: THREE.Mesh;
  readonly gizmoAxisX: THREE.Mesh;
  readonly gizmoAxisZ: THREE.Mesh;
  readonly gizmoVisible: boolean;
  readonly selectedId: string | null;
  readonly terraConaEnabled: boolean;
  readonly selectedTerraConaBuildingId: string | null;
  readonly terraCona: AtlasThreeTerraConaLayer | null;
  readonly doc: UnifiedCanvasDoc | null;
  readonly activeFloorLevel: number | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-gizmo.ts:27

```ts
export function updateAtlasThreeSelectionGizmo(params: UpdateSelectionGizmoParams): void {
  const {
    gizmoGroup,
    selectionRing,
    gizmoAxisX,
    gizmoAxisZ,
    gizmoVisible,
    selectedId,
    terraConaEnabled,
    selectedTerraConaBuildingId,
    terraCona,
    doc,
    activeFloorLevel,
  } = params;

  // Terra Cona selected building 3D transform gizmo (X=Gold, Z=Cyan; Cyan ring owned by Terra Cona layer)
  if (!selectedId && terraConaEnabled && selectedTerraConaBuildingId && terraCona) {
    const bt = terraCona.getBuildingCanvasTransform(selectedTerraConaBuildingId);
    if (bt && gizmoVisible) {
      const axisLen = Math.max(6, Math.min(28, bt.radius * 1.15));
      const thick = Math.max(1.2, Math.min(5, axisLen * 0.16));
      gizmoGroup.position.set(bt.canvasX, bt.canvasY + 1.2, bt.canvasZ);
      selectionRing.visible = false;
      gizmoAxisX.scale.set(axisLen, thick, thick);
      gizmoAxisZ.scale.set(thick, thick, axisLen);
      gizmoAxisX.visible = true;
      gizmoAxisZ.visible = true;
      gizmoGroup.visible = true;
      return;
    }
    gizmoGroup.visible = false;
    return;
  }

  if (!selectedId || !doc) {
    gizmoGroup.visible = false;
    return;
  }

  selectionRing.visible = true;
  const isFloorVisible = (lvl: number): boolean => {
    if (activeFloorLevel === null) return true;
    if (activeFloorLevel >= 0) return lvl >= 0 && lvl <= activeFloorLevel;
    return lvl === activeFloorLevel;
  };

  const obj = doc.objects.find((o) => o.id === selectedId);
  if (obj) {
    const objFloor = obj.floorLevel ?? 0;
    if (!isFloorVisible(objFloor)) {
      gizmoGroup.visible = false;
      return;
    }
    const floorY = floorElevationY(doc.floors ?? [], objFloor);
    const radius = Math.max(16, obj.size * 44);
    gizmoGroup.position.set(obj.x, floorY + (obj.z ?? 0) + 1.2, obj.y);
    selectionRing.scale.set(radius, 1, radius);
    gizmoAxisX.scale.set(radius * 1.45, 1, 1);
    gizmoAxisZ.scale.set(1, 1, radius * 1.45);
    gizmoAxisX.visible = gizmoVisible;
    gizmoAxisZ.visible = gizmoVisible;
    gizmoGroup.visible = true;
    return;
  }

  const token = (doc.tokens ?? []).find((t) => t.id === selectedId);
  if (token) {
    const tkFloor = token.floorLevel ?? 0;
    if (!isFloorVisible(tkFloor)) {
      gizmoGroup.visible = false;
      return;
    }
    const floorY = floorElevationY(doc.floors ?? [], tkFloor);
    const radius = Math.max(12, token.radius * 1.45);
    gizmoGroup.position.set(token.x, floorY + (token.z ?? 0) + 1.2, token.y);
    selectionRing.scale.set(radius, 1, radius);
    gizmoAxisX.scale.set(radius * 1.45, 1, 1);
    gizmoAxisZ.scale.set(1, 1, radius * 1.45);
    gizmoAxisX.visible = gizmoVisible;
    gizmoAxisZ.visible = gizmoVisible;
    gizmoGroup.visible = true;
    return;
  }

  const door = (doc.doors ?? []).find((d) => d.id === selectedId);
  if (door) {
    const wall = doc.walls.find((w) => w.id === door.wallId);
    if (wall) {
      const doorFloor = door.floorLevel ?? wall.floorLevel ?? 0;
      if (!isFloorVisible(doorFloor)) {
        gizmoGroup.visible = false;
        return;
      }
      const [dx, dz] = wallPointAt(wall, door.t);
      const floorY = floorElevationY(doc.floors ?? [], doorFloor);
      const radius = Math.max(14, door.width * 0.85);
      gizmoGroup.position.set(dx, floorY + 1.2, dz);
      selectionRing.scale.set(radius, 1, radius);
      gizmoAxisX.visible = false;
      gizmoAxisZ.visible = false;
      gizmoGroup.visible = true;
      return;
    }
  }

  gizmoGroup.visible = false;
}
```

### src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts:25

```ts
export const ATLAS_GRASS_TUFT_CAPS: Readonly<Record<SolavisQualityTier, number>> = {
  high: 2600,
  balanced: 1300,
  lite: 0,
};
```

### src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts:31

```ts
export const ATLAS_GRASS_TUFT_MAX_SPAN = 165;
```

### src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts:104

```ts
export type AtlasGrassTuftsSyncInput = {
  readonly enabled: boolean;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly topDown: boolean;
  readonly qualityTier: SolavisQualityTier;
  readonly viewSpan: number;
  readonly focusX: number;
  readonly focusZ: number;
  readonly elapsedSec: number;
  readonly terrainRevKey?: string;
  readonly sampleGroundY?: (x: number, z: number) => number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts:118

```ts
export type AtlasGrassTuftsStats = {
  readonly count: number;
  readonly maxCap: number;
  readonly visible: boolean;
  readonly windStrength: number;
  readonly disposed: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts:126

```ts
export function isGrassTuftPlacementAllowed(params: {
  readonly x: number;
  readonly z: number;
  readonly biome: number;
  readonly elev: number;
  readonly slope: number;
  readonly exclusions: ReturnType<typeof getTerraConaEcologyExclusions>;
  readonly network: WorldRoadNetwork;
}): boolean {
  // Strictly grass / meadow biomes only (1 = meadow, 2 = forest grass/moss)
  if (params.biome !== 1 && params.biome !== 2) return false;
  if (!Number.isFinite(params.elev) || !Number.isFinite(params.slope)) return false;
  if (params.elev < 0.75 || params.elev > 16.5 || params.slope > 0.30) return false;
  if (isInTerraConaWaterOrBuffer(params.x, params.z, 2.5)) return false;
  for (let i = 0; i < params.exclusions.length; i += 1) {
    const ex = params.exclusions[i]!;
    const dx = params.x - ex.x;
    const dz = params.z - ex.z;
    if (dx * dx + dz * dz < ex.radiusWu * ex.radiusWu) return false;
  }
  if (isInsideFarmland(params.network, params.x, params.z)) return false;
  const hit = queryNearestWorldRoad(params.network, params.x, params.z);
  return hit.distance >= hit.halfWidth + 2.0;
}
```

### src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts:151

```ts
export class AtlasThreeGrassTufts {
  readonly group = new THREE.Group();
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshLambertMaterial;
  private readonly exclusions = getTerraConaEcologyExclusions();
  private readonly network = getTerraConaWorldRoadNetwork();
  private readonly dummy = new THREE.Object3D();
  private readonly colorScratch = new THREE.Color();
  private readonly uniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.14 },
    uZoomFade: { value: 1 },
    uFadeCenter: { value: new THREE.Vector2(0, 0) },
    uFadeInnerR: { value: 32 },
    uFadeOuterR: { value: 72 },
  };
  private mesh: THREE.InstancedMesh | null = null;
  private lastKey = '';
  private activeCount = 0;
  private maxCap = 0;
  private lastReducedMotion = false;
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-grass-tufts';
    this.group.visible = false;
    this.geometry = buildCrossedGrassTuftGeometry();
    this.material = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime, uWindStrength, uZoomFade, uFadeInnerR, uFadeOuterR;
uniform vec2 uFadeCenter;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float tcGrassTip = clamp(position.y * 1.68, 0.0, 1.0);
vec3 tcGrassOrig = vec3(0.0);
#ifdef USE_INSTANCING
  tcGrassOrig = vec3(instanceMatrix[3].xyz);
#endif
float tcGrassDist = length(tcGrassOrig.xz - uFadeCenter);
float tcGrassFade = (1.0 - smoothstep(uFadeInnerR, max(uFadeInnerR + 1.0, uFadeOuterR), tcGrassDist)) * uZoomFade;
transformed *= tcGrassFade;
if (uWindStrength > 0.0001 && tcGrassTip > 0.01 && tcGrassFade > 0.01) {
  float tcPhase = tcGrassOrig.x * 0.23 + tcGrassOrig.z * 0.19;
  float tcSway = sin(uTime * 1.35 + tcPhase) * 0.65 + cos(uTime * 2.15 + tcPhase * 1.7) * 0.35;
  transformed.x += tcSway * uWindStrength * tcGrassTip * tcGrassTip;
  transformed.z += cos(uTime * 1.15 + tcPhase * 0.8) * uWindStrength * 0.6 * tcGrassTip * tcGrassTip;
}`,
        );
    };
    this.material.customProgramCacheKey = () => 'atlas-grass-tufts-wind-fade-v2';
  }

  private ensureMesh(capacity: number): THREE.InstancedMesh {
    if (this.mesh && this.mesh.instanceMatrix.count === capacity) return this.mesh;
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
    }
    const inst = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    inst.name = 'atlas3:terra-cona-grass-tufts:inst';
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.count = 0;
    this.mesh = inst;
    this.group.add(inst);
    return inst;
  }

  sync(input: AtlasGrassTuftsSyncInput): number {
    if (this.disposed) return 0;
    const cap = ATLAS_GRASS_TUFT_CAPS[input.qualityTier];
    this.maxCap = cap;
    const active =
      input.enabled &&
      !input.political &&
      !input.indoor &&
      !input.topDown &&
      cap > 0 &&
      Number.isFinite(input.viewSpan) &&
      input.viewSpan < ATLAS_GRASS_TUFT_MAX_SPAN;
    if (!active) {
      if (cap <= 0 && this.mesh) {
        this.group.remove(this.mesh);
        this.mesh.dispose();
        this.mesh = null;
      } else if (this.mesh) {
        this.mesh.count = 0;
      }
      this.activeCount = 0;
      this.group.visible = false;
      this.lastKey = '';
      return 0;
    }

    const reduced = detectPrefersReducedMotion();
    this.lastReducedMotion = reduced;
    this.uniforms.uWindStrength.value = reduced ? 0 : 0.14;
    if (!reduced && Number.isFinite(input.elapsedSec)) {
      this.uniforms.uTime.value = input.elapsedSec;
    }

    const snapWu = 6;
    const cxCell = Math.round(input.focusX / snapWu);
    const czCell = Math.round(input.focusZ / snapWu);
    const centerX = cxCell * snapWu;
    const centerZ = czCell * snapWu;
    const reachBucket = Math.round(Math.min(72, Math.max(28, input.viewSpan * 0.56)) / 12) * 12;
    const cellStep = input.qualityTier === 'high' ? 2.25 : 3.0;
    const maxCapReach = Math.sqrt(cap / Math.PI) * cellStep * 0.94;
    const reach = Math.min(reachBucket, maxCapReach);
    const zt = Math.max(0, Math.min(1, (input.viewSpan - 135) / (ATLAS_GRASS_TUFT_MAX_SPAN - 135)));
    this.uniforms.uZoomFade.value = 1 - zt * zt * (3 - 2 * zt);
    this.uniforms.uFadeCenter.value.set(input.focusX, input.focusZ);
    this.uniforms.uFadeInnerR.value = reach * 0.62;
    this.uniforms.uFadeOuterR.value = reach;

    const rev = input.terrainRevKey ?? '';
    const key = `${input.qualityTier}:${rev}:${cxCell}:${czCell}:${reachBucket}`;
    if (key === this.lastKey) {
      this.group.visible = this.activeCount > 0;
      return this.activeCount;
    }
    this.lastKey = key;

    const sampleY = input.sampleGroundY ?? sampleTerraConaReliefElevation;
    const inst = this.ensureMesh(cap);
    const minGx = Math.floor((centerX - reach) / cellStep);
    const maxGx = Math.ceil((centerX + reach) / cellStep);
    const minGz = Math.floor((centerZ - reach) / cellStep);
    const maxGz = Math.ceil((centerZ + reach) / cellStep);
    const reachSq = reach * reach;
    const slopeEps = 2.0;
    let placed = 0;

    for (let gz = minGz; gz <= maxGz && placed < cap; gz += 1) {
      for (let gx = minGx; gx <= maxGx && placed < cap; gx += 1) {
        const wx = (gx + 0.5 + (hash2d(gx, gz, 1) - 0.5) * 0.85) * cellStep;
        const wz = (gz + 0.5 + (hash2d(gx, gz, 2) - 0.5) * 0.85) * cellStep;
        const dx = wx - centerX;
        const dz = wz - centerZ;
        if (dx * dx + dz * dz > reachSq) continue;

        const biome = sampleTerraConaCanonicalBiomeCode(wx, wz);
        if (biome !== 1 && biome !== 2) continue;
        const elev = sampleY(wx, wz);
        if (!Number.isFinite(elev) || elev < 0.75 || elev > 16.5) continue;
        // Cheap 2D exclusion checks before 4-tap slope finite difference
        if (!isGrassTuftPlacementAllowed({ x: wx, z: wz, biome, elev, slope: 0, exclusions: this.exclusions, network: this.network })) {
          continue;
        }
        const sx = (sampleY(wx + slopeEps, wz) - sampleY(wx - slopeEps, wz)) / (2 * slopeEps);
        const sz = (sampleY(wx, wz + slopeEps) - sampleY(wx, wz - slopeEps)) / (2 * slopeEps);
        const slope = Math.hypot(sx, sz);
        if (!Number.isFinite(slope) || slope > 0.30) continue;

        this.dummy.position.set(wx, elev - 0.04, wz);
        this.dummy.rotation.set(0, hash2d(gx, gz, 3) * Math.PI * 2, 0);
        const wScale = 0.82 + hash2d(gx, gz, 4) * 0.52;
        const hScale = 0.78 + hash2d(gx, gz, 5) * 0.74;
        this.dummy.scale.set(wScale, hScale, wScale);
        this.dummy.updateMatrix();
        inst.setMatrixAt(placed, this.dummy.matrix);
        const palette = GRASS_TINT_BY_BIOME[biome] ?? GRASS_TINT_BY_BIOME[1]!;
        this.colorScratch.setHex(palette[Math.floor(hash2d(gx, gz, 6) * palette.length)]!);
        inst.setColorAt(placed, this.colorScratch);
        placed += 1;
      }
    }

    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.activeCount = placed;
    this.group.visible = placed > 0;
    return placed;
  }

  hasActiveWindAnimation(): boolean {
    return !this.disposed && !this.lastReducedMotion && this.group.visible && this.activeCount > 0 && this.uniforms.uWindStrength.value > 0;
  }

  handleContextLost(): void {
    this.lastKey = '';
    this.group.visible = false;
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    this.lastKey = '';
    if (this.mesh) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  getStats(): AtlasGrassTuftsStats {
    return {
      count: this.activeCount,
      maxCap: this.maxCap,
      visible: this.group.visible,
      windStrength: this.uniforms.uWindStrength.value,
      disposed: this.disposed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = null;
    }
    this.geometry.dispose();
    this.material.dispose();
    this.activeCount = 0;
    this.lastKey = '';
    this.group.visible = false;
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-ibl.ts:11

```ts
export const ATLAS_CC0_SKY_HDRI_URL = '/assets/atlas/env/puresky_1k.hdr' as const;
```

### src/infrastructure/world/atlas-three/atlas-three-ibl.ts:13

```ts
export type AtlasThreeIblController = {
  loadHdri: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    onReady?: () => void,
  ) => void;
  syncLightingMode: (
    scene: THREE.Scene,
    mode: AtlasThreeLightingMode,
    indoor: boolean,
  ) => void;
  isHdriLoaded: () => boolean;
  dispose: (scene?: THREE.Scene) => void;
};
```

### src/infrastructure/world/atlas-three/atlas-three-ibl.ts:28

```ts
export function createAtlasThreeIblController(
  fallbackEnvMap: THREE.Texture,
  fallbackEnvTarget?: THREE.WebGLRenderTarget | null,
): AtlasThreeIblController {
  const controller: SolavisHdriIblController = createSolavisHdriIblController({
    hdriUrl: ATLAS_CC0_SKY_HDRI_URL,
    fallbackEnvMap,
    fallbackEnvTarget,
  });

  const syncLightingMode = (
    scene: THREE.Scene,
    mode: AtlasThreeLightingMode,
    indoor: boolean,
  ): void => {
    if (indoor) {
      controller.setIntensity(scene, 0.72);
    } else if (mode === 'night') {
      controller.setIntensity(scene, 0.34);
    } else if (mode === 'evening') {
      controller.setIntensity(scene, 0.85);
    } else {
      controller.setIntensity(scene, 1.05);
    }
  };

  return {
    loadHdri: (renderer, scene, onReady) => controller.loadHdri(renderer, scene, onReady),
    syncLightingMode,
    isHdriLoaded: () => controller.isHdriLoaded(),
    dispose: (scene) => controller.dispose(scene),
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts:27

```ts
export const ATLAS_FLAG_MAX_SPAN = 260;
```

### src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts:28

```ts
export const ATLAS_SEAM_MAX_SPAN = 360;
```

### src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts:30

```ts
export type AtlasThreeLandmarkFxSyncParams = {
  readonly enabled: boolean;
  readonly presetId: AtlasGraphicsPresetId;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly weather: 'clear' | 'rain' | 'storm';
  readonly viewSpan: number;
  readonly elapsedSec: number;
  readonly reducedMotion?: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts:42

```ts
export function resolveLandmarkFxState(params: AtlasThreeLandmarkFxSyncParams): {
  readonly showFlags: boolean;
  readonly showSeams: boolean;
  readonly windStrength: number;
  readonly seamOpacity: number;
} {
  const baseActive = params.enabled && params.presetId === 'high' && !params.political && !params.indoor;
  const showFlags = baseActive && Number.isFinite(params.viewSpan) && params.viewSpan <= ATLAS_FLAG_MAX_SPAN;
  const showSeams = baseActive && Number.isFinite(params.viewSpan) && params.viewSpan <= ATLAS_SEAM_MAX_SPAN;
  const reduced = params.reducedMotion ?? detectPrefersReducedMotion();
  const weatherBoost = params.weather === 'storm' ? 1.85 : params.weather === 'rain' ? 1.35 : 1.0;
  const windStrength = !showFlags || reduced ? 0 : weatherBoost;
  const seamOpacity = !showSeams
    ? 0
    : params.lightingMode === 'night'
      ? 0.96
      : params.lightingMode === 'evening'
        ? 0.72
        : 0.42;
  return { showFlags, showSeams, windStrength, seamOpacity };
}
```

### src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts:149

```ts
export class AtlasThreeLandmarkFx {
  readonly group = new THREE.Group();
  readonly poles: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
  readonly banners: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly seams: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;

  private readonly windTimeUniform = { value: 0 };
  private readonly windStrengthUniform = { value: 1 };
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-landmark-fx';
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const flagPlacements: Array<{ x: number; y: number; z: number; yaw: number; hex: number; phase: number }> = [];
    for (const realm of TERRA_CONA_REALMS) {
      const dry = findNearestTerraConaDryLand(realm.capitalX, realm.capitalY);
      const count = 4;
      const radius = Math.max(4.5, realm.cityRadiusWu * 0.34);
      const hex = bannerHexForStyle(realm.stylePack);
      for (let i = 0; i < count; i += 1) {
        const ang = (i / count) * Math.PI * 2 + realm.id * 0.53;
        let placed = false;
        for (const rScale of [1.0, 0.72, 0.45, 0.25]) {
          const r = radius * rScale;
          const fx = dry.x + Math.cos(ang) * r;
          const fz = dry.z + Math.sin(ang) * r;
          const fy = sampleTerraConaReliefElevation(fx, fz);
          if (Number.isFinite(fy) && fy > 0.15) {
            flagPlacements.push({
              x: fx,
              y: fy,
              z: fz,
              yaw: ang + Math.PI * 0.35,
              hex,
              phase: (realm.id * 1.3 + i * 1.9) % (Math.PI * 2),
            });
            placed = true;
            break;
          }
        }
        if (!placed) continue;
      }
    }

    const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.2, 6);
    poleGeo.translate(0, 1.6, 0);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x3b3530,
      roughness: 0.72,
      metalness: 0.35,
    });
    this.poles = new THREE.InstancedMesh(poleGeo, poleMat, Math.max(1, flagPlacements.length));
    this.poles.name = 'atlas3:capital-flag-poles';
    this.poles.frustumCulled = false;

    const bannerGeo = new THREE.PlaneGeometry(1.35, 0.62, 6, 2);
    bannerGeo.translate(0.675, 2.75, 0);
    const phases = new Float32Array(Math.max(1, flagPlacements.length));
    flagPlacements.forEach((f, i) => {
      phases[i] = f.phase;
    });
    bannerGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    bannerMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windTimeUniform;
      shader.uniforms.uWindStrength = this.windStrengthUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float aPhase;
uniform float uWindTime;
uniform float uWindStrength;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float flagPin = clamp(position.x / 1.35, 0.0, 1.0);
transformed.z += sin(position.x * 5.2 - uWindTime * 3.8 + aPhase) * 0.16 * flagPin * uWindStrength;
transformed.y += cos(position.x * 3.4 - uWindTime * 2.9 + aPhase) * 0.045 * flagPin * uWindStrength;`,
        );
    };
    bannerMat.customProgramCacheKey = () => 'atlas-landmark-flag-wind-v1';

    this.banners = new THREE.InstancedMesh(bannerGeo, bannerMat, Math.max(1, flagPlacements.length));
    this.banners.name = 'atlas3:capital-banners';
    this.banners.frustumCulled = false;

    flagPlacements.forEach((f, i) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.poles.setMatrixAt(i, dummy.matrix);
      this.banners.setMatrixAt(i, dummy.matrix);
      color.setHex(f.hex);
      this.banners.setColorAt(i, color);
    });
    this.poles.instanceMatrix.needsUpdate = true;
    this.banners.instanceMatrix.needsUpdate = true;
    if (this.banners.instanceColor) this.banners.instanceColor.needsUpdate = true;

    const seamSpecs = buildSeamSpecs();
    const seamGeo = new THREE.BoxGeometry(1, 1, 1);
    const seamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.seams = new THREE.InstancedMesh(seamGeo, seamMat, Math.max(1, seamSpecs.length));
    this.seams.name = 'atlas3:landmark-hdr-seams';
    this.seams.frustumCulled = false;
    this.seams.renderOrder = 7;

    seamSpecs.forEach((sp, i) => {
      dummy.position.set(sp.x, sp.y, sp.z);
      dummy.rotation.set(0, sp.rotY, 0);
      dummy.scale.set(sp.sx, sp.sy, sp.sz);
      dummy.updateMatrix();
      this.seams.setMatrixAt(i, dummy.matrix);
      color.setRGB(sp.r, sp.g, sp.b);
      this.seams.setColorAt(i, color);
    });
    this.seams.instanceMatrix.needsUpdate = true;
    if (this.seams.instanceColor) this.seams.instanceColor.needsUpdate = true;

    this.poles.visible = false;
    this.banners.visible = false;
    this.seams.visible = false;
    this.group.add(this.poles, this.banners, this.seams);
  }

  getWindStrength(): number {
    return this.windStrengthUniform.value;
  }

  sync(params: AtlasThreeLandmarkFxSyncParams): void {
    if (this.disposed) return;
    const state = resolveLandmarkFxState(params);
    this.poles.visible = state.showFlags;
    this.banners.visible = state.showFlags;
    this.seams.visible = state.showSeams;
    this.group.visible = state.showFlags || state.showSeams;

    this.windStrengthUniform.value = state.windStrength;
    this.windTimeUniform.value = state.windStrength > 0 ? params.elapsedSec : 0;

    if (state.showSeams) {
      const pulse = params.reducedMotion ? 1.0 : 0.86 + 0.14 * Math.sin(params.elapsedSec * 2.2);
      this.seams.material.opacity = state.seamOpacity * pulse;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.remove(this.poles, this.banners, this.seams);
    this.poles.dispose();
    this.poles.geometry.dispose();
    this.poles.material.dispose();
    this.banners.dispose();
    this.banners.geometry.dispose();
    this.banners.material.dispose();
    this.seams.dispose();
    this.seams.geometry.dispose();
    this.seams.material.dispose();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-lighting-sync.ts:56

```ts
export type LightingSyncCache = {
  cachedWorldElevKey: string;
  cachedWorldFocusElev: number;
  cachedWorldMaxElev: number;
  lastAtmosphereKey: string;
  lastAtmosphereSpec: AtlasAtmosphereRenderSpec | null;
  lastFogExpDensity: number;
  lastShadowHalf: number;
  lastVisibleGroundSpanWu: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-lighting-sync.ts:67

```ts
export type SyncLightingParams = {
  readonly w: number;
  readonly h: number;
  readonly elapsedSec: number;
  readonly rigAt: readonly [number, number, number];
  readonly rigEye: readonly [number, number, number];
  readonly rigDistance: number;
  readonly view: AtlasThreeCameraView;
  readonly hasWorldMaps: boolean;
  readonly doc: UnifiedCanvasDoc | null;
  readonly singleDocMaxElevation: number;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly plan: AtlasThreeScenePlan | null;
  readonly indoor: boolean;
  readonly look: 'outdoor' | 'indoor';
  readonly mapScale: AtlasMapScale;
  readonly showGrid: boolean;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly styleMode: AtlasThreeStyleMode;
  readonly presetId: AtlasGraphicsPresetId;
  readonly seed: string;
  readonly atmosphereState: AtlasAtmosphereState | null;
  readonly referenceImageState: AtlasReferenceImageLayer | null;
  readonly referenceImageUrl: string | null;
  readonly isPlayerView: boolean;
  readonly terraConaEnabled: boolean;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly scene: THREE.Scene;
  readonly renderer: THREE.WebGLRenderer;
  readonly sceneBg: THREE.Color;
  readonly sceneFog: THREE.FogExp2;
  readonly tmpHorizon: THREE.Color;
  readonly tmpMist: THREE.Color;
  readonly skyDome: THREE.Mesh;
  readonly skyMat: THREE.ShaderMaterial;
  readonly infiniteOcean: THREE.Mesh;
  readonly infiniteMeadow: THREE.Mesh;
  readonly meadowMat: THREE.ShaderMaterial;
  readonly gridMesh: THREE.Mesh;
  readonly gridMat: THREE.ShaderMaterial;
  readonly waterMat: THREE.ShaderMaterial;
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly fill: THREE.DirectionalLight;
  readonly rainSystem: AtlasThreeRainSystem;
  readonly referenceImageLayer: AtlasThreeReferenceImageLayer;
  readonly smokePuffs: readonly AtlasThreeSmokePuff[];
  readonly torchLights: readonly AtlasThreeTorchLight[];
  readonly cache: LightingSyncCache;
};
```

### src/infrastructure/world/atlas-three/atlas-three-lighting-sync.ts:118

```ts
export function syncAtlasThreeLightingAndSurfaces(params: SyncLightingParams): {
  readonly rainDirty: boolean;
} {
  const {
    w,
    h,
    elapsedSec,
    rigAt,
    rigEye,
    rigDistance,
    view,
    hasWorldMaps,
    doc,
    singleDocMaxElevation,
    multiMap,
    plan,
    indoor,
    look,
    mapScale,
    showGrid,
    lightingMode,
    styleMode,
    presetId,
    seed,
    atmosphereState,
    referenceImageState,
    referenceImageUrl,
    isPlayerView,
    terraConaEnabled,
    terraConaMapStyle,
    scene,
    renderer,
    sceneBg,
    sceneFog,
    tmpHorizon,
    tmpMist,
    skyDome,
    skyMat,
    infiniteOcean,
    infiniteMeadow,
    meadowMat,
    gridMesh,
    gridMat,
    waterMat,
    hemi,
    sun,
    fill,
    rainSystem,
    referenceImageLayer,
    smokePuffs,
    torchLights,
    cache,
  } = params;

  const spec = indoor ? INDOOR_LIGHTING : OUTDOOR_LIGHTING[lightingMode];
  const at = new THREE.Vector3(rigAt[0], rigAt[1], rigAt[2]);
  const sunDir = new THREE.Vector3(spec.sunDir[0], spec.sunDir[1], spec.sunDir[2]).normalize();
  const fillDir = new THREE.Vector3(7, 6, -7).normalize();
  const aspect = h > 0 ? w / h : 16 / 10;
  const hfTex = hasWorldMaps ? multiMap.worldTerrain.getHeightFieldTexture() : null;
  const isTopDownMode = view.mode === 'ortho-topdown';
  let focusElevation = 0;
  let maxTerrainElevation = 0;

  if (!indoor && (isTopDownMode || showGrid)) {
    if (hasWorldMaps) {
      const revKey = multiMap.worldTerrain.getRevisionKey() ?? '';
      const halfSample = isTopDownMode ? Math.max(10, view.span * Math.max(1, aspect) * 0.5) : 0;
      const posBucket = Math.max(0.5, view.span * 0.02);
      const elevCacheKey = `${revKey}|${isTopDownMode ? 1 : 0}|${Math.round(view.x / posBucket)}|${Math.round(view.z / posBucket)}|${Math.round(halfSample * 2)}`;
      if (elevCacheKey !== cache.cachedWorldElevKey) {
        const rawFocus = multiMap.worldTerrain.sampleElevation(view.x, view.z);
        const safeFocus = Number.isFinite(rawFocus) ? rawFocus : 0;
        let sampledMax = Math.max(0, safeFocus);
        if (isTopDownMode) {
          const sx = view.x;
          const sz = view.z;
          const c1 = multiMap.worldTerrain.sampleElevation(sx - halfSample, sz - halfSample);
          const c2 = multiMap.worldTerrain.sampleElevation(sx + halfSample, sz - halfSample);
          const c3 = multiMap.worldTerrain.sampleElevation(sx - halfSample, sz + halfSample);
          const c4 = multiMap.worldTerrain.sampleElevation(sx + halfSample, sz + halfSample);
          if (Number.isFinite(c1) && c1 > sampledMax) sampledMax = c1;
          if (Number.isFinite(c2) && c2 > sampledMax) sampledMax = c2;
          if (Number.isFinite(c3) && c3 > sampledMax) sampledMax = c3;
          if (Number.isFinite(c4) && c4 > sampledMax) sampledMax = c4;
        }
        cache.cachedWorldElevKey = elevCacheKey;
        cache.cachedWorldFocusElev = safeFocus;
        cache.cachedWorldMaxElev = sampledMax;
      }
      focusElevation = cache.cachedWorldFocusElev;
      maxTerrainElevation = cache.cachedWorldMaxElev;
    } else {
      const rawFocus =
        doc?.heightfield && !doc.heightfield.biomeOnly
          ? (sampleHeightfield(doc.heightfield, view.x, view.z) ?? 0)
          : 0;
      focusElevation = Number.isFinite(rawFocus) ? rawFocus : 0;
      maxTerrainElevation = Math.max(0, singleDocMaxElevation, focusElevation);
    }
  }

  const satelliteProfile = resolveAtlasSatelliteRenderProfile({
    mode: view.mode,
    span: view.span,
    aspect,
    distance: rigDistance,
    indoor,
    maxTerrainElevation,
    focusElevation,
    mapScale,
  });

  const atm = atmosphereState;
  const atmKey = `${lightingMode}|${atm?.timeOfDay ?? ''}|${atm?.fogPreset ?? 'none'}|${atm?.fogDensity ?? 0}|${atm?.weather ?? 'clear'}|${atm?.rainIntensity ?? 0}|${atm?.seed ?? ''}|${presetId}|${seed}|${indoor ? 1 : 0}|${satelliteProfile.isTopDown ? 1 : 0}`;
  let atmSpec = cache.lastAtmosphereSpec;
  if (!atmSpec || atmKey !== cache.lastAtmosphereKey) {
    atmSpec = resolveAtlasAtmosphereRenderSpec({
      state: atm ?? {
        timeOfDay: lightingMode,
        fogPreset: 'none',
        fogDensity: 0,
        weather: 'clear',
        rainIntensity: 0,
        authority: 'atmospheric',
      },
      presetId,
      sceneSeed: seed,
      indoor,
      isTopDown: satelliteProfile.isTopDown,
    });
    cache.lastAtmosphereSpec = atmSpec;
    cache.lastAtmosphereKey = atmKey;
  }

  const isPoliticalWorld = terraConaEnabled && mapScale === 'world' && terraConaMapStyle === 'political';
  const aerial = computeSolavisWorldAerialPerspective({
    pitchRad: view.pitchRad,
    span: view.span,
    timeOfDay: lightingMode,
    isPoliticalOrTopDown: isPoliticalWorld || satelliteProfile.isTopDown,
    indoor,
  });
  const baseFogDensity = satelliteProfile.isTopDown
    ? satelliteProfile.fogExpDensity
    : Math.max(
        atmSpec.fogMinExpDensity,
        satelliteProfile.fogExpDensity * atmSpec.fogDensityMultiplier,
      );
  const effectiveFogDensity = baseFogDensity + aerial.fogDensityBoost;
  cache.lastFogExpDensity = effectiveFogDensity;
  cache.lastShadowHalf = satelliteProfile.shadowHalf;
  cache.lastVisibleGroundSpanWu = computeVisibleGroundSpanWu(view, aspect);

  // Seamless Exponential Fog + Sky Dome matched 1:1 (zero per-frame allocations)
  const effectiveHorizon = tmpHorizon.set(spec.skyHorizon);
  if (atmSpec.fogTintBlend > 0) {
    const mistHex =
      atmSpec.timeOfDay === 'night'
        ? '#263448'
        : atmSpec.timeOfDay === 'evening'
          ? '#7d737a'
          : '#a5b5bd';
    effectiveHorizon.lerp(tmpMist.set(mistHex), atmSpec.fogTintBlend);
  }
  if (aerial.horizonBlend > 0) {
    effectiveHorizon.lerp(tmpMist.set(aerial.tintHex), aerial.horizonBlend);
  }
  sceneBg.copy(effectiveHorizon);
  sceneFog.color.copy(effectiveHorizon);
  sceneFog.density = effectiveFogDensity;
  if (scene.background !== sceneBg) scene.background = sceneBg;
  if (scene.fog !== sceneFog) scene.fog = sceneFog;
  skyDome.position.set(rigEye[0], 0, rigEye[2]);
  skyMat.uniforms.uZenith!.value.set(spec.skyZenith);
  skyMat.uniforms.uHorizon!.value.copy(effectiveHorizon);
  skyMat.uniforms.uSunGlow!.value.set(spec.sunGlow);
  skyMat.uniforms.uSunDir!.value.copy(sunDir);

  // Seed-driven GPU rain streaks (strictly 0 indoors, on clear weather, or low/lite budget)
  rainSystem.sync(atmSpec);
  referenceImageLayer.sync({
    layer: referenceImageState,
    resolvedUrl: referenceImageUrl,
    isPlayerView,
    isSatelliteTopDown: view.mode === 'ortho-topdown',
  });
  let rainDirty = false;
  if (atmSpec.enableAnimatedRain && atmSpec.rainParticleCount > 0) {
    rainSystem.update(elapsedSec, at, view.span, atmSpec);
    rainDirty = true;
  }

  // Lock INFINITE surround planes to camera target X/Z — zero borders at ANY zoom!
  // Indoor rooms must NOT keep the meadow plane (fill-rate + shadow receivers).
  const isWorldOcean = !indoor && look === 'outdoor' && mapScale === 'world';
  const isOutdoorLand = !indoor && look === 'outdoor' && mapScale !== 'world';
  infiniteOcean.visible = isWorldOcean;
  infiniteMeadow.visible = isOutdoorLand;
  const wy = hasWorldMaps && hfTex ? hfTex.waterLevel : plan ? plan.waterLevel : -0.52;
  infiniteOcean.position.set(view.x, wy, view.z);
  infiniteMeadow.position.set(view.x, -0.54, view.z);
  meadowMat.uniforms.uLight!.value.set(spec.meadowLight);
  meadowMat.uniforms.uDark!.value.set(spec.meadowDark);
  meadowMat.uniforms.uFogColor!.value.copy(effectiveHorizon);
  meadowMat.uniforms.uFocus!.value.set(view.x, view.z);
  meadowMat.uniforms.uSpan!.value = view.span;
  meadowMat.uniforms.uIndoor!.value = indoor ? 1 : 0;
  meadowMat.uniforms.uTopDown!.value = satelliteProfile.meadowTopDownFactor;

  // Tactical grid follows camera target and clears Dornhain/world terrain peaks in ortho-topdown
  gridMesh.position.set(view.x, satelliteProfile.gridElevationY, view.z);
  gridMat.uniforms.uStep!.value = resolveAtlasGridOverlayStep(view.span);
  gridMat.uniforms.uFocus!.value.set(view.x, view.z);
  gridMat.uniforms.uSpan!.value = view.span;
  gridMat.uniforms.uColor!.value.set(lightingMode === 'evening' ? '#fde68a' : '#22d3ee');

  // Style-aware lighting & exposure (+ biome-tinted ground-bounce hemisphere fill on Terra Cona)
  const styleExp = styleMode === 'illustrated' ? 1.06 : styleMode === 'cel' ? 0.96 : 1.0;
  hemi.color.set(spec.hemiSky);
  if (terraConaEnabled && mapScale === 'world' && !indoor && !isPoliticalWorld && !satelliteProfile.isTopDown) {
    const bounceTint = resolveTerraConaGroundBounceTint(view.x, view.z);
    hemi.groundColor.set(getCachedGroundBounceColor(bounceTint, lightingMode));
  } else {
    hemi.groundColor.set(spec.hemiGround);
  }
  hemi.intensity = spec.hemiIntensity * atmSpec.hemiIntensityScale;
  sun.color.set(spec.sunColor);
  sun.intensity =
    spec.sunIntensity * (styleMode === 'cel' ? 1.15 : 1.0) * atmSpec.sunIntensityScale;

  // Dynamic aspect-aware shadow frustum (covers full 16:10 / 16:9 viewport in ortho-topdown).
  const { shadowHalf, sunDist, shadowNear, shadowFar, shadowNormalBias } = satelliteProfile;
  sun.position.copy(at).addScaledVector(sunDir, sunDist);
  sun.target.position.copy(at);
  sun.shadow.camera.left = -shadowHalf;
  sun.shadow.camera.right = shadowHalf;
  sun.shadow.camera.top = shadowHalf;
  sun.shadow.camera.bottom = -shadowHalf;
  sun.shadow.camera.near = shadowNear;
  sun.shadow.camera.far = shadowFar;
  // Scale shadow bias & normalBias with shadow texel world size to prevent diagonal shadow acne on wide plains
  const shadowRes = Math.max(512, sun.shadow.mapSize.x || 1024);
  const texelWu = (2 * shadowHalf) / shadowRes;
  sun.shadow.bias = -Math.min(0.0018, Math.max(0.00045, texelWu * 0.0012));
  sun.shadow.normalBias = Math.min(0.45, Math.max(shadowNormalBias, texelWu * 0.65));
  sun.shadow.camera.updateProjectionMatrix();

  fill.color.set(spec.fillColor);
  fill.intensity = spec.fillIntensity;
  fill.position.copy(at).addScaledVector(fillDir, Math.max(20, view.span * 1.8));
  fill.target.position.copy(at);

  renderer.toneMappingExposure = spec.exposure * styleExp;
  waterMat.uniforms.uTime!.value = elapsedSec;
  waterMat.uniforms.uTopDown!.value = satelliteProfile.waterTopDownFactor;
  waterMat.uniforms.uPolitical!.value =
    terraConaEnabled && mapScale === 'world' && terraConaMapStyle === 'political' ? 1.0 : 0.0;

  // OUT overview (oblique/perspective): pull deep/shallow toward horizon; ortho-topdown keeps bathymetry crisp.
  if (view.span > 700 && !indoor && !satelliteProfile.isTopDown) {
    const deep = new THREE.Color(spec.waterDeep).lerp(new THREE.Color(spec.skyHorizon), 0.28);
    const shallow = deep.clone().lerp(new THREE.Color(spec.waterShallow), 0.22);
    waterMat.uniforms.uDeep!.value.copy(deep);
    waterMat.uniforms.uShallow!.value.copy(shallow);
  } else {
    waterMat.uniforms.uDeep!.value.set(spec.waterDeep);
    waterMat.uniforms.uShallow!.value.set(spec.waterShallow);
  }
  waterMat.uniforms.uSky!.value.set(spec.waterSky);
  waterMat.uniforms.uHorizonColor?.value.copy(effectiveHorizon);
  waterMat.uniforms.uZenithColor?.value.set(spec.skyZenith);
  if (waterMat.uniforms.uWaterQuality) {
    waterMat.uniforms.uWaterQuality.value =
      presetId === 'high' ? 2.0 : presetId === 'balanced' ? 1.0 : 0.0;
  }
  waterMat.uniforms.uSunDir!.value.copy(sunDir);
  syncNatureShaderUniforms(elapsedSec, sunDir, spec.sunColor, presetId === 'lite' ? 0 : 0.14);
  if (terraConaEnabled) {
    const rimHex = lightingMode === 'evening' ? '#ffc492' : lightingMode === 'night' ? '#8ab2e6' : '#dceaf5';
    multiMap.worldTerrain.setTerraConaLighting(sunDir, rimHex);
  }
  waterMat.uniforms.uFogColor!.value.copy(effectiveHorizon);
  waterMat.uniforms.uFocus!.value.set(view.x, view.z);
  waterMat.uniforms.uSpan!.value = view.span;
  if (hfTex) {
    waterMat.uniforms.uWorldHeightTex!.value = hfTex.texture;
    waterMat.uniforms.uHasWorldHeight!.value = hfTex.texture ? 1.0 : 0.0;
    waterMat.uniforms.uHeightMin!.value = hfTex.minH;
    waterMat.uniforms.uHeightMax!.value = hfTex.maxH;
    waterMat.uniforms.uWaterLevel!.value = hfTex.waterLevel;
    waterMat.uniforms.uWorldMin!.value.set(hfTex.worldMinX, hfTex.worldMinZ);
    waterMat.uniforms.uWorldExtent!.value.set(hfTex.worldExtentX, hfTex.worldExtentZ);
  } else {
    waterMat.uniforms.uHasWorldHeight!.value = 0.0;
  }
  if (hasWorldMaps) {
    multiMap.syncWaterUniforms(waterMat);
  }

  // Gentle rising chimney smoke animation
  for (const puff of smokePuffs) {
    const cycle = (elapsedSec * 0.22 + puff.phase) % 1;
    puff.sprite.position.set(
      puff.base.x + Math.sin(elapsedSec * 0.7 + puff.phase * 6) * 4 + cycle * 12,
      puff.base.y + cycle * 26,
      puff.base.z + cycle * 6,
    );
    const s = 6 + cycle * 14;
    puff.sprite.scale.setScalar(s);
  }

  // Subtle organic firelight flicker on hearth fires, candles & dungeon torches
  const torchScale =
    indoor || lightingMode === 'night' ? 1.18 : lightingMode === 'evening' ? 0.84 : 0.36;
  for (const tl of torchLights) {
    const wave =
      Math.sin(elapsedSec * 6.4 + tl.phase) * 0.055 +
      Math.sin(elapsedSec * 11.3 + tl.phase * 2.1) * 0.03;
    tl.light.intensity = tl.baseIntensity * torchScale * (1 + wave);
  }

  // Adjust IBL bounce for CC0 HDRI sky vs warm tavern/crypt interior
  scene.environmentIntensity = indoor
    ? 0.72
    : lightingMode === 'night'
      ? 0.34
      : lightingMode === 'evening'
        ? 0.74
        : 0.76;

  return { rainDirty };
}
```

### src/infrastructure/world/atlas-three/atlas-three-lighting-sync.ts:452

```ts
export function applyAtlasThreeStyleToMaterialKit(params: {
  readonly materialKit: {
    forEachCachedSurfaceMaterial: (
      cb: (surfaceKey: string, mat: THREE.MeshStandardMaterial) => void,
    ) => void;
  };
  readonly surfaceSpecByKey: ReadonlyMap<
    string,
    { readonly roughness: number; readonly normalScale: number }
  >;
  readonly styleMode: AtlasThreeStyleMode;
  readonly applyToMultiMap: boolean;
  readonly multiMap: AtlasThreeMultiMapGraph;
}): void {
  const { materialKit, surfaceSpecByKey, styleMode, applyToMultiMap, multiMap } = params;
  materialKit.forEachCachedSurfaceMaterial((surfaceKey, mat) => {
    const spec = surfaceSpecByKey.get(surfaceKey);
    if (!spec) return;
    if (styleMode === 'cel') {
      mat.roughness = Math.min(1, spec.roughness + 0.08);
      mat.normalScale.set(spec.normalScale * 0.35, spec.normalScale * 0.35);
    } else if (styleMode === 'illustrated') {
      mat.roughness = Math.min(1, spec.roughness + 0.03);
      mat.normalScale.set(spec.normalScale * 0.72, spec.normalScale * 0.72);
    } else {
      mat.roughness = spec.roughness;
      mat.normalScale.set(spec.normalScale, spec.normalScale);
    }
  });
  if (applyToMultiMap) {
    multiMap.applyStyleMode(styleMode);
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-lighting-sync.ts:486

```ts
export function stepAtlasThreeTerraConaSync(params: {
  readonly now: number;
  readonly lastSyncAt: number;
  readonly terraConaEnabled: boolean;
  readonly terraCona: {
    getNearestCityHub: (
      x: number,
      z: number,
    ) => { readonly x: number; readonly z: number; readonly radius: number; readonly active: boolean; readonly tintHex?: number };
    getStats: () => { readonly enabled: boolean };
    sync: (input: {
      enabled: boolean;
      mapScale: AtlasMapScale;
      span: number;
      cameraX: number;
      cameraZ: number;
      presetId: AtlasGraphicsPresetId;
      settlementCapital: string | null;
      buildingEdits?: import('../../../domains/world/atlas').TerraConaBuildingEditsState | null;
      terrainRevisionKey?: string;
      terrainDirtyBounds?: {
        readonly minX: number;
        readonly maxX: number;
        readonly minZ: number;
        readonly maxZ: number;
      } | null;
      mapReady?: boolean;
      mapStyle?: TerraConaMapStyle;
      sampleGroundY?: (x: number, z: number) => number;
      isPlayerView?: boolean;
      activeBlueprintSlug?: string | null;
    }) => Promise<boolean>;
  } | null;
  readonly mapScale: AtlasMapScale;
  readonly view: AtlasThreeCameraView;
  readonly presetId: AtlasGraphicsPresetId;
  readonly terraConaSettlementCapital: string | null;
  readonly terraConaBuildingEdits: import('../../../domains/world/atlas').TerraConaBuildingEditsState | null;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly isPlayerView?: boolean;
  readonly hasWorldMaps: boolean;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly sampleReliefElevation: (x: number, z: number) => number;
  readonly ensureTerraConaLayer: () => void;
  readonly isDisposed: () => boolean;
  readonly onChanged: (gizmoRefresh: boolean) => void;
}): number {
  const {
    now,
    lastSyncAt,
    terraConaEnabled,
    terraCona,
    mapScale,
    view,
    presetId,
    terraConaSettlementCapital,
    terraConaBuildingEdits,
    terraConaMapStyle,
    isPlayerView,
    hasWorldMaps,
    multiMap,
    sampleReliefElevation,
    ensureTerraConaLayer,
    isDisposed,
    onChanged,
  } = params;
  if (terraConaEnabled && mapScale === 'world') {
    const hub = terraCona?.getNearestCityHub(view.x, view.z) ?? {
      x: 0,
      z: 0,
      radius: 0,
      active: false,
      tintHex: 0x9c9484,
    };
    multiMap.worldTerrain.updateTerraConaFrame(view.span, hub.x, hub.z, hub.radius, hub.active, hub.tintHex);
  }
  if (terraConaEnabled && now - lastSyncAt > 80) {
    if (!terraCona) {
      ensureTerraConaLayer();
    } else {
      void terraCona
        .sync({
          enabled: true,
          mapScale,
          span: view.span,
          cameraX: view.x,
          cameraZ: view.z,
          presetId,
          settlementCapital: terraConaSettlementCapital,
          buildingEdits: terraConaBuildingEdits,
          terrainRevisionKey: hasWorldMaps
            ? (multiMap.worldTerrain.getRevisionKey() ?? '')
            : 'fallback',
          terrainDirtyBounds: hasWorldMaps ? multiMap.worldTerrain.getLastDirtyBounds() : null,
          mapReady: multiMap.worldTerrain.hasTerraConaTexture(),
          mapStyle: terraConaMapStyle,
          isPlayerView: isPlayerView ?? true,
          sampleGroundY: (x, z) => {
            if (hasWorldMaps) return multiMap.worldTerrain.sampleElevation(x, z);
            if (mapScale === 'world') return sampleReliefElevation(x, z);
            return 0;
          },
        })
        .then((changed) => {
          if (!isDisposed() && changed) onChanged(true);
        });
    }
    return now;
  }
  if (!terraConaEnabled && terraCona?.getStats().enabled) {
    void terraCona
      .sync({
        enabled: false,
        mapScale,
        span: view.span,
        cameraX: view.x,
        cameraZ: view.z,
        presetId,
        settlementCapital: null,
      })
      .then((changed) => {
        if (!isDisposed() && changed) onChanged(false);
      });
  }
  return lastSyncAt;
}
```

### src/infrastructure/world/atlas-three/atlas-three-material-kit.ts:26

```ts
export type AtlasProceduralThreeTextureSet = {
  readonly map: THREE.DataTexture;
  readonly normal: THREE.DataTexture | null;
  readonly rough: THREE.DataTexture | null;
  readonly height: THREE.DataTexture | null;
  readonly textureCount: number;
  readonly estimatedBytes: number;
  readonly digest: string;
};
```

### src/infrastructure/world/atlas-three/atlas-three-material-kit.ts:36

```ts
export type AtlasThreeMaterialCloneRegistry = {
  readonly register: (
    base: THREE.MeshStandardMaterial,
    clone: THREE.MeshStandardMaterial,
  ) => void;
  readonly unregister: (clone: THREE.MeshStandardMaterial) => void;
};
```

### src/infrastructure/world/atlas-three/atlas-three-material-kit.ts:44

```ts
export type AtlasThreeMaterialKitStats = {
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly scopePurges: number;
  readonly liveTextures: number;
  readonly liveMaterials: number;
  readonly estimatedBytes: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly authScopeKey: string;
  readonly fallbackActive: boolean;
  readonly activeVariantKeys: readonly string[];
};
```

### src/infrastructure/world/atlas-three/atlas-three-material-kit.ts:58

```ts
export type AtlasThreeSurfaceDescriptor = {
  readonly pbr: AtlasPbrSurfaceKind | null;
  readonly color: string;
  readonly roughness: number;
  readonly metalness?: number;
  readonly normalScale: number;
  readonly vertexColors?: boolean;
  readonly emissive?: string;
};
```

### src/infrastructure/world/atlas-three/atlas-three-material-kit.ts:68

```ts
export type AtlasThreeSurfaceMaterialInput = {
  readonly kind: AtlasPbrSurfaceKind;
  readonly seed?: string;
  readonly color?: string;
  readonly roughness?: number;
  readonly metalness?: number;
  readonly normalScale?: number;
  readonly vertexColors?: boolean;
  readonly emissive?: string;
  readonly roughnessBias?: number;
  readonly tintHex?: string;
};
```

### src/infrastructure/world/atlas-three/atlas-three-material-kit.ts:81

```ts
export type AtlasThreeCategoryVariantInput = {
  readonly category: AtlasMaterialCategory;
  readonly seed: string | number;
  readonly slot?: 'primary' | 'secondary';
  readonly hint?: string;
  readonly vertexColors?: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-material-kit.ts:89

```ts
export type AtlasThreeMaterialKitOptions = {
  readonly presetId?: AtlasGraphicsPresetId;
  readonly authScope?: AtlasMaterialCacheScope;
  readonly scope?: AtlasMaterialCacheScope;
  readonly maxAnisotropy?: number;
  readonly seed?: string;
  readonly maxCacheBytesOverride?: number;
  readonly maxEntriesOverride?: number;
  readonly injectSynthesisFault?: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-material-kit.ts:180

```ts
export class AtlasThreeMaterialKit {
  private currentPresetId: AtlasGraphicsPresetId;
  private authScope: AtlasMaterialCacheScope;
  private authScopeKey: string;
  private readonly maxAnisotropy: number;
  private seed: string;
  private readonly maxCacheBytesOverride: number | undefined;
  private readonly maxEntriesOverride: number | undefined;
  private injectSynthesisFault: boolean;

  private readonly textureCache = new Map<string, TextureCacheEntry>();
  private readonly materialCache = new Map<string, MaterialCacheEntry>();
  private readonly materialClones = new Map<THREE.MeshStandardMaterial, Set<THREE.MeshStandardMaterial>>();
  private readonly cloneToBase = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();

  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private scopePurges = 0;
  private liveTexturesCount = 0;
  private estimatedBytes = 0;
  private fallbackActive = false;
  private mutationVersion = 0;

  constructor(options?: AtlasThreeMaterialKitOptions) {
    this.currentPresetId = options?.presetId ?? 'balanced';
    this.authScope = { ...(options?.authScope ?? options?.scope ?? DEFAULT_AUTH_SCOPE) };
    this.authScopeKey = buildAtlasMaterialCacheScopeKey(this.authScope);
    this.maxAnisotropy = Math.max(1, options?.maxAnisotropy ?? 4);
    this.seed = (options?.seed ?? DEFAULT_SEED).trim() || DEFAULT_SEED;
    this.maxCacheBytesOverride = options?.maxCacheBytesOverride;
    this.maxEntriesOverride = options?.maxEntriesOverride;
    this.injectSynthesisFault = options?.injectSynthesisFault ?? false;
  }

  /** Active graphics quality preset (`lite` | `balanced` | `high`). */
  get presetId(): AtlasGraphicsPresetId {
    return this.currentPresetId;
  }

  /**
   * Switches AuthZ cache scope. On any scope change, all cached textures and
   * materials are disposed and purged immediately to prevent cross-scope leakage.
   */
  getMutationVersion(): number {
    return this.mutationVersion;
  }

  setAuthScope(scope: AtlasMaterialCacheScope): boolean {
    const nextKey = buildAtlasMaterialCacheScopeKey(scope);
    if (nextKey === this.authScopeKey) {
      return false;
    }

    this.disposeCachedResources();
    this.scopePurges += 1;
    this.mutationVersion += 1;
    this.authScope = { ...scope };
    this.authScopeKey = nextKey;
    return true;
  }

  getAuthScope(): AtlasMaterialCacheScope {
    return this.authScope;
  }

  setSeed(seed: string): void {
    this.seed = seed.trim() || DEFAULT_SEED;
  }

  getSeed(): string {
    return this.seed;
  }

  getPresetId(): AtlasGraphicsPresetId {
    return this.currentPresetId;
  }

  setInjectSynthesisFault(enabled: boolean): void {
    this.injectSynthesisFault = enabled;
    if (!enabled) {
      this.fallbackActive = false;
    }
  }

  /**
   * Synthesizes or retrieves a cached seamless PBR `DataTexture` set for `kind`.
   * Sanitizes seeds in `player` visibility before keying/synthesis, and returns
   * `null` with `fallbackActive = true` if synthesis fails or a fault is injected.
   */
  getTextureSet(input: {
    readonly kind: AtlasPbrSurfaceKind;
    readonly seed?: string;
    readonly tintHex?: string;
    readonly roughnessBias?: number;
    readonly normalStrength?: number;
  }): AtlasProceduralThreeTextureSet | null {
    const effectiveSeed = this.resolveEffectiveSeed(input.seed);
    return this.getTextureSetForEffectiveSeed({
      kind: input.kind,
      effectiveSeed,
      tintHex: input.tintHex,
      roughnessBias: input.roughnessBias,
      normalStrength: input.normalStrength,
    });
  }

  private getTextureSetForEffectiveSeed(input: {
    readonly kind: AtlasPbrSurfaceKind;
    readonly effectiveSeed: string;
    readonly tintHex?: string;
    readonly roughnessBias?: number;
    readonly normalStrength?: number;
    readonly batchProtectedKeys?: Set<string>;
  }): AtlasProceduralThreeTextureSet | null {
    const cacheKey = this.buildTextureCacheKey(
      input.kind,
      input.effectiveSeed,
      input.tintHex,
      input.roughnessBias,
      input.normalStrength,
    );

    const existing = this.textureCache.get(cacheKey);
    if (existing) {
      this.textureCache.delete(cacheKey);
      this.textureCache.set(cacheKey, existing);
      input.batchProtectedKeys?.add(cacheKey);
      this.hits += 1;
      return existing.set;
    }

    this.misses += 1;
    if (this.injectSynthesisFault) {
      this.fallbackActive = true;
      return null;
    }

    const createdTextures: THREE.DataTexture[] = [];
    try {
      const tier = resolveAtlasMaterialQualityTier(this.currentPresetId);
      const allocNormal = tier.enableNormalMap;
      const allocRoughness = tier.enableRoughnessMap;
      const allocHeight = tier.enableBumpMap && !tier.enableNormalMap;
      const buffers = synthesizeProceduralPbrBuffers({
        kind: input.kind,
        seed: input.effectiveSeed,
        size: tier.resolution,
        tintHex: input.tintHex,
        roughnessBias: input.roughnessBias,
        normalStrength: input.normalStrength,
        channels: {
          normal: allocNormal,
          roughness: allocRoughness,
          height: allocHeight,
        },
      });

      const anisotropy = Math.min(this.maxAnisotropy, tier.anisotropy);
      const makeDataTexture = (data: Uint8ClampedArray, srgb: boolean): THREE.DataTexture => {
        const tex = new THREE.DataTexture(
          data,
          buffers.size,
          buffers.size,
          THREE.RGBAFormat,
          THREE.UnsignedByteType,
        );
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.flipY = false;
        tex.generateMipmaps = tier.mipmaps;
        tex.minFilter = tier.mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = anisotropy;
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.needsUpdate = true;
        createdTextures.push(tex);
        return tex;
      };

      const textureCount =
        1 + (allocNormal ? 1 : 0) + (allocRoughness ? 1 : 0) + (allocHeight ? 1 : 0);
      const set: AtlasProceduralThreeTextureSet = {
        map: makeDataTexture(buffers.albedo, true),
        normal: allocNormal ? makeDataTexture(buffers.normal, false) : null,
        rough: allocRoughness ? makeDataTexture(buffers.roughness, false) : null,
        height: allocHeight ? makeDataTexture(buffers.heightRgba, false) : null,
        textureCount,
        estimatedBytes: Math.round(
          buffers.albedo.byteLength * textureCount * (tier.mipmaps ? 1.333 : 1),
        ),
        digest: buffers.digest,
      };

      this.textureCache.set(cacheKey, { key: cacheKey, set });
      this.estimatedBytes += set.estimatedBytes;
      this.liveTexturesCount += set.textureCount;
      this.fallbackActive = false;
      this.mutationVersion += 1;
      const protectedKeys = input.batchProtectedKeys ?? new Set<string>();
      protectedKeys.add(cacheKey);
      this.evictTexturesToBudget(tier, protectedKeys);
      return set;
    } catch (err) {
      for (const tex of createdTextures) {
        tex.dispose();
      }
      console.warn('[atlas-three-material-kit] Procedural texture synthesis fallback:', err);
      this.fallbackActive = true;
      return null;
    }
  }

  /**
   * Returns a cached `THREE.MeshStandardMaterial` configured for the active
   * quality preset. Falls back cleanly to untextured material on synthesis fault.
   */
  getSurfaceMaterial(
    surfaceKey: string,
    spec: AtlasThreeSurfaceDescriptor,
    options?: {
      readonly seed?: string;
      readonly roughnessBias?: number;
      readonly tintHex?: string;
    },
  ): THREE.MeshStandardMaterial;
  getSurfaceMaterial(input: AtlasThreeSurfaceMaterialInput): THREE.MeshStandardMaterial;
  getSurfaceMaterial(
    surfaceKeyOrInput: string | AtlasThreeSurfaceMaterialInput,
    specArg?: AtlasThreeSurfaceDescriptor,
    optionsArg?: {
      readonly seed?: string;
      readonly roughnessBias?: number;
      readonly tintHex?: string;
    },
  ): THREE.MeshStandardMaterial {
    const surfaceKey =
      typeof surfaceKeyOrInput === 'string' ? surfaceKeyOrInput : surfaceKeyOrInput.kind;
    const spec: AtlasThreeSurfaceDescriptor =
      typeof surfaceKeyOrInput === 'string'
        ? specArg!
        : {
            pbr: surfaceKeyOrInput.kind,
            color: surfaceKeyOrInput.color ?? '#ffffff',
            roughness: surfaceKeyOrInput.roughness ?? 0.88,
            metalness: surfaceKeyOrInput.metalness ?? 0,
            normalScale: surfaceKeyOrInput.normalScale ?? 0.72,
            vertexColors: surfaceKeyOrInput.vertexColors,
            emissive: surfaceKeyOrInput.emissive,
          };
    const options =
      typeof surfaceKeyOrInput === 'string'
        ? optionsArg
        : {
            seed: surfaceKeyOrInput.seed,
            roughnessBias: surfaceKeyOrInput.roughnessBias,
            tintHex: surfaceKeyOrInput.tintHex,
          };

    const effectiveSeed = this.resolveEffectiveSeed(options?.seed);
    const tint = options?.tintHex ?? '';
    const bias = options?.roughnessBias ?? 0;
    const matKey = this.buildMaterialCacheKey(
      surfaceKey,
      this.currentPresetId,
      effectiveSeed,
      spec,
      tint,
      bias,
    );

    const existing = this.materialCache.get(matKey);
    if (existing) {
      this.materialCache.delete(matKey);
      this.materialCache.set(matKey, existing);
      if (existing.needsTextureBind && existing.spec.pbr) {
        this.bindTexturesForEntry(existing);
      } else if (existing.texCacheKey) {
        this.touchTextureEntry(existing.texCacheKey);
      }
      return existing.material;
    }

    const material = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: spec.roughness,
      metalness: spec.metalness ?? 0,
      vertexColors: spec.vertexColors ?? false,
    });
    if (spec.emissive) {
      material.emissive = new THREE.Color(spec.emissive);
      material.emissiveIntensity = 1.9;
      material.toneMapped = false;
    }

    const entry: MaterialCacheEntry = {
      key: matKey,
      material,
      surfaceKey,
      spec,
      effectiveSeed,
      tintHex: options?.tintHex,
      roughnessBias: options?.roughnessBias,
      texCacheKey: null,
      needsTextureBind: spec.pbr !== null,
    };

    if (spec.pbr !== null) {
      this.bindTexturesForEntry(entry);
    } else {
      entry.needsTextureBind = false;
    }

    this.materialCache.set(matKey, entry);
    this.evictExcessMaterials();
    return material;
  }

  /**
   * Resolves a seeded domain material recipe and returns the corresponding
   * cached `THREE.MeshStandardMaterial` for `category` and `slot`.
   */
  getCategoryVariantMaterial(
    category: AtlasMaterialCategory,
    seed: string | number,
    options?: {
      readonly slot?: 'primary' | 'secondary';
      readonly hint?: string;
      readonly vertexColors?: boolean;
    },
  ): THREE.MeshStandardMaterial;
  getCategoryVariantMaterial(input: AtlasThreeCategoryVariantInput): THREE.MeshStandardMaterial;
  getCategoryVariantMaterial(
    categoryOrInput: AtlasMaterialCategory | AtlasThreeCategoryVariantInput,
    seedArg?: string | number,
    optionsArg?: {
      readonly slot?: 'primary' | 'secondary';
      readonly hint?: string;
      readonly vertexColors?: boolean;
    },
  ): THREE.MeshStandardMaterial {
    const category =
      typeof categoryOrInput === 'string' ? categoryOrInput : categoryOrInput.category;
    const seed = typeof categoryOrInput === 'string' ? seedArg! : categoryOrInput.seed;
    const options =
      typeof categoryOrInput === 'string'
        ? optionsArg
        : {
            slot: categoryOrInput.slot,
            hint: categoryOrInput.hint,
            vertexColors: categoryOrInput.vertexColors,
          };

    const recipeSeed =
      this.authScope.visibility === 'player'
        ? sanitizeMaterialSeedForVisibility(String(seed), 'player', this.authScopeKey)
        : seed;
    const variantMatch = options?.hint
      ? ATLAS_MATERIAL_VARIANTS[category].find((variant) => variant === options.hint)
      : undefined;

    const recipe = buildAtlasMaterialRecipe({
      category,
      seed: recipeSeed,
      variant: variantMatch,
      presetId: this.currentPresetId,
    });

    const slot = options?.slot ?? 'primary';
    const pbrKind = slot === 'secondary' ? recipe.secondaryKind : recipe.primaryKind;
    const tintHex = slot === 'secondary' ? recipe.secondaryTintHex : recipe.tintHex;
    const roughness = Math.max(0.1, Math.min(1, 0.85 + recipe.roughnessBias));

    return this.getSurfaceMaterial(
      `cat:${category}:${recipe.variant}:${slot}`,
      {
        pbr: pbrKind,
        color: tintHex,
        roughness,
        metalness: 0,
        normalScale: recipe.normalStrength,
        vertexColors: options?.vertexColors ?? false,
      },
      {
        seed: String(recipe.seedNumber),
        roughnessBias: recipe.roughnessBias,
        tintHex,
      },
    );
  }

  /**
   * Switches quality tier (`lite` / `balanced` / `high`), disposes texture sets
   * from the prior resolution, and rebinds active cached materials + mounted clones.
   */
  applyPreset(presetId: AtlasGraphicsPresetId): void {
    if (presetId === this.currentPresetId) {
      return;
    }

    const hadLiveTexture = new Set<MaterialCacheEntry>();
    for (const entry of this.materialCache.values()) {
      if (entry.texCacheKey !== null && this.textureCache.has(entry.texCacheKey)) {
        hadLiveTexture.add(entry);
      }
    }

    this.currentPresetId = presetId;
    this.disposeTextureCache();
    this.mutationVersion += 1;

    // Preserve active mounted working set as newest in LRU over uncloned off-screen history.
    const unclonedEntries: MaterialCacheEntry[] = [];
    const clonedEntries: MaterialCacheEntry[] = [];
    for (const entry of this.materialCache.values()) {
      if ((this.materialClones.get(entry.material)?.size ?? 0) > 0) {
        clonedEntries.push(entry);
      } else {
        unclonedEntries.push(entry);
      }
    }
    const orderedEntries = [...unclonedEntries, ...clonedEntries];

    const migrated = new Map<string, MaterialCacheEntry>();
    for (const entry of orderedEntries) {
      const nextKey = this.buildMaterialCacheKey(
        entry.surfaceKey,
        presetId,
        entry.effectiveSeed,
        entry.spec,
        entry.tintHex ?? '',
        entry.roughnessBias ?? 0,
      );
      const hasActiveClones = (this.materialClones.get(entry.material)?.size ?? 0) > 0;

      if (entry.spec.pbr !== null && (hadLiveTexture.has(entry) || hasActiveClones)) {
        this.bindTexturesForEntry(entry);
      } else {
        clearMaterialMaps(entry.material);
        this.syncClonesFromBase(entry.material);
        entry.texCacheKey = null;
        entry.needsTextureBind = entry.spec.pbr !== null;
      }

      const duplicate = migrated.get(nextKey);
      if (duplicate && duplicate.material !== entry.material) {
        const dupClones = this.materialClones.get(duplicate.material);
        if (dupClones) {
          for (const clone of [...dupClones]) {
            this.registerMaterialClone(entry.material, clone);
          }
        }
        duplicate.material.dispose();
      }
      entry.key = nextKey;
      migrated.set(nextKey, entry);
    }

    this.materialCache.clear();
    for (const [k, entry] of migrated) {
      this.materialCache.set(k, entry);
    }
    this.evictTexturesToBudget(resolveAtlasMaterialQualityTier(presetId));
  }

  registerMaterialClone(
    base: THREE.MeshStandardMaterial,
    clone: THREE.MeshStandardMaterial,
  ): void {
    this.unregisterMaterialClone(clone);
    let clones = this.materialClones.get(base);
    if (!clones) {
      clones = new Set<THREE.MeshStandardMaterial>();
      this.materialClones.set(base, clones);
    }
    clones.add(clone);
    this.cloneToBase.set(clone, base);
  }

  unregisterMaterialClone(clone: THREE.MeshStandardMaterial): void {
    const base = this.cloneToBase.get(clone);
    if (!base) return;
    this.cloneToBase.delete(clone);
    const clones = this.materialClones.get(base);
    if (!clones) return;
    clones.delete(clone);
    if (clones.size === 0) {
      this.materialClones.delete(base);
    }
  }

  /** Marks every live GPU texture for re-upload after a WebGL context restore. */
  handleContextRestored(): void {
    for (const entry of this.textureCache.values()) {
      entry.set.map.needsUpdate = true;
      if (entry.set.normal) entry.set.normal.needsUpdate = true;
      if (entry.set.rough) entry.set.rough.needsUpdate = true;
      if (entry.set.height) entry.set.height.needsUpdate = true;
    }
  }

  /** Idempotently disposes all cached textures and materials and resets counters. */
  dispose(): void {
    this.disposeCachedResources();
  }

  forEachCachedSurfaceMaterial(
    visitor: (surfaceKey: string, material: THREE.MeshStandardMaterial) => void,
  ): void {
    for (const entry of this.materialCache.values()) {
      visitor(entry.surfaceKey, entry.material);
    }
  }

  getLiveMaterialCount(): number {
    return this.materialCache.size;
  }

  getStats(): AtlasThreeMaterialKitStats {
    return {
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      scopePurges: this.scopePurges,
      liveTextures: this.liveTexturesCount,
      liveMaterials: this.materialCache.size,
      estimatedBytes: this.estimatedBytes,
      presetId: this.currentPresetId,
      authScopeKey: this.authScopeKey,
      fallbackActive: this.fallbackActive,
      activeVariantKeys: Array.from(this.materialCache.keys()),
    };
  }

  private resolveEffectiveSeed(rawSeed?: string): string {
    const normalized = (rawSeed ?? this.seed).trim() || DEFAULT_SEED;
    if (this.authScope.visibility === 'player') {
      return sanitizeMaterialSeedForVisibility(normalized, 'player', this.authScopeKey);
    }
    return normalized;
  }

  private buildTextureCacheKey(
    kind: AtlasPbrSurfaceKind,
    effectiveSeed: string,
    tintHex?: string,
    roughnessBias?: number,
    normalStrength?: number,
  ): string {
    return [
      lenToken(this.authScopeKey),
      lenToken(this.currentPresetId),
      lenToken(kind),
      lenToken(effectiveSeed),
      lenToken(tintHex ?? ''),
      String(roughnessBias ?? 0),
      String(normalStrength ?? ''),
    ].join('|');
  }

  private buildMaterialCacheKey(
    surfaceKey: string,
    presetId: AtlasGraphicsPresetId,
    effectiveSeed: string,
    spec: AtlasThreeSurfaceDescriptor,
    tint: string,
    bias: number,
  ): string {
    return [
      lenToken(this.authScopeKey),
      lenToken(surfaceKey),
      lenToken(presetId),
      lenToken(effectiveSeed),
      lenToken(spec.pbr ?? 'none'),
      lenToken(spec.color),
      String(spec.roughness),
      String(spec.metalness ?? 0),
      String(spec.normalScale),
      String(spec.vertexColors ?? false),
      lenToken(spec.emissive ?? ''),
      lenToken(tint),
      String(bias),
    ].join('|');
  }

  private touchTextureEntry(cacheKey: string): void {
    const entry = this.textureCache.get(cacheKey);
    if (!entry) return;
    this.textureCache.delete(cacheKey);
    this.textureCache.set(cacheKey, entry);
  }

  private syncClonesFromBase(base: THREE.MeshStandardMaterial): void {
    const clones = this.materialClones.get(base);
    if (!clones || clones.size === 0) return;
    for (const clone of clones) {
      clone.map = base.map;
      clone.normalMap = base.normalMap;
      clone.roughnessMap = base.roughnessMap;
      clone.bumpMap = base.bumpMap;
      clone.bumpScale = base.bumpScale;
      clone.normalScale.copy(base.normalScale);
      clone.needsUpdate = true;
    }
  }

  private bindTexturesForEntry(entry: MaterialCacheEntry, batchProtectedKeys?: Set<string>): void {
    const pbrKind = entry.spec.pbr;
    if (pbrKind === null) {
      clearMaterialMaps(entry.material);
      this.syncClonesFromBase(entry.material);
      entry.texCacheKey = null;
      entry.needsTextureBind = false;
      this.mutationVersion += 1;
      return;
    }

    const tex = this.getTextureSetForEffectiveSeed({
      kind: pbrKind,
      effectiveSeed: entry.effectiveSeed,
      tintHex: entry.tintHex,
      roughnessBias: entry.roughnessBias,
      batchProtectedKeys,
    });

    if (!tex) {
      clearMaterialMaps(entry.material);
      this.syncClonesFromBase(entry.material);
      entry.texCacheKey = null;
      entry.needsTextureBind = true;
      this.mutationVersion += 1;
      return;
    }

    const tier = resolveAtlasMaterialQualityTier(this.currentPresetId);
    applyTextureSetToMaterial(entry.material, tex, entry.spec, tier);
    this.syncClonesFromBase(entry.material);
    entry.texCacheKey = this.buildTextureCacheKey(
      pbrKind,
      entry.effectiveSeed,
      entry.tintHex,
      entry.roughnessBias,
      undefined,
    );
    entry.needsTextureBind = false;
    this.mutationVersion += 1;
  }

  private evictExcessMaterials(): void {
    while (this.materialCache.size > MAX_MATERIAL_CACHE_ENTRIES) {
      let lastInsertedKey: string | undefined;
      for (const candidateKey of this.materialCache.keys()) {
        lastInsertedKey = candidateKey;
      }
      let evictKey: string | undefined;
      for (const [candidateKey, candidateEntry] of this.materialCache) {
        if (candidateKey === lastInsertedKey) continue;
        if ((this.materialClones.get(candidateEntry.material)?.size ?? 0) === 0) {
          evictKey = candidateKey;
          break;
        }
      }
      if (evictKey === undefined) {
        // Hard-cap fallback when > MAX_MATERIAL_CACHE_ENTRIES older entries all carry clones:
        // evict the oldest cloned entry without clearing mounted clone maps, sparing the newest entry.
        for (const candidateKey of this.materialCache.keys()) {
          if (candidateKey === lastInsertedKey) continue;
          evictKey = candidateKey;
          break;
        }
      }
      if (evictKey === undefined) break;
      const entry = this.materialCache.get(evictKey);
      this.materialCache.delete(evictKey);
      if (entry) {
        const clones = this.materialClones.get(entry.material);
        if (clones) {
          for (const clone of clones) {
            this.cloneToBase.delete(clone);
          }
          this.materialClones.delete(entry.material);
        }
        entry.material.dispose();
        this.evictions += 1;
      }
    }
  }

  private evictTexturesToBudget(
    tier: AtlasMaterialQualityTier,
    protectedKeys?: ReadonlySet<string>,
  ): void {
    const safeMaxEntries =
      typeof this.maxEntriesOverride === 'number' && Number.isFinite(this.maxEntriesOverride)
        ? this.maxEntriesOverride
        : tier.maxEntries;
    const safeMaxBytes =
      typeof this.maxCacheBytesOverride === 'number' && Number.isFinite(this.maxCacheBytesOverride)
        ? this.maxCacheBytesOverride
        : tier.maxCacheBytes;
    const maxEntries = Math.max(1, Math.round(safeMaxEntries));
    const maxBytes = Math.max(1, Math.round(safeMaxBytes));

    while (
      this.textureCache.size > 1 &&
      (this.textureCache.size > maxEntries || this.estimatedBytes > maxBytes)
    ) {
      let evictKey: string | undefined;
      for (const candidateKey of this.textureCache.keys()) {
        if (!protectedKeys?.has(candidateKey)) {
          evictKey = candidateKey;
          break;
        }
      }
      if (evictKey === undefined) {
        break;
      }

      const evicted = this.textureCache.get(evictKey);
      this.textureCache.delete(evictKey);
      if (!evicted) continue;

      this.detachEvictedTextureFromMaterials(evictKey);
      disposeTextureSet(evicted.set);
      this.estimatedBytes = Math.max(0, this.estimatedBytes - evicted.set.estimatedBytes);
      this.liveTexturesCount = Math.max(0, this.liveTexturesCount - evicted.set.textureCount);
      this.evictions += 1;
    }
  }

  private detachEvictedTextureFromMaterials(evictedTexKey: string): void {
    for (const entry of this.materialCache.values()) {
      if (entry.texCacheKey === evictedTexKey) {
        clearMaterialMaps(entry.material);
        this.syncClonesFromBase(entry.material);
        entry.texCacheKey = null;
        entry.needsTextureBind = entry.spec.pbr !== null;
      }
    }
  }

  private disposeTextureCache(): void {
    for (const entry of this.textureCache.values()) {
      disposeTextureSet(entry.set);
    }
    this.textureCache.clear();
    this.liveTexturesCount = 0;
    this.estimatedBytes = 0;
  }

  private disposeCachedResources(): void {
    this.disposeTextureCache();
    for (const clone of this.cloneToBase.keys()) {
      clearMaterialMaps(clone);
    }
    this.materialClones.clear();
    this.cloneToBase.clear();
    for (const entry of this.materialCache.values()) {
      entry.material.dispose();
    }
    this.materialCache.clear();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-mist-layer.ts:107

```ts
export class AtlasThreeMistLayer {
  readonly group = new THREE.Group();
  private readonly anchors = buildMistAnchors();
  private readonly mesh: THREE.InstancedMesh;
  private readonly geo: THREE.PlaneGeometry;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly tex: THREE.CanvasTexture | null;
  private readonly dummy = new THREE.Object3D();
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-mist-layer';
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.geo.rotateX(-Math.PI / 2);
    this.tex = createSoftMistTexture();
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.tex ?? undefined,
      transparent: true,
      opacity: 0.19,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, this.anchors.length);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    const col = new THREE.Color();
    this.anchors.forEach((a, i) => {
      col.setHex(a.isAsh ? 0x5c544f : 0xb8ccd8);
      this.mesh.setColorAt(i, col);
    });
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.group.add(this.mesh);
  }

  sync(params: {
    readonly enabled: boolean;
    readonly political: boolean;
    readonly topDown: boolean;
    readonly presetId: AtlasGraphicsPresetId;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly elapsedSec: number;
    readonly fogPreset?: 'none' | 'mist' | 'dense';
    readonly hazeFade?: number;
    readonly reducedMotion?: boolean;
  }): void {
    if (this.disposed) return;
    const hazeFade =
      params.hazeFade === undefined
        ? 1
        : Number.isFinite(params.hazeFade)
          ? Math.max(0, Math.min(1, params.hazeFade))
          : 0;
    const visible =
      params.enabled &&
      !params.political &&
      !params.topDown &&
      params.presetId !== 'lite' &&
      hazeFade > 0.005;
    this.group.visible = visible;
    if (!visible) return;
    const valleyMistBoost =
      params.fogPreset === 'dense' ? 1.45 : params.fogPreset === 'mist' ? 1.25 : 1.0;
    const baseOpacity =
      params.lightingMode === 'night'
        ? 0.12
        : params.lightingMode === 'evening'
          ? 0.19
          : params.presetId === 'high'
            ? 0.19
            : 0.13;
    this.mat.opacity = baseOpacity * valleyMistBoost * hazeFade;
    const reduced = params.reducedMotion ?? detectPrefersReducedMotion();
    const t = reduced ? 0 : params.elapsedSec;
    for (let i = 0; i < this.anchors.length; i += 1) {
      const a = this.anchors[i]!;
      const driftX = Math.sin(t * a.speed + a.phase) * 14;
      const driftZ = Math.cos(t * a.speed * 0.8 + a.phase) * 10;
      const liftY = a.isAsh ? Math.sin(t * 0.35 + a.phase) * 2.2 : Math.sin(t * 0.3 + a.phase) * 0.9;
      this.dummy.position.set(a.baseX + driftX, a.baseY + liftY, a.baseZ + driftZ);
      this.dummy.rotation.set(0, a.phase + t * 0.02, 0);
      this.dummy.scale.set(a.scale * 1.25, 1, a.scale * 0.95);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.remove(this.mesh);
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.tex?.dispose();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts:22

```ts
export type AtlasThreeWorldMapSource = {
  readonly mapId: string;
  readonly doc: UnifiedCanvasDoc;
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly bounds?: WorldAtlasBounds;
  readonly revisionKey?: string;
};
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts:36

```ts
export type AtlasThreeMapGroupNode = {
  readonly mapId: string;
  readonly depth: number;
  readonly pivot: THREE.Group;
  readonly content: THREE.Group;
  readonly pickables: THREE.Object3D[];
  readonly overlayMeshes: THREE.Object3D[];
  readonly waterMeshes: THREE.Object3D[];
  readonly scenePlan: AtlasThreeScenePlan;
  readonly fogOverlayHandle: AtlasThreeFogOverlayHandle | null;
  readonly buildSignature: string;
  readonly geometries: THREE.BufferGeometry[];
  readonly materials: ClonedGroupMaterial[];
  readonly cutoutSignature: string;
  readonly hasOwnTerrain: boolean;
  lodState: string;
  detailWeight: number;
  targetOpacity: number;
  currentOpacity: number;
  targetWaterOpacity: number;
  currentWaterOpacity: number;
  exiting: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts:60

```ts
export type AtlasThreeGroupOpacitySnapshot = {
  readonly detailWeight: number;
  readonly opacity: number;
  readonly waterOpacity: number;
  readonly depth: number;
  readonly lodState: string;
  readonly exiting: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts:81

```ts
export function computeMacroOverlayTargetOpacity(input: {
  readonly depth: number;
  readonly detailWeight: number;
  readonly viewSpan: number;
  readonly childWeight: number;
  readonly hasActiveSettlementOrDeeper: boolean;
}): number {
  const { depth, detailWeight, viewSpan, childWeight, hasActiveSettlementOrDeeper } = input;
  if (depth <= 1) {
    if (hasActiveSettlementOrDeeper) return 0;
    const spanFade = smoothstep01(80, 195, viewSpan);
    const childFade = 1 - smoothstep01(0.45, 0.95, childWeight);
    return Math.max(0, Math.min(1, spanFade * childFade));
  }
  if (depth === 2) {
    if (hasActiveSettlementOrDeeper) return 0;
    const spanFade = smoothstep01(30, 88, viewSpan);
    const childFade = 1 - smoothstep01(0.25, 0.85, childWeight);
    return Math.max(0, Math.min(1, detailWeight * spanFade * childFade));
  }
  // depth === 3 (Country): fades smoothly to 0 as settlement comes into close-up view
  const spanFade = smoothstep01(9, 28, viewSpan);
  const childFade = 1 - smoothstep01(0.15, 0.72, childWeight);
  return Math.max(0, Math.min(1, detailWeight * spanFade * childFade));
}
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts:113

```ts
export function computeMacroWaterTargetOpacity(input: {
  readonly depth: number;
  readonly detailWeight: number;
  readonly viewSpan: number;
  readonly childWeight: number;
  readonly hasActiveSettlementOrDeeper: boolean;
}): number {
  const { depth, detailWeight, viewSpan, childWeight, hasActiveSettlementOrDeeper } = input;
  if (depth <= 1) {
    if (hasActiveSettlementOrDeeper) return 0;
    return Math.max(0, Math.min(1, 1 - smoothstep01(0.35, 0.9, childWeight)));
  }
  if (depth === 2) {
    if (hasActiveSettlementOrDeeper && viewSpan < 10) return 0;
    return Math.max(0, Math.min(1, detailWeight * (1 - smoothstep01(0.35, 0.9, childWeight))));
  }
  // depth === 3 (Country): stays active through regional approach (`span >= 8`), then hands off
  // smoothly (`span 8 -> 2.8`) once the calibrated local settlement river owns the frame.
  const closeHandoff = hasActiveSettlementOrDeeper ? smoothstep01(2.8, 8.0, viewSpan) : 1;
  return Math.max(0, Math.min(1, Math.max(detailWeight, hasActiveSettlementOrDeeper ? 0.95 : 0) * closeHandoff));
}
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts:135

```ts
export type AtlasThreeMultiMapStats = {
  readonly activeMapIds: readonly string[];
  readonly activeEditorMapId: string | null;
  readonly groupCount: number;
  readonly liveGeometryCount: number;
  readonly clearRootCount: number;
  readonly incrementalSyncCount: number;
  readonly ownPerMapTerrainCount: number;
  readonly terrain: AtlasThreeWorldTerrainStats;
  readonly groupOpacities: Readonly<Record<string, AtlasThreeGroupOpacitySnapshot>>;
  readonly authScopeKey: string;
  readonly scopePurgeCount: number;
  readonly excludedUnlocatedIds: readonly string[];
};
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts:252

```ts
export function applyLocalCutoutFilter(
  doc: UnifiedCanvasDoc,
  cutouts: readonly AtlasLocalCutoutRect[],
): UnifiedCanvasDoc {
  if (cutouts.length === 0) return doc;
  const rooms = doc.rooms.filter((r) => {
    if (r.id === 'w.ocean' || r.id === 'g.ocean') return true;
    return !rectFullyInsideAnyCutout(r.x, r.y, r.w, r.h, cutouts);
  });
  const objects = doc.objects.filter((o) => !pointInsideAnyCutout(o.x, o.y, cutouts));
  const strokes: UnifiedCanvasStroke[] = [];
  for (const s of doc.strokes) {
    const clippedSegments = clipPolylineOutsideCutouts(s.points, cutouts);
    for (let i = 0; i < clippedSegments.length; i += 1) {
      const seg = clippedSegments[i]!;
      if (seg.length < 2) continue;
      strokes.push({
        ...s,
        id: i === 0 ? s.id : `${s.id}#clip${i}`,
        points: seg,
      });
    }
  }
  // Also clip parent walls outside replacement cutouts and retain/remap only doors on surviving segments.
  const walls: typeof doc.walls[number][] = [];
  const clippedWallsByOrigId = new Map<string, Array<typeof doc.walls[number]>>();
  for (const wall of doc.walls) {
    const clippedWallSegs = clipPolylineOutsideCutouts(
      [
        [wall.x1, wall.y1],
        [wall.x2, wall.y2],
      ],
      cutouts,
    );
    const created: Array<typeof doc.walls[number]> = [];
    for (let i = 0; i < clippedWallSegs.length; i += 1) {
      const seg = clippedWallSegs[i]!;
      if (seg.length < 2) continue;
      const p0 = seg[0]!;
      const p1 = seg[seg.length - 1]!;
      if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 1e-4) continue;
      const nextWall = {
        ...wall,
        id: i === 0 ? wall.id : `${wall.id}#clip${i}`,
        x1: p0[0],
        y1: p0[1],
        x2: p1[0],
        y2: p1[1],
      };
      walls.push(nextWall);
      created.push(nextWall);
    }
    if (created.length > 0) {
      clippedWallsByOrigId.set(wall.id, created);
    }
  }
  const origWallsById = new Map(doc.walls.map((w) => [w.id, w] as const));
  const doors = doc.doors
    ? doc.doors.flatMap((door) => {
        const origWall = origWallsById.get(door.wallId);
        const candidates = clippedWallsByOrigId.get(door.wallId);
        if (!origWall || !candidates || candidates.length === 0) return [];
        const dx = origWall.x1 + (origWall.x2 - origWall.x1) * door.t;
        const dy = origWall.y1 + (origWall.y2 - origWall.y1) * door.t;
        if (pointInsideAnyCutout(dx, dy, cutouts)) return [];
        for (const segWall of candidates) {
          const sx = segWall.x2 - segWall.x1;
          const sy = segWall.y2 - segWall.y1;
          const lenSq = sx * sx + sy * sy;
          if (lenSq < 1e-8) continue;
          const tSeg = ((dx - segWall.x1) * sx + (dy - segWall.y1) * sy) / lenSq;
          if (tSeg < -1e-4 || tSeg > 1 + 1e-4) continue;
          const px = segWall.x1 + sx * tSeg;
          const py = segWall.y1 + sy * tSeg;
          if (Math.hypot(dx - px, dy - py) <= 0.5) {
            return [{ ...door, wallId: segWall.id, t: Math.max(0, Math.min(1, tSeg)) }];
          }
        }
        return [];
      })
    : doc.doors;
  return {
    ...doc,
    rooms,
    objects,
    strokes,
    walls,
    ...(doors !== undefined ? { doors } : {}),
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts:358

```ts
export function multiMapDepthLiftY(depth: number): number {
  const table = [0, 0.08, 0.14, 0.18, 0.184, 0.187];
  const idx = Math.max(0, depth - 1);
  if (idx < table.length) return table[idx]!;
  return 0.187 + (idx - (table.length - 1)) * 0.003;
}
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts:369

```ts
export function applyWorldTransformToGroup(
  pivot: THREE.Group,
  content: THREE.Group,
  entry: AtlasWorldSceneGroupPlan,
  bounds: WorldAtlasBounds = DEFAULT_ATLAS_BOUNDS,
  baseElevationY = 0,
): void {
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midY = (bounds.minY + bounds.maxY) / 2;
  const { centerX, centerY, scaleX, scaleY, rotationRad } = entry.worldTransform;
  const verticalScale = Math.sqrt(Math.max(1e-8, scaleX * scaleY));
  const depthLiftY = multiMapDepthLiftY(entry.depth);

  pivot.position.set(centerX, baseElevationY + depthLiftY, centerY);
  pivot.rotation.set(0, -rotationRad, 0);
  pivot.scale.set(scaleX, verticalScale, scaleY);
  content.position.set(-midX, 0, -midY);
  pivot.updateMatrixWorld(true);
}
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-sync.ts:45

```ts
export type AtlasThreeMultiMapSyncInput = {
  readonly scenePlan: AtlasWorldScenePlan;
  readonly sources: ReadonlyMap<string, AtlasThreeWorldMapSource>;
  readonly presetId: AtlasGraphicsPresetId;
  readonly hideRoofs: boolean;
  /** Explore/play: suppress path/border wire ribbons. */
  readonly hideRoads?: boolean;
  readonly viewSpan: number;
  readonly camera?: AtlasWorldCameraState;
  readonly viewportPx?: { readonly width: number; readonly height: number };
  readonly dtSec?: number;
  /** When true (deep indoor focus), hide + skip Visumaxx chunk rebuilds for fill-rate. */
  readonly suspendWorldTerrain?: boolean;
  /** Active cutaway ceiling level (#1315) for interior maps. */
  readonly activeFloorLevel?: number | null;
  /** Active procedural geometry LOD tier (#1298). */
  readonly lodTier?: AtlasGeometryLodTier;
  /** Party/player view projection flag (#1316) for 3D Fog-of-War shroud opacity. */
  readonly isPlayerView?: boolean;
  /** AuthZ cache scope key (#1301/#1319). */
  readonly authScopeKey?: string;
  /** Preset-scoped streaming & terrain budgets (#1301/#1319). */
  readonly streamingBudget?: AtlasStreamingPresetBudget;
};
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-sync.ts:70

```ts
export type MultiMapSyncContext = {
  readonly rootGroup: THREE.Group;
  readonly worldTerrain: AtlasThreeWorldTerrain;
  readonly groups: Map<string, AtlasThreeMapGroupNode>;
  readonly getMaterial: (key: AtlasThreeSurfaceKey, seedOverride?: string) => THREE.Material;
  readonly waterMaterial: THREE.Material;
  readonly aoMaterial?: THREE.Material;
  readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry;
  readonly authScopeKey: string;
  readonly lastRootId: string | null;
  readonly lastTerrainSourceKey: string;
  readonly terraConaHeightfieldOverride: AtlasWorldHeightfieldSource | null;
  readonly lodTier: AtlasGeometryLodTier;
  readonly applyOpacityToNode: (node: AtlasThreeMapGroupNode) => void;
  readonly disposeGroupNode: (node: AtlasThreeMapGroupNode) => void;
};
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-sync.ts:87

```ts
export function syncMultiMapGroups(
  ctx: MultiMapSyncContext,
  input: AtlasThreeMultiMapSyncInput,
  hasSharedTerrain: boolean,
): void {
    const suspendTerrain = Boolean(input.suspendWorldTerrain);
    ctx.worldTerrain.rootGroup.visible = hasSharedTerrain && !suspendTerrain;
    if (hasSharedTerrain && !suspendTerrain && input.camera && input.viewportPx) {
      ctx.worldTerrain.sync({
        camera: input.camera,
        viewportPx: input.viewportPx,
        authScopeKey: ctx.authScopeKey,
        streamingBudget: input.streamingBudget,
      });
    }

    const wantedIds = new Set(input.scenePlan.entries.map((e) => e.mapId));
    const useSmoothDamp = typeof input.dtSec === 'number' && Number.isFinite(input.dtSec);
    const dampAlpha = useSmoothDamp
      ? 1 - Math.exp(-OPACITY_DAMP_RATE * Math.max(0.001, Math.min(0.1, input.dtSec!)))
      : 1;

    // 1) Fade out or dispose groups that left the active scene plan
    for (const [mapId, node] of [...ctx.groups.entries()]) {
      if (wantedIds.has(mapId)) continue;
      if (
        useSmoothDamp &&
        node.depth > 1 &&
        (node.currentOpacity > OPACITY_EXIT_EPSILON || node.currentWaterOpacity > OPACITY_EXIT_EPSILON)
      ) {
        node.exiting = true;
        node.targetOpacity = 0;
        node.targetWaterOpacity = 0;
        node.detailWeight = 0;
        node.currentOpacity += (0 - node.currentOpacity) * dampAlpha;
        node.currentWaterOpacity += (0 - node.currentWaterOpacity) * dampAlpha;
        ctx.applyOpacityToNode(node);
        if (
          node.currentOpacity <= OPACITY_EXIT_EPSILON &&
          node.currentWaterOpacity <= OPACITY_EXIT_EPSILON
        ) {
          ctx.disposeGroupNode(node);
          ctx.groups.delete(mapId);
        }
      } else {
        ctx.disposeGroupNode(node);
        ctx.groups.delete(mapId);
      }
    }

    // Compute highest active child detailWeight per parent so coarse outdoor parent overlays
    // (coarse land roads, world landmark icons) smoothly yield to detailed settlements/buildings
    // while the ONE shared chunked world terrain stays 100% opaque underneath!
    const maxChildWeightByParent = new Map<string, number>();
    const hasIndoorChildByParent = new Map<string, boolean>();
    let hasActiveSettlementOrDeeper = false;
    for (const e of input.scenePlan.entries) {
      if (e.depth >= 4 && e.detailWeight > 0.25) {
        hasActiveSettlementOrDeeper = true;
      }
      if (!e.parentMapId) continue;
      const prev = maxChildWeightByParent.get(e.parentMapId) ?? 0;
      if (e.detailWeight > prev) {
        maxChildWeightByParent.set(e.parentMapId, e.detailWeight);
      }
      const childSrc = input.sources.get(e.mapId);
      if (childSrc?.look === 'indoor' && e.detailWeight > 0.25) {
        hasIndoorChildByParent.set(e.parentMapId, true);
      }
    }

    // 2) Mount new groups or incrementally update transform & continuous opacity
    const worldMaterialSeed =
      input.scenePlan.rootMapId ?? ctx.lastRootId ?? 'shared-world-terrain';
    for (const entry of input.scenePlan.entries) {
      const source = input.sources.get(entry.mapId);
      if (!source) continue;

      const cSig = cutoutSignature(entry.cutoutRectsLocal);
      const rev = source.revisionKey ?? 'v0';
      const terrainSig = hasSharedTerrain ? ctx.lastTerrainSourceKey : 'local';
      // Auto roof-cutaway on a settlement when an interior building/room inside it is active!
      const effectiveHideRoofs =
        input.hideRoofs || Boolean(hasIndoorChildByParent.get(entry.mapId));
      const hideRoads = Boolean(input.hideRoads);
      const activeFloorSig =
        source.mapScale === 'interior' && input.activeFloorLevel != null
          ? String(Math.round(input.activeFloorLevel))
          : 'all';
      const sig = buildAtlasMapGroupCacheKey({
        authScopeKey: ctx.authScopeKey,
        mapId: entry.mapId,
        revisionKey: rev,
        mapScale: source.mapScale,
        look: source.look,
        presetId: input.presetId,
        hideRoofs: effectiveHideRoofs,
        hideRoads,
        activeFloorSig,
        cutoutSig: cSig,
        terrainSig,
      });

      const childWeight = maxChildWeightByParent.get(entry.mapId) ?? 0;
      // Scale-aware 2-channel handover:
      //  - Macro non-water overlays (macro landmark markers & coarse roads on depth 1..3) fade
      //    completely to exact `0` before settlement scale (ZERO `0.08` ghost geometry!).
      //  - Macro rivers (`water`) stay active on the immediate regional carrier around Liang-Barsky
      //    settlement cutouts so calibrated local settlement rivers hand off without abrupt breaks.
      const isSharedMacroOutdoor =
        hasSharedTerrain && source.look === 'outdoor' && source.mapScale === 'world';
      let targetOpacity: number;
      let targetWaterOpacity: number;
      // Deep indoor (Gastraum/Herberge): drop ALL outdoor carriers immediately.
      // Camera continuity is framing — not keeping continent/settlement meshes lit.
      // Also suppress legacy miniature settlement stamps on Terra Cona world view so
      // they never sit on top of the new terrain-grounded cobblestone plazas!
      const suppressLegacyTerraConaSettlementStamp =
        ctx.terraConaHeightfieldOverride !== null &&
        input.scenePlan.activeEditorMapId === input.scenePlan.rootMapId &&
        source.mapScale === 'settlement' &&
        entry.mapId !== input.scenePlan.activeEditorMapId &&
        !hasIndoorChildByParent.get(entry.mapId);
      if ((suspendTerrain && source.look === 'outdoor') || suppressLegacyTerraConaSettlementStamp) {
        targetOpacity = 0;
        targetWaterOpacity = 0;
      } else if (isSharedMacroOutdoor) {
        targetOpacity = computeMacroOverlayTargetOpacity({
          depth: entry.depth,
          detailWeight: entry.detailWeight,
          viewSpan: input.viewSpan,
          childWeight,
          hasActiveSettlementOrDeeper,
        });
        targetWaterOpacity = computeMacroWaterTargetOpacity({
          depth: entry.depth,
          detailWeight: entry.detailWeight,
          viewSpan: input.viewSpan,
          childWeight,
          hasActiveSettlementOrDeeper,
        });
      } else if (entry.depth === 1) {
        targetOpacity = 1;
        targetWaterOpacity = 1;
      } else if (source.look === 'outdoor' && hasIndoorChildByParent.get(entry.mapId)) {
        targetOpacity = Math.max(0.45, Math.min(1, entry.detailWeight * 0.72));
        targetWaterOpacity = targetOpacity;
      } else if (source.look === 'indoor') {
        // Snap only the focused / primary indoor room. Keep-coarse neighbors must keep
        // continuous detailWeight opacity — blanket opacity=1 made every room fully
        // pickable and stole VS-08 raycasts from the focused Schankraum table.
        const isPrimaryIndoor =
          entry.mapId === input.scenePlan.activeEditorMapId || entry.detailWeight >= 0.25;
        targetOpacity = isPrimaryIndoor
          ? entry.detailWeight > 0.001
            ? 1
            : 0
          : Math.max(0, Math.min(1, entry.detailWeight));
        targetWaterOpacity = targetOpacity;
      } else {
        targetOpacity = Math.max(0, Math.min(1, entry.detailWeight));
        targetWaterOpacity = targetOpacity;
      }

      const baseElevationY =
        hasSharedTerrain && source.look === 'indoor'
          ? ctx.worldTerrain.sampleElevation(
            entry.worldTransform.centerX,
            entry.worldTransform.centerY,
          ) + 0.003
          : 0;

      const existing = ctx.groups.get(entry.mapId);
      // Indoor rooms must be pickable as soon as LOD activates them — opacity damp
      // left pivots hidden (op≤0.005) for hundreds of ms on software-GL CI and made
      // Multi-Map raycasts miss even when scene-plan ids already listed the table.
      // Snap outdoor off when deep-indoor (don't spend 180ms fading continent meshes).
      // Settlement outdoor on the focus path snaps in — no long damp that leaves a green HF hole.
      const snapSettlementFocus =
        source.mapScale === 'settlement' &&
        source.look === 'outdoor' &&
        (entry.detailWeight >= 0.85 || entry.mapId === input.scenePlan.activeEditorMapId);
      const dampThisNode =
        useSmoothDamp &&
        source.look !== 'indoor' &&
        !(suspendTerrain && source.look === 'outdoor') &&
        !snapSettlementFocus;
      if (existing && existing.buildSignature === sig) {
        // Zero rebuild: update world transform AND smoothly ramp continuous opacity!
        existing.exiting = false;
        existing.lodState = entry.lodState;
        existing.detailWeight = entry.detailWeight;
        existing.targetOpacity = targetOpacity;
        existing.targetWaterOpacity = targetWaterOpacity;
        existing.currentOpacity =
          dampThisNode
            ? existing.currentOpacity + (targetOpacity - existing.currentOpacity) * dampAlpha
            : targetOpacity;
        existing.currentWaterOpacity =
          dampThisNode
            ? existing.currentWaterOpacity +
            (targetWaterOpacity - existing.currentWaterOpacity) * dampAlpha
            : targetWaterOpacity;
        if (Math.abs(existing.currentOpacity - targetOpacity) < 0.004) {
          existing.currentOpacity = targetOpacity;
        }
        if (Math.abs(existing.currentWaterOpacity - targetWaterOpacity) < 0.004) {
          existing.currentWaterOpacity = targetWaterOpacity;
        }
        applyWorldTransformToGroup(
          existing.pivot,
          existing.content,
          entry,
          source.bounds,
          baseElevationY,
        );
        ctx.applyOpacityToNode(existing);
        continue;
      }

      const prevOpacity = existing?.currentOpacity;
      const prevWaterOpacity = existing?.currentWaterOpacity;
      if (existing) {
        ctx.disposeGroupNode(existing);
        ctx.groups.delete(entry.mapId);
      }

      // Settlement outdoor stamps must never be gated by a world-doc "Gebäude" layer toggle.
      const settlementDoc =
        source.mapScale === 'settlement' && source.look === 'outdoor'
          ? {
              ...source.doc,
              layers: {
                ...source.doc.layers,
                objects: true,
                city: true,
                terrain: true,
                roads: source.doc.layers.roads !== false,
              },
            }
          : source.doc;
      const filteredDoc = applyLocalCutoutFilter(settlementDoc, entry.cutoutRectsLocal);
      const bounds = source.bounds ?? DEFAULT_ATLAS_BOUNDS;
      const midX = (bounds.minX + bounds.maxX) / 2;
      const midY = (bounds.minY + bounds.maxY) / 2;
      const { centerX, centerY, scaleX, scaleY, rotationRad } = entry.worldTransform;
      const cosR = Math.cos(rotationRad);
      const sinR = Math.sin(rotationRad);
      const verticalScale = Math.sqrt(Math.max(1e-8, scaleX * scaleY));
      const depthLiftY = multiMapDepthLiftY(entry.depth);

      const sharedWorldTerrain: SharedWorldTerrainBinding | undefined =
        hasSharedTerrain && source.look === 'outdoor'
          ? {
            sampleElevationWorld: (wx, wz) => ctx.worldTerrain.sampleElevation(wx, wz),
            mapToWorld: (lx, lz) => {
              const dx = (lx - midX) * scaleX;
              const dz = (lz - midY) * scaleY;
              return [centerX + dx * cosR - dz * sinR, centerY + dx * sinR + dz * cosR] as const;
            },
            verticalScale,
            depthLiftY,
            waterLevel: ctx.worldTerrain.getSource()?.waterLevel ?? 0,
          }
          : undefined;

      const plan = buildAtlasThreeScenePlan(filteredDoc, {
        mapScale: source.mapScale,
        look: source.look,
        span: Math.max(24, input.viewSpan / Math.max(1e-4, entry.worldTransform.scaleX)),
        presetId: input.presetId,
        seed: entry.mapId,
        hideRoofs: effectiveHideRoofs,
        hideRoads: Boolean(input.hideRoads),
        warmWindows: true,
        sharedWorldTerrain,
        exclusionRects: entry.cutoutRectsLocal,
        activeFloorLevel: source.mapScale === 'interior' ? input.activeFloorLevel : null,
        isPlayerView: Boolean(input.isPlayerView),
      });

      const pivot = new THREE.Group();
      pivot.name = `atlas3:map-pivot:${entry.mapId}`;
      pivot.userData.mapId = entry.mapId;
      pivot.userData.depth = entry.depth;

      const content = new THREE.Group();
      content.name = `atlas3:map-content:${entry.mapId}`;
      pivot.add(content);

      const pickables: THREE.Object3D[] = [];
      const overlayMeshes: THREE.Object3D[] = [];
      const waterMeshes: THREE.Object3D[] = [];
      const geometries: THREE.BufferGeometry[] = [];
      const materials: ClonedGroupMaterial[] = [];

      const clonedMatCache = new Map<AtlasThreeSurfaceKey, THREE.Material>();
      const cloneSurfaceMat = (surfaceKey: AtlasThreeSurfaceKey): THREE.Material => {
        const cached = clonedMatCache.get(surfaceKey);
        if (cached) return cached;
        const base = ctx.getMaterial(surfaceKey, worldMaterialSeed);
        const cloned = base.clone();
        if (
          base instanceof THREE.MeshStandardMaterial &&
          cloned instanceof THREE.MeshStandardMaterial
        ) {
          ctx.cloneRegistry?.register(base, cloned);
        }
        clonedMatCache.set(surfaceKey, cloned);
        materials.push({ material: cloned, surfaceKey });
        return cloned;
      };

      const mountBuilderSet = (
        builderMap: ReadonlyMap<AtlasThreeSurfaceKey, AtlasThreeScenePlan['builders'] extends Map<AtlasThreeSurfaceKey, infer B> ? B : never>,
        minLodTier?: AtlasGeometryLodTier,
        includeInPickables = true,
      ): void => {
        for (const [surfaceKey, builder] of builderMap) {
          if (builder.triangleCount === 0) continue;
          const geo = builder.build();
          geometries.push(geo);
          const mat = cloneSurfaceMat(surfaceKey);
          const mesh = new THREE.Mesh(geo, mat);
          const flat = surfaceKey.startsWith('sheet') || surfaceKey.startsWith('floor');
          mesh.castShadow = !flat && minLodTier !== 'near';
          mesh.receiveShadow = true;
          mesh.userData.triIds = builder.triIds;
          mesh.userData.mapId = entry.mapId;
          if (minLodTier) mesh.userData.minLodTier = minLodTier;
          mesh.name = `atlas3:${entry.mapId}:${minLodTier ?? 'base'}:${surfaceKey}`;
          content.add(mesh);
          overlayMeshes.push(mesh);
          if (includeInPickables) pickables.push(mesh);
        }
      };

      mountBuilderSet(plan.builders);
      mountBuilderSet(plan.midDetailBuilders, 'mid', true);
      mountBuilderSet(plan.nearDetailBuilders, 'near', true);

      if (plan.water.triangleCount > 0) {
        const geo = plan.water.build();
        geometries.push(geo);
        const waterClone = ctx.waterMaterial.clone();
        materials.push({ material: waterClone, surfaceKey: 'water' });
        const mesh = new THREE.Mesh(geo, waterClone);
        mesh.userData.triIds = plan.water.triIds;
        mesh.userData.mapId = entry.mapId;
        mesh.name = `atlas3:${entry.mapId}:water`;
        mesh.renderOrder = 2;
        content.add(mesh);
        waterMeshes.push(mesh);
        pickables.push(mesh);
      }

      if (plan.doorInstances.matrices.length > 0) {
        const doorGeo = new THREE.BoxGeometry(1, 1, 1);
        geometries.push(doorGeo);
        const inst = new THREE.InstancedMesh(
          doorGeo,
          cloneSurfaceMat('wood-dark'),
          plan.doorInstances.matrices.length,
        );
        plan.doorInstances.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.userData.instanceIds = plan.doorInstances.ids;
        inst.userData.mapId = entry.mapId;
        inst.name = `atlas3:${entry.mapId}:doors`;
        content.add(inst);
        overlayMeshes.push(inst);
        pickables.push(inst);
      }

      // Suggestive scatter (settlement perimeter woods/bushes/flowers & interior rubble)
      // — skip coarse world-level scatter on depth 1–3 outdoor overview maps when shared terrain
      // is active so zooming in never lingers on giant coarse trees before reaching Dornhain!
      const emitScatterForGroup =
        !hasSharedTerrain || source.mapScale === 'settlement' || source.look === 'indoor';
      if (emitScatterForGroup) {
        for (const batch of plan.scatterBatches) {
          if (scatterKindHasTierGeometry(batch.kind)) {
            const tiers = (['far', 'mid', 'near'] as const).filter(
              (t) => atlasGeometryLodRank(t) >= atlasGeometryLodRank(batch.minLodTier),
            );
            tiers.forEach((tier, tierIdx) => {
              const { parts } = buildAtlasScatterGeometry(batch.kind, tier);
              parts.forEach((part, partIdx) => {
                geometries.push(part.geo);
                const inst = new THREE.InstancedMesh(
                  part.geo,
                  cloneSurfaceMat(part.surface),
                  batch.matrices.length,
                );
                batch.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
                inst.instanceMatrix.needsUpdate = true;
                inst.computeBoundingSphere();
                inst.castShadow =
                  batch.kind !== 'flower' &&
                  batch.kind !== 'rubble' &&
                  batch.kind !== 'scree' &&
                  batch.kind !== 'bone_pile';
                inst.receiveShadow = true;
                inst.userData.mapId = entry.mapId;
                inst.userData.minLodTier = batch.minLodTier;
                inst.userData.exactLodTier = tier;
                if (tierIdx === 0 && partIdx === 0) {
                  inst.userData.scatterCount = batch.matrices.length;
                }
                inst.name = `atlas3:${entry.mapId}:scatter:${batch.kind}:${tier}`;
                content.add(inst);
                overlayMeshes.push(inst);
              });
            });
          } else {
            const { parts } = buildAtlasScatterGeometry(batch.kind, batch.minLodTier);
            parts.forEach((part, partIdx) => {
              geometries.push(part.geo);
              const inst = new THREE.InstancedMesh(
                part.geo,
                cloneSurfaceMat(part.surface),
                batch.matrices.length,
              );
              batch.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
              inst.instanceMatrix.needsUpdate = true;
              inst.computeBoundingSphere();
              inst.castShadow =
                batch.kind !== 'flower' &&
                batch.kind !== 'rubble' &&
                batch.kind !== 'scree' &&
                batch.kind !== 'bone_pile';
              inst.receiveShadow = true;
              inst.userData.mapId = entry.mapId;
              inst.userData.minLodTier = batch.minLodTier;
              if (partIdx === 0) {
                inst.userData.scatterCount = batch.matrices.length;
              }
              inst.name = `atlas3:${entry.mapId}:scatter:${batch.kind}:${batch.minLodTier}`;
              content.add(inst);
              overlayMeshes.push(inst);
            });
          }
        }
      }

      if (ctx.aoMaterial && plan.aoDiscs.length > 0 && source.mapScale !== 'world') {
        const discGeo = new THREE.PlaneGeometry(2, 2);
        discGeo.rotateX(-Math.PI / 2);
        geometries.push(discGeo);
        const aoClone = ctx.aoMaterial.clone();
        materials.push({ material: aoClone, surfaceKey: 'ao' });
        const aoInst = new THREE.InstancedMesh(discGeo, aoClone, plan.aoDiscs.length);
        const mat4 = new THREE.Matrix4();
        const quat = new THREE.Quaternion();
        plan.aoDiscs.forEach((d, i) => {
          mat4.compose(new THREE.Vector3(d.x, d.y, d.z), quat, new THREE.Vector3(d.radius, 1, d.radius));
          aoInst.setMatrixAt(i, mat4);
        });
        aoInst.instanceMatrix.needsUpdate = true;
        aoInst.computeBoundingSphere();
        aoInst.renderOrder = 2;
        aoInst.name = `atlas3:${entry.mapId}:ao`;
        content.add(aoInst);
        overlayMeshes.push(aoInst);
      }

      // Per-map terrain only if no shared world terrain source exists (legacy fallback)
      let hasOwnTerrain = false;
      if (plan.terrain) {
        hasOwnTerrain = true;
        geometries.push(plan.terrain);
        const mat = cloneSurfaceMat('terrain');
        const mesh = new THREE.Mesh(plan.terrain, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.mapId = entry.mapId;
        mesh.name = `atlas3:${entry.mapId}:terrain`;
        content.add(mesh);
        overlayMeshes.push(mesh);
      }

      applyWorldTransformToGroup(pivot, content, entry, source.bounds, baseElevationY);
      const fogOverlayHandle =
        plan.fogOverlay?.fogOfWar.enabled && plan.fogOverlay.fogOfWar.defaultHidden
          ? createAtlasThreeFogOverlay({
              fogOfWar: plan.fogOverlay.fogOfWar,
              bounds: source.bounds ?? DEFAULT_ATLAS_BOUNDS,
              activeFloorLevel: plan.fogOverlay.activeFloorLevel,
              elevationY: plan.fogOverlay.floorY,
              isPlayerView: Boolean(input.isPlayerView),
            })
          : null;
      if (fogOverlayHandle) {
        content.add(fogOverlayHandle.mesh);
      }
      ctx.rootGroup.add(pivot);

      // Outdoor: damped fade-in (may carry prevOpacity). Indoor: always snap to target —
      // never inherit a near-zero prevOpacity from a prior low-detailWeight frame.
      const dampNewNode = useSmoothDamp && source.look !== 'indoor';
      const initialOpacity =
        !dampNewNode || entry.depth === 1
          ? targetOpacity
          : prevOpacity !== undefined
            ? prevOpacity
            : targetOpacity * dampAlpha;
      const initialWaterOpacity =
        !dampNewNode || entry.depth === 1
          ? targetWaterOpacity
          : prevWaterOpacity !== undefined
            ? prevWaterOpacity
            : targetWaterOpacity * dampAlpha;

      const node: AtlasThreeMapGroupNode = {
        mapId: entry.mapId,
        depth: entry.depth,
        pivot,
        content,
        pickables,
        overlayMeshes,
        waterMeshes,
        scenePlan: plan,
        fogOverlayHandle,
        buildSignature: sig,
        geometries,
        materials,
        cutoutSignature: cSig,
        hasOwnTerrain,
        lodState: entry.lodState,
        detailWeight: entry.detailWeight,
        targetOpacity,
        currentOpacity: initialOpacity,
        targetWaterOpacity,
        currentWaterOpacity: initialWaterOpacity,
        exiting: false,
      };
      ctx.applyOpacityToNode(node);
      ctx.groups.set(entry.mapId, node);
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-terrain-source.ts:24

```ts
export type MultiMapTerrainSourceContext = {
  lastTerrainSourceKey: string;
  lastSiblingSignature: string;
  lastRootId: string | null;
  readonly terraConaHeightfieldOverride: AtlasWorldHeightfieldSource | null;
  readonly worldTerrain: AtlasThreeWorldTerrain;
  readonly lastHeightfieldsByMapId: Map<string, AtlasHeightfield>;
  readonly lastOverlayMetaByMapId: Map<
    string,
    { readonly placementKey: string; readonly worldBounds: AtlasWorldTerrainBounds }
  >;
};
```

### src/infrastructure/world/atlas-three/atlas-three-multimap-terrain-source.ts:37

```ts
export function syncSharedWorldTerrainSource(
  ctx: MultiMapTerrainSourceContext,
    scenePlan: AtlasWorldScenePlan,
    sources: ReadonlyMap<string, AtlasThreeWorldMapSource>,
  ): void {
    if (ctx.terraConaHeightfieldOverride) {
      const key = `tc:${ctx.terraConaHeightfieldOverride.revisionKey}`;
      if (ctx.lastTerrainSourceKey !== key) {
        ctx.lastTerrainSourceKey = key;
        ctx.lastRootId = scenePlan.rootMapId ?? 'terra-cona-root';
        ctx.lastSiblingSignature = '';
        ctx.lastHeightfieldsByMapId.clear();
        ctx.lastOverlayMetaByMapId.clear();
        ctx.worldTerrain.invalidateMaterial();
        ctx.worldTerrain.setSource(ctx.terraConaHeightfieldOverride);
      }
      return;
    }
    const rootId = scenePlan.rootMapId;
    const rootSource = rootId ? sources.get(rootId) : undefined;
    const rawRootHf = rootSource?.doc.heightfield ?? null;
    const rootHf = rawRootHf && !rawRootHf.biomeOnly ? rawRootHf : null;
    if (!rootHf || !rootSource) {
      if (ctx.lastTerrainSourceKey !== '') {
        ctx.lastTerrainSourceKey = '';
        ctx.lastSiblingSignature = '';
        ctx.lastRootId = null;
        ctx.lastHeightfieldsByMapId.clear();
        ctx.lastOverlayMetaByMapId.clear();
        ctx.worldTerrain.invalidateMaterial();
        ctx.worldTerrain.setCatalog(null);
      }
      return;
    }

    const overlays: AtlasWorldHeightfieldOverlay[] = [];
    const overlayParts: string[] = [];
    const overlayPlacementById = new Map<string, string>();
    const rootHfKey = hfVersionKey(rootHf);
    const rootElevKey = hfElevationKey(rootHf);
    const rootBiomeKey = hfBiomeKey(rootHf);
    /** Sibling regions: outdoor HFs whose origin sits outside the root AABB (synthetic / extra continents). */
    const siblingRegions: AtlasTerrainRegion[] = [];
    const siblingParts: string[] = [];
    const rootBounds = {
      minX: rootHf.originX,
      minZ: rootHf.originZ,
      maxX: rootHf.originX + (rootHf.cols - 1) * rootHf.cellSize,
      maxZ: rootHf.originZ + (rootHf.rows - 1) * rootHf.cellSize,
    };

    for (const entry of scenePlan.entries) {
      if (entry.depth === 1) continue;
      const src = sources.get(entry.mapId);
      if (!src || src.look !== 'outdoor' || !src.doc.heightfield) continue;
      const hf = src.doc.heightfield;
      const hfKey = hfVersionKey(hf);
      const sameIdentityElevationAsRoot =
        hfElevationKey(hf) === rootElevKey &&
        Math.abs(entry.worldTransform.scaleX - 1) < 1e-3 &&
        Math.abs(entry.worldTransform.scaleY - 1) < 1e-3;
      // Skip identity-scaled copies whose elevation matches the root world map unless they carry unique biome paint (#1310).
      if (sameIdentityElevationAsRoot && (!hf.biomeMask || hfBiomeKey(hf) === rootBiomeKey)) {
        continue;
      }
      const effectiveHf = sameIdentityElevationAsRoot ? { ...hf, biomeOnly: true } : hf;
      const effectiveHfKey = sameIdentityElevationAsRoot ? hfVersionKey(effectiveHf) : hfKey;
      const isIdentityWorldScale =
        Math.abs(entry.worldTransform.scaleX - 1) < 1e-2 &&
        Math.abs(entry.worldTransform.scaleY - 1) < 1e-2;
      const hfMinX = effectiveHf.originX;
      const hfMinZ = effectiveHf.originZ;
      const hfMaxX = effectiveHf.originX + (effectiveHf.cols - 1) * effectiveHf.cellSize;
      const hfMaxZ = effectiveHf.originZ + (effectiveHf.rows - 1) * effectiveHf.cellSize;
      const hfDisjointFromRoot =
        hfMinX > rootBounds.maxX + 1 ||
        hfMinZ > rootBounds.maxZ + 1 ||
        hfMaxX < rootBounds.minX - 1 ||
        hfMaxZ < rootBounds.minZ - 1;
      const hfExtendsBeyondRoot =
        hfMinX < rootBounds.minX - 1 ||
        hfMinZ < rootBounds.minZ - 1 ||
        hfMaxX > rootBounds.maxX + 1 ||
        hfMaxZ > rootBounds.maxZ + 1;
      const isSiblingRegion =
        !effectiveHf.biomeOnly &&
        (hfDisjointFromRoot || (isIdentityWorldScale && hfExtendsBeyondRoot));
      if (isSiblingRegion) {
        const regionId = `region.${entry.mapId}`;
        siblingRegions.push({
          regionId,
          revisionKey: effectiveHfKey,
          heightfield: effectiveHf,
        });
        siblingParts.push(`${regionId}:${effectiveHfKey}`);
        continue;
      }
      const verticalScale = Math.sqrt(
        Math.max(1e-8, entry.worldTransform.scaleX * entry.worldTransform.scaleY),
      );
      const elevationScale = Math.max(0.012, Math.min(0.06, verticalScale * 4));
      const srcBounds = src.bounds ?? DEFAULT_ATLAS_BOUNDS;
      const wt = entry.worldTransform;
      overlays.push({
        id: entry.mapId,
        worldBounds: {
          minX: entry.worldAabb.minX,
          minZ: entry.worldAabb.minY,
          maxX: entry.worldAabb.maxX,
          maxZ: entry.worldAabb.maxY,
        },
        heightfield: effectiveHf,
        elevationScale,
        featherRatio: 0.24,
        worldTransform: {
          centerX: wt.centerX,
          centerZ: wt.centerY,
          scaleX: wt.scaleX,
          scaleZ: wt.scaleY,
          rotationRad: wt.rotationRad,
          localBounds: {
            minX: srcBounds.minX,
            minZ: srcBounds.minY,
            maxX: srcBounds.maxX,
            maxZ: srcBounds.maxY,
          },
        },
      });
      const placementKey = `${Math.round(wt.centerX * 100)},${Math.round(wt.centerY * 100)},${Math.round(wt.scaleX * 10000)},${Math.round(wt.scaleY * 10000)},${Math.round(wt.rotationRad * 10000)},${Math.round(srcBounds.minX * 100)},${Math.round(srcBounds.minY * 100)},${Math.round(srcBounds.maxX * 100)},${Math.round(srcBounds.maxY * 100)},${Math.round(elevationScale * 10000)}`;
      overlayPlacementById.set(entry.mapId, placementKey);
      overlayParts.push(`${entry.mapId}:${effectiveHfKey}@${placementKey}`);
    }

    const regions: AtlasTerrainRegion[] = [
      {
        regionId: rootId ?? 'world',
        revisionKey: hfVersionKey(rootHf),
        heightfield: rootHf,
        overlays,
      },
      ...siblingRegions,
    ];
    const siblingSignature = siblingParts.sort().join(',');
    const key = `cat:${regions.map((r) => `${r.regionId}:${r.revisionKey}`).join('|')}|ov:${overlayParts.sort().join(',')}|sib:${siblingSignature}`;
    if (key === ctx.lastTerrainSourceKey) return;
    ctx.lastTerrainSourceKey = key;

    // Compute minimal dirty world bounds across changed heightfields so only affected chunks remesh (#1311).
    const rootChanged = ctx.lastRootId !== (rootId ?? null);
    let dirtyWorldBounds: AtlasWorldTerrainBounds | null = null;
    let hasUnknownDirtyScope =
      ctx.lastHeightfieldsByMapId.size === 0 ||
      rootChanged ||
      ctx.lastSiblingSignature !== siblingSignature;
    let dataMutated = false;
    ctx.lastRootId = rootId ?? null;
    if (rootChanged) {
      ctx.worldTerrain.invalidateMaterial();
    }
    ctx.lastSiblingSignature = siblingSignature;
    const activeIds = new Set<string>(overlays.map((o) => o.id));
    if (rootId) activeIds.add(rootId);
    const accumulateDirty = (b: AtlasWorldTerrainBounds | null): void => {
      if (!b) return;
      dirtyWorldBounds = dirtyWorldBounds
        ? {
            minX: Math.min(dirtyWorldBounds.minX, b.minX),
            minZ: Math.min(dirtyWorldBounds.minZ, b.minZ),
            maxX: Math.max(dirtyWorldBounds.maxX, b.maxX),
            maxZ: Math.max(dirtyWorldBounds.maxZ, b.maxZ),
          }
        : b;
    };
    for (const prevId of [...ctx.lastHeightfieldsByMapId.keys()]) {
      if (!activeIds.has(prevId)) {
        ctx.lastHeightfieldsByMapId.delete(prevId);
        const prevMeta = ctx.lastOverlayMetaByMapId.get(prevId);
        if (prevMeta) {
          accumulateDirty(prevMeta.worldBounds);
          ctx.lastOverlayMetaByMapId.delete(prevId);
        } else {
          hasUnknownDirtyScope = true;
        }
      }
    }
    if (rootId) {
      const prevRoot = ctx.lastHeightfieldsByMapId.get(rootId);
      if (!prevRoot) {
        hasUnknownDirtyScope = true;
      } else if (hfVersionKey(prevRoot) !== rootHfKey) {
        dataMutated = true;
        accumulateDirty(computeHeightfieldDirtyWorldBounds(prevRoot, rootHf));
      }
      ctx.lastHeightfieldsByMapId.set(rootId, rootHf);
    }
    for (const ov of overlays) {
      const prevOv = ctx.lastHeightfieldsByMapId.get(ov.id);
      const prevMeta = ctx.lastOverlayMetaByMapId.get(ov.id);
      const nextPlacementKey = overlayPlacementById.get(ov.id) ?? '';
      if (!prevOv) {
        accumulateDirty(ov.worldBounds);
      } else {
        if (hfVersionKey(prevOv) !== hfVersionKey(ov.heightfield)) {
          dataMutated = true;
          accumulateDirty(
            computeHeightfieldDirtyWorldBounds(prevOv, ov.heightfield, ov.worldTransform),
          );
        }
        if (prevMeta && prevMeta.placementKey !== nextPlacementKey) {
          dataMutated = true;
          accumulateDirty(prevMeta.worldBounds);
          accumulateDirty(ov.worldBounds);
        }
      }
      ctx.lastHeightfieldsByMapId.set(ov.id, ov.heightfield);
      ctx.lastOverlayMetaByMapId.set(ov.id, {
        placementKey: nextPlacementKey,
        worldBounds: ov.worldBounds,
      });
    }

    ctx.worldTerrain.setCatalog(
      createAtlasTerrainRegionCatalog({
        regions,
        revisionKey: key,
        waterLevel: rootHf.waterLevel,
      }),
      hasUnknownDirtyScope ? null : dirtyWorldBounds,
      { preserveCache: !dataMutated && !hasUnknownDirtyScope },
    );
  }
```

### src/infrastructure/world/atlas-three/atlas-three-multimap.ts:54

```ts
export class AtlasThreeMultiMapGraph {
  readonly rootGroup = new THREE.Group();
  readonly worldTerrain: AtlasThreeWorldTerrain;
  private readonly groups = new Map<string, AtlasThreeMapGroupNode>();
  private activeEditorMapId: string | null = null;
  private lodTier: AtlasGeometryLodTier = 'mid';
  private clearRootCount = 0;
  private incrementalSyncCount = 0;
  private lastTerrainSourceKey = '';
  private terraConaHeightfieldOverride: AtlasWorldHeightfieldSource | null = null;
  private lastTerraConaUserHf: AtlasHeightfield | null = null;

  setTerraConaHeightfieldOverride(
    source: AtlasWorldHeightfieldSource | null,
    userHf?: AtlasHeightfield | null,
  ): void {
    const nextUserHf = userHf ?? null;
    if (this.terraConaHeightfieldOverride?.revisionKey === source?.revisionKey) return;
    const stayedInTerraCona = Boolean(this.terraConaHeightfieldOverride && source);
    const prevUserHf = this.lastTerraConaUserHf;
    this.terraConaHeightfieldOverride = source;
    this.lastTerraConaUserHf = source ? nextUserHf : null;
    if (!source) {
      this.lastTerrainSourceKey = '';
      this.lastSiblingSignature = '';
      this.lastRootId = null;
      this.lastHeightfieldsByMapId.clear();
      this.lastOverlayMetaByMapId.clear();
      this.worldTerrain.invalidateMaterial();
      this.worldTerrain.setSource(null);
      return;
    }
    if (stayedInTerraCona && prevUserHf !== nextUserHf) {
      const dirtyBounds =
        prevUserHf && nextUserHf
          ? computeHeightfieldDirtyWorldBounds(prevUserHf, nextUserHf)
          : null;
      this.lastTerrainSourceKey = `tc:${source.revisionKey}`;
      // Live 60 FPS sculpt/biome update: dirty-chunk remesh WITHOUT recompiling shader material!
      this.worldTerrain.setSource(source, dirtyBounds, { preserveCache: false });
      return;
    }
    this.lastTerrainSourceKey = '';
  }
  private lastSiblingSignature = '';
  private lastRootId: string | null = null;
  private authScopeKey = 'w=default|r=gm|s=none';
  private scopePurgeCount = 0;
  private excludedUnlocatedIds: readonly string[] = [];
  private readonly lastHeightfieldsByMapId = new Map<string, AtlasHeightfield>();
  private readonly lastOverlayMetaByMapId = new Map<
    string,
    { readonly placementKey: string; readonly worldBounds: AtlasWorldTerrainBounds }
  >();

  constructor(
    private readonly getMaterial: (
      key: AtlasThreeSurfaceKey,
      seedOverride?: string,
    ) => THREE.Material,
    private readonly waterMaterial: THREE.Material,
    private readonly aoMaterial?: THREE.Material,
    private readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry,
  ) {
    this.rootGroup.name = 'atlas3:multimap-root';
    this.worldTerrain = new AtlasThreeWorldTerrain(
      () => this.getMaterial('terrain', this.lastRootId ?? 'shared-world-terrain'),
      cloneRegistry,
    );
    this.rootGroup.add(this.worldTerrain.rootGroup);
  }

  /** Enforce AuthZ isolation across role/view/saga/owner switches: dispose ALL mounted groups & tiles immediately. */
  setAuthScope(nextAuthScopeKey: string, forcePurge = false): void {
    if (!forcePurge && nextAuthScopeKey === this.authScopeKey) return;
    for (const node of this.groups.values()) {
      this.disposeGroupNode(node);
    }
    this.groups.clear();
    this.activeEditorMapId = null;
    this.lastTerrainSourceKey = '';
    this.terraConaHeightfieldOverride = null;
    this.lastTerraConaUserHf = null;
    this.lastSiblingSignature = '';
    this.lastRootId = null;
    this.lastHeightfieldsByMapId.clear();
    this.lastOverlayMetaByMapId.clear();
    this.scopePurgeCount += 1;
    this.authScopeKey = nextAuthScopeKey;
    this.worldTerrain.setAuthScope(nextAuthScopeKey, forcePurge);
  }

  /**
   * Synchronize the shared chunked world terrain source from the root map's heightfield
   * plus any localized fine heightfield overlays (e.g. Dornhain hills) projected into World Space.
   */
  private ensureSharedWorldTerrainSource(
    scenePlan: AtlasWorldScenePlan,
    sources: ReadonlyMap<string, AtlasThreeWorldMapSource>,
  ): void {
    const state = {
      lastTerrainSourceKey: this.lastTerrainSourceKey,
      lastSiblingSignature: this.lastSiblingSignature,
      lastRootId: this.lastRootId,
      terraConaHeightfieldOverride: this.terraConaHeightfieldOverride,
      worldTerrain: this.worldTerrain,
      lastHeightfieldsByMapId: this.lastHeightfieldsByMapId,
      lastOverlayMetaByMapId: this.lastOverlayMetaByMapId,
    };
    syncSharedWorldTerrainSource(state, scenePlan, sources);
    this.lastTerrainSourceKey = state.lastTerrainSourceKey;
    this.lastSiblingSignature = state.lastSiblingSignature;
    this.lastRootId = state.lastRootId;
  }

  /**
   * Synchronize mounted scene groups with a domain `AtlasWorldScenePlan`.
   */
  sync(input: AtlasThreeMultiMapSyncInput): void {
    if (input.authScopeKey !== undefined) {
      this.setAuthScope(input.authScopeKey);
    }
    this.excludedUnlocatedIds = (input.scenePlan.excluded ?? [])
      .filter((e) => e.reason === 'unlocated')
      .map((e) => e.mapId);
    this.incrementalSyncCount += 1;
    this.activeEditorMapId = input.scenePlan.activeEditorMapId;
    if (input.lodTier && input.lodTier !== this.lodTier) {
      this.lodTier = input.lodTier;
      for (const existing of this.groups.values()) {
        this.applyOpacityToNode(existing);
      }
    }

    // 0) Sync the ONE shared chunked world terrain (Phase 1.3)
    this.ensureSharedWorldTerrainSource(input.scenePlan, input.sources);
    const hasSharedTerrain = Boolean(this.worldTerrain.getSource());

    syncMultiMapGroups(
      {
        rootGroup: this.rootGroup,
        worldTerrain: this.worldTerrain,
        groups: this.groups,
        getMaterial: this.getMaterial,
        waterMaterial: this.waterMaterial,
        aoMaterial: this.aoMaterial,
        cloneRegistry: this.cloneRegistry,
        authScopeKey: this.authScopeKey,
        lastRootId: this.lastRootId,
        lastTerrainSourceKey: this.lastTerrainSourceKey,
        terraConaHeightfieldOverride: this.terraConaHeightfieldOverride,
        lodTier: this.lodTier,
        applyOpacityToNode: (node) => this.applyOpacityToNode(node),
        disposeGroupNode: (node) => this.disposeGroupNode(node),
      },
      input,
      hasSharedTerrain,
    );
  }

  getGroupCount(): number {
    return this.groups.size;
  }

  /** Propagate lighting/style roughness & normalScale updates to cloned per-group materials. */
  applyStyleMode(styleMode: 'pbr' | 'illustrated' | 'cel'): void {
    for (const node of this.groups.values()) {
      for (const entry of node.materials) {
        if (entry.surfaceKey === 'water' || entry.surfaceKey === 'ao') continue;
        if (!(entry.material instanceof THREE.MeshStandardMaterial)) continue;
        const spec = ATLAS_THREE_SURFACES[entry.surfaceKey];
        if (!spec) continue;
        if (styleMode === 'cel') {
          entry.material.roughness = Math.min(1, spec.roughness + 0.08);
          entry.material.normalScale.set(spec.normalScale * 0.35, spec.normalScale * 0.35);
        } else if (styleMode === 'illustrated') {
          entry.material.roughness = Math.min(1, spec.roughness + 0.03);
          entry.material.normalScale.set(spec.normalScale * 0.72, spec.normalScale * 0.72);
        } else {
          entry.material.roughness = spec.roughness;
          entry.material.normalScale.set(spec.normalScale, spec.normalScale);
        }
      }
    }
  }

  /** Propagate animated water shader uniforms to cloned per-group river/water materials. */
  syncWaterUniforms(sourceWater: THREE.ShaderMaterial): void {
    for (const node of this.groups.values()) {
      for (const entry of node.materials) {
        if (entry.surfaceKey !== 'water' || !(entry.material instanceof THREE.ShaderMaterial)) continue;
        const dst = entry.material.uniforms;
        const src = sourceWater.uniforms;
        if (dst.uTime && src.uTime) dst.uTime.value = src.uTime.value;
        if (dst.uDeep && src.uDeep) dst.uDeep.value.copy(src.uDeep.value);
        if (dst.uShallow && src.uShallow) dst.uShallow.value.copy(src.uShallow.value);
        if (dst.uSky && src.uSky) dst.uSky.value.copy(src.uSky.value);
        if (dst.uSunDir && src.uSunDir) dst.uSunDir.value.copy(src.uSunDir.value);
        if (dst.uFogColor && src.uFogColor) dst.uFogColor.value.copy(src.uFogColor.value);
        if (dst.uFocus && src.uFocus) dst.uFocus.value.copy(src.uFocus.value);
        if (dst.uSpan && src.uSpan) dst.uSpan.value = src.uSpan.value;
        if (dst.uTopDown && src.uTopDown) dst.uTopDown.value = src.uTopDown.value;
        if (dst.uWorldHeightTex && src.uWorldHeightTex) dst.uWorldHeightTex.value = src.uWorldHeightTex.value;
        if (dst.uHasWorldHeight && src.uHasWorldHeight) dst.uHasWorldHeight.value = src.uHasWorldHeight.value;
        if (dst.uWorldMin && src.uWorldMin) dst.uWorldMin.value.copy(src.uWorldMin.value);
        if (dst.uWorldExtent && src.uWorldExtent) dst.uWorldExtent.value.copy(src.uWorldExtent.value);
        if (dst.uHeightMin && src.uHeightMin) dst.uHeightMin.value = src.uHeightMin.value;
        if (dst.uHeightMax && src.uHeightMax) dst.uHeightMax.value = src.uHeightMax.value;
        if (dst.uWaterLevel && src.uWaterLevel) dst.uWaterLevel.value = src.uWaterLevel.value;
      }
    }
  }

  private applyOpacityToNode(node: AtlasThreeMapGroupNode): void {
    const op = Math.max(0, Math.min(1, node.currentOpacity));
    const waterOp = Math.max(0, Math.min(1, node.currentWaterOpacity));
    const showOverlay = op > 0.005;
    const showWater = waterOp > 0.005;
    for (const m of node.materials) {
      applyMaterialOpacity(m, m.surfaceKey === 'water' ? waterOp : op);
    }
    for (const mesh of node.overlayMeshes) {
      const exactTier = mesh.userData.exactLodTier as AtlasGeometryLodTier | undefined;
      const minTier = mesh.userData.minLodTier as AtlasGeometryLodTier | undefined;
      const tierVisible = exactTier
        ? this.lodTier === exactTier
        : !minTier || atlasGeometryLodRank(this.lodTier) >= atlasGeometryLodRank(minTier);
      mesh.visible = showOverlay && tierVisible;
    }
    for (const mesh of node.waterMeshes) {
      mesh.visible = showWater;
    }
    node.pivot.visible = showOverlay || showWater;
  }

  setLodTier(lodTier: AtlasGeometryLodTier): void {
    if (this.lodTier === lodTier) return;
    this.lodTier = lodTier;
    for (const node of this.groups.values()) {
      this.applyOpacityToNode(node);
    }
  }

  getGroup(mapId: string): AtlasThreeMapGroupNode | undefined {
    return this.groups.get(mapId);
  }

  getAllPickables(): readonly THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const g of this.groups.values()) {
      // Keep-coarse / fade-in groups stay visible for context but must not steal raycasts.
      if (!g.pivot.visible || g.exiting || g.currentOpacity < 0.25) continue;
      for (const p of g.pickables) {
        if (p.visible) out.push(p);
      }
    }
    return out;
  }

  getActiveEditorElevationY(focusX?: number, focusZ?: number): number {
    const activeGroup = this.activeEditorMapId ? this.groups.get(this.activeEditorMapId) : undefined;
    if (activeGroup && activeGroup.pivot.position.y > 0.5) {
      return activeGroup.pivot.position.y;
    }
    const terrainSource = this.worldTerrain.getSource();
    if (terrainSource && focusX !== undefined && focusZ !== undefined) {
      return Math.max(terrainSource.waterLevel, this.worldTerrain.sampleElevation(focusX, focusZ));
    }
    return activeGroup ? activeGroup.pivot.position.y : 0;
  }

  getRenderedIds(): string[] {
    // Only ids from pickable groups. Hidden / exiting / keep-coarse groups must not
    // report geometry as "live" — bridge waits and VS-08 key off these ids, matching
    // getAllPickables (opacity < 0.25 excluded so fade-in neighbors cannot false-ready).
    const out = new Set<string>();
    for (const g of this.groups.values()) {
      if (!g.pivot.visible || g.exiting || g.currentOpacity < 0.25) continue;
      for (const id of g.scenePlan.ids) out.add(id);
    }
    return [...out].sort();
  }

  getScatterCount(): number {
    let total = 0;
    for (const g of this.groups.values()) {
      if (!g.pivot.visible || g.exiting) continue;
      for (const b of g.scenePlan.scatterBatches) {
        total += b.matrices.length;
      }
    }
    return total;
  }

  getStats(): AtlasThreeMultiMapStats {
    const terrain = this.worldTerrain.getStats();
    let liveGeometryCount = terrain.liveGeometryCount;
    let ownPerMapTerrainCount = 0;
    const groupOpacities: Record<string, AtlasThreeGroupOpacitySnapshot> = {};
    for (const g of this.groups.values()) {
      liveGeometryCount += g.geometries.length;
      if (g.hasOwnTerrain) ownPerMapTerrainCount += 1;
      groupOpacities[g.mapId] = {
        detailWeight: Math.round(g.detailWeight * 1000) / 1000,
        opacity: Math.round(g.currentOpacity * 1000) / 1000,
        waterOpacity: Math.round(g.currentWaterOpacity * 1000) / 1000,
        depth: g.depth,
        lodState: g.lodState,
        exiting: g.exiting,
      };
    }
    return {
      activeMapIds: [...this.groups.keys()],
      activeEditorMapId: this.activeEditorMapId,
      groupCount: this.groups.size,
      liveGeometryCount,
      clearRootCount: this.clearRootCount,
      incrementalSyncCount: this.incrementalSyncCount,
      ownPerMapTerrainCount,
      terrain,
      groupOpacities,
      authScopeKey: this.authScopeKey,
      scopePurgeCount: this.scopePurgeCount,
      excludedUnlocatedIds: this.excludedUnlocatedIds,
    };
  }

  /** True while any group is still smoothly fading opacity in or out (keeps 60fps during transitions). */
  hasPendingOpacityTransition(): boolean {
    for (const node of this.groups.values()) {
      if (
        node.exiting ||
        Math.abs(node.currentOpacity - node.targetOpacity) > OPACITY_EXIT_EPSILON ||
        Math.abs(node.currentWaterOpacity - node.targetWaterOpacity) > OPACITY_EXIT_EPSILON
      ) {
        return true;
      }
    }
    return false;
  }

  /** Teardown all groups + shared terrain chunks and release 100% of GPU geometries & cloned materials. */
  releaseSceneResources(): void {
    this.worldTerrain.releaseSceneResources();
    for (const node of this.groups.values()) {
      this.disposeGroupNode(node);
    }
    this.groups.clear();
    this.activeEditorMapId = null;
    this.lastTerrainSourceKey = '';
    this.terraConaHeightfieldOverride = null;
    this.lastTerraConaUserHf = null;
    this.lastSiblingSignature = '';
    this.lastRootId = null;
    this.lastHeightfieldsByMapId.clear();
    this.lastOverlayMetaByMapId.clear();
  }

  dispose(): void {
    this.worldTerrain.dispose();
    for (const node of this.groups.values()) {
      this.disposeGroupNode(node);
    }
    this.groups.clear();
    this.activeEditorMapId = null;
    this.lastTerrainSourceKey = '';
    this.terraConaHeightfieldOverride = null;
    this.lastTerraConaUserHf = null;
    this.lastSiblingSignature = '';
    this.lastRootId = null;
    this.lastHeightfieldsByMapId.clear();
    this.lastOverlayMetaByMapId.clear();
  }

  private disposeGroupNode(node: AtlasThreeMapGroupNode): void {
    node.fogOverlayHandle?.dispose();
    node.pivot.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      }
    });
    this.rootGroup.remove(node.pivot);
    for (const geo of node.geometries) {
      geo.dispose();
    }
    for (const entry of node.materials) {
      if (entry.material instanceof THREE.MeshStandardMaterial) {
        this.cloneRegistry?.unregister(entry.material);
      }
      entry.material.dispose();
    }
    node.geometries.length = 0;
    node.materials.length = 0;
    node.pickables.length = 0;
    node.overlayMeshes.length = 0;
    node.waterMeshes.length = 0;
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts:25

```ts
export const ATLAS_NAHZ_PARTICLE_MAX_SPAN = 260;
```

### src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts:29

```ts
export type AtlasThreeNahzoomParticleKind = 'none' | 'ember' | 'snow' | 'spray';
```

### src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts:31

```ts
export type AtlasThreeNahzoomFxSyncParams = {
  readonly enabled: boolean;
  readonly presetId: AtlasGraphicsPresetId;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly topDown: boolean;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly weather: 'clear' | 'rain' | 'storm';
  readonly viewSpan: number;
  readonly focusX: number;
  readonly focusZ: number;
  readonly elapsedSec: number;
  readonly reducedMotion?: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts:46

```ts
export function resolveStormCloudVisibility(params: {
  readonly enabled: boolean;
  readonly presetId: AtlasGraphicsPresetId;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly topDown: boolean;
  readonly weather: 'clear' | 'rain' | 'storm';
}): boolean {
  return (
    params.enabled &&
    params.presetId === 'high' &&
    !params.political &&
    !params.indoor &&
    !params.topDown &&
    (params.weather === 'rain' || params.weather === 'storm')
  );
}
```

### src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts:64

```ts
export function resolveNahzoomParticleBudget(params: {
  readonly enabled: boolean;
  readonly presetId: AtlasGraphicsPresetId;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly topDown: boolean;
  readonly viewSpan: number;
  readonly focusX: number;
  readonly focusZ: number;
}): { readonly count: number; readonly kind: AtlasThreeNahzoomParticleKind } {
  if (
    !params.enabled ||
    params.presetId !== 'high' ||
    params.political ||
    params.indoor ||
    params.topDown ||
    !Number.isFinite(params.viewSpan) ||
    params.viewSpan > ATLAS_NAHZ_PARTICLE_MAX_SPAN
  ) {
    return { count: 0, kind: 'none' };
  }
  const s = TERRA_CONA_WORLD_SCALE;
  const dTomarak = Math.hypot(params.focusX - terraConaMapX(670), params.focusZ - terraConaMapZ(362));
  const dFusai = Math.hypot(params.focusX - FUSAI_VOLCANO_CENTER_X, params.focusZ - FUSAI_VOLCANO_CENTER_Z);
  const fade = Math.max(0.25, Math.min(1, (ATLAS_NAHZ_PARTICLE_MAX_SPAN - params.viewSpan) / 140));
  if (dTomarak <= 155 * s || dFusai <= 70 * s) {
    return { count: Math.round(MAX_PARTICLES * fade), kind: 'ember' };
  }
  const focusY = sampleTerraConaReliefElevation(params.focusX, params.focusZ);
  if (focusY > 15 || params.focusZ < terraConaMapZ(440)) {
    return { count: Math.round(MAX_PARTICLES * 0.9 * fade), kind: 'snow' };
  }
  if (focusY >= -1.0 && focusY <= 4.2) {
    return { count: Math.round(MAX_PARTICLES * 0.65 * fade), kind: 'spray' };
  }
  return { count: 0, kind: 'none' };
}
```

### src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts:183

```ts
export class AtlasThreeNahzoomFx {
  readonly group = new THREE.Group();
  readonly stormDome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  readonly particles: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly seeds = new Float32Array(MAX_PARTICLES * 4);
  private readonly offsets = new Float32Array(MAX_PARTICLES * 2);
  private activeKind: AtlasThreeNahzoomParticleKind = 'none';
  private lastAnchorX = Number.NaN;
  private lastAnchorZ = Number.NaN;
  private lastElapsed = 0;
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-nahzoom-fx';

    const domeGeo = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.49);
    const domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uStormIntensity: { value: 0.6 },
        uCloudColor: { value: new THREE.Color('#2d3744') },
        uCloudHighlight: { value: new THREE.Color('#7a8797') },
      },
      vertexShader: STORM_VERT,
      fragmentShader: STORM_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    });
    this.stormDome = new THREE.Mesh(domeGeo, domeMat);
    this.stormDome.name = 'atlas3:storm-cloud-dome';
    this.stormDome.frustumCulled = false;
    // Right after skyDome (-10) and strictly before infiniteOcean (1), terrain, and cities.
    this.stormDome.renderOrder = -9;
    this.stormDome.visible = false;

    const positions = new Float32Array(MAX_PARTICLES * 3);
    const colors = new Float32Array(MAX_PARTICLES * 3);
    const sizes = new Float32Array(MAX_PARTICLES);
    const alphas = new Float32Array(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const a = i * 2.3999632297;
      const r = Math.sqrt((i + 0.5) / MAX_PARTICLES);
      this.offsets[i * 2] = Math.cos(a) * r;
      this.offsets[i * 2 + 1] = Math.sin(a) * r;
      this.seeds[i * 4] = ((i * 73) % 997) / 997;
      this.seeds[i * 4 + 1] = ((i * 191) % 997) / 997;
      this.seeds[i * 4 + 2] = ((i * 313) % 997) / 997;
      this.seeds[i * 4 + 3] = ((i * 457) % 997) / 997;
    }

    const pGeo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.colAttr = new THREE.BufferAttribute(colors, 3);
    this.sizeAttr = new THREE.BufferAttribute(sizes, 1);
    this.alphaAttr = new THREE.BufferAttribute(alphas, 1);
    pGeo.setAttribute('position', this.posAttr);
    pGeo.setAttribute('aColor', this.colAttr);
    pGeo.setAttribute('aSize', this.sizeAttr);
    pGeo.setAttribute('aAlpha', this.alphaAttr);
    pGeo.setDrawRange(0, 0);

    const pMat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.particles = new THREE.Points(pGeo, pMat);
    this.particles.name = 'atlas3:nahzoom-local-particles';
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 8;
    this.particles.visible = false;

    this.group.add(this.stormDome, this.particles);
  }

  private updateStormDome(params: AtlasThreeNahzoomFxSyncParams, reduced: boolean): void {
    const show = resolveStormCloudVisibility(params);
    this.stormDome.visible = show;
    if (!show) return;
    const u = this.stormDome.material.uniforms;
    const isStorm = params.weather === 'storm';
    this.stormDome.position.set(params.focusX, 0, params.focusZ);
    this.stormDome.scale.setScalar(STORM_DOME_RADIUS);
    if (u.uTime) u.uTime.value = reduced ? 0 : params.elapsedSec;
    if (u.uStormIntensity) u.uStormIntensity.value = isStorm ? 1.0 : 0.45;
    if (u.uCloudColor?.value instanceof THREE.Color && u.uCloudHighlight?.value instanceof THREE.Color) {
      if (params.lightingMode === 'night') {
        u.uCloudColor.value.set('#0f1622');
        u.uCloudHighlight.value.set('#28364a');
      } else if (params.lightingMode === 'evening') {
        u.uCloudColor.value.set('#2d2934');
        u.uCloudHighlight.value.set('#806658');
      } else {
        u.uCloudColor.value.set(isStorm ? '#26303d' : '#4a5869');
        u.uCloudHighlight.value.set(isStorm ? '#657384' : '#9aa8b8');
      }
    }
  }

  private updateParticles(params: AtlasThreeNahzoomFxSyncParams, reduced: boolean): void {
    const budget = resolveNahzoomParticleBudget(params);
    const show = budget.count > 0 && budget.kind !== 'none';
    this.particles.visible = show;
    if (!show) {
      this.particles.geometry.setDrawRange(0, 0);
      this.activeKind = 'none';
      return;
    }

    const pos = this.posAttr.array as Float32Array;
    const col = this.colAttr.array as Float32Array;
    const size = this.sizeAttr.array as Float32Array;
    const alpha = this.alphaAttr.array as Float32Array;
    const spread = Math.max(40, Math.min(180, params.viewSpan * 0.72));
    const t = reduced ? 0 : params.elapsedSec;
    const kindChanged = budget.kind !== this.activeKind;
    const anchorMoved =
      !Number.isFinite(this.lastAnchorX) ||
      Math.hypot(params.focusX - this.lastAnchorX, params.focusZ - this.lastAnchorZ) > spread * 0.25;

    if (kindChanged || anchorMoved || Math.abs(t - this.lastElapsed) > 0.0001 || reduced) {
      const baseElev = Math.max(0.2, sampleTerraConaReliefElevation(params.focusX, params.focusZ));
      for (let i = 0; i < budget.count; i += 1) {
        const s0 = this.seeds[i * 4]!;
        const s1 = this.seeds[i * 4 + 1]!;
        const s2 = this.seeds[i * 4 + 2]!;
        const s3 = this.seeds[i * 4 + 3]!;
        const ox = this.offsets[i * 2]! * spread;
        const oz = this.offsets[i * 2 + 1]! * spread;
        let px = params.focusX + ox;
        let pz = params.focusZ + oz;
        let py = baseElev;
        if (budget.kind === 'ember') {
          const cycle = (t * (0.14 + s0 * 0.16) + s1) % 1;
          px += Math.sin(t * 0.9 + s2 * 12.0) * (2.5 + s3 * 3.0);
          pz += Math.cos(t * 0.7 + s0 * 9.0) * (2.5 + s3 * 3.0);
          py = baseElev + 1.5 + cycle * 26.0;
          col[i * 3] = 2.15;
          col[i * 3 + 1] = 0.62 + (1 - cycle) * 0.35;
          col[i * 3 + 2] = 0.16;
          size[i] = 2.0 + s2 * 2.4;
          alpha[i] = Math.sin(cycle * Math.PI) * 0.85;
        } else if (budget.kind === 'snow') {
          const cycle = (t * (0.10 + s0 * 0.08) + s1) % 1;
          px += Math.sin(t * 0.55 + s2 * 10.0) * 4.5;
          pz += Math.cos(t * 0.42 + s3 * 8.0) * 3.5;
          py = baseElev + 28.0 * (1 - cycle) + 0.5;
          col[i * 3] = 0.88;
          col[i * 3 + 1] = 0.93;
          col[i * 3 + 2] = 1.0;
          size[i] = 1.6 + s2 * 1.8;
          alpha[i] = Math.sin(cycle * Math.PI) * 0.55;
        } else {
          const cycle = (t * (0.16 + s0 * 0.12) + s1) % 1;
          px += Math.sin(t * 0.6 + s2 * 6.0) * 2.8;
          pz += Math.cos(t * 0.5 + s3 * 6.0) * 2.8;
          py = 0.35 + cycle * 4.2;
          col[i * 3] = 0.72;
          col[i * 3 + 1] = 0.86;
          col[i * 3 + 2] = 0.94;
          size[i] = 2.6 + s2 * 2.4;
          alpha[i] = Math.sin(cycle * Math.PI) * 0.34;
        }
        pos[i * 3] = px;
        pos[i * 3 + 1] = py;
        pos[i * 3 + 2] = pz;
      }
      this.posAttr.needsUpdate = true;
      if (kindChanged) {
        this.colAttr.needsUpdate = true;
        this.sizeAttr.needsUpdate = true;
      }
      this.alphaAttr.needsUpdate = true;
      this.activeKind = budget.kind;
      this.lastAnchorX = params.focusX;
      this.lastAnchorZ = params.focusZ;
      this.lastElapsed = t;
    }
    this.particles.geometry.setDrawRange(0, budget.count);
  }

  sync(params: AtlasThreeNahzoomFxSyncParams): void {
    if (this.disposed) return;
    const reduced = params.reducedMotion ?? detectPrefersReducedMotion();
    this.updateStormDome(params, reduced);
    this.updateParticles(params, reduced);
    this.group.visible = this.stormDome.visible || this.particles.visible;
  }

  handleContextLost(): void {
    this.lastAnchorX = Number.NaN;
    this.lastAnchorZ = Number.NaN;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.remove(this.stormDome, this.particles);
    this.stormDome.geometry.dispose();
    this.stormDome.material.dispose();
    this.particles.geometry.dispose();
    this.particles.material.dispose();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:43

```ts
export function syncNatureShaderUniforms(
  elapsedSec: number,
  sunDir: THREE.Vector3,
  sunColor: THREE.ColorRepresentation,
  windStrength: number,
): void {
  sharedNatureUniforms.uTime.value = elapsedSec;
  sharedNatureUniforms.uSunDir.value.copy(sunDir).normalize();
  sharedNatureUniforms.uSunColor.value.set(sunColor);
  sharedNatureUniforms.uWindStrength.value = windStrength;
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:59

```ts
export function disposeSharedNatureTextures(): void {
  for (const tex of foliageTexCache.values()) tex.dispose();
  foliageTexCache.clear();
  for (const g of cachedRockGeos.values()) g.dispose();
  cachedRockGeos.clear();
  if (cachedRockMat) {
    cachedRockMat.dispose();
    cachedRockMat = null;
    cachedRockMatCacheOwner = undefined;
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:71

```ts
export function loadFoliageTexture(kind: TerraConaTreeKind): THREE.Texture | null {
  if (!foliageTexLoader) return null;
  const url = FOLIAGE_TEX_URLS[kind];
  const cached = foliageTexCache.get(url);
  if (cached) return cached;
  const tex = foliageTexLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  foliageTexCache.set(url, tex);
  return tex;
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:135

```ts
export function buildBranchedTreeTrunk(kind: TerraConaTreeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pushLimb = (
    rBot: number,
    rTop: number,
    len: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    segs = 6,
  ): void => {
    const cyl = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
    cyl.translate(0, len * 0.5, 0);
    cyl.rotateZ(rz);
    cyl.rotateX(rx);
    cyl.rotateY(ry);
    cyl.translate(x, y, z);
    parts.push(normalizeForMerge(cyl));
    cyl.dispose();
  };

  if (kind === 'palm') {
    const segs = 5;
    let cx = 0;
    let cy = -0.05;
    const stepH = 0.42;
    for (let i = 0; i < segs; i += 1) {
      const lean = 0.08 + i * 0.05;
      pushLimb(0.115 - i * 0.012, 0.10 - i * 0.011, stepH + 0.05, cx, cy, 0, 0, 0, -lean, 6);
      cx += Math.sin(lean) * stepH;
      cy += Math.cos(lean) * stepH;
    }
  } else if (kind === 'pine' || kind === 'cypress') {
    pushLimb(0.17, 0.10, 0.28, 0, -0.06, 0, 0, 0, 0, 6);
    pushLimb(0.11, 0.032, kind === 'cypress' ? 2.45 : 2.65, 0, 0.12, 0, 0, 0, 0, 6);
  } else if (kind === 'volcanic') {
    pushLimb(0.18, 0.11, 0.30, 0, -0.06, 0, 0, 0, 0, 6);
    pushLimb(0.11, 0.075, 1.05, 0, 0.16, 0, 0.06, 0, -0.08, 6);
    const branches: readonly (readonly [number, number, number])[] = [
      [0.45, 0.65, 0.92],
      [2.25, 0.72, 0.88],
      [4.15, 0.58, 0.84],
      [5.35, 0.82, 0.74],
    ];
    for (const [ry, tilt, len] of branches) {
      pushLimb(0.055, 0.022, len, 0.05, 0.98, 0, 0, ry, tilt, 5);
    }
  } else {
    // Broadleaf / autumn / cherry: flared oak base + sturdy stem + 4 spreading boughs
    pushLimb(0.19, 0.12, 0.30, 0, -0.06, 0, 0, 0, 0, 7);
    pushLimb(0.12, 0.085, 1.08, 0, 0.18, 0, 0.03, 0, 0.02, 6);
    const boughs: readonly (readonly [number, number, number, number])[] = [
      [0.2, 0.62, 0.78, 0.96],
      [1.85, 0.54, 0.72, 1.02],
      [3.35, 0.68, 0.76, 0.92],
      [4.95, 0.58, 0.68, 1.05],
    ];
    for (const [ry, tilt, len, y0] of boughs) {
      pushLimb(0.062, 0.026, len, 0, y0, 0, 0, ry, tilt, 5);
    }
  }
  const merged = mergeGeometries(parts, false) ?? parts[0]!;
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeBoundingSphere();
  return merged;
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:208

```ts
export function buildFoliageCardCrown(kind: TerraConaTreeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pushCard = (
    w: number,
    h: number,
    droop: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    pivotBottom = false,
  ): void => {
    const c = addCurvedCard(w, h, droop, pivotBottom);
    c.rotateX(rx);
    c.rotateZ(rz);
    c.rotateY(ry);
    c.translate(x, y, z);
    parts.push(normalizeForMerge(c));
    c.dispose();
  };

  if (kind === 'pine') {
    const tiers: readonly (readonly [number, number, number, number])[] = [
      [1.75, 1.38, 0.68, 5],
      [1.48, 1.24, 1.15, 5],
      [1.22, 1.08, 1.60, 4],
      [0.92, 0.88, 2.02, 4],
      [0.64, 0.70, 2.38, 3],
    ];
    for (let ti = 0; ti < tiers.length; ti += 1) {
      const [w, h, y, n] = tiers[ti]!;
      for (let i = 0; i < n; i += 1) {
        const ang = (i / n) * Math.PI * 2 + ti * 0.62;
        pushCard(w, h, 0.16, 0, y, 0, -1.02 - (i % 2) * 0.1, ang, 0, true);
      }
    }
    // Apex spire cross-cards
    pushCard(0.62, 0.88, 0.04, 0, 2.48, 0, 0, 0, 0, true);
    pushCard(0.62, 0.88, 0.04, 0, 2.48, 0, 0, Math.PI * 0.5, 0, true);
  } else if (kind === 'cypress') {
    for (let i = 0; i < 4; i += 1) {
      const ang = (i / 4) * Math.PI;
      pushCard(1.02, 2.48, 0.06, 0, 0.56, 0, 0, ang, 0, true);
    }
    pushCard(0.86, 1.2, 0.04, 0, 1.65, 0, 0.14, 0.35, 0, true);
  } else if (kind === 'palm') {
    const tipX = 0.42;
    const tipY = 1.96;
    const fronds = 9;
    for (let i = 0; i < fronds; i += 1) {
      const ang = (i / fronds) * Math.PI * 2 + (i % 2) * 0.14;
      const tilt = i < 4 ? -0.92 : -1.28;
      pushCard(0.72, 1.68, 0.46, tipX, tipY, 0, tilt, ang, 0, true);
    }
  } else if (kind === 'cherry') {
    const puffs: readonly (readonly [number, number, number, number, number])[] = [
      [0.0, 1.72, 0.0, 1.48, 1.18],
      [0.48, 1.48, 0.28, 1.18, 0.96],
      [-0.46, 1.52, 0.26, 1.14, 0.94],
      [0.14, 1.44, -0.46, 1.12, 0.90],
      [-0.24, 1.84, -0.18, 1.02, 0.86],
    ];
    for (let i = 0; i < puffs.length; i += 1) {
      const [x, y, z, w, h] = puffs[i]!;
      const yaw = i * 1.12;
      pushCard(w, h, 0.14, x, y, z, -0.95, yaw, 0, false);
      pushCard(w * 0.92, h * 0.92, 0.12, x, y, z, -0.18, yaw + 0.9, 0.22, false);
      pushCard(w * 0.88, h * 0.88, 0.12, x, y, z, 0.18, yaw + 2.1, -0.22, false);
    }
  } else if (kind === 'volcanic') {
    for (let i = 0; i < 4; i += 1) {
      const ang = (i / 4) * Math.PI * 2 + 0.35;
      pushCard(1.18, 1.12, 0.18, Math.cos(ang) * 0.32, 1.18 + (i % 2) * 0.16, Math.sin(ang) * 0.32, -0.58, ang, 0.1, true);
    }
  } else {
    // Broadleaf / autumn oak: volumetric intersecting & tiered botanical leaf-cluster cards
    const clusters: readonly (readonly [number, number, number, number, number])[] = [
      [0.0, 1.78, 0.0, 1.56, 1.32],
      [0.42, 1.48, 0.24, 1.24, 1.08],
      [-0.42, 1.52, -0.18, 1.24, 1.08],
      [0.12, 1.46, -0.44, 1.18, 1.04],
      [-0.18, 1.56, 0.42, 1.16, 1.02],
      [0.08, 2.02, -0.06, 1.08, 0.94],
    ];
    for (let i = 0; i < clusters.length; i += 1) {
      const [x, y, z, w, h] = clusters[i]!;
      const yaw = i * 1.08;
      pushCard(w, h, 0.16, x, y, z, -0.96, yaw, 0, false);
      pushCard(w * 0.94, h * 0.94, 0.12, x, y, z, 0.14, yaw + 0.85, 0.2, false);
      pushCard(w * 0.90, h * 0.90, 0.12, x, y, z, -0.18, yaw + 2.05, -0.18, false);
    }
  }

  const merged = mergeGeometries(parts, false) ?? parts[0]!;
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeBoundingBox();
  const bb = merged.boundingBox;
  addCanopyAoColors(merged, bb ? bb.min.y : 0.4, bb ? bb.max.y : 2.6);
  merged.computeBoundingSphere();
  return merged;
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:314

```ts
export function createFoliageMaterial(
  kind: TerraConaTreeKind,
  tintHex: number,
): THREE.MeshStandardMaterial {
  const tex = loadFoliageTexture(kind);
  const mat = new THREE.MeshStandardMaterial({
    color: tintHex,
    map: tex ?? undefined,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: kind === 'volcanic' ? 0.94 : 0.78,
    metalness: 0.0,
    vertexColors: true,
    envMapIntensity: 0.72,
  });
  mat.customProgramCacheKey = () => `atlas-foliage-sss-wind-${kind}-v1`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedNatureUniforms.uTime;
    shader.uniforms.uWindStrength = sharedNatureUniforms.uWindStrength;
    shader.uniforms.uSunDir = sharedNatureUniforms.uSunDir;
    shader.uniforms.uSunColor = sharedNatureUniforms.uSunColor;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uWindStrength;
varying float vLeafHeight;
varying vec3 vLeafWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float wHeight = clamp((position.y - 0.55) / 2.2, 0.0, 1.0);
vLeafHeight = wHeight;
vec3 instOrigin = vec3(0.0);
#ifdef USE_INSTANCING
  instOrigin = vec3(instanceMatrix[3].xyz);
#endif
float phase = instOrigin.x * 0.23 + instOrigin.z * 0.19 + position.x * 1.4;
float sway = sin(uTime * 1.35 + phase) * 0.65 + cos(uTime * 2.15 + phase * 1.7) * 0.35;
transformed.x += sway * wHeight * wHeight * uWindStrength;
transformed.z += cos(uTime * 1.15 + phase * 0.8) * wHeight * wHeight * uWindStrength * 0.6;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 lwp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  lwp = instanceMatrix * lwp;
#endif
vLeafWorldPos = (modelMatrix * lwp).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying float vLeafHeight;
varying vec3 vLeafWorldPos;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  // Backlit subsurface translucency (#1429 #6) when looking through foliage toward sun
  vec3 viewToCam = normalize(cameraPosition - vLeafWorldPos);
  float backDot = clamp(dot(viewToCam, -normalize(uSunDir)), 0.0, 1.0);
  float sss = pow(backDot, 2.6) * (0.35 + 0.65 * vLeafHeight);
  totalEmissiveRadiance += diffuseColor.rgb * uSunColor * sss * 0.55;
}`,
      );
  };
  return mat;
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:391

```ts
export function createBarkMaterial(pbrMapCache: AtlasThreePbrMapCache): THREE.MeshStandardMaterial {
  const bark = pbrMapCache.loadSet('bark');
  return new THREE.MeshStandardMaterial({
    color: bark ? 0xefe3d4 : 0x5c4632,
    map: bark?.diff ?? undefined,
    normalMap: bark?.nor ?? undefined,
    roughnessMap: bark?.rough ?? undefined,
    normalScale: bark ? new THREE.Vector2(0.85, 0.85) : undefined,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:440

```ts
export function buildSculptedRockGeometry(
  variant: 'boulder' | 'cliff' | 'slab',
): THREE.BufferGeometry {
  const seed = variant === 'boulder' ? 1.7 : variant === 'cliff' ? 4.3 : 7.9;
  const geo =
    variant === 'cliff'
      ? new THREE.CylinderGeometry(0.55, 1.18, 2.1, 9, 4)
      : variant === 'slab'
        ? new THREE.CylinderGeometry(0.95, 1.24, 0.72, 10, 2)
        : new THREE.SphereGeometry(0.95, 10, 7);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const n = rockNoise3(x, y, z, seed);
    const rScale = 0.84 + n * 0.28;
    x *= rScale * (variant === 'slab' ? 1.28 : 1.0);
    z *= rScale * (variant === 'cliff' ? 0.82 : 1.0);
    y *= 0.82 + rockNoise3(y, z, x, seed + 3.1) * 0.22;
    if (y < -0.35 && variant === 'boulder') y = -0.35 + (y + 0.35) * 0.35;
    pos.setXYZ(i, x, y, z);
  }
  if (variant === 'cliff') geo.translate(0, 0.78, 0);
  else if (variant === 'slab') geo.translate(0, 0.16, 0);
  else geo.translate(0, 0.28, 0);
  applyBoxUvs(geo, 0.58);
  geo.computeBoundingSphere();
  return geo;
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:471

```ts
export function createRockMaterial(pbrMapCache?: AtlasThreePbrMapCache): THREE.MeshStandardMaterial {
  const rock = pbrMapCache?.loadSet('rock');
  return new THREE.MeshStandardMaterial({
    color: rock ? 0xf2eee6 : 0x9b9890,
    map: rock?.diff ?? undefined,
    normalMap: rock?.nor ?? undefined,
    roughnessMap: rock?.rough ?? undefined,
    normalScale: rock ? new THREE.Vector2(0.95, 0.95) : undefined,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.95,
  });
}
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:485

```ts
export type RegionalRockScatterInput = {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly span: number;
  readonly maxRocks: number;
  readonly sampleY: (x: number, z: number) => number;
  readonly cityExclusions: readonly { readonly x: number; readonly z: number; readonly rSq: number }[];
  readonly siteExclusions: readonly { readonly x: number; readonly z: number; readonly rSq: number }[];
  readonly isBlocked?: (x: number, z: number) => boolean;
  readonly shadowGeo: THREE.BufferGeometry;
  readonly shadowMat: THREE.MeshBasicMaterial;
  readonly pbrMapCache?: AtlasThreePbrMapCache;
};
```

### src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts:500

```ts
export function buildRegionalRocksGroup(
  input: RegionalRockScatterInput,
): { readonly group: THREE.Group; readonly count: number; readonly dispose: () => void } | null {
  const cellSize = 18;
  const reach = Math.min(280, Math.max(95, input.span * 2.2));
  const minCx = Math.floor((input.cameraX - reach) / cellSize);
  const maxCx = Math.ceil((input.cameraX + reach) / cellSize);
  const minCz = Math.floor((input.cameraZ - reach) / cellSize);
  const maxCz = Math.ceil((input.cameraZ + reach) / cellSize);

  const hash2 = (ix: number, iz: number, salt: number): number => {
    let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  type PlacedRock = {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
    volcanic: boolean;
  };
  const buckets: Record<'boulder' | 'cliff' | 'slab', PlacedRock[]> = {
    boulder: [],
    cliff: [],
    slab: [],
  };

  const tomX = terraConaMapX(670);
  const tomZ = terraConaMapZ(362);
  const tomR = 128 * TERRA_CONA_WORLD_SCALE;
  const isVolcRock = (rx: number, rz: number): boolean =>
    Math.hypot(rx - tomX, rz - tomZ) < tomR ||
    Math.hypot(rx - FUSAI_VOLCANO_CENTER_X, rz - FUSAI_VOLCANO_CENTER_Z) < FUSAI_VOLCANO_OUTER_RADIUS;
  const slopeEps = 2.4;
  let total = 0;

  for (let gz = minCz; gz <= maxCz && total < input.maxRocks; gz += 1) {
    for (let gx = minCx; gx <= maxCx && total < input.maxRocks; gx += 1) {
      const rx = (gx + hash2(gx, gz, 1)) * cellSize;
      const rz = (gz + hash2(gx, gz, 2)) * cellSize;
      if ((rx - input.cameraX) ** 2 + (rz - input.cameraZ) ** 2 > reach * reach) continue;
      if (!isTerraConaLand(rx, rz, 0.25)) continue;
      const wy = input.sampleY(rx, rz);
      if (wy < 0.08) continue;

      const dx = (input.sampleY(rx + slopeEps, rz) - input.sampleY(rx - slopeEps, rz)) / (2 * slopeEps);
      const dz = (input.sampleY(rx, rz + slopeEps) - input.sampleY(rx, rz - slopeEps)) / (2 * slopeEps);
      const slope = Math.hypot(dx, dz);
      const isCoastal = wy >= 0.08 && wy <= 2.35 && hash2(gx, gz, 3) > 0.78;
      const isAlpine = (wy >= 13.5 || slope >= 0.30) && hash2(gx, gz, 4) > 0.56;
      if (!isCoastal && !isAlpine) continue;

      let blocked = false;
      for (const ex of input.cityExclusions) {
        if ((rx - ex.x) ** 2 + (rz - ex.z) ** 2 < ex.rSq) { blocked = true; break; }
      }
      if (blocked) continue;
      for (const ex of input.siteExclusions) {
        if ((rx - ex.x) ** 2 + (rz - ex.z) ** 2 < ex.rSq) { blocked = true; break; }
      }
      if (blocked) continue;
      if (input.isBlocked?.(rx, rz)) continue;

      const variant: 'boulder' | 'cliff' | 'slab' =
        slope >= 0.36 ? 'cliff' : isCoastal ? 'slab' : 'boulder';
      const sBase = (variant === 'cliff' ? 1.55 : variant === 'slab' ? 1.25 : 0.85) + hash2(gx, gz, 5) * 1.45;
      buckets[variant].push({
        x: rx,
        y: wy - 0.14 * sBase,
        z: rz,
        sx: sBase * (0.85 + hash2(gx, gz, 6) * 0.45),
        sy: sBase * (0.75 + hash2(gx, gz, 7) * 0.55),
        sz: sBase * (0.85 + hash2(gx, gz, 8) * 0.45),
        ry: hash2(gx, gz, 9) * Math.PI * 2,
        volcanic: isVolcRock(rx, rz),
      });
      total += 1;
    }
  }

  if (total === 0) return null;

  const group = new THREE.Group();
  group.name = 'atlas3:terra-cona-regional-rocks';
  if (!cachedRockMat || cachedRockMatCacheOwner !== input.pbrMapCache) {
    if (cachedRockMat) cachedRockMat.dispose();
    cachedRockMat = createRockMaterial(input.pbrMapCache);
    cachedRockMatCacheOwner = input.pbrMapCache;
  }
  const rockMat = cachedRockMat;
  const dummy = new THREE.Object3D();
  const sDummy = new THREE.Object3D();
  const col = new THREE.Color();
  const upVec = new THREE.Vector3(0, 1, 0);
  const slopeNormal = new THREE.Vector3();
  const shadowSlopeEps = 1.2;

  for (const variant of ['boulder', 'cliff', 'slab'] as const) {
    const items = buckets[variant];
    if (items.length === 0) continue;
    let geo = cachedRockGeos.get(variant);
    if (!geo) {
      geo = buildSculptedRockGeometry(variant);
      cachedRockGeos.set(variant, geo);
    }
    const mesh = new THREE.InstancedMesh(geo, rockMat, items.length);
    mesh.name = `atlas3:terra-cona-rock-${variant}`;
    mesh.castShadow = variant !== 'slab';
    mesh.receiveShadow = true;
    const shadows = new THREE.InstancedMesh(input.shadowGeo, input.shadowMat, items.length);
    shadows.renderOrder = 2;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i]!;
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.ry, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setHex(it.volcanic ? 0x827870 : variant === 'cliff' ? 0xbec2c4 : 0xd6cfc2);
      mesh.setColorAt(i, col);

      const groundY = input.sampleY(it.x, it.z);
      const gx = (input.sampleY(it.x + shadowSlopeEps, it.z) - input.sampleY(it.x - shadowSlopeEps, it.z)) / (2 * shadowSlopeEps);
      const gz = (input.sampleY(it.x, it.z + shadowSlopeEps) - input.sampleY(it.x, it.z - shadowSlopeEps)) / (2 * shadowSlopeEps);
      slopeNormal.set(-gx, 1, -gz).normalize();
      sDummy.position.set(it.x, Math.max(0.10, groundY + 0.08), it.z);
      sDummy.quaternion.setFromUnitVectors(upVec, slopeNormal);
      sDummy.scale.set(it.sx * 2.1, 1, it.sz * 2.1);
      sDummy.updateMatrix();
      shadows.setMatrixAt(i, sDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    shadows.computeBoundingSphere();
    group.add(shadows, mesh);
  }

  return {
    group,
    count: total,
    dispose: () => {
      // Geometries and material are shared and disposed via `disposeSharedNatureTextures()`.
    },
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-night-lights.ts:99

```ts
export class AtlasThreeNightLightsLayer {
  readonly group = new THREE.Group();
  private readonly nodes = buildGlowNodes();
  private readonly cityMesh: THREE.InstancedMesh;
  private readonly emberMesh: THREE.InstancedMesh;
  private readonly geo: THREE.PlaneGeometry;
  private readonly cityMat: THREE.MeshBasicMaterial;
  private readonly emberMat: THREE.MeshBasicMaterial;
  private readonly tex: THREE.CanvasTexture | null;
  private readonly dummy = new THREE.Object3D();
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-night-lights';
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.geo.rotateX(-Math.PI / 2);
    this.tex = createGlowTexture();
    this.cityMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.2, 1.35, 0.55),
      map: this.tex ?? undefined,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.emberMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.5, 0.58, 0.16),
      map: this.tex ?? undefined,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const cityNodes = this.nodes.filter((n) => !n.isEmber);
    const emberNodes = this.nodes.filter((n) => n.isEmber);
    this.cityMesh = new THREE.InstancedMesh(this.geo, this.cityMat, Math.max(1, cityNodes.length));
    this.emberMesh = new THREE.InstancedMesh(this.geo, this.emberMat, Math.max(1, emberNodes.length));
    this.cityMesh.frustumCulled = false;
    this.emberMesh.frustumCulled = false;
    this.cityMesh.renderOrder = 7;
    this.emberMesh.renderOrder = 7;
    cityNodes.forEach((n, i) => {
      this.dummy.position.set(n.x, n.y, n.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(n.scale);
      this.dummy.updateMatrix();
      this.cityMesh.setMatrixAt(i, this.dummy.matrix);
    });
    emberNodes.forEach((n, i) => {
      this.dummy.position.set(n.x, n.y, n.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(n.scale);
      this.dummy.updateMatrix();
      this.emberMesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.cityMesh.instanceMatrix.needsUpdate = true;
    this.emberMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.cityMesh, this.emberMesh);
  }

  sync(params: {
    readonly enabled: boolean;
    readonly political: boolean;
    readonly presetId: AtlasGraphicsPresetId;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly elapsedSec: number;
  }): void {
    if (this.disposed) return;
    const visible = params.enabled && !params.political && params.presetId !== 'lite';
    this.group.visible = visible;
    if (!visible) return;
    const pulse = 0.88 + 0.12 * Math.sin(params.elapsedSec * 2.1);
    if (params.lightingMode === 'night') {
      this.cityMat.opacity = 0.92 * pulse;
      this.emberMat.opacity = 0.95 * pulse;
    } else if (params.lightingMode === 'evening') {
      this.cityMat.opacity = 0.56 * pulse;
      this.emberMat.opacity = 0.68 * pulse;
    } else {
      this.cityMat.opacity = 0.0;
      this.emberMat.opacity = 0.28 * pulse;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cityMesh.dispose();
    this.emberMesh.dispose();
    this.geo.dispose();
    this.cityMat.dispose();
    this.emberMat.dispose();
    this.tex?.dispose();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-octahedral-forest.ts:161

```ts
export type AtlasOctahedralForestStats = {
  readonly ready: boolean;
  readonly drawCalls: number;
  readonly totalInstances: number;
  readonly visible: boolean;
  readonly disposed: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-octahedral-forest.ts:169

```ts
export class AtlasThreeOctahedralForest {
  readonly group = new THREE.Group();
  private readonly builder = new SolavisOctahedralImpostorBuilder();
  private readonly boundImgTargets = new WeakSet<EventTarget>();
  private readonly dummy = new THREE.Object3D();
  private layers: BakedLayer[] = [];
  private lastTier: SolavisQualityTier | null = null;
  private lastRevKey: string | null = null;
  private totalInstances = 0;
  private bakeFailed = false;
  private contextLost = false;
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-octahedral-forest';
    this.group.visible = false;
  }

  isReady(): boolean {
    return !this.disposed && !this.bakeFailed && this.layers.length === ARCHETYPES.length;
  }

  setPostFxActive(active: boolean): void {
    const val = active ? 1 : 0;
    for (const layer of this.layers) {
      layer.uniforms.uPostFxActive.value = val;
    }
  }

  hasActiveWindAnimation(): boolean {
    return !this.disposed && !this.contextLost && this.group.visible && this.totalInstances > 0 && !detectPrefersReducedMotion();
  }

  private areFoliageTexturesReady(onReady?: () => void): boolean {
    let pending = false;
    for (const spec of ARCHETYPES) {
      const tex = loadFoliageTexture(spec.key);
      if (!tex) continue;
      const img = tex.image as
        | ({ complete?: boolean; naturalWidth?: number; width?: number } & Partial<EventTarget>)
        | null
        | undefined;
      if (!img) {
        pending = true;
        continue;
      }
      const isComplete = 'complete' in img ? Boolean(img.complete) : true;
      const width = img.naturalWidth ?? img.width ?? 0;
      if (isComplete && width === 0) {
        this.bakeFailed = true;
        return false;
      }
      if (!isComplete || width <= 0) {
        pending = true;
        const target = img as EventTarget;
        if (typeof target.addEventListener === 'function' && !this.boundImgTargets.has(target)) {
          this.boundImgTargets.add(target);
          target.addEventListener('load', () => {
            if (!this.disposed) onReady?.();
          }, { once: true });
          target.addEventListener('error', () => {
            this.bakeFailed = true;
            if (!this.disposed) onReady?.();
          }, { once: true });
        }
      }
    }
    return !pending && !this.bakeFailed;
  }

  private ensureBaked(renderer: THREE.WebGLRenderer, onReady?: () => void): boolean {
    if (this.disposed || this.contextLost || this.bakeFailed) return false;
    if (this.layers.length === ARCHETYPES.length) return true;
    // Skip expensive GPU atlas bake on headless SwiftShader software renderers.
    if (detectSoftwareWebGlRenderer(renderer)) {
      this.bakeFailed = true;
      return false;
    }
    if (!this.areFoliageTexturesReady(onReady)) return false;

    this.disposeLayers();
    try {
      for (const spec of ARCHETYPES) {
        const tpl = buildTreeTemplate(spec.key, spec.tintHex);
        let atlas: SolavisOctahedralImpostorAtlas;
        try {
          atlas = this.builder.bake(renderer, tpl.group, {
            gridSize: 8,
            atlasSize: 512,
            padding: 0.08,
          });
        } finally {
          tpl.dispose();
        }
        const instanced = createSolavisImpostorInstancedMesh(
          atlas,
          Math.max(2048, Math.ceil(SOLAVIS_WORLD_IMPOSTOR_CAPS.high * 0.65)),
          { alphaTest: 0.42, windStrength: 0.06, windSpeed: 1.35, blendFrames: true },
        );
        instanced.mesh.name = `atlas3:terra-cona-octahedral:${spec.key}`;
        instanced.mesh.count = 0;
        const uniforms = patchImpostorMaterialForAtlas(instanced.material);
        this.group.add(instanced.mesh);
        this.layers.push({ key: spec.key, atlas, instanced, uniforms });
      }
      this.lastTier = null;
      return true;
    } catch {
      this.disposeLayers();
      this.bakeFailed = true;
      return false;
    }
  }

  sync(params: {
    readonly renderer: THREE.WebGLRenderer;
    readonly enabled: boolean;
    readonly political: boolean;
    readonly indoor: boolean;
    readonly qualityTier: SolavisQualityTier;
    readonly samples: readonly SolavisImpostorTreeSample[];
    readonly terrainRevKey: string;
    readonly elapsedSec: number;
    readonly sunDirection: readonly [number, number, number];
    readonly sunColor: THREE.ColorRepresentation;
    readonly sunIntensity: number;
    readonly fogColor: THREE.ColorRepresentation;
    readonly fogDensity: number;
    readonly opacity: number;
    readonly postFxActive: boolean;
    readonly bubble: MountedForestBubbleState | null;
    readonly onReady?: () => void;
  }): boolean {
    if (this.disposed || !params.enabled || params.political || params.indoor) {
      this.group.visible = false;
      return false;
    }
    if (!this.ensureBaked(params.renderer, params.onReady)) {
      this.group.visible = false;
      return false;
    }

    const cap = SOLAVIS_WORLD_IMPOSTOR_CAPS[params.qualityTier];
    const shouldRebuild =
      this.lastTier !== params.qualityTier || this.lastRevKey !== params.terrainRevKey;
    if (shouldRebuild) {
      const buckets = new Map<ArchetypeKey, SolavisImpostorTreeSample[]>();
      for (const spec of ARCHETYPES) buckets.set(spec.key, []);
      const count = Math.min(params.samples.length, cap);
      const stride = params.samples.length > count;
      for (let i = 0; i < count; i += 1) {
        const s = params.samples[stride ? Math.floor((i * params.samples.length) / count) : i]!;
        const target = ARCHETYPES.find((a) => a.matchTint(s.tintHex)) ?? ARCHETYPES[0]!;
        buckets.get(target.key)!.push(s);
      }

      let total = 0;
      for (const layer of this.layers) {
        const list = buckets.get(layer.key) ?? [];
        const mesh = layer.instanced.mesh;
        const limit = Math.min(list.length, mesh.instanceMatrix.count);
        for (let i = 0; i < limit; i += 1) {
          const s = list[i]!;
          this.dummy.position.set(s.x, s.y - 0.14, s.z);
          this.dummy.rotation.set(0, s.yawRad, 0);
          this.dummy.scale.setScalar(s.scale * 1.15);
          this.dummy.updateMatrix();
          mesh.setMatrixAt(i, this.dummy.matrix);
        }
        mesh.count = limit;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = limit > 0;
        total += limit;
      }
      this.totalInstances = total;
      this.lastTier = params.qualityTier;
      this.lastRevKey = params.terrainRevKey;
    }

    const reduced = detectPrefersReducedMotion();
    const b = params.bubble;
    for (const layer of this.layers) {
      updateSolavisImpostorMaterial(layer.instanced.material, {
        timeSec: reduced ? 0 : params.elapsedSec,
        windStrength: reduced ? 0 : 0.06,
        sunDirection: params.sunDirection,
        sunColor: params.sunColor,
        sunIntensity: params.sunIntensity,
        fogColor: params.fogColor,
        fogDensity: params.fogDensity,
      });
      layer.uniforms.uPostFxActive.value = params.postFxActive ? 1 : 0;
      layer.uniforms.uImpostorOpacity.value = Math.max(0, Math.min(1, params.opacity));
      if (b && b.active) {
        layer.uniforms.uBubbleCenter.value.set(b.centerX, b.centerZ);
        layer.uniforms.uBubbleInnerR.value = b.innerR;
        layer.uniforms.uBubbleOuterR.value = b.outerR;
      } else {
        layer.uniforms.uBubbleOuterR.value = 0;
      }
    }

    this.group.visible = this.totalInstances > 0 && params.opacity > 0.002;
    return this.group.visible;
  }

  private disposeLayers(): void {
    for (const layer of this.layers) {
      this.group.remove(layer.instanced.mesh);
      layer.instanced.dispose();
      layer.atlas.dispose();
    }
    this.layers = [];
    this.totalInstances = 0;
  }

  handleContextLost(): void {
    this.contextLost = true;
    this.group.visible = false;
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    this.contextLost = false;
    this.bakeFailed = false;
    this.disposeLayers();
    this.lastTier = null;
    this.lastRevKey = null;
  }

  getStats(): AtlasOctahedralForestStats {
    return {
      ready: this.isReady(),
      drawCalls: this.layers.filter((l) => l.instanced.mesh.visible && l.instanced.mesh.count > 0).length,
      totalInstances: this.totalInstances,
      visible: this.group.visible,
      disposed: this.disposed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeLayers();
    this.group.visible = false;
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts:12

```ts
export const ATLAS_CC0_PBR_KINDS = [
  'grass',
  'forest',
  'sand',
  'rock',
  'snow',
  'cobble',
  'wood',
  'bark',
] as const;
```

### src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts:23

```ts
export type AtlasCc0PbrKind = (typeof ATLAS_CC0_PBR_KINDS)[number];
```

### src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts:25

```ts
export type AtlasCc0PbrMaps = {
  readonly diff: THREE.Texture;
  readonly nor: THREE.Texture;
  readonly rough: THREE.Texture;
};
```

### src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts:52

```ts
export class AtlasThreePbrMapCache {
  private readonly cache = new Map<AtlasCc0PbrKind, CachedEntry>();
  private readonly retiredTextures: THREE.Texture[] = [];
  private readonly loader: THREE.TextureLoader | null;
  private disposed = false;

  constructor(private readonly anisotropy = 4) {
    this.loader = canLoadBrowserTextures() ? new THREE.TextureLoader() : null;
  }

  /**
   * Request a CC0 PBR texture set for `kind`. Returns `null` in headless Node environments.
   * Calls `onReady()` once all 3 channels (`diff`, `nor`, `rough`) finish loading cleanly.
   */
  loadSet(kind: AtlasCc0PbrKind, onReady?: () => void): AtlasCc0PbrMaps | null {
    if (this.disposed || !this.loader) return null;
    const existing = this.cache.get(kind);
    if (existing) {
      if (existing.ready) {
        onReady?.();
      } else if (onReady && !existing.pending.failed) {
        existing.pending.callbacks.push(onReady);
      }
      return existing.maps;
    }

    const pending: CachedEntry['pending'] = {
      remaining: 3,
      failed: false,
      callbacks: onReady ? [onReady] : [],
    };
    const settle = (ok: boolean): void => {
      if (this.disposed) return;
      if (!ok) {
        pending.failed = true;
        pending.callbacks.length = 0;
        const failedEntry = this.cache.get(kind);
        if (failedEntry && failedEntry.pending === pending) {
          // Defer GPU disposal until cache dispose() so live-bound placeholders never go black mid-frame.
          this.retiredTextures.push(failedEntry.maps.diff, failedEntry.maps.nor, failedEntry.maps.rough);
          this.cache.delete(kind);
        }
        return;
      }
      pending.remaining -= 1;
      if (pending.remaining <= 0 && !pending.failed) {
        const current = this.cache.get(kind);
        if (current) current.ready = true;
        const cbs = pending.callbacks.splice(0, pending.callbacks.length);
        for (const cb of cbs) cb();
      }
    };

    const base = `/assets/atlas/pbr/${kind}`;
    const diff = configureTexture(
      this.loader.load(
        `${base}_diff.webp`,
        () => settle(true),
        undefined,
        () => settle(false),
      ),
      true,
      this.anisotropy,
    );
    const nor = configureTexture(
      this.loader.load(
        `${base}_nor.webp`,
        () => settle(true),
        undefined,
        () => settle(false),
      ),
      false,
      this.anisotropy,
    );
    const rough = configureTexture(
      this.loader.load(
        `${base}_rough.webp`,
        () => settle(true),
        undefined,
        () => settle(false),
      ),
      false,
      this.anisotropy,
    );

    const maps: AtlasCc0PbrMaps = { diff, nor, rough };
    this.cache.set(kind, { maps, pending, ready: false });
    return maps;
  }

  isReady(kind: AtlasCc0PbrKind): boolean {
    return this.cache.get(kind)?.ready === true;
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.cache.values()) {
      entry.pending.callbacks.length = 0;
      entry.maps.diff.dispose();
      entry.maps.nor.dispose();
      entry.maps.rough.dispose();
    }
    this.cache.clear();
    for (const tex of this.retiredTextures) tex.dispose();
    this.retiredTextures.length = 0;
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-picking.ts:9

```ts
export function projectAtlasThreeFeatureIdToScreen(params: {
  readonly featureId: string;
  readonly allPickables: readonly THREE.Object3D[];
  readonly projectWorldPointToScreen: (
    x: number,
    z: number,
    elevationY?: number,
  ) => { readonly px: number; readonly py: number; readonly visible: boolean };
}): { readonly px: number; readonly py: number; readonly visible: boolean; readonly y: number } | null {
  const { featureId, allPickables, projectWorldPointToScreen } = params;
  if (!featureId || featureId.startsWith('__')) return null;
  const worldPos = new THREE.Vector3();
  for (const obj of allPickables) {
    if (!obj.visible) continue;
    const triIds = obj.userData.triIds as string[] | undefined;
    const instIds = obj.userData.instanceIds as string[] | undefined;
    if (instIds && obj instanceof THREE.InstancedMesh) {
      let instHits = 0;
      const acc = new THREE.Vector3();
      const tmpPos = new THREE.Vector3();
      const m = new THREE.Matrix4();
      for (let i = 0; i < instIds.length; i += 1) {
        if (instIds[i] !== featureId) continue;
        obj.getMatrixAt(i, m);
        tmpPos.setFromMatrixPosition(m);
        acc.add(tmpPos);
        instHits += 1;
      }
      if (instHits === 0) continue;
      worldPos.copy(acc).multiplyScalar(1 / instHits);
      obj.localToWorld(worldPos);
      const screen = projectWorldPointToScreen(worldPos.x, worldPos.z, worldPos.y);
      return { ...screen, y: worldPos.y };
    }
    if (triIds && obj instanceof THREE.Mesh) {
      const geometry = obj.geometry;
      const position = geometry.getAttribute('position');
      if (!position) continue;
      const index = geometry.getIndex();
      const vertLimit = index ? index.count : position.count;
      let faceHits = 0;
      const acc = new THREE.Vector3();
      const tmp = new THREE.Vector3();
      for (let faceIdx = 0; faceIdx < triIds.length; faceIdx++) {
        if (triIds[faceIdx] !== featureId) continue;
        if (faceIdx * 3 + 2 >= vertLimit) continue;
        const ia = index ? index.getX(faceIdx * 3) : faceIdx * 3;
        const ib = index ? index.getX(faceIdx * 3 + 1) : faceIdx * 3 + 1;
        const ic = index ? index.getX(faceIdx * 3 + 2) : faceIdx * 3 + 2;
        if (ia >= position.count || ib >= position.count || ic >= position.count) continue;
        tmp.set(
          (position.getX(ia) + position.getX(ib) + position.getX(ic)) / 3,
          (position.getY(ia) + position.getY(ib) + position.getY(ic)) / 3,
          (position.getZ(ia) + position.getZ(ib) + position.getZ(ic)) / 3,
        );
        acc.add(tmp);
        faceHits += 1;
      }
      if (faceHits === 0) continue;
      worldPos.copy(acc).multiplyScalar(1 / faceHits);
      obj.updateWorldMatrix(true, false);
      obj.localToWorld(worldPos);
      const screen = projectWorldPointToScreen(worldPos.x, worldPos.z, worldPos.y);
      return { ...screen, y: worldPos.y };
    }
  }
  return null;
}
```

### src/infrastructure/world/atlas-three/atlas-three-picking.ts:78

```ts
export function pickAtlasThreeCanonicalId(params: {
  readonly px: number;
  readonly py: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly raycaster: THREE.Raycaster;
  readonly camera: THREE.Camera;
  readonly allPickables: THREE.Object3D[];
  readonly doc: UnifiedCanvasDoc | null;
  readonly hasWorldMaps: boolean;
  readonly worldSources: ReadonlyMap<string, AtlasThreeWorldMapSource>;
}): string | null {
  const {
    px,
    py,
    clientWidth,
    clientHeight,
    raycaster,
    camera,
    allPickables,
    doc,
    hasWorldMaps,
    worldSources,
  } = params;
  const w = clientWidth || 1;
  const h = clientHeight || 1;
  const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(allPickables, false);
  const tokenIds = new Set<string>((doc?.tokens ?? []).map((t) => t.id));
  const doorIds = new Set<string>((doc?.doors ?? []).map((d) => d.id));
  const objectIds = new Set<string>((doc?.objects ?? []).map((o) => o.id));
  if (hasWorldMaps) {
    for (const src of worldSources.values()) {
      for (const t of src.doc.tokens ?? []) tokenIds.add(t.id);
      for (const d of src.doc.doors ?? []) doorIds.add(d.id);
      for (const o of src.doc.objects) objectIds.add(o.id);
    }
  }
  let firstDoor: string | null = null;
  let firstObject: string | null = null;
  let fallback: string | null = null;
  for (const hit of hits) {
    let id: string | null = null;
    const triIds = hit.object.userData.triIds as string[] | undefined;
    const instIds = hit.object.userData.instanceIds as string[] | undefined;
    if (triIds && typeof hit.faceIndex === 'number') {
      id = triIds[hit.faceIndex] ?? null;
    } else if (instIds && typeof hit.instanceId === 'number') {
      id = instIds[hit.instanceId] ?? null;
    }
    if (!id || id.startsWith('__') || id === 'g.ocean' || id === 'w.ocean') continue;
    if (tokenIds.has(id)) return id;
    if (!firstDoor && doorIds.has(id)) firstDoor = id;
    if (!firstObject && objectIds.has(id)) firstObject = id;
    if (!fallback) fallback = id;
  }
  return firstDoor ?? firstObject ?? fallback;
}
```

### src/infrastructure/world/atlas-three/atlas-three-play-objects.ts:36

```ts
export function tokenSurfaceKeyForKind(kind: AtlasTokenKind): AtlasThreeSurfaceKey {
  switch (kind) {
    case 'pc':
      return 'token-pc';
    case 'npc':
      return 'token-npc';
    case 'creature':
      return 'token-creature';
    case 'marker':
      return 'token-marker';
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-play-objects.ts:49

```ts
export interface EmitAtlasThreeDoorLeafInput {
  readonly id: string;
  readonly doorState: AtlasDoorState;
  readonly centerX: number;
  readonly centerZ: number;
  readonly hingeX: number;
  readonly hingeZ: number;
  readonly baseY: number;
  readonly doorH: number;
  readonly spanW: number;
  readonly thick: number;
  readonly wallRotY: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly allowMid: boolean;
}
```

### src/infrastructure/world/atlas-three/atlas-three-play-objects.ts:69

```ts
export function emitAtlasThreeDoorLeaf(
  get: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getMid: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  input: EmitAtlasThreeDoorLeafInput,
): void {
  const leafThick = Math.max(0.28, input.thick * 0.42);
  const leafH = Math.max(0.5, input.doorH * 0.96);
  const leafW = Math.max(0.3, input.spanW * 0.94);

  if (input.doorState === 'open') {
    // Pivot door panel ~82° around hinge jamb so the opening is visibly passable.
    const swingAngle = input.wallRotY + (82 * Math.PI) / 180;
    const pivotM = composePlayMatrix(input.hingeX, input.baseY + leafH * 0.5, input.hingeZ, 1, 1, 1, swingAngle);
    const localLeaf = composePlayMatrix(leafW * 0.5, 0, 0, leafW, leafH, leafThick);
    get('wood').geometry(PLAY_UNIT_BOX, pivotM.clone().multiply(localLeaf), input.id);
    if (input.allowMid) {
      const knobM = composePlayMatrix(leafW * 0.84, 0, leafThick * 0.65, 1.4, 2.2, 0.8);
      getMid('gold-accent').geometry(PLAY_UNIT_BOX, pivotM.clone().multiply(knobM), input.id);
    }
    return;
  }

  const centerY = input.baseY + leafH * 0.5;
  const leafMat = composePlayMatrix(
    input.centerX,
    centerY,
    input.centerZ,
    leafW,
    leafH,
    leafThick,
    input.wallRotY,
  );
  get(input.doorState === 'locked' ? 'wood-dark' : 'wood').geometry(PLAY_UNIT_BOX, leafMat, input.id);

  if (input.doorState === 'locked') {
    const strapMat = composePlayMatrix(
      input.centerX,
      centerY + leafH * 0.12,
      input.centerZ,
      leafW * 0.96,
      Math.max(1.2, leafH * 0.14),
      leafThick * 1.38,
      input.wallRotY,
    );
    get('iron-dark').geometry(PLAY_UNIT_BOX, strapMat, input.id);

    const lockMat = composePlayMatrix(
      input.centerX,
      centerY,
      input.centerZ,
      Math.max(2.2, leafW * 0.24),
      Math.max(2.8, leafH * 0.24),
      leafThick * 1.56,
      input.wallRotY,
    );
    get('gold-accent').geometry(PLAY_UNIT_BOX, lockMat, input.id);
  } else if (input.allowMid) {
    const handleMat = composePlayMatrix(
      input.centerX,
      centerY,
      input.centerZ,
      Math.max(1.2, leafW * 0.14),
      Math.max(2.0, leafH * 0.14),
      leafThick * 1.48,
      input.wallRotY,
    );
    getMid('iron-dark').geometry(PLAY_UNIT_BOX, handleMat, input.id);
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-play-objects.ts:139

```ts
export interface EmitAtlasThreeTokensOptions {
  readonly presetId: AtlasGraphicsPresetId;
  readonly fullDetail: boolean;
  readonly sampleGroundY: (x: number, z: number, fallbackY: number) => number;
  readonly floorElevationY: (floorLevel: number) => number;
  readonly floorVisible: (floorLevel: number) => boolean;
}
```

### src/infrastructure/world/atlas-three/atlas-three-play-objects.ts:150

```ts
export function emitAtlasThreeTokens(
  get: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getMid: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getNear: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  tokens: readonly UnifiedCanvasToken[],
  ids: Set<string>,
  aoDiscs: AtlasThreeAoDisc[],
  opts: EmitAtlasThreeTokensOptions,
): void {
  const allowMid = opts.presetId !== 'lite';
  const allowHigh = allowMid && (opts.presetId === 'high' || opts.fullDetail);

  for (const tk of tokens) {
    const fl = tk.floorLevel ?? 0;
    if (!opts.floorVisible(fl)) continue;
    ids.add(tk.id);

    const floorY = opts.floorElevationY(fl);
    const groundY = (fl === 0 ? opts.sampleGroundY(tk.x, tk.y, 0) : floorY) + (tk.z ?? 0);
    const r = Math.max(6, Math.min(80, tk.radius));
    const totalH = r * 1.85;
    const rotY = ((tk.angle ?? 0) * Math.PI) / 180;
    const surf = tokenSurfaceKeyForKind(tk.kind);

    aoDiscs.push({ x: tk.x, y: groundY + 0.18, z: tk.y, radius: r * 1.15 });

    // Base plinth
    const baseGeo = new THREE.CylinderGeometry(r * 0.88, r * 0.98, totalH * 0.18, allowMid ? 14 : 8);
    get('iron-dark').geometry(
      baseGeo,
      composePlayMatrix(tk.x, groundY + totalH * 0.09, tk.y, 1, 1, 1, rotY),
      tk.id,
    );
    baseGeo.dispose();

    // Kind-colored miniature body / cone / pedestal
    if (tk.kind === 'marker') {
      const markerGeo = new THREE.ConeGeometry(r * 0.56, totalH * 0.72, allowMid ? 8 : 6);
      get(surf).geometry(
        markerGeo,
        composePlayMatrix(tk.x, groundY + totalH * 0.54, tk.y, 1, 1, 1, rotY),
        tk.id,
      );
      markerGeo.dispose();
    } else {
      const torsoGeo = new THREE.CylinderGeometry(r * 0.42, r * 0.62, totalH * 0.52, allowMid ? 12 : 6);
      get(surf).geometry(
        torsoGeo,
        composePlayMatrix(tk.x, groundY + totalH * 0.44, tk.y, 1, 1, 1, rotY),
        tk.id,
      );
      torsoGeo.dispose();

      const headGeo = new THREE.DodecahedronGeometry(r * (tk.kind === 'creature' ? 0.42 : 0.36), 0);
      get(surf).geometry(
        headGeo,
        composePlayMatrix(tk.x, groundY + totalH * 0.84, tk.y, 1, 1, 1, rotY),
        tk.id,
      );
      headGeo.dispose();
    }

    if (allowMid) {
      // Gold directional facing indicator pointing forward along local +Z
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const fwdDist = r * 0.72;
      const fx = tk.x + fwdDist * sinR;
      const fz = tk.y + fwdDist * cosR;
      const facingGeo = new THREE.ConeGeometry(r * 0.22, r * 0.36, 4);
      facingGeo.rotateX(Math.PI / 2);
      getMid('gold-accent').geometry(
        facingGeo,
        composePlayMatrix(fx, groundY + totalH * 0.22, fz, 1, 1, 1, rotY),
        tk.id,
      );
      facingGeo.dispose();
    }

    if (allowHigh) {
      const collarGeo = new THREE.CylinderGeometry(r * 0.94, r * 0.94, totalH * 0.06, 16);
      getNear(surf).geometry(
        collarGeo,
        composePlayMatrix(tk.x, groundY + totalH * 0.2, tk.y, 1, 1, 1, rotY),
        tk.id,
      );
      collarGeo.dispose();
    }
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-play-objects.ts:241

```ts
export interface AtlasThreeFogOverlayHandle {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.MeshBasicMaterial;
  readonly texture: THREE.CanvasTexture;
  dispose: () => void;
}
```

### src/infrastructure/world/atlas-three/atlas-three-play-objects.ts:254

```ts
export function createAtlasThreeFogOverlay(input: {
  readonly fogOfWar: AtlasFogOfWarState;
  readonly bounds?: { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number };
  readonly activeFloorLevel: number;
  readonly elevationY: number;
  readonly isPlayerView: boolean;
}): AtlasThreeFogOverlayHandle | null {
  if (!input.fogOfWar.enabled || !input.fogOfWar.defaultHidden) return null;
  if (typeof document === 'undefined') return null;

  const b = input.bounds ?? { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
  const spanW = Math.max(100, b.maxX - b.minX);
  const spanH = Math.max(100, b.maxY - b.minY);
  const res = 512;

  const canvas = document.createElement('canvas');
  canvas.width = res;
  canvas.height = res;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const fogFill = input.isPlayerView ? 'rgba(6, 10, 18, 0.96)' : 'rgba(15, 23, 42, 0.44)';
  ctx.clearRect(0, 0, res, res);
  ctx.fillStyle = fogFill;
  ctx.fillRect(0, 0, res, res);

  ctx.globalCompositeOperation = 'destination-out';
  const activeFl = Math.round(input.activeFloorLevel);
  for (const z of input.fogOfWar.revealedZones) {
    if ((z.floorLevel ?? 0) !== activeFl) continue;
    if (z.shape === 'circle') {
      const px = ((z.x - b.minX) / spanW) * res;
      const py = ((z.y - b.minY) / spanH) * res;
      const prX = Math.max(2, ((z.radius ?? 0) / spanW) * res);
      const prY = Math.max(2, ((z.radius ?? 0) / spanH) * res);
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(prX, prY);
      const grad = ctx.createRadialGradient(0, 0, 0.72, 0, 0, 1);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (z.shape === 'rect') {
      const px = ((z.x - b.minX) / spanW) * res;
      const py = ((z.y - b.minY) / spanH) * res;
      const pw = ((z.w ?? 0) / spanW) * res;
      const ph = ((z.h ?? 0) / spanH) * res;
      ctx.fillStyle = 'rgba(0, 0, 0, 1)';
      ctx.fillRect(px, py, pw, ph);
    } else if (z.shape === 'polygon' && z.points && z.points.length >= 3) {
      ctx.fillStyle = 'rgba(0, 0, 0, 1)';
      ctx.beginPath();
      z.points.forEach((pt, idx) => {
        const px = ((pt[0] - b.minX) / spanW) * res;
        const py = ((pt[1] - b.minY) / spanH) * res;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const geometry = new THREE.PlaneGeometry(spanW, spanH);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(b.minX + spanW * 0.5, input.elevationY, b.minY + spanH * 0.5);
  mesh.renderOrder = 14;
  mesh.name = 'atlas3:fog-of-war';
  // Never intercept pointer picking — GM clicks & picks through the fog shroud cleanly.
  mesh.raycast = () => {};

  return {
    mesh,
    geometry,
    material,
    texture,
    dispose: () => {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-postfx.ts:20

```ts
export const ATLAS_CONTACT_AO_MAX_SPAN = 260;
```

### src/infrastructure/world/atlas-three/atlas-three-postfx.ts:22

```ts
export function isPostFxEnabledForPreset(presetId: AtlasGraphicsPresetId): boolean {
  return presetId === 'high' || presetId === 'balanced';
}
```

### src/infrastructure/world/atlas-three/atlas-three-postfx.ts:26

```ts
export function resolveAtlasContactAoParams(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly viewSpan: number;
}): SolavisContactAoParams {
  if (
    params.presetId !== 'high' ||
    params.indoor ||
    params.political ||
    params.topDown ||
    !Number.isFinite(params.viewSpan) ||
    params.viewSpan > ATLAS_CONTACT_AO_MAX_SPAN
  ) {
    return { enabled: false, blendIntensity: 0, radius: 1.6 };
  }
  const t = Math.max(0, Math.min(1, (ATLAS_CONTACT_AO_MAX_SPAN - params.viewSpan) / 140));
  return {
    enabled: true,
    blendIntensity: 0.24 + t * 0.34,
    radius: 1.2 + (1 - t) * 1.4,
    halfRes: true,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-postfx.ts:79

```ts
export class AtlasThreePostFx {
  private readonly pipeline: SolavisPostFxPipeline;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.pipeline = new SolavisPostFxPipeline(renderer, scene, {
      preserveRendererInfo: true,
      defaultBloom: { strength: 0.24, radius: 0.42, threshold: 0.94 },
    });
  }

  isEnabled(): boolean {
    return this.pipeline.isActive();
  }

  isContactAoEnabled(): boolean {
    return this.pipeline.isContactAoActive();
  }

  sync(params: {
    readonly presetId: AtlasGraphicsPresetId;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly indoor: boolean;
    readonly political: boolean;
    readonly topDown?: boolean;
    readonly viewSpan?: number;
    readonly pitchRad?: number;
    readonly reducedMotion?: boolean;
    readonly weather?: 'clear' | 'rain' | 'storm';
    readonly fog?: 'clear' | 'mist' | 'dense';
    readonly camera: THREE.Camera;
    readonly width: number;
    readonly height: number;
  }): void {
    const enabled = isPostFxEnabledForPreset(params.presetId) && !params.political;
    const contactAo = resolveAtlasContactAoParams({
      presetId: params.presetId,
      indoor: params.indoor,
      political: params.political,
      topDown: params.topDown ?? false,
      viewSpan: params.viewSpan ?? 1200,
    });
    const colorGrading = resolveAtlasColorGradingParams({
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      indoor: params.indoor,
      political: params.political,
      topDown: params.topDown ?? false,
      viewSpan: params.viewSpan,
      pitchRad: params.pitchRad,
      reducedMotion: params.reducedMotion,
      weather: params.weather,
      fog: params.fog,
    });
    this.pipeline.sync({
      enabled,
      camera: params.camera,
      width: params.width,
      height: params.height,
      bloom: resolveAtlasBloomParams(params),
      contactAo,
      colorGrading,
      qualityTier: mapQualityTier(params.presetId),
    });
  }

  render(): boolean {
    return this.pipeline.render();
  }

  handleContextLost(): void {
    this.pipeline.handleContextLost();
  }

  handleContextRestored(): void {
    this.pipeline.handleContextRestored();
  }

  dispose(): void {
    this.pipeline.dispose();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-prefabs.ts:90

```ts
export type EmitAtlasPrefabOptions = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly fullDetail: boolean;
  readonly hideRoofs: boolean;
  readonly warmWindows: boolean;
  readonly groundElevation: number;
  readonly stairRiseTotal?: number;
  readonly sampleGroundY: (x: number, z: number, fallback: number) => number;
  readonly sampleRawGroundY?: (x: number, z: number, fallback: number) => number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-prefabs.ts:105

```ts
export function emitAtlasPrefabGeometry(
  get: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getMid: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  getNear: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
  p: PrefabPropPrim,
  prefabRef: AtlasPrefabInstanceRef,
  angleDeg: number,
  torches: { id: string; position: THREE.Vector3; radius: number }[],
  aoDiscs: AtlasThreeAoDisc[],
  smokePoints: THREE.Vector3[],
  mistPoints: { position: THREE.Vector3; scale: number }[],
  opts: EmitAtlasPrefabOptions,
): boolean {
  const resolved = resolveAtlasPrefabInstanceParams(prefabRef);
  if (!resolved) return false;

  const { def, seed, heightScale, widthScale, roofStyle, materialStyle, stories } = resolved;
  const allowMid = opts.presetId !== 'lite';
  const allowHigh = allowMid && (opts.presetId === 'high' || opts.fullDetail);

  const u = Math.min(40, Math.max(0.01, p.size || def.defaultSize || 1));
  const H = p.height > 0 ? Math.min(10, Math.max(0.1, p.height)) : 1;
  const x = p.x;
  const z = p.y;
  const elev = Number.isFinite(p.elevation) && p.elevation !== 0 ? p.elevation : opts.groundElevation;
  const id = p.id;
  const rotY = (angleDeg * Math.PI) / 180;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  const sampleAtLocal = (lx: number, lz: number): number =>
    (opts.sampleRawGroundY ?? opts.sampleGroundY)(
      x + lx * cosR + lz * sinR,
      z - lx * sinR + lz * cosR,
      elev,
    );

  const rootM = new THREE.Matrix4().compose(
    new THREE.Vector3(x, elev, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
    new THREE.Vector3(1, 1, 1),
  );

  const emitBoxTo = (
    target: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
    k: AtlasThreeSurfaceKey,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    localRotY = 0,
  ): void => {
    const m = rootM.clone().multiply(composePrefabMatrix(lx, ly, lz, sx, sy, sz, localRotY));
    target(k).geometry(PREFAB_UNIT_BOX, m, id);
  };

  const emitGeoTo = (
    target: (k: AtlasThreeSurfaceKey) => AtlasThreeGeoBuilder,
    k: AtlasThreeSurfaceKey,
    geo: THREE.BufferGeometry,
    lx: number,
    ly: number,
    lz: number,
    sx = 1,
    sy = 1,
    sz = 1,
    localRotY = 0,
  ): void => {
    const m = rootM.clone().multiply(composePrefabMatrix(lx, ly, lz, sx, sy, sz, localRotY));
    target(k).geometry(geo, m, id);
    geo.dispose();
  };

  const baseBox = (
    k: AtlasThreeSurfaceKey,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    localRotY = 0,
  ): void => emitBoxTo(get, k, lx, ly, lz, sx, sy, sz, localRotY);

  const baseGeo = (
    k: AtlasThreeSurfaceKey,
    geo: THREE.BufferGeometry,
    lx: number,
    ly: number,
    lz: number,
    sx = 1,
    sy = 1,
    sz = 1,
    localRotY = 0,
  ): void => emitGeoTo(get, k, geo, lx, ly, lz, sx, sy, sz, localRotY);

  const jScale = 0.92 + seededFraction(seed, 11) * 0.16;
  const winKey: AtlasThreeSurfaceKey = opts.warmWindows ? 'window-warm' : 'window';

  switch (def.previewKind) {
    case 'house': {
      const stampBoost = u < 0.55 ? 1.35 : 1;
      const storyBoost = 1 + (stories - 1) * 0.42;
      const bw = 82 * u * stampBoost * widthScale;
      const bd = 62 * u * stampBoost * (0.94 + seededFraction(seed, 17) * 0.12);
      const bh = 56 * u * H * stampBoost * heightScale * storyBoost;
      const bodyKey = resolveBodySurface(materialStyle);
      const roofKey = resolveRoofSurface(roofStyle);
      const foundationDrop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-bw * 0.5, -bd * 0.5),
        sampleAtLocal(bw * 0.5, -bd * 0.5),
        sampleAtLocal(-bw * 0.5, bd * 0.5),
        sampleAtLocal(bw * 0.5, bd * 0.5),
      ]);
      const plinthTop = bh * 0.18;
      const plinthH = plinthTop + foundationDrop;
      baseBox('wall', 0, plinthTop - plinthH * 0.5, 0, bw * 1.07, plinthH, bd * 1.07);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: Math.max(bw, bd) * 0.76 });

      if (opts.hideRoofs) {
        baseBox('floor-wood', 0, 0.45, 0, bw * 0.96, 0.9, bd * 0.96);
        const wt = Math.max(2, bw * 0.07);
        const lowH = bh * 0.42;
        baseBox(bodyKey, 0, lowH / 2, -bd / 2 + wt / 2, bw, lowH, wt);
        baseBox(bodyKey, 0, lowH / 2, bd / 2 - wt / 2, bw, lowH, wt);
        baseBox(bodyKey, -bw / 2 + wt / 2, lowH / 2, 0, wt, lowH, bd);
        baseBox(bodyKey, bw / 2 - wt / 2, lowH / 2, 0, wt, lowH, bd);
        return true;
      }

      if (stories >= 3) {
        baseBox(bodyKey, 0, bh * 0.26, 0, bw, bh * 0.34, bd);
        baseBox(bodyKey, 0, bh * 0.54, 0, bw * 1.04, bh * 0.28, bd * 1.04);
        baseBox('wood-dark', 0, bh * 0.4, 0, bw * 1.06, bh * 0.04, bd * 1.06);
        baseBox(bodyKey, 0, bh * 0.81, 0, bw * 1.07, bh * 0.26, bd * 1.07);
        baseBox('wood-dark', 0, bh * 0.67, 0, bw * 1.09, bh * 0.04, bd * 1.09);
      } else if (stories === 2) {
        baseBox(bodyKey, 0, bh * 0.34, 0, bw, bh * 0.44, bd);
        baseBox(bodyKey, 0, bh * 0.72, 0, bw * 1.05, bh * 0.38, bd * 1.05);
        baseBox('wood-dark', 0, bh * 0.54, 0, bw * 1.08, bh * 0.05, bd * 1.08);
      } else {
        baseBox(bodyKey, 0, bh * 0.54, 0, bw, bh * 0.82, bd);
      }

      const roofY = bh * 0.92;
      const roofH = bh * (0.62 + (seededFraction(seed, 23) - 0.5) * 0.1);
      baseGeo(roofKey, createPrefabGableRoofGeometry(bw * 1.2, roofH, bd * 1.18), 0, roofY, 0);
      baseBox('wood-dark', 0, bh * 0.3, bd * 0.51, bw * 0.2, bh * 0.42, bd * 0.08);

      if (allowMid) {
        emitBoxTo(getMid, 'wood-dark', 0, roofY + roofH, 0, bw * 0.07, bh * 0.06, bd * 1.22);
        emitBoxTo(getMid, 'wall', bw * 0.26, roofY + roofH * 0.45, -bd * 0.18, bw * 0.15, bh * 0.48, bd * 0.16);
        emitBoxTo(getMid, roofKey, 0, bh * 0.54, bd * 0.56, bw * 0.28, bh * 0.07, bd * 0.18);
        if (def.id === 'house-tavern' || def.id === 'house-smithy') {
          emitBoxTo(getMid, bodyKey, bw * 0.4, bh * 0.42, -bd * 0.36, bw * 0.38, bh * 0.58, bd * 0.38);
          emitGeoTo(
            getMid,
            roofKey,
            createPrefabGableRoofGeometry(bw * 0.42, roofH * 0.48, bd * 0.42),
            bw * 0.4,
            bh * 0.7,
            -bd * 0.36,
          );
        }
        const smokeLx = bw * 0.26;
        const smokeLz = -bd * 0.18;
        smokePoints.push(
          new THREE.Vector3(
            x + smokeLx * cosR + smokeLz * sinR,
            elev + roofY + roofH * 0.88,
            z - smokeLx * sinR + smokeLz * cosR,
          ),
        );
      }

      if (allowHigh) {
        const wy = bh * 0.52;
        for (const side of [1, -1]) {
          emitBoxTo(getNear, winKey, -bw * 0.29, wy, side * (bd * 0.5 + 0.36), bw * 0.14, bh * 0.18, bd * 0.05);
          emitBoxTo(getNear, winKey, bw * 0.29, wy, side * (bd * 0.5 + 0.36), bw * 0.14, bh * 0.18, bd * 0.05);
          emitBoxTo(getNear, 'wood-dark', -bw * 0.48, bh * 0.54, side * (bd * 0.5 + 0.22), bw * 0.05, bh * 0.68, bd * 0.045);
          emitBoxTo(getNear, 'wood-dark', bw * 0.48, bh * 0.54, side * (bd * 0.5 + 0.22), bw * 0.05, bh * 0.68, bd * 0.045);
        }
        torches.push({
          id: `${id}:lantern`,
          position: new THREE.Vector3(
            x + Math.sin(rotY) * (bd * 0.62),
            elev + bh * 0.42,
            z + Math.cos(rotY) * (bd * 0.62),
          ),
          radius: Math.max(48, bw * 1.6),
        });
      }
      return true;
    }

    case 'tower': {
      const stampBoost = u < 0.55 ? 1.35 : 1;
      const bh = 98 * u * H * stampBoost * heightScale * (0.85 + stories * 0.15);
      const bw = 44 * u * stampBoost * widthScale * jScale;
      const bodyKey = materialStyle === 'moss' ? 'rock' : 'wall';
      const roofKey = resolveRoofSurface(roofStyle);
      const drop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-bw * 0.5, -bw * 0.5),
        sampleAtLocal(bw * 0.5, -bw * 0.5),
        sampleAtLocal(-bw * 0.5, bw * 0.5),
        sampleAtLocal(bw * 0.5, bw * 0.5),
      ]);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: bw * 0.92 });
      if (opts.hideRoofs) {
        const cutH = bh * 0.38;
        baseGeo(bodyKey, new THREE.CylinderGeometry(bw * 0.52, bw * 0.58, cutH + drop, 8), 0, cutH * 0.5 - drop * 0.5, 0);
        baseGeo('floor-wood', new THREE.CylinderGeometry(bw * 0.44, bw * 0.44, 0.9, 8), 0, cutH * 0.92, 0);
        baseBox('wood-dark', 0, bh * 0.16, bw * 0.5, bw * 0.22, bh * 0.22, bw * 0.14);
        return true;
      }
      baseGeo(bodyKey, new THREE.CylinderGeometry(bw * 0.48, bw * 0.58, bh + drop, 8), 0, bh * 0.5 - drop * 0.5, 0);
      baseBox('wood-dark', 0, bh * 0.18, bw * 0.5, bw * 0.22, bh * 0.26, bw * 0.14);

      baseGeo(roofKey, new THREE.ConeGeometry(bw * 0.72, bh * 0.46, 8), 0, bh * 1.24, 0);
      if (allowMid && !opts.hideRoofs) {
        emitGeoTo(getMid, 'wood-dark', new THREE.CylinderGeometry(bw * 0.6, bw * 0.54, bh * 0.08, 8), 0, bh * 0.91, 0);
        emitGeoTo(getMid, bodyKey, new THREE.CylinderGeometry(bw * 0.62, bw * 0.58, bh * 0.1, 8), 0, bh * 0.98, 0);
      }
      if (allowHigh) {
        emitBoxTo(getNear, winKey, 0, bh * 0.55, bw * 0.5, bw * 0.14, bh * 0.12, bw * 0.1);
        emitBoxTo(getNear, winKey, 0, bh * 0.76, bw * 0.5, bw * 0.14, bh * 0.12, bw * 0.1);
        if (!opts.hideRoofs) {
          emitGeoTo(getNear, 'gold-accent', new THREE.OctahedronGeometry(bw * 0.11, 0), 0, bh * 1.5, 0);
        }
      }
      return true;
    }

    case 'wall': {
      const len = 96 * u * widthScale;
      const wh = 42 * u * H * heightScale;
      const thick = 18 * u;
      const drop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-len * 0.45, 0),
        sampleAtLocal(len * 0.45, 0),
      ]);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: len * 0.52 });

      if (def.id === 'wall-timber-palisade') {
        const postKey = resolveWoodSurface(materialStyle);
        const count = Math.max(4, Math.round(5 * widthScale));
        for (let i = 0; i < count; i += 1) {
          const px = -len * 0.45 + (len * 0.9 * i) / Math.max(1, count - 1);
          const jitterH = 0.92 + seededFraction(seed, i + 3) * 0.16;
          const postH = wh * jitterH + drop;
          baseBox(postKey, px, wh * jitterH * 0.5 - drop * 0.5, 0, len / (count * 1.25), postH, thick * 0.85);
          if (allowMid) {
            emitGeoTo(
              getMid,
              'wood-dark',
              new THREE.ConeGeometry((len / (count * 2.1)), wh * 0.24, 5),
              px,
              wh * jitterH + wh * 0.12,
              0,
            );
          }
        }
        if (allowMid) {
          emitBoxTo(getMid, 'wood-dark', 0, wh * 0.38, thick * 0.46, len * 0.96, wh * 0.12, thick * 0.22);
          emitBoxTo(getMid, 'wood-dark', 0, wh * 0.72, -thick * 0.46, len * 0.96, wh * 0.12, thick * 0.22);
        }
        if (allowHigh) {
          emitBoxTo(getNear, 'iron-dark', -len * 0.35, wh * 0.56, thick * 0.56, thick * 0.35, wh * 0.2, thick * 0.2);
          emitBoxTo(getNear, 'iron-dark', len * 0.35, wh * 0.56, thick * 0.56, thick * 0.35, wh * 0.2, thick * 0.2);
        }
        return true;
      }

      const wallKey = resolveStoneSurface(materialStyle);
      baseBox(wallKey, 0, wh * 0.5 - drop * 0.5, 0, len, wh + drop, thick);
      if (allowMid) {
        emitBoxTo(getMid, wallKey, 0, 2.5 * u, 0, len * 1.04, 5 * u, thick * 1.25);
        const merlons = Math.max(3, Math.round(4 * widthScale));
        for (let i = 0; i < merlons; i += 1) {
          const mx = -len * 0.4 + (len * 0.8 * i) / Math.max(1, merlons - 1);
          emitBoxTo(getMid, wallKey, mx, wh + wh * 0.12, thick * 0.25, len / (merlons * 1.8), wh * 0.24, thick * 0.35);
        }
      }
      if (allowHigh) {
        emitBoxTo(getNear, 'floor-moss', -len * 0.2, wh * 1.01, -thick * 0.1, len * 0.28, wh * 0.05, thick * 0.7);
        emitBoxTo(getNear, 'iron-dark', 0, wh * 0.58, thick * 0.55, thick * 0.4, wh * 0.18, thick * 0.25);
      }
      return true;
    }

    case 'gate': {
      const span = 104 * u * widthScale;
      const gh = 68 * u * H * heightScale;
      const tw = span * 0.24;
      const stoneKey = resolveStoneSurface(materialStyle);
      const roofKey = resolveRoofSurface(roofStyle);
      const drop = computeSlopeFoundationDrop(elev, [
        sampleAtLocal(-span * 0.45, 0),
        sampleAtLocal(span * 0.45, 0),
      ]);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: span * 0.6 });
      for (const side of [-1, 1]) {
        baseBox(stoneKey, side * span * 0.36, gh * 0.5 - drop * 0.5, 0, tw, gh + drop, tw);
        if (allowMid && !opts.hideRoofs) {
          emitGeoTo(getMid, roofKey, new THREE.ConeGeometry(tw * 0.78, gh * 0.35, 4), side * span * 0.36, gh * 1.17, 0, 1, 1, 1, Math.PI / 4);
        }
      }
      // Arch lintel spanning between twin towers
      baseBox(stoneKey, 0, gh * 0.78, 0, span * 0.6, gh * 0.28, tw * 0.85);
      if (allowMid) {
        emitBoxTo(getMid, 'wood-dark', 0, gh * 0.55, 0, span * 0.44, gh * 0.12, tw * 0.22);
        emitBoxTo(getMid, 'iron-dark', -span * 0.1, gh * 0.42, 0, span * 0.04, gh * 0.42, tw * 0.14);
        emitBoxTo(getMid, 'iron-dark', span * 0.1, gh * 0.42, 0, span * 0.04, gh * 0.42, tw * 0.14);
      }
      if (allowHigh) {
        emitBoxTo(getNear, winKey, -span * 0.36, gh * 0.56, tw * 0.52, tw * 0.25, gh * 0.16, tw * 0.08);
        emitBoxTo(getNear, winKey, span * 0.36, gh * 0.56, tw * 0.52, tw * 0.25, gh * 0.16, tw * 0.08);
        torches.push({
          id: `${id}:gate-lamp`,
          position: new THREE.Vector3(x, elev + gh * 0.52, z),
          radius: Math.max(70, span * 1.3),
        });
      }
      return true;
    }

    case 'tree':
    case 'pine': {
      const isBirch = def.id === 'tree-birch';
      const isPine = def.previewKind === 'pine';
      const sc = (isPine ? 58 : 62) * u * jScale;
      const sx = sc * widthScale;
      const sy = sc * heightScale;
      const sink = computeSlopeSink(elev, [
        sampleAtLocal(-sx * 0.35, -sx * 0.35),
        sampleAtLocal(sx * 0.35, -sx * 0.35),
        sampleAtLocal(-sx * 0.35, sx * 0.35),
        sampleAtLocal(sx * 0.35, sx * 0.35),
      ]);
      const baseOff = -sink;
      aoDiscs.push({ x, y: elev - sink * 0.25 + 0.16, z, radius: sx * 0.58 });
      baseGeo(
        isBirch ? 'bark-birch' : 'wood-dark',
        new THREE.CylinderGeometry(0.055 * sx, 0.12 * sx, 0.38 * sy + sink, 6),
        0,
        0.18 * sy + baseOff * 0.5,
        0,
      );
      if (isPine) {
        baseGeo('leaf-pine', new THREE.ConeGeometry(0.58 * sx, 0.88 * sy, 7), 0, baseOff + 0.58 * sy, 0);
        if (allowMid) {
          emitGeoTo(getMid, 'leaf-pine', new THREE.ConeGeometry(0.45 * sx, 0.78 * sy, 7), 0, baseOff + 0.94 * sy, 0);
          emitGeoTo(getMid, 'leaf-pine', new THREE.ConeGeometry(0.32 * sx, 0.64 * sy, 6), 0, baseOff + 1.26 * sy, 0);
        }
        if (allowHigh) {
          emitGeoTo(getNear, 'leaf-sun', new THREE.ConeGeometry(0.18 * sx, 0.44 * sy, 5), 0, baseOff + 1.54 * sy, 0);
        }
      } else {
        const leafKey: AtlasThreeSurfaceKey = isBirch ? 'leaf-birch' : 'leaf';
        const sunKey: AtlasThreeSurfaceKey = isBirch ? 'leaf-birch' : 'leaf-sun';
        baseGeo(leafKey, new THREE.DodecahedronGeometry(0.46 * sc, 1), 0, baseOff + 0.68 * sy, 0, widthScale, heightScale, widthScale);
        if (allowMid) {
          emitGeoTo(getMid, leafKey, new THREE.DodecahedronGeometry(0.33 * sx, 0), 0.24 * sx, baseOff + 0.62 * sy, 0.16 * sx);
          emitGeoTo(getMid, leafKey, new THREE.DodecahedronGeometry(0.3 * sx, 0), -0.22 * sx, baseOff + 0.66 * sy, -0.15 * sx);
        }
        if (allowHigh) {
          emitGeoTo(getNear, sunKey, new THREE.DodecahedronGeometry(0.28 * sx, 0), 0.08 * sx, baseOff + 0.96 * sy, 0.05 * sx);
          emitGeoTo(getNear, sunKey, new THREE.DodecahedronGeometry(0.2 * sx, 0), -0.15 * sx, baseOff + 0.9 * sy, 0.12 * sx);
        }
      }
      return true;
    }

    case 'rock': {
      const crag = 24 * u;
      const sink = computeSlopeSink(elev, [
        sampleAtLocal(-crag * 0.8, 0),
        sampleAtLocal(crag * 0.8, 0),
        sampleAtLocal(0, -crag * 0.8),
        sampleAtLocal(0, crag * 0.8),
      ]);
      const offY = -sink;
      aoDiscs.push({ x, y: elev - sink * 0.25 + 0.16, z, radius: crag * 1.15 * widthScale });
      if (heightScale > 1.15) {
        baseGeo('rock', new THREE.ConeGeometry(crag * 0.9 * widthScale, crag * 1.25 * heightScale, 7), 0, offY + crag * 0.58 * heightScale, 0);
      } else {
        baseGeo(
          'rock',
          new THREE.DodecahedronGeometry(crag * 0.92, 0),
          0,
          offY + crag * 0.36 * heightScale,
          0,
          1.3 * widthScale,
          0.62 * heightScale,
          1.12 * widthScale,
        );
      }
      if (allowMid) {
        emitGeoTo(
          getMid,
          'rock',
          new THREE.DodecahedronGeometry(crag * 0.6 * widthScale, 0),
          crag * 0.28 * widthScale,
          offY + crag * 0.52 * heightScale,
          -crag * 0.18,
        );
      }
      if (allowHigh) {
        const capKey: AtlasThreeSurfaceKey = materialStyle === 'moss' ? 'floor-moss' : 'snow';
        emitGeoTo(getNear, capKey, new THREE.DodecahedronGeometry(crag * 0.34, 0), -crag * 0.1, offY + crag * 0.72 * heightScale, crag * 0.08, 1.4 * widthScale, 0.3, 1.1);
      }
      return true;
    }

    case 'pillar': {
      const pw = 24 * u * widthScale;
      const ph = 74 * u * H * heightScale;
      const stoneKey = resolveStoneSurface(materialStyle === 'timber' ? 'stone' : materialStyle);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: pw * 1.2 });
      baseBox(stoneKey, 0, 5 * u, 0, pw * 1.35, 10 * u, pw * 1.35);
      if (def.id === 'rock-ruin-arch') {
        baseGeo(stoneKey, new THREE.CylinderGeometry(pw * 0.38, pw * 0.44, ph * 0.85, 8), -pw * 0.75, ph * 0.45, 0);
        baseGeo(stoneKey, new THREE.CylinderGeometry(pw * 0.38, pw * 0.44, ph * 0.68, 8), pw * 0.75, ph * 0.36, 0);
        if (allowMid) {
          emitBoxTo(getMid, stoneKey, -pw * 0.12, ph * 0.86, 0, pw * 1.7, ph * 0.14, pw * 0.75, -0.08);
        }
      } else {
        baseGeo(stoneKey, new THREE.CylinderGeometry(pw * 0.4, pw * 0.48, ph * 0.85, 8), 0, ph * 0.46, 0);
        if (allowMid) {
          emitBoxTo(getMid, stoneKey, 0, ph * 0.9, 0, pw * 1.28, ph * 0.12, pw * 1.28);
        }
      }
      if (allowHigh) {
        const accentKey: AtlasThreeSurfaceKey = def.id === 'rock-standing-stone' ? 'gold-accent' : 'floor-moss';
        emitGeoTo(getNear, accentKey, new THREE.CylinderGeometry(pw * 0.49, pw * 0.49, ph * 0.08, 8), 0, ph * 0.56, 0);
      }
      return true;
    }

    case 'table': {
      const woodMain = resolveWoodSurface(materialStyle);
      const tw = 86 * u * widthScale;
      const th = 30 * u * heightScale;
      const td = 50 * u;
      baseBox(woodMain, 0, th * 0.96, 0, tw, 6.5 * u, td);
      for (const xx of [-0.38, 0.38]) {
        baseBox('wood-dark', xx * tw, th * 0.44, -16 * u, 7 * u, th * 0.88, 7 * u);
        baseBox('wood-dark', xx * tw, th * 0.44, 16 * u, 7 * u, th * 0.88, 7 * u);
      }
      aoDiscs.push({ x, y: elev + 0.14, z, radius: tw * 0.68 });
      if (allowMid) {
        emitBoxTo(getMid, 'wood-dark', 0, th * 0.32, 0, tw * 0.78, 4 * u, 5 * u);
        emitGeoTo(getMid, 'gold-accent', new THREE.CylinderGeometry(4.5 * u, 6 * u, 2 * u, 8), 0, th + 2 * u, 0);
      }
      if (allowHigh) {
        emitGeoTo(getNear, 'plaster', new THREE.CylinderGeometry(1.8 * u, 2.2 * u, 8.5 * u, 8), 0, th + 7 * u, 0);
        emitGeoTo(getNear, 'flame', new THREE.OctahedronGeometry(2.6 * u, 0), 0, th + 13 * u, 0);
        torches.push({
          id: `${id}:candle`,
          position: new THREE.Vector3(x, elev + th + 15 * u, z),
          radius: Math.max(110, 210 * u),
        });
      }
      return true;
    }

    case 'chair': {
      const woodMain = resolveWoodSurface(materialStyle);
      const chH = heightScale;
      baseBox(woodMain, 0, 17 * u, 0, 42 * u * widthScale, 5 * u, 40 * u);
      for (const xx of [-17, 17]) {
        for (const zz of [-16, 16]) {
          baseBox('wood-dark', xx * u * widthScale, 8.5 * u, zz * u, 5 * u, 17 * u, 5 * u);
        }
      }
      baseBox('wood-dark', -17 * u * widthScale, 35 * u * chH, -17 * u, 5 * u, 36 * u * chH, 5 * u);
      baseBox('wood-dark', 17 * u * widthScale, 35 * u * chH, -17 * u, 5 * u, 36 * u * chH, 5 * u);
      if (allowMid) {
        emitBoxTo(getMid, woodMain, 0, 48 * u * chH, -17 * u, 40 * u * widthScale, 8 * u, 5 * u);
        emitBoxTo(getMid, woodMain, 0, 32 * u * chH, -17 * u, 34 * u * widthScale, 6 * u, 4 * u);
      }
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 28 * u });
      return true;
    }

    case 'barrel': {
      const woodMain = resolveWoodSurface(materialStyle);
      const bw = 24 * u * widthScale;
      const bh = 50 * u * heightScale;
      baseGeo(woodMain, new THREE.CylinderGeometry(bw * 0.94, bw, bh, 12), 0, bh * 0.5, 0);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 42 * u * widthScale });
      if (allowMid) {
        emitGeoTo(getMid, 'iron-dark', new THREE.CylinderGeometry(bw * 1.06, bw * 1.06, 4.5 * u, 12), 0, bh * 0.25, 0);
        emitGeoTo(getMid, 'iron-dark', new THREE.CylinderGeometry(bw * 1.06, bw * 1.06, 4.5 * u, 12), 0, bh * 0.76, 0);
        emitGeoTo(getMid, 'wood-dark', new THREE.CylinderGeometry(bw * 0.66, bw * 0.7, bh * 0.64, 10), 32 * u * widthScale, bh * 0.32, 12 * u);
      }
      if (allowHigh) {
        emitGeoTo(getNear, 'gold-accent', new THREE.CylinderGeometry(2.2 * u, 2.2 * u, 10 * u, 6), 0, bh * 0.4, bw * 1.08);
      }
      return true;
    }

    case 'bed': {
      const woodMain = resolveWoodSurface(materialStyle);
      const bw = 82 * u * widthScale;
      const bh = 22 * u * heightScale;
      baseBox(woodMain, 0, bh * 0.55, 0, bw, bh, 62 * u);
      baseBox('fabric-crimson', 0, bh * 1.08, 6 * u, bw * 0.9, 6 * u, 44 * u);
      if (allowMid) {
        emitBoxTo(getMid, 'plaster', 0, bh * 1.18, -18 * u, bw * 0.78, 7 * u, 16 * u);
        emitBoxTo(getMid, woodMain, 0, bh * 1.2, -30 * u, bw * 1.02, 30 * u, 5 * u);
      }
      return true;
    }

    case 'chest': {
      const woodMain = resolveWoodSurface(materialStyle);
      const metalKey: AtlasThreeSurfaceKey =
        resolved.variant?.id === 'reisekiste' ? 'iron-dark' : 'gold-accent';
      const cw = 52 * u * widthScale;
      const ch = 28 * u * heightScale;
      const cd = 34 * u;
      baseBox(woodMain, 0, ch * 0.46, 0, cw, ch * 0.78, cd);
      if (allowMid) {
        emitBoxTo(getMid, woodMain, 0, ch * 0.92, 0, cw * 1.02, ch * 0.24, cd * 1.02);
        emitBoxTo(getMid, metalKey, -cw * 0.32, ch * 0.56, 0, 4.5 * u, ch * 0.92, cd * 1.06);
        emitBoxTo(getMid, metalKey, cw * 0.32, ch * 0.56, 0, 4.5 * u, ch * 0.92, cd * 1.06);
      }
      if (allowHigh) {
        emitBoxTo(getNear, metalKey, 0, ch * 0.74, cd * 0.52, 8 * u, 9 * u, 3 * u);
      }
      aoDiscs.push({ x, y: elev + 0.14, z, radius: cw * 0.65 });
      return true;
    }

    case 'rug': {
      const rw = 86 * u * widthScale;
      const rd = 54 * u;
      baseBox('fabric-crimson', 0, 0.9 * u, 0, rw, 1.8 * u, rd);
      if (allowMid) {
        emitBoxTo(getMid, 'gold-accent', 0, 1.3 * u, 0, rw * 0.88, 1.2 * u, rd * 0.84);
      }
      return true;
    }

    case 'lamp': {
      const lh = 42 * u * heightScale;
      const colKey = resolveStoneSurface(materialStyle);
      baseBox(colKey, 0, lh * 0.45, 0, 8 * u * widthScale, lh * 0.9, 8 * u * widthScale);
      baseGeo('flame', new THREE.OctahedronGeometry(5.5 * u, 0), 0, lh + 4 * u, 0);
      if (allowMid) {
        emitBoxTo(getMid, 'iron-dark', 0, lh * 0.92, 0, 14 * u * widthScale, 5 * u, 14 * u * widthScale);
      }
      if (allowHigh) {
        emitBoxTo(getNear, colKey, 0, 3 * u, 0, 14 * u * widthScale, 6 * u, 14 * u * widthScale);
      }
      torches.push({
        id,
        position: new THREE.Vector3(x, elev + lh + 6 * u, z),
        radius: Math.max(130, 420 * u),
      });
      return true;
    }

    case 'stairs': {
      const stairW = 36 * u * widthScale;
      const runLen = 68 * u;
      const treadKey: AtlasThreeSurfaceKey = materialStyle === 'timber' ? 'wood' : 'wall';
      const trimKey: AtlasThreeSurfaceKey = materialStyle === 'timber' ? 'wood-dark' : 'rock';
      const steps = allowMid ? 8 : 4;
      const riseTotal =
        (opts.stairRiseTotal && opts.stairRiseTotal > 1 ? opts.stairRiseTotal : 32 * u) *
        heightScale;
      const treadH = riseTotal / steps;
      const treadD = runLen / steps;
      for (let si = 0; si < steps; si += 1) {
        const sy = (si + 0.5) * treadH;
        const sz = -runLen * 0.5 + (si + 0.5) * treadD;
        baseBox(treadKey, 0, sy, sz, stairW, treadH * 0.95, treadD * 1.06);
      }
      if (allowMid) {
        for (const side of [-1, 1]) {
          emitBoxTo(
            getMid,
            trimKey,
            side * (stairW * 0.5 + 1.5 * u),
            riseTotal * 0.5,
            0,
            3 * u,
            riseTotal * 0.35,
            runLen * 1.04,
          );
        }
      }
      aoDiscs.push({ x, y: elev + 0.14, z, radius: 40 * u * widthScale });
      return true;
    }

    case 'altar': {
      const aw = 68 * u * widthScale;
      const ah = 26 * u * heightScale;
      const stoneKey = resolveStoneSurface(materialStyle);
      baseBox(stoneKey, 0, 5 * u, 0, aw * 1.24, 10 * u, 50 * u);
      baseBox('wall', 0, ah * 0.65, 0, aw, ah * 0.72, 34 * u);
      aoDiscs.push({ x, y: elev + 0.14, z, radius: aw * 0.75 });
      if (allowMid) {
        emitGeoTo(getMid, 'iron-dark', new THREE.CylinderGeometry(8 * u, 5 * u, 8 * u, 8), 0, ah + 6 * u, 0);
        emitGeoTo(getMid, 'flame', new THREE.OctahedronGeometry(4.8 * u, 0), 0, ah + 13 * u, 0);
      }
      if (allowHigh) {
        emitBoxTo(getNear, 'gold-accent', 0, ah * 1.02, 16 * u, aw * 0.84, 3 * u, 3 * u);
        emitBoxTo(getNear, 'fabric-crimson', 0, ah * 1.04, 0, aw * 0.36, 2 * u, 36 * u);
        torches.push({
          id: `${id}:altar`,
          position: new THREE.Vector3(x, elev + ah + 15 * u, z),
          radius: Math.max(120, 260 * u),
        });
      }
      return true;
    }
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-reference-image.ts:16

```ts
export type AtlasThreeReferenceImageSyncInput = {
  readonly layer: AtlasReferenceImageLayer | null | undefined;
  readonly resolvedUrl: string | null;
  readonly isPlayerView: boolean;
  readonly isSatelliteTopDown: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-reference-image.ts:23

```ts
export class AtlasThreeReferenceImageLayer {
  readonly group = new THREE.Group();
  private readonly loader = new THREE.TextureLoader();
  private readonly onReady: (() => void) | undefined;
  private mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private texture: THREE.Texture | null = null;
  private loadedUrl: string | null = null;
  private loadingUrl: string | null = null;
  private failedUrl: string | null = null;
  private latestLayer: AtlasReferenceImageLayer | null = null;
  private loadSeq = 0;
  private contextLost = false;
  private disposed = false;
  private disposedCount = 0;
  private maxAnisotropy = 1;

  constructor(options?: { readonly onReady?: () => void; readonly maxAnisotropy?: number }) {
    this.group.name = 'atlas3:reference-image-non-canonical';
    this.onReady = options?.onReady;
    this.maxAnisotropy = Math.max(1, Math.min(8, options?.maxAnisotropy ?? 1));
    this.loader.setCrossOrigin('use-credentials');
  }

  getDisposedCount(): number {
    return this.disposedCount;
  }

  private clearMesh(): void {
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh = null;
      this.disposedCount += 1;
    }
    if (this.texture) {
      this.texture.dispose();
      this.texture = null;
      this.loadedUrl = null;
      this.disposedCount += 1;
    }
  }

  sync(input: AtlasThreeReferenceImageSyncInput): void {
    if (this.disposed) return;
    const visible = shouldRenderReferenceImageLayer({
      layer: input.layer,
      isPlayerView: input.isPlayerView,
      isSatelliteTopDown: input.isSatelliteTopDown,
    });
    if (!visible || !input.layer || !input.resolvedUrl) {
      this.group.visible = false;
      this.loadSeq += 1;
      this.loadingUrl = null;
      this.latestLayer = null;
      this.clearMesh();
      return;
    }

    const layer = input.layer;
    const url = input.resolvedUrl;
    this.latestLayer = layer;
    this.group.visible = true;

    if (this.contextLost) return;

    if (this.loadedUrl === url && this.texture) {
      this.applyTransform(layer, this.texture);
      return;
    }
    // Avoid infinite retry storms on permanently failing / 403 / 404 URLs.
    if (this.failedUrl === url) {
      return;
    }
    if (this.loadingUrl === url) {
      return;
    }

    // URL changed: clear previous texture so texture A is never stretched with B's transform.
    this.failedUrl = null;
    this.clearMesh();
    this.loadSeq += 1;
    const seq = this.loadSeq;
    this.loadingUrl = url;
    this.loader.load(
      url,
      (tex) => {
        if (this.disposed || this.contextLost || seq !== this.loadSeq) {
          tex.dispose();
          return;
        }
        this.loadingUrl = null;
        this.failedUrl = null;
        this.clearMesh();
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.maxAnisotropy;
        tex.needsUpdate = true;
        this.texture = tex;
        this.loadedUrl = url;
        this.applyTransform(this.latestLayer ?? layer, tex);
        this.onReady?.();
      },
      undefined,
      () => {
        if (seq === this.loadSeq) {
          this.loadingUrl = null;
          this.failedUrl = url;
          this.clearMesh();
        }
      },
    );
  }

  private applyTransform(layer: AtlasReferenceImageLayer, tex: THREE.Texture | null): void {
    if (!this.mesh) {
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: layer.opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'atlas3:reference-image-plane';
      mesh.renderOrder = -2;
      mesh.raycast = () => undefined; // Strictly non-pickable reference layer.
      this.mesh = mesh;
      this.group.add(mesh);
    } else if (tex && this.mesh.material.map !== tex) {
      this.mesh.material.map = tex;
      this.mesh.material.needsUpdate = true;
    }

    const img = tex?.image as { width?: number; height?: number } | undefined;
    const aspect =
      img && typeof img.width === 'number' && typeof img.height === 'number' && img.height > 0
        ? img.width / img.height
        : 1;
    const baseSize = 600 * layer.scale;
    const width = aspect >= 1 ? baseSize : baseSize * aspect;
    const depth = aspect >= 1 ? baseSize / aspect : baseSize;

    this.mesh.position.set(layer.x, 0.05, layer.y);
    this.mesh.rotation.set(0, -(layer.rotationDeg * Math.PI) / 180, 0);
    this.mesh.scale.set(width, 1, depth);
    this.mesh.material.opacity = layer.opacity;
  }

  handleContextLost(): void {
    this.contextLost = true;
    this.loadSeq += 1;
    this.loadingUrl = null;
    this.failedUrl = null;
    this.clearMesh();
  }

  handleContextRestored(): void {
    this.contextLost = false;
    this.failedUrl = null;
  }

  dispose(): void {
    this.disposed = true;
    this.loadSeq += 1;
    this.loadingUrl = null;
    this.failedUrl = null;
    this.latestLayer = null;
    this.clearMesh();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-road-spline-preview.ts:25

```ts
export type AtlasThreeRoadSplinePreviewSpec = SolavisRoadSplinePreviewSpec;
```

### src/infrastructure/world/atlas-three/atlas-three-road-spline-preview.ts:33

```ts
export function buildCommittedSplineRoadExtrasGroup(input: {
  readonly doc: UnifiedCanvasDoc;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly waterLevel: number;
  readonly cobbleTexture?: THREE.Texture | null;
  readonly activeFloorLevel?: number | null;
  readonly hideRoads?: boolean;
}): THREE.Group | null {
  if (input.hideRoads) return null;
  const activeFl = typeof input.activeFloorLevel === 'number' ? Math.round(input.activeFloorLevel) : null;
  const roads: SolavisCommittedSplineRoadInput[] = [];
  for (const s of input.doc.strokes) {
    if (!s.roadMeta || s.points.length < 2) continue;
    if (activeFl !== null && (typeof s.floorLevel === 'number' ? Math.round(s.floorLevel) : 0) !== activeFl) {
      continue;
    }
    roads.push({
      id: s.id,
      points: s.points,
      widthWu: s.width,
      verge: s.roadMeta.verge,
      bridgeSpans: s.roadMeta.bridgeSpans,
    });
  }
  if (roads.length === 0) return null;

  return buildSolavisCommittedSplineRoadsGroup({
    roads,
    sampleY: input.sampleY,
    waterLevel: input.waterLevel,
    castShadows: input.presetId === 'high',
    enableAlleyTrees: input.presetId !== 'lite',
    createAlleyTreeAssets: () => ({
      trunkGeo: buildBranchedTreeTrunk('broadleaf'),
      crownGeo: buildFoliageCardCrown('broadleaf'),
      crownMat: createFoliageMaterial('broadleaf', 0xdde6c8),
    }),
    cobbleTexture: input.cobbleTexture ?? null,
    groupName: 'atlas3:committed-spline-road-extras',
  });
}
```

### src/infrastructure/world/atlas-three/atlas-three-road-spline-preview.ts:76

```ts
export function disposeCommittedSplineRoadExtrasGroup(group: THREE.Group | null): void {
  disposeSolavisCommittedSplineRoadsGroup(group);
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts:44

```ts
export type AtlasThreeRuntimeFxSyncParams = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly indoor: boolean;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly terraConaEnabled: boolean;
  readonly mapScale: 'world' | 'settlement' | 'interior';
  readonly camera: THREE.Camera;
  readonly width: number;
  readonly height: number;
  readonly elapsedSec: number;
  readonly dtSec?: number;
  readonly weather?: 'clear' | 'rain' | 'storm';
  readonly fogPreset?: 'none' | 'mist' | 'dense';
  readonly viewSpan?: number;
  readonly pitchRad?: number;
  readonly shadowHalf?: number;
  readonly sun?: THREE.DirectionalLight;
  readonly focusX?: number;
  readonly focusZ?: number;
  readonly terrainRevKey?: string;
  readonly sampleGroundY?: (x: number, z: number) => number;
  readonly mountedForestBubble?: MountedForestBubbleState | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts:76

```ts
export class AtlasThreeRuntimeFx {
  private ibl: AtlasThreeIblController;
  private readonly postFx: AtlasThreePostFx;
  private readonly mistLayer: AtlasThreeMistLayer;
  private readonly nightLights: AtlasThreeNightLightsLayer;
  private readonly nahzoomFx: AtlasThreeNahzoomFx;
  private readonly landmarkFx: AtlasThreeLandmarkFx;
  private readonly fusaiVolcano: AtlasThreeVolcanoLandmark;
  private readonly worldFoliage: AtlasThreeTerraConaWorldFoliage;
  private readonly octahedralForest: AtlasThreeOctahedralForest;
  private readonly grassTufts: AtlasThreeGrassTufts;
  private readonly dynRes: SolavisDynamicResolutionController;
  private readonly csmClouds: AtlasThreeCsmAndCloudController;
  private readonly onReady: () => void;
  private readonly sunDirScratch = new THREE.Vector3();
  private readonly sunColorScratch = new THREE.Color();
  readonly audio = new SolavisAudio({ muted: true, muteOnHidden: true });
  readonly stage = new SolavisStage({ audio: this.audio });
  private lastAudioIndoor = false;
  private lastAudioWeather: 'clear' | 'rain' | 'storm' = 'clear';
  private lastAudioSignature = '';
  private lastLightingMode: AtlasThreeLightingMode = 'day';
  private lastFocusX = 820;
  private lastFocusZ = 620;
  private readonly softwareWebGlInitial: boolean;
  private softwareWebGl: boolean;
  private dynResWasEnabled = false;
  private prevFrameEligibleForDynRes = false;
  private disposed = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly envRig: AtlasThreeEnvironmentRig,
    onReady: () => void,
  ) {
    this.softwareWebGl = detectSoftwareWebGlRenderer(renderer);
    this.softwareWebGlInitial = this.softwareWebGl;
    const daySpec = OUTDOOR_LIGHTING.day;
    const fallbackRT = createSolavisGroundBounceEnvTarget(renderer, {
      skyZenith: daySpec.skyZenith,
      skyHorizon: daySpec.skyHorizon,
      biomeTintHex: '#6e874a',
      timeOfDay: 'day',
      sunDirection: daySpec.sunDir,
    });
    scene.environment = fallbackRT.texture;
    scene.environmentIntensity = 0.76;
    this.ibl = createAtlasThreeIblController(fallbackRT.texture, fallbackRT);
    this.ibl.loadHdri(renderer, scene, onReady);

    this.postFx = new AtlasThreePostFx(renderer, scene);
    this.mistLayer = new AtlasThreeMistLayer();
    this.nightLights = new AtlasThreeNightLightsLayer();
    this.nahzoomFx = new AtlasThreeNahzoomFx();
    this.landmarkFx = new AtlasThreeLandmarkFx();
    this.fusaiVolcano = new AtlasThreeVolcanoLandmark();
    this.onReady = onReady;
    this.worldFoliage = new AtlasThreeTerraConaWorldFoliage();
    this.octahedralForest = new AtlasThreeOctahedralForest();
    this.grassTufts = new AtlasThreeGrassTufts();
    // Start disabled so constructor never overrides an initial `lite` or `indoor` DPR cap.
    this.dynRes = new SolavisDynamicResolutionController(renderer, {
      qualityTier: 'high',
      enabled: false,
      isSoftwareWebGl: this.softwareWebGlInitial,
    });
    this.csmClouds = new AtlasThreeCsmAndCloudController();
    this.mistLayer.group.visible = false;
    this.nightLights.group.visible = false;
    this.nahzoomFx.group.visible = false;
    this.landmarkFx.group.visible = false;
    this.fusaiVolcano.group.visible = false;
    scene.add(
      this.mistLayer.group,
      this.nightLights.group,
      this.nahzoomFx.group,
      this.landmarkFx.group,
      this.fusaiVolcano.group,
      this.octahedralForest.group,
      this.grassTufts.group,
    );
    this.worldFoliage.attachToScene(scene);
  }

  private setPostFxShaderFlag(active: boolean): void {
    const val = active ? 1.0 : 0.0;
    if (this.envRig.skyMat.uniforms.uPostFxActive) {
      this.envRig.skyMat.uniforms.uPostFxActive.value = val;
    }
    if (this.envRig.waterMat.uniforms.uPostFxActive) {
      this.envRig.waterMat.uniforms.uPostFxActive.value = val;
    }
    if (this.envRig.meadowMat.uniforms.uPostFxActive) {
      this.envRig.meadowMat.uniforms.uPostFxActive.value = val;
    }
    if (this.envRig.gridMat.uniforms.uPostFxActive) {
      this.envRig.gridMat.uniforms.uPostFxActive.value = val;
    }
    this.octahedralForest.setPostFxActive(active);
  }

  syncAndRender(params: AtlasThreeRuntimeFxSyncParams): void {
    if (this.disposed) return;
    const isWorldTc = params.terraConaEnabled && params.mapScale === 'world';
    this.lastAudioIndoor = params.indoor;
    this.lastAudioWeather = params.weather ?? 'clear';
    this.audio.setQualityTier(mapAtlasPresetToSolavisTier(params.presetId));
    this.audio.attachCamera(params.camera);
    this.audio.syncListenerFromCamera(params.camera);
    if (!this.audio.getState().muted) {
      this.syncAudioLayers();
    }
    const viewSpan = params.viewSpan ?? 1200;
    const focusX = params.focusX ?? 0;
    const focusZ = params.focusZ ?? 0;
    const weather = params.weather ?? 'clear';
    const reducedMotion = detectPrefersReducedMotion();
    const tier = mapAtlasPresetToSolavisTier(params.presetId);
    const curves = evaluateAtlasViewCurves({
      presetId: params.presetId,
      viewSpan,
      pitchRad: params.pitchRad,
      political: params.political,
      topDown: params.topDown,
      indoor: params.indoor,
      reducedMotion,
    });
    // Keep indoor DPR cap under `applyRuntimeScaleQualityHints` authority (disable dynRes indoors/lite/SW).
    const enableDynRes = params.presetId !== 'lite' && !params.indoor && !this.softwareWebGl;
    this.dynRes.setQualityTier(tier);
    this.dynRes.setEnabled(enableDynRes);
    if (enableDynRes && !this.dynResWasEnabled) {
      this.dynRes.reset();
    }
    this.dynResWasEnabled = enableDynRes;
    this.ibl.syncLightingMode(this.scene, params.lightingMode, params.indoor);
    this.mistLayer.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      topDown: params.topDown,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      elapsedSec: params.elapsedSec,
      fogPreset: params.fogPreset,
      hazeFade: curves.hazeFade,
      reducedMotion,
    });
    this.nightLights.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      elapsedSec: params.elapsedSec,
    });
    this.nahzoomFx.sync({
      enabled: isWorldTc && !params.indoor,
      presetId: params.presetId,
      political: params.political,
      indoor: params.indoor,
      topDown: params.topDown,
      lightingMode: params.lightingMode,
      weather,
      viewSpan,
      focusX,
      focusZ,
      elapsedSec: params.elapsedSec,
    });
    this.landmarkFx.sync({
      enabled: isWorldTc && !params.indoor,
      presetId: params.presetId,
      political: params.political,
      indoor: params.indoor,
      lightingMode: params.lightingMode,
      weather,
      viewSpan,
      elapsedSec: params.elapsedSec,
    });
    this.fusaiVolcano.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      indoor: params.indoor,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      elapsedSec: params.elapsedSec,
      reducedMotion,
    });
    this.lastLightingMode = params.lightingMode;
    this.lastFocusX = focusX;
    this.lastFocusZ = focusZ;
    // Sync grass tufts before worldFoliage so legacy Focus Rug never builds on the same frame.
    const grassTier: SolavisQualityTier = this.softwareWebGl && tier === 'high' ? 'balanced' : tier;
    const grassCount = this.grassTufts.sync({
      enabled: isWorldTc && !params.indoor && params.presetId !== 'lite',
      political: params.political,
      indoor: params.indoor,
      topDown: params.topDown,
      qualityTier: grassTier,
      viewSpan,
      focusX,
      focusZ,
      elapsedSec: params.elapsedSec,
      terrainRevKey: params.terrainRevKey,
      sampleGroundY: params.sampleGroundY,
    });
    this.worldFoliage.setExternalGrassOverride(grassCount > 0);
    this.worldFoliage.sync({
      enabled: isWorldTc && !params.indoor,
      political: params.political,
      indoor: params.indoor,
      topDown: params.topDown,
      qualityTier: tier,
      viewSpan,
      focusX,
      focusZ,
      elapsedSec: params.elapsedSec,
      terrainRevKey: params.terrainRevKey,
      sampleGroundY: params.sampleGroundY,
      mountedForestBubble: params.mountedForestBubble,
    });
    const spec = params.indoor
      ? INDOOR_LIGHTING
      : (OUTDOOR_LIGHTING[params.lightingMode] ?? OUTDOOR_LIGHTING.day);
    this.sunDirScratch.set(spec.sunDir[0], spec.sunDir[1], spec.sunDir[2]).normalize();
    if (params.sun) this.sunColorScratch.copy(params.sun.color);
    else this.sunColorScratch.set(spec.sunColor);
    const sunIntensity = params.sun && params.sun.intensity > 0 ? params.sun.intensity : spec.sunIntensity;
    const csmRes = this.csmClouds.sync({
      scene: this.scene,
      camera: params.camera,
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      weather,
      indoor: params.indoor,
      political: params.political,
      topDown: params.topDown,
      viewSpan,
      pitchRad: params.pitchRad,
      shadowHalf: params.shadowHalf ?? Math.max(80, viewSpan * 0.8),
      focusX,
      focusZ,
      sunDir: this.sunDirScratch,
      sunColor: this.sunColorScratch,
      sunIntensity,
      dtSec: params.dtSec ?? 0.016,
      reducedMotion,
      softwareWebGl: this.softwareWebGl,
      waterMat: this.envRig.waterMat,
    });
    if (params.sun) {
      // `visible = false` excludes legacy sun from WebGLLights without clobbering `sun.intensity`.
      params.sun.visible = !csmRes.ownsSunLight;
      params.sun.castShadow = !csmRes.ownsSunLight;
    }
    this.postFx.sync({
      presetId: params.presetId,
      lightingMode: params.lightingMode,
      indoor: params.indoor,
      political: params.political,
      topDown: params.topDown,
      viewSpan,
      pitchRad: params.pitchRad,
      reducedMotion,
      weather,
      fog: params.fogPreset === 'mist' || params.fogPreset === 'dense' ? params.fogPreset : 'clear',
      camera: params.camera,
      width: params.width,
      height: params.height,
    });
    const usePostFx = this.postFx.isEnabled();
    this.setPostFxShaderFlag(usePostFx);
    const octActive = this.octahedralForest.sync({
      renderer: this.renderer,
      enabled: isWorldTc && !params.indoor && params.presetId !== 'lite',
      political: params.political,
      indoor: params.indoor,
      qualityTier: tier,
      samples: this.worldFoliage.getCachedImpostorSamples(),
      terrainRevKey: params.terrainRevKey ?? '',
      elapsedSec: params.elapsedSec,
      sunDirection: [this.sunDirScratch.x, this.sunDirScratch.y, this.sunDirScratch.z],
      sunColor: this.sunColorScratch,
      sunIntensity: Math.min(2.4, sunIntensity * 0.65),
      fogColor: spec.skyHorizon,
      fogDensity: curves.hazeFade * 0.00055,
      opacity: curves.impostorOpacity,
      postFxActive: usePostFx,
      bubble: params.mountedForestBubble ?? null,
      onReady: this.onReady,
    });
    this.worldFoliage.setExternalImpostorOverride(octActive);
    if (usePostFx) {
      this.renderPostFxWithSharpOverlays(params.camera, params.topDown);
      return;
    }
    this.setPostFxShaderFlag(false);
    this.renderer.render(this.scene, params.camera);
  }

  /**
   * Dedicated Post-PostFX overlay pass: keeps unoccluded gizmos/brushes and top-down tactical
   * grid unblurred & untinted while preserving depth occlusion in oblique 3D views.
   */
  private renderPostFxWithSharpOverlays(camera: THREE.Camera, topDown: boolean): void {
    const overlayNodes: THREE.Object3D[] = [];
    const addDepthFreeLeaves = (root: THREE.Object3D): void => {
      if (!root.visible) return;
      root.traverse((node) => {
        if (!node.visible) return;
        const mat = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!mat) return;
        const isDepthFree = Array.isArray(mat)
          ? mat.every((m) => m.depthTest === false)
          : mat.depthTest === false;
        if (isDepthFree) overlayNodes.push(node);
      });
    };
    const gridInOverlayPass = topDown && this.envRig.gridMesh.visible;
    if (gridInOverlayPass) overlayNodes.push(this.envRig.gridMesh);
    addDepthFreeLeaves(this.envRig.terrainBrush.group);
    addDepthFreeLeaves(this.envRig.roadSplinePreview.group);
    addDepthFreeLeaves(this.envRig.zonePropPreview.group);
    addDepthFreeLeaves(this.envRig.gizmoGroup);
    for (const child of this.scene.children) {
      if (child.visible && child.userData?.atlasPostFxOverlay === true) {
        child.traverse((node) => overlayNodes.push(node));
      }
    }
    if (overlayNodes.length === 0) {
      if (!this.postFx.render()) {
        this.setPostFxShaderFlag(false);
        this.renderer.render(this.scene, camera);
      }
      return;
    }
    const savedMasks: Array<{ readonly obj: THREE.Object3D; readonly mask: number }> = [];
    const savedCamMask = camera.layers.mask;
    const savedAutoClear = this.renderer.autoClear;
    const savedInfoAutoReset = this.renderer.info.autoReset;
    const savedBackground = this.scene.background;
    const prevGridPostFx = this.envRig.gridMat.uniforms.uPostFxActive?.value ?? 0;
    try {
      for (const node of overlayNodes) {
        savedMasks.push({ obj: node, mask: node.layers.mask });
        node.layers.set(1);
      }
      camera.layers.set(0);
      const rendered = this.postFx.render();
      if (!rendered) {
        this.setPostFxShaderFlag(false);
        camera.layers.mask = savedCamMask;
        for (const e of savedMasks) e.obj.layers.mask = e.mask;
        this.renderer.render(this.scene, camera);
        return;
      }
      if (gridInOverlayPass && this.envRig.gridMat.uniforms.uPostFxActive) {
        this.envRig.gridMat.uniforms.uPostFxActive.value = 0.0;
      }
      this.renderer.autoClear = false;
      this.renderer.info.autoReset = false;
      // Suppress color-background clearing during layer-1 overlay render so PostFX output stays intact.
      this.scene.background = null;
      this.renderer.clearDepth();
      camera.layers.set(1);
      this.renderer.render(this.scene, camera);
    } finally {
      this.scene.background = savedBackground;
      if (this.envRig.gridMat.uniforms.uPostFxActive) {
        this.envRig.gridMat.uniforms.uPostFxActive.value = prevGridPostFx;
      }
      for (const e of savedMasks) e.obj.layers.mask = e.mask;
      camera.layers.mask = savedCamMask;
      this.renderer.autoClear = savedAutoClear;
      this.renderer.info.autoReset = savedInfoAutoReset;
    }
  }

  noteNonFullRateFrame(): void {
    this.prevFrameEligibleForDynRes = false;
  }

  recordFrameTime(frameTimeMs: number, nowMs: number, eligible = true): boolean {
    if (this.disposed) return false;
    if (!eligible) {
      this.prevFrameEligibleForDynRes = false;
      return false;
    }
    const canSample = this.prevFrameEligibleForDynRes;
    this.prevFrameEligibleForDynRes = true;
    return canSample ? this.dynRes.recordFrame(frameTimeMs, nowMs) : false;
  }

  getDynamicResolutionSnapshot(): SolavisDynamicResolutionSnapshot {
    return this.dynRes.getSnapshot();
  }

  private syncAudioLayers(): void {
    if (this.disposed) return;
    const sig = `${this.lastAudioIndoor ? 'in' : 'out'}:${this.lastAudioWeather}`;
    if (sig === this.lastAudioSignature) return;
    this.lastAudioSignature = sig;
    const preset: SolavisAcousticPresetId = this.lastAudioIndoor ? 'wood_tavern' : 'open_sky';
    this.audio.setAcousticPreset(preset);
    this.audio.setBaseAmbience(
      this.lastAudioIndoor
        ? { id: 'atlas-base-hearth', sound: 'tavern_hearth', volume: 0.35 }
        : { id: 'atlas-base-wind', sound: 'wind', volume: 0.28 },
    );
    if (this.lastAudioWeather === 'rain') {
      this.audio.setEnvironmentalLayer({ id: 'atlas-rain', sound: 'rain', volume: 0.42 });
      this.audio.removeEnvironmentalLayer('atlas-storm-wind');
    } else if (this.lastAudioWeather === 'storm') {
      this.audio.setEnvironmentalLayer({ id: 'atlas-rain', sound: 'rain', volume: 0.65 });
      this.audio.setEnvironmentalLayer({ id: 'atlas-storm-wind', sound: 'wind', volume: 0.52 });
    } else {
      this.audio.removeEnvironmentalLayer('atlas-rain');
      this.audio.removeEnvironmentalLayer('atlas-storm-wind');
    }
  }

  setAudioMuted(muted: boolean): void {
    if (this.disposed) return;
    this.audio.setMuted(muted);
    if (!muted) {
      this.lastAudioSignature = '';
      this.syncAudioLayers();
    }
  }

  setAudioMasterVolume(volume: number): void {
    if (this.disposed) return;
    this.audio.setMasterVolume(volume);
  }

  getAudioState(): SolavisAudioSnapshot {
    return this.audio.getState();
  }

  applySolavisStage(stage: SolavisStageSnapshot, camera?: THREE.Camera | null): void {
    if (this.disposed) return;
    const prefersReducedMotion = detectPrefersReducedMotion();
    this.stage.setEntities(stage.entities);
    this.stage.setFocusSubjects(stage.focus);
    this.stage.setRevealLevel(stage.revealLevel, {
      durationMs: stage.revealTransitionMs,
      prefersReducedMotion,
    });
    this.stage.setMood(stage.moodId, {
      durationMs: 0,
      prefersReducedMotion: true,
      syncAudio: !this.audio.getState().muted,
    });
    const decision = this.stage.director.requestShot({
      presetId: stage.cameraPresetId,
      manual: true,
      prefersReducedMotion: true,
    });
    this.stage.takePreviewToProgram();
    this.stage.moods.applyToThreeScene({
      scene: this.scene,
      renderer: this.renderer,
    });
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = decision.shot.pose.fovDeg;
      camera.updateProjectionMatrix();
    }
  }

  hasActiveAnimatedFoliage(): boolean {
    return (
      !this.disposed &&
      !this.softwareWebGl &&
      (this.worldFoliage.hasActiveWindAnimation() ||
        this.octahedralForest.hasActiveWindAnimation() ||
        this.grassTufts.hasActiveWindAnimation())
    );
  }

  hasActiveAmbientAnimation(params: {
    readonly presetId: AtlasGraphicsPresetId;
    readonly political: boolean;
    readonly indoor: boolean;
    readonly topDown?: boolean;
    readonly weather?: 'clear' | 'rain' | 'storm';
  }): boolean {
    if (this.disposed || this.softwareWebGl || params.presetId === 'lite') return false;
    if (params.political || detectPrefersReducedMotion()) return false;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false;
    const hasWater = !params.indoor && !params.topDown && this.envRig.infiniteOcean.visible;
    const hasParticles = !params.indoor && (params.weather === 'rain' || params.weather === 'storm');
    return (
      hasWater ||
      hasParticles ||
      this.worldFoliage.hasActiveWindAnimation() ||
      this.octahedralForest.hasActiveWindAnimation() ||
      this.grassTufts.hasActiveWindAnimation() ||
      this.csmClouds.hasActiveCloudShadows()
    );
  }

  handleContextLost(): void {
    this.postFx.handleContextLost();
    this.nahzoomFx.handleContextLost();
    this.worldFoliage.handleContextLost();
    this.octahedralForest.handleContextLost();
    this.grassTufts.handleContextLost();
    this.csmClouds.handleContextLost();
    this.prevFrameEligibleForDynRes = false;
  }

  handleContextRestored(onReady: () => void): void {
    if (this.disposed) return;
    this.softwareWebGl = detectSoftwareWebGlRenderer(this.renderer);
    this.postFx.handleContextRestored();
    this.worldFoliage.handleContextRestored();
    this.octahedralForest.handleContextRestored();
    this.grassTufts.handleContextRestored();
    this.csmClouds.handleContextRestored();
    this.ibl.dispose(this.scene);
    try {
      const modeSpec = OUTDOOR_LIGHTING[this.lastLightingMode] ?? OUTDOOR_LIGHTING.day;
      const bounceTint = resolveTerraConaGroundBounceTint(this.lastFocusX, this.lastFocusZ);
      const fallbackRT = createSolavisGroundBounceEnvTarget(this.renderer, {
        skyZenith: modeSpec.skyZenith,
        skyHorizon: modeSpec.skyHorizon,
        biomeTintHex: bounceTint,
        timeOfDay: this.lastLightingMode,
        sunDirection: modeSpec.sunDir,
      });
      this.scene.environment = fallbackRT.texture;
      this.ibl = createAtlasThreeIblController(fallbackRT.texture, fallbackRT);
      this.ibl.loadHdri(this.renderer, this.scene, onReady);
    } catch {
      this.scene.environment = null;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.audio.dispose();
    this.dynRes.dispose();
    this.csmClouds.dispose();
    this.postFx.dispose();
    this.scene.remove(
      this.mistLayer.group,
      this.nightLights.group,
      this.nahzoomFx.group,
      this.landmarkFx.group,
      this.fusaiVolcano.group,
      this.octahedralForest.group,
      this.grassTufts.group,
    );
    this.octahedralForest.dispose();
    this.grassTufts.dispose();
    this.worldFoliage.detachFromScene(this.scene);
    this.worldFoliage.dispose();
    this.mistLayer.dispose();
    this.nightLights.dispose();
    this.nahzoomFx.dispose();
    this.landmarkFx.dispose();
    this.fusaiVolcano.dispose();
    this.ibl.dispose(this.scene);
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts:21

```ts
export type RuntimeTickContext = {
  readonly config: AtlasThreeRuntimeConfig;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly fx: AtlasThreeRuntimeFx;
  readonly sun: THREE.DirectionalLight;
  readonly lightingCache: { readonly lastShadowHalf: number };
  readonly lightingMode: AtlasThreeLightingMode;
  readonly atmosphereState: {
    readonly weather?: 'clear' | 'rain' | 'storm';
    readonly fogPreset?: 'none' | 'mist' | 'dense';
  } | null;
  readonly look: 'outdoor' | 'indoor';
  readonly deepIndoorFocus?: boolean;
  readonly worldMaps: readonly AtlasWorldSceneMapInput[];
  readonly doc: unknown;
  readonly disposed: boolean;
  rafId: number;
  readonly contextLost: boolean;
  readonly startTime: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly mapScale: AtlasMapScale;
  readonly terraCona: AtlasThreeTerraConaLayer | null;
  readonly terraConaEnabled: boolean;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly terraConaBuildingEdits: TerraConaBuildingEditsState | null;
  readonly terraConaSettlementCapital: string | null;
  readonly isPlayerView?: boolean;
  readonly onCameraChange?: (view: AtlasThreeCameraView) => void;
  readonly ensureScene: (dtSec?: number) => void;
  readonly ensureTerraConaLayer: () => void;
  readonly syncCameraAndLighting: (w: number, h: number, elapsedSec: number) => void;
  readonly updateSelectionGizmo: () => void;
  readonly emitProjectedPins: (w: number, h: number) => void;
  lastFrameMs: number;
  lastCameraNotifyMs: number;
  lastIdleRenderMs: number;
  lastRenderAtMs: number;
  lastFps: number;
  fpsSamples: number[];
  terraConaSyncAt: number;
  renderDirty: boolean;
  view: AtlasThreeCameraView;
  targetView: AtlasThreeCameraView;
  zoomAnchor: AtlasThreeZoomAnchor | null;
  flight: RuntimeFlight | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts:71

```ts
export function stepRuntimeFrame(ctx: RuntimeTickContext, now: number): void {
  const IDLE_RENDER_INTERVAL_MS = 250;
      if (ctx.contextLost || !ctx.doc) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const dtSec = Math.min(0.05, Math.max(0.001, (now - ctx.lastFrameMs) / 1000));
      ctx.lastFrameMs = now;

      const w = ctx.config.canvas.clientWidth;
      const h = ctx.config.canvas.clientHeight;
      if (w < 8 || h < 8) return;
      let resized = false;
      const dpr = ctx.renderer.getPixelRatio();
      if (
        ctx.config.canvas.width !== Math.floor(w * dpr) ||
        ctx.config.canvas.height !== Math.floor(h * dpr)
      ) {
        ctx.renderer.setSize(w, h, false);
        resized = true;
      }

      let cameraActive = false;
      if (ctx.flight) {
        cameraActive = true;
        const t = (now - ctx.flight.startMs) / ctx.flight.durationMs;
        ctx.view = interpolateAtlasThreeView(ctx.flight.from, ctx.flight.to, t);
        if (t >= 1) {
          ctx.view = ctx.flight.to;
          ctx.targetView = { ...ctx.view };
          ctx.flight = null;
          ctx.onCameraChange?.(ctx.view);
        } else if (now - ctx.lastCameraNotifyMs > 48) {
          ctx.lastCameraNotifyMs = now;
          ctx.onCameraChange?.(ctx.view);
        }
      } else {
        const aspect = w / Math.max(1, h);
        const anchorCtx = ctx.zoomAnchor
          ? {
              anchorWorld: ctx.zoomAnchor.anchorWorld,
              targetNdcX: ctx.zoomAnchor.targetNdcX,
              targetNdcY: ctx.zoomAnchor.targetNdcY,
              aspect,
              sampleFocusElevation:
                ctx.worldMaps.length > 0
                  ? (wx: number, wz: number) => ctx.multiMap.getActiveEditorElevationY(wx, wz)
                  : undefined,
            }
          : null;
        const damped = dampAtlasThreeView(ctx.view, ctx.targetView, dtSec, 12.5, anchorCtx);
        if (!damped.settled) {
          cameraActive = true;
          ctx.view = damped.next;
          if (now - ctx.lastCameraNotifyMs > 48) {
            ctx.lastCameraNotifyMs = now;
            ctx.onCameraChange?.(ctx.view);
          }
        } else {
          const changed =
            ctx.view.x !== damped.next.x ||
            ctx.view.z !== damped.next.z ||
            (ctx.view.y ?? 0) !== (damped.next.y ?? 0) ||
            ctx.view.span !== damped.next.span ||
            ctx.view.yawRad !== damped.next.yawRad ||
            ctx.view.pitchRad !== damped.next.pitchRad;
          // Always finalize both `view` and `targetView` to `damped.next` BEFORE clearing
          // `zoomAnchor` so the next frame never re-damps unanchored or suffers a Y jump!
          ctx.view = damped.next;
          ctx.targetView = { ...damped.next };
          ctx.zoomAnchor = null;
          if (changed) {
            cameraActive = true;
            ctx.onCameraChange?.(ctx.view);
          }
        }
      }

      const isPoliticalWorld =
        ctx.terraConaEnabled && ctx.mapScale === 'world' && ctx.terraConaMapStyle === 'political';
      const isIndoor = Boolean(ctx.look === 'indoor' || ctx.deepIndoorFocus);
      const isTopDown = ctx.view.mode === 'ortho-topdown';
      const needsFullRate =
        cameraActive ||
        resized ||
        ctx.renderDirty ||
        ctx.multiMap.hasPendingOpacityTransition() ||
        ctx.fx.hasActiveAmbientAnimation({
          presetId: ctx.presetId,
          political: isPoliticalWorld,
          indoor: isIndoor,
          topDown: isTopDown,
          weather: ctx.atmosphereState?.weather ?? 'clear',
        });
      if (!needsFullRate && now - ctx.lastIdleRenderMs < IDLE_RENDER_INTERVAL_MS) {
        ctx.fx.noteNonFullRateFrame();
        return;
      }
      ctx.renderDirty = false;
      ctx.lastIdleRenderMs = now;

      ctx.ensureScene(dtSec);
      ctx.syncCameraAndLighting(w, h, (now - ctx.startTime) * 0.001);
      ctx.terraConaSyncAt = stepAtlasThreeTerraConaSync({
        now,
        lastSyncAt: ctx.terraConaSyncAt,
        terraConaEnabled: ctx.terraConaEnabled,
        terraCona: ctx.terraCona,
        mapScale: ctx.mapScale,
        view: ctx.view,
        presetId: ctx.presetId,
        terraConaSettlementCapital: ctx.terraConaSettlementCapital,
        terraConaBuildingEdits: ctx.terraConaBuildingEdits,
        terraConaMapStyle: ctx.terraConaMapStyle,
        isPlayerView: ctx.isPlayerView ?? true,
        hasWorldMaps: ctx.worldMaps.length > 0,
        multiMap: ctx.multiMap,
        sampleReliefElevation: (x, z) => sampleTerraConaReliefElevation(x, z),
        ensureTerraConaLayer: () => ctx.ensureTerraConaLayer(),
        isDisposed: () => ctx.disposed,
        onChanged: (gizmoRefresh) => {
          if (gizmoRefresh) ctx.updateSelectionGizmo();
          ctx.renderDirty = true;
        },
      });
      const mountedForestObj = ctx.terraCona?.group.getObjectByName('atlas3:terra-cona-regional-forests');
      const mountedForestBubble =
        (mountedForestObj?.userData?.bubble as
          | { active: boolean; centerX: number; centerZ: number; innerR: number; outerR: number }
          | undefined) ?? { active: false, centerX: 0, centerZ: 0, innerR: 0, outerR: 0 };
      ctx.fx.syncAndRender({
        presetId: ctx.presetId,
        lightingMode: ctx.lightingMode,
        indoor: isIndoor,
        political: isPoliticalWorld,
        topDown: isTopDown,
        terraConaEnabled: ctx.terraConaEnabled,
        mapScale: ctx.mapScale,
        camera: ctx.camera,
        width: w,
        height: h,
        elapsedSec: (now - ctx.startTime) * 0.001,
        dtSec,
        weather: ctx.atmosphereState?.weather ?? 'clear',
        fogPreset: ctx.atmosphereState?.fogPreset ?? 'none',
        viewSpan: ctx.view.span,
        pitchRad: ctx.view.pitchRad,
        shadowHalf: ctx.lightingCache.lastShadowHalf,
        sun: ctx.sun,
        focusX: ctx.view.x,
        focusZ: ctx.view.z,
        terrainRevKey: ctx.worldMaps.length > 0 ? (ctx.multiMap.worldTerrain.getRevisionKey() ?? '') : '',
        sampleGroundY:
          ctx.worldMaps.length > 0
            ? (x, z) => {
                const e = ctx.multiMap.worldTerrain.sampleElevation(x, z);
                return Number.isFinite(e) ? e : sampleTerraConaReliefElevation(x, z);
              }
            : (x, z) => sampleTerraConaReliefElevation(x, z),
        mountedForestBubble,
      });
      if (ctx.lastRenderAtMs > 0) {
        const dt = now - ctx.lastRenderAtMs;
        if (dt > 0 && dt < 250) {
          ctx.fx.recordFrameTime(dt, now, needsFullRate && !resized);
          ctx.fpsSamples.push(1000 / dt);
          if (ctx.fpsSamples.length > 45) ctx.fpsSamples.shift();
          let sum = 0;
          for (const s of ctx.fpsSamples) sum += s;
          ctx.lastFps = Math.round((sum / ctx.fpsSamples.length) * 10) / 10;
        } else {
          ctx.fx.noteNonFullRateFrame();
        }
      }
      ctx.lastRenderAtMs = now;
      ctx.emitProjectedPins(w, h);
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts:63

```ts
export type RuntimeSceneSyncContext = {
  readonly config: AtlasThreeRuntimeConfig;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly root: THREE.Group;
  readonly midDetailGroup: THREE.Group;
  readonly nearDetailGroup: THREE.Group;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly envRig: AtlasThreeEnvironmentRig;
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly fill: THREE.DirectionalLight;
  readonly rainSystem: AtlasThreeRainSystem;
  readonly referenceImageLayer: AtlasThreeReferenceImageLayer;
  readonly lightingCache: LightingSyncCache;
  readonly groundPlane: THREE.Plane;
  readonly tmpHorizon: THREE.Color;
  readonly tmpMist: THREE.Color;
  readonly sceneBg: THREE.Color;
  readonly sceneFog: THREE.FogExp2;
  readonly worldMaps: readonly AtlasWorldSceneMapInput[];
  readonly worldSources: Map<string, AtlasThreeWorldMapSource>;
  readonly focusTargetMapId: string | null;
  readonly doc: UnifiedCanvasDoc | null;
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly presetId: AtlasGraphicsPresetId;
  readonly seed: string;
  readonly hideRoofs: boolean;
  readonly hideRoads: boolean;
  readonly activeFloorLevel: number | null;
  readonly isPlayerView: boolean;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly atmosphereState: AtlasAtmosphereState | null;
  readonly styleMode: AtlasThreeStyleMode;
  readonly showGrid: boolean;
  readonly pins: readonly AtlasMapPin[];
  readonly selectedId: string | null;
  readonly selectedTerraConaBuildingId: string | null;
  readonly gizmoVisible: boolean;
  readonly streamingAuthScopeKey: string;
  readonly terraCona: AtlasThreeTerraConaLayer | null;
  readonly terraConaEnabled: boolean;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly referenceImageState: AtlasReferenceImageLayer | null;
  readonly referenceImageUrl: string | null;
  readonly view: AtlasThreeCameraView;
  readonly onProjectedPins?: (pins: readonly AtlasThreeProjectedPin[]) => void;
  readonly getMaterial: (key: AtlasThreeSurfaceKey, seedOverride?: string) => THREE.Material;
  readonly getWorldCameraState: () => AtlasWorldCameraState;
  readonly computeEffectiveLodSpan: () => { readonly span: number; readonly scale: AtlasMapScale };
  readonly applyLodTierVisibility: () => void;
  readonly applyScaleQualityHints: (forceIndoor?: boolean) => void;
  readonly applyStyleToMaterials: (applyToMultiMap?: boolean) => void;
  readonly applyTerraConaWorldOverride: () => void;
  readonly updateSelectionGizmo: () => void;
  readonly syncActiveCamera: (w: number, h: number) => { readonly rig: ReturnType<typeof buildAtlasThreeCameraRig> };
  zoomAnchor: import('./atlas-three-camera-ops').AtlasThreeZoomAnchor | null;
  renderDirty: boolean;
  readonly clearRoot: () => void;
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  fogOverlayHandle: AtlasThreeFogOverlayHandle | null;
  plan: AtlasThreeScenePlan | null;
  worldScenePlan: AtlasWorldScenePlan | null;
  lastReportedEditorMapId: string | null | undefined;
  deepIndoorFocus: boolean;
  needReapplyTerraConaOverride: boolean;
  clearRootCount: number;
  lodTier: AtlasGeometryLodTier;
  scatterInstanceCount: number;
  singleDocMaxElevation: number;
  sceneKey: string;
  lastPinEmitKey: string;
  pickables: THREE.Mesh[];
  scatterTierMeshes: AtlasThreeScatterTierMesh[];
  smokePuffs: AtlasThreeSmokePuff[];
  torchLights: AtlasThreeTorchLight[];
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts:142

```ts
export function clearRuntimeRoot(ctx: RuntimeSceneSyncContext): void {
    if (ctx.fogOverlayHandle) {
      ctx.fogOverlayHandle.dispose();
      ctx.fogOverlayHandle = null;
    }
    if (ctx.root.children.length > 0) {
      ctx.clearRootCount += 1;
    }
    const disposeGroupChildren = (group: THREE.Group): void => {
      for (const child of [...group.children]) {
        group.remove(child);
        if (child instanceof THREE.Group) {
          if (child.name === 'atlas3:committed-spline-road-extras') {
            disposeCommittedSplineRoadExtrasGroup(child);
          }
          disposeGroupChildren(child);
          continue;
        }
        if (child instanceof THREE.InstancedMesh) {
          if (child.userData.ownsGeometry) child.geometry.dispose();
          if (child.userData.ownsMaterial) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) m.dispose();
          }
          child.dispose();
          continue;
        }
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (child.userData.ownsMaterial) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) m.dispose();
          }
        }
        if (child instanceof THREE.PointLight) child.dispose();
      }
    };
    disposeGroupChildren(ctx.root);
    ctx.smokePuffs.length = 0;
    ctx.torchLights.length = 0;
    ctx.pickables.length = 0;
    ctx.scatterTierMeshes.length = 0;
    ctx.scatterInstanceCount = 0;
    ctx.plan = null;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts:313

```ts
export function ensureRuntimeMultiMapScene(ctx: RuntimeSceneSyncContext, dtSec?: number): void {
    if (ctx.worldMaps.length > 0) {
      // SWS-04 + Phase 1/2 Multi-Map Scene Graph: shared chunked world terrain +
      // smooth `detailWeight` crossfade with ZERO clearRoot() calls during zoom/navigation.
      ctx.root.visible = false;
      ctx.multiMap.rootGroup.visible = true;
      if (ctx.needReapplyTerraConaOverride) {
        ctx.needReapplyTerraConaOverride = false;
        ctx.applyTerraConaWorldOverride();
      }
      const w = Math.max(1, ctx.config.canvas.clientWidth || 1280);
      const h = Math.max(1, ctx.config.canvas.clientHeight || 800);
      const camState = ctx.getWorldCameraState();
      const streamingBudget = resolveAtlasStreamingBudget(ctx.presetId, ctx.worldMaps.length);
      const nextPlan = buildAtlasWorldScenePlan({
        maps: ctx.worldMaps,
        camera: camState,
        viewportPx: { width: w, height: h },
        previousPlan: ctx.worldScenePlan,
        focusTargetMapId: ctx.focusTargetMapId,
        config: {
          maxActiveMaps: streamingBudget.maxActiveMaps,
          sseRefinePx: streamingBudget.sseRefinePx,
          sseCoarsenPx: streamingBudget.sseCoarsenPx,
          sseReplaceParentPx: streamingBudget.sseReplaceParentPx,
        },
      });
      ctx.worldScenePlan = nextPlan;
      if (nextPlan.activeEditorMapId !== ctx.lastReportedEditorMapId) {
        ctx.lastReportedEditorMapId = nextPlan.activeEditorMapId;
        ctx.config.onActiveEditorMapChange?.(nextPlan.activeEditorMapId);
      }
      // Editor look/scale may stay outdoor/world while SWS focuses an indoor child map —
      // derive indoor from the active editor source (Gastraum path).
      const activeSrc = nextPlan.activeEditorMapId
        ? ctx.worldSources.get(nextPlan.activeEditorMapId)
        : undefined;
      const indoorFocus =
        activeSrc?.look === 'indoor' ||
        activeSrc?.mapScale === 'interior' ||
        ctx.look === 'indoor' ||
        ctx.mapScale === 'interior';
      if (ctx.deepIndoorFocus !== indoorFocus) {
        ctx.deepIndoorFocus = indoorFocus;
        ctx.applyScaleQualityHints(indoorFocus);
      } else if (indoorFocus) {
        ctx.deepIndoorFocus = true;
      }
      const lodCtx = ctx.computeEffectiveLodSpan();
      ctx.lodTier = resolveAtlasGeometryLodTier(lodCtx.span, lodCtx.scale, ctx.presetId, ctx.lodTier);
      ctx.multiMap.sync({
        scenePlan: nextPlan,
        sources: ctx.worldSources,
        presetId: ctx.presetId,
        hideRoofs: ctx.hideRoofs,
        hideRoads: ctx.hideRoads,
        viewSpan: ctx.view.span,
        camera: camState,
        viewportPx: { width: w, height: h },
        dtSec,
        // Pause Visumaxx chunk rebuilds + hide landmass while fully indoors (FPS).
        suspendWorldTerrain: indoorFocus,
        activeFloorLevel: ctx.activeFloorLevel,
        lodTier: ctx.lodTier,
        isPlayerView: ctx.isPlayerView,
        authScopeKey: ctx.streamingAuthScopeKey,
        streamingBudget,
      });
      ctx.applyStyleToMaterials(true);
      syncRuntimeCommittedSplineRoads(ctx, ctx.multiMap.worldTerrain.getSource()?.waterLevel ?? 0);
      syncRuntimeCommittedStreetProps(ctx);
      ctx.updateSelectionGizmo();
      return;
    }

}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts:390

```ts
export function ensureRuntimeSingleDocScene(ctx: RuntimeSceneSyncContext, key: string, effectiveHideRoofs: boolean): void {

    ctx.clearRoot();
    const warmWindows = true;
    const plan = buildAtlasThreeScenePlan(ctx.doc, {
      mapScale: ctx.mapScale,
      look: ctx.look,
      span: ctx.view.span,
      presetId: ctx.presetId,
      seed: ctx.seed,
      hideRoofs: effectiveHideRoofs,
      hideRoads: ctx.hideRoads,
      warmWindows,
      activeFloorLevel: ctx.mapScale === 'interior' ? ctx.activeFloorLevel : null,
      isPlayerView: ctx.isPlayerView,
    });

    const mounted = mountAtlasThreeSingleDocScene({
      plan,
      root: ctx.root,
      midDetailGroup: ctx.midDetailGroup,
      nearDetailGroup: ctx.nearDetailGroup,
      pickables: ctx.pickables,
      scatterTierMeshes: ctx.scatterTierMeshes,
      smokePuffs: ctx.smokePuffs,
      torchLights: ctx.torchLights,
      getMaterial: (surfaceKey) => ctx.getMaterial(surfaceKey),
      waterMat: ctx.envRig.waterMat,
      aoMat: ctx.envRig.aoMat,
      mistMat: ctx.envRig.mistMat,
      haloMat: ctx.envRig.haloMat,
      presetId: ctx.presetId,
      deepIndoorFocus: ctx.deepIndoorFocus,
      look: ctx.look,
      lightingMode: ctx.lightingMode,
      isPlayerView: ctx.isPlayerView,
    });
    ctx.lodTier = resolveAtlasGeometryLodTier(ctx.view.span, ctx.mapScale, ctx.presetId, ctx.lodTier);
    ctx.scatterInstanceCount += mounted.scatterInstanceCount;
    syncRuntimeCommittedSplineRoads(ctx, plan.waterLevel);
    syncRuntimeCommittedStreetProps(ctx);
    ctx.applyLodTierVisibility();
    ctx.plan = plan;
    ctx.fogOverlayHandle = mounted.fogOverlayHandle;
    ctx.sceneKey = key;
    ctx.applyStyleToMaterials();
    ctx.updateSelectionGizmo();
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts:439

```ts
export function syncRuntimeActiveCamera(
  ctx: RuntimeSceneSyncContext,w: number, h: number): {
    readonly rig: ReturnType<typeof buildAtlasThreeCameraRig>;
  } {
    const aspect = w / Math.max(1, h);
    const sampledY =
      ctx.worldMaps.length > 0 ? ctx.multiMap.getActiveEditorElevationY(ctx.view.x, ctx.view.z) : 0;
    const activeY =
      ctx.zoomAnchor && Number.isFinite(ctx.view.y) ? ctx.view.y! : sampledY;
    ctx.groundPlane.constant = -activeY;
    const rig = buildAtlasThreeCameraRig({ ...ctx.view, y: activeY }, aspect);
    if (rig.perspective) {
      const cam =
        ctx.camera instanceof THREE.PerspectiveCamera
          ? ctx.camera
          : new THREE.PerspectiveCamera();
      cam.fov = rig.fovYDeg;
      cam.aspect = aspect;
      cam.near = rig.near;
      cam.far = rig.far;
      ctx.camera = cam;
    } else {
      const cam =
        ctx.camera instanceof THREE.OrthographicCamera
          ? ctx.camera
          : new THREE.OrthographicCamera();
      cam.left = -rig.halfWidth;
      cam.right = rig.halfWidth;
      cam.top = rig.halfHeight;
      cam.bottom = -rig.halfHeight;
      cam.near = rig.near;
      cam.far = rig.far;
      ctx.camera = cam;
    }
    ctx.camera.position.set(rig.eye[0], rig.eye[1], rig.eye[2]);
    ctx.camera.up.set(rig.up[0], rig.up[1], rig.up[2]);
    ctx.camera.lookAt(rig.at[0], rig.at[1], rig.at[2]);
    ctx.camera.updateProjectionMatrix();
    ctx.camera.updateMatrixWorld(true);
    return { rig };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts:481

```ts
export function syncRuntimeCameraAndLighting(
  ctx: RuntimeSceneSyncContext,w: number, h: number, elapsedSec: number): void {
    const { rig } = ctx.syncActiveCamera(w, h);
    const lodCtx = ctx.computeEffectiveLodSpan();
    const nextLod = resolveAtlasGeometryLodTier(lodCtx.span, lodCtx.scale, ctx.presetId, ctx.lodTier);
    if (nextLod !== ctx.lodTier) {
      ctx.lodTier = nextLod;
      ctx.applyLodTierVisibility();
      ctx.renderDirty = true;
    }
    const indoor = ctx.deepIndoorFocus || ctx.look === 'indoor' || ctx.mapScale === 'interior';
    const { rainDirty } = syncAtlasThreeLightingAndSurfaces({
      w,
      h,
      elapsedSec,
      rigAt: rig.at,
      rigEye: rig.eye,
      rigDistance: rig.distance,
      view: ctx.view,
      hasWorldMaps: ctx.worldMaps.length > 0,
      doc: ctx.doc,
      singleDocMaxElevation: ctx.singleDocMaxElevation,
      multiMap: ctx.multiMap,
      plan: ctx.plan,
      indoor,
      look: ctx.look,
      mapScale: ctx.mapScale,
      showGrid: ctx.showGrid,
      lightingMode: ctx.lightingMode,
      styleMode: ctx.styleMode,
      presetId: ctx.presetId,
      seed: ctx.seed,
      atmosphereState: ctx.atmosphereState,
      referenceImageState: ctx.referenceImageState,
      referenceImageUrl: ctx.referenceImageUrl,
      isPlayerView: ctx.isPlayerView,
      terraConaEnabled: ctx.terraConaEnabled,
      terraConaMapStyle: ctx.terraConaMapStyle,
      scene: ctx.scene,
      renderer: ctx.renderer,
      sceneBg: ctx.sceneBg,
      sceneFog: ctx.sceneFog,
      tmpHorizon: ctx.tmpHorizon,
      tmpMist: ctx.tmpMist,
      skyDome: ctx.envRig.skyDome,
      skyMat: ctx.envRig.skyMat,
      infiniteOcean: ctx.envRig.infiniteOcean,
      infiniteMeadow: ctx.envRig.infiniteMeadow,
      meadowMat: ctx.envRig.meadowMat,
      gridMesh: ctx.envRig.gridMesh,
      gridMat: ctx.envRig.gridMat,
      waterMat: ctx.envRig.waterMat,
      hemi: ctx.hemi,
      sun: ctx.sun,
      fill: ctx.fill,
      rainSystem: ctx.rainSystem,
      referenceImageLayer: ctx.referenceImageLayer,
      smokePuffs: ctx.smokePuffs,
      torchLights: ctx.torchLights,
      cache: ctx.lightingCache,
    });
    if (rainDirty) ctx.renderDirty = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts:545

```ts
export function emitRuntimeProjectedPins(
  ctx: RuntimeSceneSyncContext,w: number, h: number): void {
    if (!ctx.onProjectedPins) return;
    if (ctx.pins.length === 0) {
      if (ctx.lastPinEmitKey !== '') {
        ctx.lastPinEmitKey = '';
        ctx.onProjectedPins([]);
      }
      return;
    }
    const { projected, key } = projectAtlasThreePins({
      pins: ctx.pins,
      w,
      h,
      camera: ctx.camera,
      viewSpan: ctx.view.span,
      isWorldMode: ctx.worldMaps.length > 0,
      multiMap: ctx.multiMap,
    });
    if (key !== ctx.lastPinEmitKey) {
      ctx.lastPinEmitKey = key;
      ctx.onProjectedPins(projected);
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:18

```ts
export const EMPTY_TERRA_CONA_STATS: AtlasThreeTerraConaStats = {
  enabled: false,
  lod: 'hidden',
  visibleCities: 0,
  visibleSites: 0,
  customBuildingCount: 0,
  instanceCount: 0,
  roadCount: 0,
  treeCount: 0,
  loadedAssets: 0,
  mapReady: false,
  highlightDisposedCount: 0,
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:32

```ts
export const SURFACE_SPEC_BY_KEY: ReadonlyMap<string, AtlasThreeSurfaceSpec> = new Map(
  Object.entries(ATLAS_THREE_SURFACES),
);
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:36

```ts
export type AtlasThreeLightingMode = 'day' | 'evening' | 'night';
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:37

```ts
export type AtlasThreeStyleMode = 'pbr' | 'illustrated' | 'cel';
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:39

```ts
export type AtlasThreeProjectedPin = {
  readonly id: string;
  readonly label: string;
  readonly kind: string;
  readonly left: number;
  readonly top: number;
  readonly visible: boolean;
  /** Projected screen-space pixel span of the pin's World-Space footprint (for hierarchy reveal). */
  readonly projectedSpanPx?: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:50

```ts
export type AtlasThreeRuntimeConfig = {
  readonly canvas: HTMLCanvasElement;
  readonly presetId: AtlasGraphicsPresetId;
  readonly onCameraChange?: (view: AtlasThreeCameraView) => void;
  readonly onProjectedPins?: (pins: readonly AtlasThreeProjectedPin[]) => void;
  readonly onContextLostChange?: (lost: boolean) => void;
  /** SCM-05 / SCM-07: emits camera-driven `activeEditorMapId` from AtlasWorldScenePlan without doc-swap. */
  readonly onActiveEditorMapChange?: (mapId: string | null) => void;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:60

```ts
export type LightingSpec = {
  readonly skyZenith: string;
  readonly skyHorizon: string;
  readonly sunGlow: string;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly fillColor: string;
  readonly fillIntensity: number;
  readonly exposure: number;
  readonly waterDeep: string;
  readonly waterShallow: string;
  readonly waterSky: string;
  readonly meadowLight: string;
  readonly meadowDark: string;
  readonly sunDir: readonly [number, number, number];
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:80

```ts
export const OUTDOOR_LIGHTING: Readonly<Record<AtlasThreeLightingMode, LightingSpec>> = {
  day: {
    // Sculptural warm Fantasy-Diorama sun (#1498 Slice 1 — longer, warmer shadows)
    skyZenith: '#336a8a',
    skyHorizon: '#9fc2c8',
    sunGlow: '#ffe9be',
    hemiSky: '#cfe4f0',
    hemiGround: '#4a5a3a',
    hemiIntensity: 1.12,
    sunColor: '#ffe0a8',
    sunIntensity: 3.35,
    fillColor: '#7eaed4',
    fillIntensity: 0.44,
    exposure: 1.04,
    waterDeep: '#0d3f58',
    waterShallow: '#2894a1',
    waterSky: '#a8d1d8',
    meadowLight: '#83a85d',
    meadowDark: '#567c44',
    sunDir: [-16, 11.5, 11.5],
  },
  evening: {
    // Golden Hour diorama mood (#1498 Slice 1)
    skyZenith: '#2a3b59',
    skyHorizon: '#c98862',
    sunGlow: '#ffb266',
    hemiSky: '#f2c199',
    hemiGround: '#433b42',
    hemiIntensity: 1.32,
    sunColor: '#ff9c48',
    sunIntensity: 3.65,
    fillColor: '#8ba2c7',
    fillIntensity: 0.56,
    exposure: 1.10,
    waterDeep: '#1d394f',
    waterShallow: '#4e6f82',
    waterSky: '#dfa580',
    meadowLight: '#869653',
    meadowDark: '#52633c',
    sunDir: [-20, 6.8, 11],
  },
  night: {
    // Moonlight with warm city torches (#1498 Slice 1)
    skyZenith: '#081220',
    skyHorizon: '#192e44',
    sunGlow: '#9ec2f0',
    hemiSky: '#6384b6',
    hemiGround: '#1b2430',
    hemiIntensity: 0.90,
    sunColor: '#a8c8f8',
    sunIntensity: 1.50,
    fillColor: '#4c6588',
    fillIntensity: 0.46,
    exposure: 1.03,
    waterDeep: '#0a1c2b',
    waterShallow: '#1b3e52',
    waterSky: '#4a688c',
    meadowLight: '#3b5748',
    meadowDark: '#263a33',
    sunDir: [10, 12.5, -11],
  },
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:143

```ts
export const INDOOR_LIGHTING: LightingSpec = {
  skyZenith: '#11161d',
  skyHorizon: '#191f26',
  sunGlow: '#ffd4a3',
  hemiSky: '#c9bba6',
  hemiGround: '#4a3829',
  hemiIntensity: 1.55,
  sunColor: '#ffe0b4',
  sunIntensity: 2.6,
  fillColor: '#a6b8cc',
  fillIntensity: 0.56,
  exposure: 1.16,
  waterDeep: '#102f3a',
  waterShallow: '#2a6670',
  waterSky: '#4e6c72',
  meadowLight: '#242930',
  meadowDark: '#14181e',
  sunDir: [-9, 17, 7],
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:163

```ts
export const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:171

```ts
export const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunGlow;
uniform vec3 uSunDir;
uniform float uPostFxActive;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.58));
  float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunGlow * pow(sunAmt, 14.0) * 0.28;
  col += uSunGlow * pow(sunAmt, 128.0) * 0.45;
  gl_FragColor = vec4(col, 1.0);
  if (uPostFxActive < 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:192

```ts
export const WATER_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:200

```ts
export const WATER_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uTile;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uHorizonColor;
uniform vec3 uZenithColor;
uniform float uWaterQuality;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec2 uFocus;
uniform float uSpan;
uniform float uOpacity;
uniform float uTopDown;
uniform float uPolitical;
uniform float uPostFxActive;
uniform sampler2D uWorldHeightTex;
uniform float uHasWorldHeight;
uniform vec2 uWorldMin;
uniform vec2 uWorldExtent;
uniform float uHeightMin;
uniform float uHeightMax;
uniform float uWaterLevel;
uniform sampler2D uCloudShadowMap;
uniform float uHasCloudShadowMap;
uniform vec2 uCloudShadowOffset;
uniform float uCloudShadowScale;
uniform float uCloudShadowIntensity;
uniform float uCloudShadowZoomFade;
uniform float uCloudShadowSoftness;
uniform vec3 uCloudShadowTint;
varying vec3 vWorld;

float wave(vec2 p) {
  return sin(p.x * 0.93 - p.y * 0.58 + uTime * 0.52) * 0.20
       + sin(p.y * 1.41 + p.x * 0.67 - uTime * 0.44) * 0.20
       + sin((p.x * 0.31 - p.y * 0.95) * 1.85 + uTime * 0.68) * 0.20
       + cos((p.x * 0.88 + p.y * 0.47) * 2.35 - uTime * 0.77) * 0.20
       + cos((p.x * 0.53 - p.y * 0.85) * 3.15 + uTime * 0.61) * 0.20;
}

// Organic rotated hash/value noise for natural water foam & caustics (ZERO grid artifacts)
float waterHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float waterNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), u.x),
    mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float waterFbm(vec2 p) {
  mat2 r = mat2(0.80, 0.60, -0.60, 0.80);
  float v = 0.0;
  v += 0.54 * waterNoise(p);
  p = r * p * 2.03 + vec2(7.3, -4.1);
  v += 0.30 * waterNoise(p);
  p = r * p * 2.11 + vec2(-3.7, 9.2);
  v += 0.16 * waterNoise(p);
  return v;
}

// 4-wave directional Gerstner normal + analytical Jacobian determinant (#1429 #13 & #15)
vec4 gerstnerNormalJacobian(vec2 xz, float atten, float hiFreqFade) {
  vec2 d[4];
  d[0] = normalize(vec2(0.84, 0.54));
  d[1] = normalize(vec2(-0.62, 0.78));
  d[2] = normalize(vec2(0.28, -0.96));
  d[3] = normalize(vec2(-0.91, -0.41));
  float freq[4];
  freq[0] = 0.16; freq[1] = 0.29; freq[2] = 0.47; freq[3] = 0.73;
  float steep[4];
  steep[0] = 0.085; steep[1] = 0.07; steep[2] = 0.06 * hiFreqFade; steep[3] = 0.045 * hiFreqFade;
  float speed[4];
  speed[0] = 0.82; speed[1] = 1.08; speed[2] = 1.34; speed[3] = 1.62;

  float nx = 0.0;
  float nz = 0.0;
  float jxx = 1.0;
  float jzz = 1.0;
  float jxz = 0.0;
  for (int i = 0; i < 4; i++) {
    float ph = dot(xz, d[i]) * freq[i] + uTime * speed[i];
    float s = sin(ph);
    float c = cos(ph);
    float qa = steep[i] * atten;
    nx -= d[i].x * qa * c;
    nz -= d[i].y * qa * c;
    jxx -= qa * d[i].x * d[i].x * s;
    jzz -= qa * d[i].y * d[i].y * s;
    jxz -= qa * d[i].x * d[i].y * s;
  }
  float jac = jxx * jzz - jxz * jxz;
  return vec4(normalize(vec3(nx, 1.0, nz)), jac);
}

void main() {
  float overview = smoothstep(380.0, 760.0, uSpan) * (1.0 - clamp(uTopDown, 0.0, 1.0));
  if (uPolitical > 0.5) {
    float pCoastal = 0.0;
    if (uHasWorldHeight > 0.5) {
      vec2 ext = max(uWorldExtent, vec2(1e-3));
      vec2 pHuv = (vWorld.xz - uWorldMin) / ext;
      vec2 pCl = clamp(pHuv, 0.0, 1.0);
      float pOut = 1.0 - smoothstep(0.0, 0.05, max(max(max(-pHuv.x, pHuv.x - 1.0), max(-pHuv.y, pHuv.y - 1.0)), 0.0));
      float pEdge = smoothstep(0.0, 0.05, min(min(pCl.x, 1.0 - pCl.x), min(pCl.y, 1.0 - pCl.y)));
      float pBed = mix(uHeightMin, mix(uHeightMin, uHeightMax, texture2D(uWorldHeightTex, pCl).r), pEdge * pOut);
      pCoastal = (1.0 - smoothstep(0.0, mix(9.5, 1.8, overview), max(0.0, uWaterLevel - pBed))) * pOut * pEdge;
    } else {
      pCoastal = 1.0 - smoothstep(uSpan * 0.55, uSpan * 2.2, length(vWorld.xz - uFocus));
    }
    vec3 polCol = mix(vec3(0.13, 0.30, 0.44), vec3(0.28, 0.50, 0.64), clamp(pCoastal * 0.78, 0.0, 1.0));
    gl_FragColor = vec4(polCol, clamp(uOpacity, 0.0, 1.0));
    if (uPostFxActive < 0.5) {
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
    return;
  }

  float rippleAtten = 1.0 - smoothstep(45.0, 185.0, uSpan) * 0.88;
  float hiFreqFade = 1.0 - smoothstep(55.0, 190.0, uSpan);
  // Domain-warp ocean coordinates so swells never align into diagonal stripes at overview zoom
  float warpStrength = uWaterQuality > 0.5 ? mix(18.0, 56.0, smoothstep(60.0, 260.0, uSpan)) : 0.0;
  vec2 warpedXZ = vWorld.xz;
  if (warpStrength > 0.0) {
    vec2 warp = vec2(
      waterFbm(vWorld.xz * 0.011 + vec2(1.7, -3.2)),
      waterFbm(vWorld.xz * 0.011 + vec2(-4.1, 2.6))
    ) - 0.5;
    warpedXZ = vWorld.xz + warp * warpStrength;
  }
  vec2 p = warpedXZ / uTile;
  float h1 = wave(p * 1.15);
  float h2 = wave(p * 2.45 + vec2(3.7, -2.3));
  vec4 gerstner = gerstnerNormalJacobian(warpedXZ, rippleAtten, hiFreqFade);
  float eps = 0.08;
  float gx = ((wave((p + vec2(eps, 0.0)) * 1.15) - h1) * 0.35
           + (wave((p + vec2(eps * 0.7, 0.0)) * 2.45 + vec2(3.7, -2.3)) - h2) * 0.16 * hiFreqFade) * rippleAtten;
  float gz = ((wave((p + vec2(0.0, eps)) * 1.15) - h1) * 0.35
           + (wave((p + vec2(0.0, eps * 0.7)) * 2.45 + vec2(3.7, -2.3)) - h2) * 0.16 * hiFreqFade) * rippleAtten;
  float fbmNx = 0.0;
  float fbmNz = 0.0;
  if (uWaterQuality > 0.5 && rippleAtten > 0.05) {
    float fbmN = waterFbm(vWorld.xz * 0.032 + vec2(uTime * 0.015, -uTime * 0.012));
    fbmNx = (waterFbm((vWorld.xz + vec2(2.4, 0.0)) * 0.032 + vec2(uTime * 0.015, -uTime * 0.012)) - fbmN) * rippleAtten * 0.42;
    fbmNz = (waterFbm((vWorld.xz + vec2(0.0, 2.4)) * 0.032 + vec2(uTime * 0.015, -uTime * 0.012)) - fbmN) * rippleAtten * 0.42;
  }
  vec3 n = normalize(gerstner.xyz + vec3(-gx - fbmNx, 0.0, -gz - fbmNz));
  float foamNoise = waterFbm(vWorld.xz * 0.055 + vec2(uTime * 0.03, -uTime * 0.02));
  float crestFoam = (1.0 - smoothstep(0.58, 0.86, gerstner.w))
    * smoothstep(0.50, 0.78, foamNoise)
    * (1.0 - smoothstep(90.0, 290.0, uSpan)) * 0.34;
  vec3 v = normalize(cameraPosition - vWorld);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float fres = pow(max(1.0 - ndv, 0.0001), 3.3);

  float coastal = 0.0;
  float foam = 0.0;
  float col_caustics = 0.0;
  float waterDepth = 12.0;
  float outAlpha = clamp(uOpacity, 0.0, 1.0);
  vec3 beerTransmittance = vec3(1.0);
  if (uHasWorldHeight > 0.5) {
    vec2 extent = max(uWorldExtent, vec2(1e-3));
    vec2 huv = (vWorld.xz - uWorldMin) / extent;
    vec2 huvClamped = clamp(huv, 0.0, 1.0);
    float outside = max(max(max(-huv.x, huv.x - 1.0), max(-huv.y, huv.y - 1.0)), 0.0);
    float outsideFade = 1.0 - smoothstep(0.0, 0.05, outside);
    vec3 htSample = texture2D(uWorldHeightTex, huvClamped).rgb;
    float hNorm = htSample.r;
    // Signed coastline distance packed into G channel (#1498 S2): < 0 = sea, 0 = shore, ±24 wu
    float coastDistWu = (htSample.g - 0.5) * 48.0;
    float seaDistWu = max(0.0, -coastDistWu);
    float bedH = mix(uHeightMin, uHeightMax, hNorm);
    float edgeProx = min(min(huvClamped.x, 1.0 - huvClamped.x), min(huvClamped.y, 1.0 - huvClamped.y));
    float edgeDeep = smoothstep(0.0, 0.05, edgeProx);
    bedH = mix(uHeightMin, bedH, edgeDeep * outsideFade);
    float depth = uWaterLevel - bedH;
    waterDepth = max(0.0, depth);
    float inWaterGate = smoothstep(-0.04, 0.12, depth);
    float shallowDepthGate = (1.0 - smoothstep(1.2, 5.8, waterDepth)) * inWaterGate;
    float shoreByDepth = 1.0 - smoothstep(0.0, mix(9.5, 1.8, overview), waterDepth);
    float shoreBySdf = (1.0 - smoothstep(0.0, mix(11.5, 4.0, overview), seaDistWu)) * shallowDepthGate;
    coastal = max(shoreByDepth, shoreBySdf * 0.85) * outsideFade * edgeDeep;
    // Richer Beer-Lambert turquoise-to-deep-blue absorption (#1429 #16 + #1498 S2 SDF bays)
    // Depth- and overview-gated so deep trenches stay deep blue and inland never bleeds turquoise.
    beerTransmittance = exp(-waterDepth * vec3(0.56, 0.14, 0.065));
    float sdfTurq = (1.0 - smoothstep(0.0, 7.5, seaDistWu)) * shallowDepthGate * (1.0 - overview * 0.65) * outsideFade * edgeDeep;
    beerTransmittance.gb = max(beerTransmittance.gb, vec2(sdfTurq * 0.66, sdfTurq * 0.82));
    float shallowFade = smoothstep(0.0, 0.55, depth);
    outAlpha *= mix(1.0, clamp(0.18 + 0.82 * shallowFade, 0.0, 1.0), outsideFade * edgeDeep);

    float shoreBand = smoothstep(-0.04, 0.08, depth) * (1.0 - smoothstep(0.0, 0.82, abs(depth - 0.14))) * outsideFade * edgeDeep;
    // Nyquist-safe surf wave frequency (~0.62 rad/wu < PI/3.027 texel step on 512x512 Terra Cona)
    float surfDepthGate = smoothstep(-0.04, 0.08, depth) * (1.0 - smoothstep(0.6, 3.4, waterDepth));
    float surfSdfMask = (1.0 - smoothstep(0.0, 8.5, seaDistWu)) * surfDepthGate * outsideFade * edgeDeep;
    float surfWave = 0.5 + 0.5 * sin(seaDistWu * 0.62 - uTime * 1.35 + h1 * 3.8 + foamNoise * 3.4);
    float surfBreakup = 0.42 + 0.58 * foamNoise;
    float shoreFoam = max(
      shoreBand * smoothstep(0.32, 0.86, surfWave * surfBreakup),
      surfSdfMask * smoothstep(0.60, 0.94, surfWave * surfBreakup) * 0.72
    ) * mix(0.76, 0.22, overview);
    foam = max(shoreFoam, crestFoam * smoothstep(0.3, 1.8, waterDepth));
    // Animated organic domain-warped shallow-water caustics (#1429 #8) — zero grid lattice!
    float causticNear = 1.0 - smoothstep(85.0, 240.0, uSpan);
    float causticDepth = smoothstep(0.04, 0.32, depth) * (1.0 - smoothstep(1.3, 3.8, depth));
    vec2 cUv = vWorld.xz * 0.18 + vec2(waterNoise(vWorld.xz * 0.09 + uTime * 0.08), waterNoise(vWorld.xz * 0.11 - uTime * 0.07)) * 1.65;
    float cA = abs(waterFbm(cUv + vec2(uTime * 0.09, -uTime * 0.06)) - 0.5);
    float cB = abs(waterFbm(cUv * 1.37 + vec2(-uTime * 0.07, uTime * 0.10)) - 0.5);
    float caustic = pow(max(clamp(1.0 - min(cA, cB) * 5.8, 0.0, 1.0), 0.0001), 3.0) * 0.58;
    col_caustics = caustic * causticDepth * causticNear * outsideFade * edgeDeep;
  } else {
    float centerDist = length(vWorld.xz - uFocus);
    coastal = 1.0 - smoothstep(uSpan * 0.55, uSpan * 2.2, centerDist);
  }

  float swell = 0.5 + 0.5 * sin(vWorld.x * 0.015 + uTime * 0.32) * cos(vWorld.z * 0.017 - uTime * 0.25);
  float waveAmt = mix(1.0, 0.08, overview) * (1.0 - smoothstep(140.0, 520.0, uSpan) * 0.85);
  vec3 waterBody = mix(uDeep, uShallow, clamp(beerTransmittance.g * 0.75 + coastal * 0.28 + 0.03 * swell * waveAmt, 0.0, 1.0));
  vec3 col = mix(uDeep, waterBody, clamp(mix(0.35, 1.0, 1.0 - overview * 0.55), 0.0, 1.0));

  // Analytical HDRI-style sky-gradient Fresnel reflection (zero WebGL SSR pass — #1498 S2)
  vec3 reflDir = reflect(-v, n);
  float rH = clamp(reflDir.y, 0.0, 1.0);
  vec3 skyRefl = mix(uHorizonColor, uZenithColor, pow(max(rH, 0.0001), 0.52));
  if (uWaterQuality > 1.5) {
    skyRefl = mix(skyRefl, vec3(1.0, 0.92, 0.76), pow(max(dot(reflDir, normalize(uSunDir)), 0.0001), 10.0) * 0.34);
  }
  col = mix(col, skyRefl, clamp(fres * mix(uWaterQuality > 1.5 ? 0.62 : 0.44, 0.26, overview), 0.0, 0.72));
  col += vec3(0.18, 0.32, 0.30) * col_caustics;
  col = mix(col, vec3(0.91, 0.96, 0.96), clamp(foam, 0.0, 0.70));
  vec3 sunN = normalize(uSunDir);
  vec3 reflSun = reflect(-sunN, n);
  float specTight = pow(max(dot(reflSun, v), 0.0001), 110.0) * mix(0.68, 0.16, overview);
  float specBroad = pow(max(dot(reflSun, v), 0.0001), 26.0) * mix(0.14, 0.05, overview);
  col += vec3(1.0, 0.95, 0.84) * (specTight + specBroad);

  float cloudStrength = clamp(uCloudShadowIntensity * uCloudShadowZoomFade, 0.0, 0.85);
  if (cloudStrength > 0.001 && uHasCloudShadowMap > 0.5) {
    vec2 cloudUv = vWorld.xz * uCloudShadowScale + uCloudShadowOffset;
    float cloudSample = clamp(texture2D(uCloudShadowMap, cloudUv).r, 0.0, 1.0);
    if (cloudSample > 0.0001) {
      float cloudMask = pow(max(0.0001, cloudSample), max(0.25, uCloudShadowSoftness));
      col = mix(col, col * uCloudShadowTint, cloudMask * cloudStrength);
    }
  }

  float horizDist = length(vWorld.xz - uFocus);
  float fogStart = mix(uSpan * 2.5, uSpan * 1.35, overview);
  float fogEnd = mix(uSpan * 7.2, uSpan * 3.8, overview);
  float fogF = smoothstep(fogStart, fogEnd, horizDist);
  float topDownFogScale = mix(1.0, 0.12, clamp(uTopDown, 0.0, 1.0));
  col = mix(col, uFogColor, clamp(fogF * mix(0.76, 0.94, overview) * topDownFogScale, 0.0, 0.94));
  gl_FragColor = vec4(col, outAlpha);
  if (uPostFxActive < 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:466

```ts
export const MEADOW_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:474

```ts
export const MEADOW_FRAGMENT = /* glsl */ `
uniform vec3 uLight;
uniform vec3 uDark;
uniform vec3 uFogColor;
uniform vec2 uFocus;
uniform float uSpan;
uniform float uIndoor;
uniform float uTopDown;
uniform float uPostFxActive;
varying vec3 vWorld;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 w = vWorld.xz;
  float macro = vnoise(w * 0.0075) * 0.58 + vnoise(w * 0.022) * 0.42;
  float blade = vnoise(w * 0.19) * 0.65 + vnoise(w * 0.48) * 0.35;
  vec3 col = mix(uDark, uLight, clamp(macro * 0.78 + blade * 0.28, 0.0, 1.0));
  if (uIndoor > 0.5) {
    // Deep cavern stone grain & radial shadow for underground dungeons
    float d = length(w - vec2(500.0, 500.0));
    col *= mix(1.08, 0.52, smoothstep(170.0, 820.0, d));
  } else {
    // Warm sunlit golden-meadow patches (V7/V8 Dornhain warmth)
    float sunPatch = smoothstep(0.56, 0.84, vnoise(w * 0.012 + vec2(11.3, -4.7)));
    col = mix(col, col * vec3(1.12, 1.08, 0.88), sunPatch * 0.45);
  }
  // Fragment-accurate distant horizon melt (attenuated in ortho-topdown satellite view)
  float horizDist = length(vWorld.xz - uFocus);
  float fogF = smoothstep(uSpan * 2.2, uSpan * 6.4, horizDist);
  float topDownFogScale = mix(1.0, 0.15, clamp(uTopDown, 0.0, 1.0));
  col = mix(col, uFogColor, clamp(fogF * 0.88 * topDownFogScale, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  if (uPostFxActive < 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:525

```ts
export const GRID_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:533

```ts
export const GRID_FRAGMENT = /* glsl */ `
uniform float uStep;
uniform vec3 uColor;
uniform vec2 uFocus;
uniform float uSpan;
uniform float uOpacity;
uniform float uPostFxActive;
varying vec3 vWorld;
void main() {
  vec2 coord = vWorld.xz / uStep;
  vec2 fw = max(fwidth(coord), vec2(0.0005));
  vec2 grid = abs(fract(coord - 0.5) - 0.5) / fw;
  float line = min(grid.x, grid.y);
  float minorAlpha = (1.0 - min(line, 1.0)) * 0.42;

  // Major 5-square tactical lines slightly stronger for tabletop readability
  vec2 majorCoord = coord * 0.2;
  vec2 majorFw = max(fwidth(majorCoord), vec2(0.0005));
  vec2 majorGrid = abs(fract(majorCoord - 0.5) - 0.5) / majorFw;
  float majorLine = min(majorGrid.x, majorGrid.y);
  float majorAlpha = (1.0 - min(majorLine, 1.0)) * 0.68;

  float dist = length(vWorld.xz - uFocus);
  float distFade = 1.0 - smoothstep(uSpan * 0.95, uSpan * 2.4, dist);
  float finalAlpha = max(minorAlpha, majorAlpha) * distFade;
  if (finalAlpha < 0.025) discard;
  gl_FragColor = vec4(uColor, finalAlpha);
  if (uPostFxActive < 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
}`;
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:566

```ts
export function createRadialSoftTexture(
  innerRgba: string,
  midRgba: string,
  outerRgba: string,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, innerRgba);
    g.addColorStop(0.42, midRgba);
    g.addColorStop(1, outerRgba);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts:588

```ts
export function createProceduralWarmEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0.0, '#4a7fa0');
    grad.addColorStop(0.35, '#9cc4d0');
    grad.addColorStop(0.5, '#f5dfc0');
    grad.addColorStop(0.62, '#8b7a5e');
    grad.addColorStop(1.0, '#2a332b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 64);
    // Warm sunlit highlight spot for realistic specular gleam on brass, roofs & wood
    const sunGrad = ctx.createRadialGradient(34, 20, 1, 34, 20, 22);
    sunGrad.addColorStop(0, 'rgba(255, 246, 220, 0.95)');
    sunGrad.addColorStop(0.45, 'rgba(255, 214, 150, 0.45)');
    sunGrad.addColorStop(1, 'rgba(255, 214, 150, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, 128, 64);
  }
  const src = new THREE.CanvasTexture(c);
  src.colorSpace = THREE.SRGBColorSpace;
  src.flipY = false;
  return createSolavisEquirectangularEnvMap(renderer, src);
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:37

```ts
export type RuntimeStateSceneInput = {
  readonly doc: UnifiedCanvasDoc;
  mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly seed: string;
  readonly hideRoofs: boolean;
  readonly hideRoads?: boolean;
  readonly activeFloorLevel?: number | null;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly atmosphere?: AtlasAtmosphereState | null;
  readonly styleMode: AtlasThreeStyleMode;
  readonly showGrid: boolean;
  readonly pins: readonly AtlasMapPin[];
  readonly selectedId: string | null;
  readonly gizmoVisible: boolean;
  readonly isPlayerView?: boolean;
  readonly worldId?: string;
  readonly ownerId?: string | null;
  readonly sagaPublicId?: string | null;
  readonly docRevision?: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:59

```ts
export type RuntimeStateContext = {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly midDetailGroup: THREE.Group;
  readonly nearDetailGroup: THREE.Group;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly envRig: AtlasThreeEnvironmentRig;
  readonly sun: THREE.DirectionalLight;
  readonly rainSystem: AtlasThreeRainSystem;
  readonly lightingCache: import('./atlas-three-lighting-sync').LightingSyncCache;
  singleDocMaxElevation: number;
  readonly materialKit: AtlasThreeMaterialKit;
  readonly interiorPbrCache: AtlasThreePbrMapCache;
  readonly interiorPbrMaterials: Map<AtlasThreeSurfaceKey, THREE.MeshStandardMaterial>;
  worldSources: Map<string, AtlasThreeWorldMapSource>;
  readonly scatterTierMeshes: AtlasThreeScatterTierMesh[];
  readonly presetId: AtlasGraphicsPresetId;
  readonly disposed: boolean;
  readonly setActiveGizmoAxis: (axis: 'x' | 'z' | null) => void;
  readonly clearRoot: () => void;
  selectedTerraConaBuildingId: string | null;
  readonly view: AtlasThreeCameraView;
  mapScale: AtlasMapScale;
  readonly terraCona: AtlasThreeTerraConaLayer | null;
  terraConaMapStyle: import('../../../domains/world/terra-cona').TerraConaMapStyle;
  readonly updateStreamingAuthScopeKey: () => void;
  readonly applyScaleQualityHints: (forceIndoor?: boolean) => void;
  readonly applyStyleToMaterials: (applyToMultiMap?: boolean) => void;
  readonly applyTerraConaWorldOverride: () => void;
  readonly ensureTerraConaLayer: () => void;
  readonly ensureScene: (dtSec?: number) => void;
  readonly setWorldCameraState: (
    next: import('../../../domains/world/atlas').AtlasWorldCameraState,
    animate?: boolean,
    opts?: { readonly preserveMinSpan?: boolean },
  ) => void;
  readonly updateSelectionGizmo: () => void;
  doc: UnifiedCanvasDoc | null;
  docRevision: number;
  deepIndoorFocus: boolean;
  look: AtlasThreeLook;
  seed: string;
  hideRoofs: boolean;
  hideRoads: boolean;
  activeFloorLevel: number | null;
  lightingMode: AtlasThreeLightingMode;
  atmosphereState: AtlasAtmosphereState | null;
  styleMode: AtlasThreeStyleMode;
  showGrid: boolean;
  pins: readonly AtlasMapPin[];
  selectedId: string | null;
  gizmoVisible: boolean;
  isPlayerView: boolean;
  worldId: string;
  ownerId: string | null;
  sagaPublicId: string | null;
  streamingAuthScopeKey: string;
  lastAppliedStyleMode: AtlasThreeStyleMode | null;
  lastAppliedStyleLook: AtlasThreeLook | null;
  lastAppliedMaterialCount: number;
  lastAppliedMaterialMutationVersion: number;
  lastAppliedMultiMapGroupCount: number;
  lastPinEmitKey: string;
  renderDirty: boolean;
  worldMaps: readonly AtlasWorldSceneMapInput[];
  worldMapsTopologySig: string;
  worldScenePlan: AtlasWorldScenePlan | null;
  focusTargetMapId: string | null;
  lastReportedEditorMapId: string | null | undefined;
  sceneKey: string;
  lodTier: AtlasGeometryLodTier;
  terraConaEnabled: boolean;
  terraConaBuildingEdits: TerraConaBuildingEditsState | null;
  terraConaSettlementCapital: string | null;
  terraConaSyncAt: number;
  needReapplyTerraConaOverride: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:137

```ts
export function applyRuntimeScaleQualityHints(
  ctx: RuntimeStateContext,forceIndoor = false): void {
    const indoor =
      forceIndoor ||
      ctx.deepIndoorFocus ||
      ctx.look === 'indoor' ||
      ctx.mapScale === 'interior';
    const presetId = ctx.presetId;
    const maxDpr = indoor
      ? presetId === 'high'
        ? 1.5
        : presetId === 'balanced'
          ? 1.25
          : 1
      : presetId === 'high'
        ? 2
        : presetId === 'balanced'
          ? 1.5
          : 1;
    const targetDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    if (targetDpr !== ctx.renderer.getPixelRatio()) {
      ctx.renderer.setPixelRatio(targetDpr);
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:162

```ts
export function applyRuntimeSceneState(
  ctx: RuntimeStateContext,input: {
    readonly doc: UnifiedCanvasDoc;
    readonly mapScale: AtlasMapScale;
    readonly look: AtlasThreeLook;
    readonly seed: string;
    readonly hideRoofs: boolean;
    /** Explore/play (Hand tool): hide path/border wire ribbons. */
    readonly hideRoads?: boolean;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly atmosphere?: AtlasAtmosphereState | null;
    readonly styleMode?: AtlasThreeStyleMode;
    readonly showGrid?: boolean;
    readonly pins: readonly AtlasMapPin[];
    readonly selectedId: string | null;
    readonly gizmoVisible: boolean;
    readonly activeFloorLevel?: number | null;
    readonly isPlayerView?: boolean;
  }): void {
    if (ctx.disposed) return;
    const docChanged = ctx.doc !== input.doc;
    const scaleChanged = ctx.mapScale !== input.mapScale;
    const lookChanged = ctx.look !== input.look;
    const seedChanged = ctx.seed !== input.seed;
    const roofChanged = ctx.hideRoofs !== input.hideRoofs;
    const nextHideRoads = Boolean(input.hideRoads);
    const roadsChanged = ctx.hideRoads !== nextHideRoads;
    const nextFloorLevel = input.activeFloorLevel === undefined ? ctx.activeFloorLevel : input.activeFloorLevel;
    const floorChanged = ctx.activeFloorLevel !== nextFloorLevel;
    const nextLightingMode: AtlasThreeLightingMode = input.atmosphere?.timeOfDay ?? input.doc.atmosphere?.timeOfDay ?? input.lightingMode;
    const lightChanged = ctx.lightingMode !== nextLightingMode;
    const nextStyle = input.styleMode ?? ctx.styleMode;
    const styleChanged = ctx.styleMode !== nextStyle;
    const nextPlayerView =
      input.isPlayerView !== undefined ? Boolean(input.isPlayerView) : ctx.isPlayerView;
    const playerViewChanged = ctx.isPlayerView !== nextPlayerView;
    const prevHf = ctx.doc?.heightfield;
    ctx.doc = input.doc;
    const hf = input.doc?.heightfield;
    if (hf !== prevHf) {
      let maxElev = 0;
      if (hf && !hf.biomeOnly) {
        for (const hv of hf.heights) {
          if (Number.isFinite(hv) && hv > maxElev) maxElev = hv;
        }
      }
      ctx.singleDocMaxElevation = maxElev;
    }
    ctx.mapScale = input.mapScale;
    ctx.look = input.look;
    ctx.seed = input.seed;
    ctx.hideRoofs = input.hideRoofs;
    ctx.hideRoads = nextHideRoads;
    ctx.activeFloorLevel = nextFloorLevel;
    ctx.lightingMode = nextLightingMode;
    ctx.atmosphereState = input.atmosphere ?? input.doc.atmosphere ?? null;
    ctx.lightingCache.lastAtmosphereKey = '';
    ctx.styleMode = nextStyle;
    ctx.isPlayerView = nextPlayerView;
    ctx.materialKit.setSeed(input.seed);
    ctx.updateStreamingAuthScopeKey();
    ctx.showGrid = Boolean(input.showGrid);
    ctx.envRig.gridMesh.visible = ctx.showGrid;
    ctx.pins = input.pins;
    ctx.selectedId = input.selectedId;
    ctx.gizmoVisible = input.gizmoVisible;
    if (scaleChanged || lookChanged) {
      ctx.applyScaleQualityHints();
    }
    if (scaleChanged || hf !== prevHf) {
      ctx.applyTerraConaWorldOverride();
    }
    if (styleChanged) {
      ctx.applyStyleToMaterials();
    }
    ctx.renderDirty = true;
    if (
      docChanged ||
      scaleChanged ||
      lookChanged ||
      seedChanged ||
      roofChanged ||
      roadsChanged ||
      floorChanged ||
      lightChanged ||
      playerViewChanged
    ) {
      ctx.docRevision += 1;
      ctx.sceneKey = '';
    }
    ctx.updateSelectionGizmo();
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:255

```ts
export function applyRuntimeStyleToMaterials(
  ctx: RuntimeStateContext,applyToMultiMap = false): void {
    const matCount = ctx.materialKit.getLiveMaterialCount();
    const mutationVersion = ctx.materialKit.getMutationVersion();
    const multiMapGroups = applyToMultiMap ? ctx.multiMap.getGroupCount() : 0;
    if (
      ctx.lastAppliedStyleMode === ctx.styleMode &&
      ctx.lastAppliedStyleLook === ctx.look &&
      ctx.lastAppliedMaterialCount === matCount &&
      ctx.lastAppliedMaterialMutationVersion === mutationVersion &&
      ctx.lastAppliedMultiMapGroupCount === multiMapGroups
    ) {
      return;
    }
    ctx.lastAppliedStyleMode = ctx.styleMode;
    ctx.lastAppliedStyleLook = ctx.look;
    ctx.lastAppliedMaterialCount = matCount;
    ctx.lastAppliedMaterialMutationVersion = mutationVersion;
    ctx.lastAppliedMultiMapGroupCount = multiMapGroups;
    applyAtlasThreeStyleToMaterialKit({
      materialKit: ctx.materialKit,
      surfaceSpecByKey: SURFACE_SPEC_BY_KEY,
      styleMode: ctx.styleMode,
      applyToMultiMap,
      multiMap: ctx.multiMap,
    });
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:283

```ts
export function applyRuntimeTerraConaWorldOverride(ctx: RuntimeStateContext): void {
    const worldOverride = ctx.terraConaEnabled && ctx.mapScale === 'world';
    const userHf = worldOverride ? (ctx.doc?.heightfield ?? null) : null;
    ctx.multiMap.setTerraConaHeightfieldOverride(
      worldOverride ? buildTerraConaWorldHeightfieldSource(userHf) : null,
      userHf,
    );
    ctx.multiMap.worldTerrain.setTerraConaEnabled(worldOverride, () => {
      ctx.renderDirty = true;
    });
    if (worldOverride) {
      ctx.multiMap.worldTerrain.setTerraConaMapStyle(ctx.terraConaMapStyle);
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:298

```ts
export function applyRuntimeTerraConaPresentation(
  ctx: RuntimeStateContext,input: {
    readonly enabled: boolean;
    readonly settlementCapital?: string | null;
    readonly buildingEdits?: TerraConaBuildingEditsState | null;
  }): void {
    if (ctx.disposed) return;
    ctx.terraConaEnabled = Boolean(input.enabled);
    ctx.terraConaSettlementCapital = input.settlementCapital ?? null;
    if (input.buildingEdits !== undefined) {
      ctx.terraConaBuildingEdits = input.buildingEdits;
      ctx.terraConaSyncAt = 0;
    }
    ctx.applyTerraConaWorldOverride();
    if (ctx.terraConaEnabled) ctx.ensureTerraConaLayer();
    else {
      ctx.selectedTerraConaBuildingId = null;
      ctx.setActiveGizmoAxis(null);
      ctx.updateSelectionGizmo();
    }
    ctx.renderDirty = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:321

```ts
export function applyRuntimeWorldSceneGraph(
  ctx: RuntimeStateContext,input: {
    readonly maps: readonly AtlasWorldSceneMapInput[];
    readonly sources: readonly AtlasThreeWorldMapSource[];
  }): void {
    if (ctx.disposed) return;
    const nextTopologySig = input.maps
      .map((m) => {
        const a = m.parentAnchor;
        const aKey = a
          ? `${a.parentMapId}:${a.centerX},${a.centerY},${a.extentX},${a.extentY},${a.rotationRad}`
          : 'root';
        return `${m.id}:${m.status ?? ''}:${aKey}`;
      })
      .join('|');
    ctx.worldMaps = input.maps;
    ctx.worldSources = new Map(input.sources.map((s) => [s.mapId, s] as const));
    ctx.renderDirty = true;
    // Leaving the world graph (standalone map) must clear indoor SWS latch so outdoor
    // ocean/meadow + quality profile restore without remounting the runtime.
    if (input.maps.length === 0 && ctx.deepIndoorFocus) {
      ctx.deepIndoorFocus = false;
      ctx.applyScaleQualityHints(false);
    }
    if (nextTopologySig !== ctx.worldMapsTopologySig) {
      ctx.worldMapsTopologySig = nextTopologySig;
      ctx.worldScenePlan = null;
      ctx.lastReportedEditorMapId = undefined;
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:352

```ts
export function updateRuntimeStreamingAuthScopeKey(ctx: RuntimeStateContext): void {
    const nextKey = buildAtlasStreamingAuthScopeKey({
      worldId: ctx.worldId,
      isPlayerView: ctx.isPlayerView,
      sagaPublicId: ctx.sagaPublicId,
    });
    const materialPurged = ctx.materialKit.setAuthScope({
      worldId: ctx.worldId,
      ownerId: ctx.ownerId,
      visibility: ctx.isPlayerView ? 'player' : 'gm',
      sagaPublicId: ctx.sagaPublicId,
    });
    if (nextKey === ctx.streamingAuthScopeKey && !materialPurged) return;
    ctx.streamingAuthScopeKey = nextKey;
    ctx.multiMap.setAuthScope(nextKey, materialPurged);
    ctx.lastAppliedStyleMode = null;
    ctx.sceneKey = '';
    ctx.clearRoot();
    ctx.renderDirty = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:374

```ts
export function applyRuntimeStreamingAuthScope(
  ctx: RuntimeStateContext,
  input: {
    readonly worldId?: string;
    readonly ownerId?: string | null;
    readonly sagaPublicId?: string | null;
    readonly isPlayerView?: boolean;
  }): void {
    if (ctx.disposed) return;
    if (input.worldId !== undefined) {
      ctx.worldId = input.worldId.trim() || 'default';
    }
    if (input.ownerId !== undefined) {
      ctx.ownerId = input.ownerId;
    }
    if (input.sagaPublicId !== undefined) {
      ctx.sagaPublicId = input.sagaPublicId;
    }
    if (input.isPlayerView !== undefined) {
      ctx.isPlayerView = input.isPlayerView;
    }
    ctx.updateStreamingAuthScopeKey();
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:398

```ts
export function resolveRuntimeMaterial(
  ctx: RuntimeStateContext,
    key: AtlasThreeSurfaceKey,
    seedOverride?: string,
  ): THREE.MeshStandardMaterial {
    if (ctx.presetId !== 'lite') {
      const cc0Kind =
        key === 'floor-wood'
          ? 'wood'
          : key === 'floor-stone' ||
              key === 'floor-cobble' ||
              key === 'floor-dungeon-moss' ||
              key === 'floor-dungeon-basalt' ||
              key === 'floor-dungeon-frost'
            ? 'cobble'
            : null;
      if (cc0Kind) {
        const cached = ctx.interiorPbrMaterials.get(key);
        if (cached) return cached;
        const maps = ctx.interiorPbrCache.loadSet(cc0Kind, () => {
          ctx.renderDirty = true;
        });
        if (maps) {
          const spec = ATLAS_THREE_SURFACES[key];
          const mat = new THREE.MeshStandardMaterial({
            map: maps.diff,
            normalMap: maps.nor,
            roughnessMap: maps.rough,
            normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
            color: key === 'floor-wood' ? '#d8b48c' : spec.color,
            roughness: spec.roughness,
            metalness: 0.0,
          });
          ctx.interiorPbrMaterials.set(key, mat);
          return mat;
        }
      }
    }
    return ctx.materialKit.getSurfaceMaterial(key, ATLAS_THREE_SURFACES[key], {
      seed: seedOverride ?? ctx.seed,
    });
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:441

```ts
export function computeRuntimeEffectiveLodSpan(ctx: RuntimeStateContext): { readonly span: number; readonly scale: AtlasMapScale } {
    if (ctx.worldMaps.length > 0 && ctx.worldScenePlan?.activeEditorMapId) {
      const activeId = ctx.worldScenePlan.activeEditorMapId;
      const activeSrc = ctx.worldSources.get(activeId);
      const activeEntry = ctx.worldScenePlan.entries.find((e) => e.mapId === activeId);
      if (activeSrc) {
        const scaleX = activeEntry?.worldTransform.scaleX;
        if (typeof scaleX === 'number' && Number.isFinite(scaleX) && scaleX > 1e-4) {
          return { span: Math.max(24, ctx.view.span / scaleX), scale: activeSrc.mapScale };
        }
        const b = activeSrc.bounds;
        const extent = b ? Math.max(b.maxX - b.minX, b.maxY - b.minY) : 1000;
        const localSpan =
          extent > 0 && extent < 999 ? ctx.view.span * (1000 / extent) : ctx.view.span;
        return { span: localSpan, scale: activeSrc.mapScale };
      }
    }
    return { span: ctx.view.span, scale: ctx.mapScale };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts:461

```ts
export function applyRuntimeLodTierVisibility(ctx: RuntimeStateContext): void {
    const rank = atlasGeometryLodRank(ctx.lodTier);
    const showMid = rank >= 1;
    const showNear = rank >= 2;
    ctx.midDetailGroup.visible = showMid;
    ctx.nearDetailGroup.visible = showNear;
    for (const child of ctx.midDetailGroup.children) child.visible = showMid;
    for (const child of ctx.nearDetailGroup.children) child.visible = showNear;
    for (const item of ctx.scatterTierMeshes) {
      item.mesh.visible = item.exactLodTier
        ? ctx.lodTier === item.exactLodTier
        : rank >= atlasGeometryLodRank(item.minLodTier);
    }
    if (ctx.worldMaps.length > 0) {
      ctx.multiMap.setLodTier(ctx.lodTier);
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-stats.ts:21

```ts
export type AtlasThreeRendererInfo = {
  readonly webglRenderer: string;
  readonly webglVendor: string;
  readonly isSoftwareWebgl: boolean;
  readonly fps: number;
  readonly deepIndoorFocus: boolean;
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly pixelRatio: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-stats.ts:32

```ts
export function readAtlasThreeRendererInfo(params: {
  readonly renderer: THREE.WebGLRenderer;
  readonly contextLost: boolean;
  readonly fps: number;
  readonly deepIndoorFocus: boolean;
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
}): AtlasThreeRendererInfo {
  const { renderer, contextLost, fps, deepIndoorFocus, mapScale, look } = params;
  const gl = renderer.getContext();
  if (contextLost || gl.isContextLost()) {
    return {
      webglRenderer: 'context-lost',
      webglVendor: 'unknown',
      isSoftwareWebgl: false,
      fps: 0,
      deepIndoorFocus,
      mapScale,
      look,
      pixelRatio: renderer.getPixelRatio(),
    };
  }
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const webglRenderer = String(
    dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
  );
  const webglVendor = String(
    dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
  );
  const isSoftwareWebgl = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(webglRenderer);
  return {
    webglRenderer,
    webglVendor,
    isSoftwareWebgl,
    fps,
    deepIndoorFocus,
    mapScale,
    look,
    pixelRatio: renderer.getPixelRatio(),
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-stats.ts:74

```ts
export type AtlasThreeAtmosphereStats = {
  readonly timeOfDay: AtlasThreeLightingMode;
  readonly fogPreset: AtlasAtmosphereRenderSpec['fogPreset'];
  readonly weather: AtlasAtmosphereRenderSpec['weather'];
  readonly budgetTier: AtlasAtmosphereRenderSpec['budgetTier'];
  readonly authority: 'atmospheric';
  readonly fogEnabled: boolean;
  readonly fogExpDensity: number;
  readonly rain: AtlasThreeRainStats;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-stats.ts:85

```ts
export function buildAtlasThreeAtmosphereStats(params: {
  readonly cachedSpec: AtlasAtmosphereRenderSpec | null;
  readonly atmosphereState: AtlasAtmosphereState | null;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly presetId: AtlasGraphicsPresetId;
  readonly seed: string;
  readonly indoor: boolean;
  readonly isTopDown: boolean;
  readonly lastFogExpDensity: number;
  readonly rain: AtlasThreeRainStats;
}): AtlasThreeAtmosphereStats {
  const spec =
    params.cachedSpec ??
    resolveAtlasAtmosphereRenderSpec({
      state: params.atmosphereState ?? {
        timeOfDay: params.lightingMode,
        fogPreset: 'none',
        fogDensity: 0,
        weather: 'clear',
        rainIntensity: 0,
        authority: 'atmospheric',
      },
      presetId: params.presetId,
      sceneSeed: params.seed,
      indoor: params.indoor,
      isTopDown: params.isTopDown,
    });
  return {
    timeOfDay: spec.timeOfDay,
    fogPreset: spec.fogPreset,
    weather: spec.weather,
    budgetTier: spec.budgetTier,
    authority: 'atmospheric',
    fogEnabled:
      spec.fogDensityMultiplier > 1 || spec.fogMinExpDensity > 0 || spec.fogTintBlend > 0,
    fogExpDensity: params.lastFogExpDensity,
    rain: params.rain,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-stats.ts:125

```ts
export type AtlasThreeStreamingStats = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly authScopeKey: string;
  readonly budget: AtlasStreamingPresetBudget;
  readonly activeMapCount: number;
  readonly activeChunkCount: number;
  readonly maxActiveLod: number;
  readonly scopePurgeCount: number;
  readonly excludedUnlocatedIds: readonly string[];
  readonly totalTriangles: number;
  readonly terrainCache: AtlasThreeMultiMapStats['terrain']['cache'];
  readonly withinBudget: boolean;
  readonly warnings: readonly string[];
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-stats.ts:140

```ts
export function buildAtlasThreeStreamingStats(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly worldMapCount: number;
  readonly authScopeKey: string;
  readonly multiMapStats: AtlasThreeMultiMapStats;
  readonly contextLost: boolean;
  readonly renderTriangles: number;
}): AtlasThreeStreamingStats {
  const budget = resolveAtlasStreamingBudget(params.presetId, params.worldMapCount);
  const mm = params.multiMapStats;
  const activeMapCount = params.worldMapCount > 0 ? mm.groupCount : 1;
  const totalTriangles = params.contextLost ? 0 : params.renderTriangles;
  const health = evaluateAtlasStreamingBudgetHealth({
    budget,
    activeMapCount,
    activeChunkCount: mm.terrain.chunkCount,
    cachedTileCount: mm.terrain.cache.cachedCount,
    cacheBytes: mm.terrain.cache.estimatedBytes,
    totalTriangles,
  });
  return {
    presetId: params.presetId,
    authScopeKey: params.authScopeKey,
    budget,
    activeMapCount,
    activeChunkCount: mm.terrain.chunkCount,
    maxActiveLod: mm.terrain.maxActiveLod,
    scopePurgeCount: mm.scopePurgeCount,
    excludedUnlocatedIds: mm.excludedUnlocatedIds,
    totalTriangles,
    terrainCache: mm.terrain.cache,
    withinBudget: health.withinBudget,
    warnings: health.warnings,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts:16

```ts
export type RuntimeTerraConaContext = {
  readonly config: AtlasThreeRuntimeConfig;
  readonly scene: THREE.Scene;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly referenceImageLayer: AtlasThreeReferenceImageLayer;
  readonly raycaster: THREE.Raycaster;
  readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly disposed: boolean;
  readonly contextLost: boolean;
  readonly terraConaEnabled: boolean;
  readonly isPlayerView: boolean;
  readonly view: import('./atlas-three-camera').AtlasThreeCameraView;
  readonly mapScale: import('../../../domains/world/atlas').AtlasMapScale;
  readonly setActiveGizmoAxis: (axis: 'x' | 'z' | null) => void;
  readonly scratchProjVec: THREE.Vector3;
  readonly updateSelectionGizmo: () => void;
  terraCona: AtlasThreeTerraConaLayer | null;
  terraConaLoad: Promise<void> | null;
  terraConaMapStyle: TerraConaMapStyle;
  terraConaSyncAt: number;
  selectedTerraConaBuildingId: string | null;
  referenceImageState: AtlasReferenceImageLayer | null;
  referenceImageUrl: string | null;
  renderDirty: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts:42

```ts
export function applyRuntimeReferenceImage(
  ctx: RuntimeTerraConaContext,input: {
    readonly layer: AtlasReferenceImageLayer | null | undefined;
    readonly resolvedUrl: string | null;
  }): void {
    if (ctx.disposed) return;
    ctx.referenceImageState = input.layer ?? null;
    ctx.referenceImageUrl = input.resolvedUrl;
    if (ctx.contextLost) return;
    ctx.referenceImageLayer.sync({
      layer: ctx.referenceImageState,
      resolvedUrl: ctx.referenceImageUrl,
      isPlayerView: ctx.isPlayerView,
      isSatelliteTopDown: ctx.view.mode === 'ortho-topdown',
    });
    ctx.renderDirty = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts:60

```ts
export function applyRuntimeTerraConaMapStyle(
  ctx: RuntimeTerraConaContext,style: TerraConaMapStyle): void {
    if (ctx.disposed) return;
    if (ctx.terraConaMapStyle === style) return;
    ctx.terraConaMapStyle = style;
    if (ctx.terraConaEnabled && ctx.mapScale === 'world') {
      ctx.multiMap.worldTerrain.setTerraConaMapStyle(style);
    }
    ctx.terraConaSyncAt = 0;
    ctx.renderDirty = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts:73

```ts
export function pickRuntimeTerraConaBuilding(
  ctx: RuntimeTerraConaContext,px: number, py: number): TerraConaBuildingPickHit | null {
    if (ctx.disposed || !ctx.terraConaEnabled || !ctx.terraCona) return null;
    const w = Math.max(1, ctx.config.canvas.clientWidth || 1);
    const h = Math.max(1, ctx.config.canvas.clientHeight || 1);
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    ctx.raycaster.setFromCamera(ndc, ctx.camera);
    return ctx.terraCona.pickBuilding(ctx.raycaster);
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts:83

```ts
export function setRuntimeTerraConaHighlight(
  ctx: RuntimeTerraConaContext,
    kind: 'hover' | 'selected',
    hit: TerraConaBuildingPickHit | null,
  ): void {
    if (ctx.disposed) return;
    if (kind === 'selected') {
      ctx.selectedTerraConaBuildingId = hit?.buildingId ?? null;
      if (!hit) ctx.setActiveGizmoAxis(null);
      ctx.updateSelectionGizmo();
    }
    if (!ctx.terraCona) return;
    if (kind === 'hover') ctx.terraCona.setHoveredBuilding(hit);
    else ctx.terraCona.setSelectedBuilding(hit);
    ctx.renderDirty = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts:100

```ts
export function listRuntimeTerraConaBuildings(
  ctx: RuntimeTerraConaContext,capital?: string): readonly TerraConaBuildingPickHit[] {
    if (ctx.disposed || !ctx.terraConaEnabled || !ctx.terraCona) return [];
    return ctx.terraCona.listRenderedBuildings(capital);
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts:106

```ts
export function projectRuntimeTerraConaBuilding(
  ctx: RuntimeTerraConaContext,
    buildingId: string,
  ): { readonly px: number; readonly py: number; readonly visible: boolean } | null {
    if (ctx.disposed || !ctx.terraConaEnabled || !ctx.terraCona) return null;
    const hit = ctx.terraCona.getBuildingHitById(buildingId);
    if (!hit) return null;
    const w = Math.max(1, ctx.config.canvas.clientWidth || 1);
    const h = Math.max(1, ctx.config.canvas.clientHeight || 1);
    const projectAt = (dx: number, dy: number, dz: number) => {
      const projected = new THREE.Vector3(hit.worldX + dx, hit.worldY + dy, hit.worldZ + dz).project(
        ctx.camera,
      );
      const px = ((projected.x + 1) * 0.5) * w;
      const py = ((1 - projected.y) * 0.5) * h;
      const visible =
        projected.z >= -1 && projected.z <= 1 && px >= 0 && px <= w && py >= 0 && py <= h;
      return { px, py, visible };
    };
    const primary = projectAt(0, 1.2, 0);
    if (primary.visible && pickRuntimeTerraConaBuilding(ctx, primary.px, primary.py)?.buildingId === buildingId) {
      return primary;
    }
    const off = Math.max(0.55, Math.min(2.0, hit.radiusWu * 0.45));
    const probes: ReadonlyArray<readonly [number, number, number]> = [
      [0, 2.6, 0],
      [0, 3.8, 0],
      [0, 0.6, 0],
      [off, 1.4, 0],
      [-off, 1.4, 0],
      [0, 1.4, off],
      [0, 1.4, -off],
    ];
    for (const [dx, dy, dz] of probes) {
      const cand = projectAt(dx, dy, dz);
      if (cand.visible && pickRuntimeTerraConaBuilding(ctx, cand.px, cand.py)?.buildingId === buildingId) {
        return cand;
      }
    }
    return primary;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts:149

```ts
export function ensureRuntimeTerraConaLayer(ctx: RuntimeTerraConaContext): void {
    if (ctx.disposed || ctx.terraCona || ctx.terraConaLoad) return;
    ctx.terraConaLoad = import('./atlas-three-terra-cona')
      .then(({ AtlasThreeTerraConaLayer }) => {
        if (ctx.disposed || ctx.terraCona) return;
        const layer = new AtlasThreeTerraConaLayer();
        ctx.terraCona = layer;
        ctx.scene.add(layer.group);
        ctx.renderDirty = true;
      })
      .finally(() => {
        ctx.terraConaLoad = null;
      });
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:27

```ts
export type RuntimeFlight = {
  readonly from: AtlasThreeCameraView;
  readonly to: AtlasThreeCameraView;
  readonly startMs: number;
  readonly durationMs: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:34

```ts
export type RuntimeViewportContext = {
  readonly config: AtlasThreeRuntimeConfig;
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly scene: THREE.Scene;
  readonly envRig: AtlasThreeEnvironmentRig;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly raycaster: THREE.Raycaster;
  readonly groundPlane: THREE.Plane;
  readonly editPlane: THREE.Plane;
  readonly editPlaneNormal: THREE.Vector3;
  readonly scratchProjVec: THREE.Vector3;
  readonly worldMaps: readonly AtlasWorldSceneMapInput[];
  readonly mapScale: AtlasMapScale;
  readonly terraConaEnabled: boolean;
  readonly plan: AtlasThreeScenePlan | null;
  readonly disposed: boolean;
  readonly contextLost: boolean;
  focusTargetMapId: string | null;
  readonly onCameraChange?: (view: AtlasThreeCameraView) => void;
  readonly getActivePickables: () => THREE.Object3D[];
  readonly ensureScene: (dtSec?: number) => void;
  readonly syncActiveCamera: (w: number, h: number) => { readonly rig: ReturnType<typeof import('./atlas-three-camera').buildAtlasThreeCameraRig> };
  readonly setView: (
    next: Partial<AtlasThreeCameraView>,
    animate?: boolean,
    opts?: { readonly manualPitch?: boolean; readonly preserveMinSpan?: boolean; readonly durationMs?: number },
  ) => void;
  readonly pickWorldPointAtScreen: (
    px: number,
    py: number,
  ) => { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly zoomByFactorAtScreen: (factor: number, px: number, py: number) => AtlasThreeCameraView;
  view: AtlasThreeCameraView;
  targetView: AtlasThreeCameraView;
  zoomAnchor: AtlasThreeZoomAnchor | null;
  flight: RuntimeFlight | null;
  manualPitchOverride: boolean;
  renderDirty: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:75

```ts
export function projectRuntimeWorldPoints(
  ctx: RuntimeViewportContext,
    points: readonly { readonly id: string; readonly x: number; readonly z: number }[],
  ): Array<{ readonly id: string; readonly left: number; readonly top: number; readonly visible: boolean }> {
    if (ctx.disposed) return [];
    const w = Math.max(1, ctx.config.canvas.clientWidth || 1);
    const h = Math.max(1, ctx.config.canvas.clientHeight || 1);
    const pad = 48;
    const out: Array<{ readonly id: string; readonly left: number; readonly top: number; readonly visible: boolean }> = [];
    ctx.camera.updateMatrixWorld();
    const v = ctx.scratchProjVec;
    const isWorld = ctx.mapScale === 'world' && ctx.worldMaps.length > 0;
    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i]!;
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.z)) continue;
      const rawElev = isWorld
        ? ctx.multiMap.worldTerrain.sampleElevation(pt.x, pt.z)
        : ctx.mapScale === 'world'
          ? sampleTerraConaReliefElevation(pt.x, pt.z)
          : 0;
      const y = Number.isFinite(rawElev) ? Math.max(0.6, rawElev + 1.2) : 1.0;
      v.set(pt.x, y, pt.z).project(ctx.camera);
      const left = ((v.x + 1) * 0.5) * w;
      const top = ((1 - v.y) * 0.5) * h;
      const visible =
        v.z >= -1 && v.z <= 1 && left >= -pad && left <= w + pad && top >= -pad && top <= h + pad;
      out.push({ id: pt.id, left, top, visible });
    }
    return out;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:106

```ts
export function panRuntimeByScreenDelta(
  ctx: RuntimeViewportContext,deltaPxX: number, deltaPxY: number): AtlasThreeCameraView {
    if (!Number.isFinite(deltaPxX) || !Number.isFinite(deltaPxY)) {
      return { ...ctx.targetView };
    }
    ctx.flight = null;
    ctx.zoomAnchor = null;
    ctx.focusTargetMapId = null;
    const h = Math.max(1, ctx.config.canvas.clientHeight || 800);
    const worldPerPx = (ctx.targetView.span * 2) / h;
    const dx = deltaPxX * worldPerPx;
    const dy = deltaPxY * worldPerPx;
    const cos = Math.cos(ctx.targetView.yawRad);
    const sin = Math.sin(ctx.targetView.yawRad);
    ctx.targetView = {
      ...ctx.targetView,
      x: ctx.targetView.x + (dx * cos + dy * sin),
      z: ctx.targetView.z + (-dx * sin + dy * cos),
    };
    ctx.renderDirty = true;
    return { ...ctx.targetView };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:130

```ts
export function orbitRuntimeByDelta(
  ctx: RuntimeViewportContext,deltaYawRad: number, deltaPitchRad: number): AtlasThreeCameraView {
    if (!Number.isFinite(deltaYawRad) || !Number.isFinite(deltaPitchRad)) {
      return { ...ctx.targetView };
    }
    ctx.flight = null;
    ctx.zoomAnchor = null;
    const nextMode: AtlasThreeCameraMode =
      ctx.targetView.mode === 'ortho-topdown' ? 'diorama-oblique' : ctx.targetView.mode;
    ctx.manualPitchOverride = true;
    ctx.targetView = {
      ...ctx.targetView,
      mode: nextMode,
      yawRad: ctx.targetView.yawRad + deltaYawRad,
      pitchRad: clampAtlasThreePitch(nextMode, ctx.targetView.pitchRad + deltaPitchRad),
    };
    ctx.renderDirty = true;
    return { ...ctx.targetView };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:150

```ts
export function applyRuntimeView(
  ctx: RuntimeViewportContext,
    next: Partial<AtlasThreeCameraView>,
    animate = false,
    opts?: {
      readonly manualPitch?: boolean;
      readonly preserveMinSpan?: boolean;
      readonly durationMs?: number;
    },
  ): void {
    ctx.zoomAnchor = null;
    const targetMode: AtlasThreeCameraMode = next.mode ?? ctx.targetView.mode;
    const minSpan = ctx.worldMaps.length > 0 || opts?.preserveMinSpan ? 0.08 : 16;
    const maxSpan = ctx.terraConaEnabled && ctx.mapScale === 'world' ? 3600 : 2400;
    const rawSpan =
      next.span !== undefined && Number.isFinite(next.span) ? next.span : ctx.targetView.span;
    const nextSpan = Math.max(minSpan, Math.min(maxSpan, rawSpan));
    if (opts?.manualPitch) {
      ctx.manualPitchOverride = true;
    } else if (next.mode) {
      ctx.manualPitchOverride = false;
    }
    const pitch =
      next.pitchRad !== undefined && Number.isFinite(next.pitchRad)
        ? clampAtlasThreePitch(targetMode, next.pitchRad)
        : next.mode || !ctx.manualPitchOverride
          ? autoAtlasThreePitchForSpan(targetMode, nextSpan)
          : ctx.targetView.pitchRad;
    const target: AtlasThreeCameraView = {
      mode: targetMode,
      x: next.x !== undefined && Number.isFinite(next.x) ? next.x : ctx.targetView.x,
      z: next.z !== undefined && Number.isFinite(next.z) ? next.z : ctx.targetView.z,
      y:
        next.y !== undefined && Number.isFinite(next.y)
          ? next.y
          : ctx.targetView.y,
      span: nextSpan,
      yawRad:
        next.yawRad !== undefined && Number.isFinite(next.yawRad)
          ? next.yawRad
          : ctx.targetView.yawRad,
      pitchRad: pitch,
    };
      if (animate) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      ctx.targetView = target;
      const durationMs = Math.max(120, Math.min(600, opts?.durationMs ?? 420));
      ctx.flight = reduced
        ? null
        : { from: { ...ctx.view }, to: target, startMs: performance.now(), durationMs };
      if (!ctx.flight) {
        ctx.view = target;
        ctx.syncActiveCamera(
          Math.max(1, ctx.config.canvas.clientWidth || 1),
          Math.max(1, ctx.config.canvas.clientHeight || 1),
        );
        ctx.onCameraChange?.(ctx.view);
      }
    } else {
      ctx.flight = null;
      ctx.targetView = target;
      ctx.view = target;
      ctx.syncActiveCamera(
        Math.max(1, ctx.config.canvas.clientWidth || 1),
        Math.max(1, ctx.config.canvas.clientHeight || 1),
      );
      ctx.onCameraChange?.(ctx.view);
    }
    ctx.renderDirty = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:223

```ts
export function pickRuntimeWorldPointAtScreen(
  ctx: RuntimeViewportContext,
    px: number,
    py: number,
  ): {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly hitKind: 'surface' | 'terrain' | 'plane';
  } | null {
    return pickAtlasThreeWorldPointAtScreen({
      px,
      py,
      clientWidth: ctx.config.canvas.clientWidth,
      clientHeight: ctx.config.canvas.clientHeight,
      raycaster: ctx.raycaster,
      camera: ctx.camera,
      groundPlane: ctx.groundPlane,
      hasWorldMaps: ctx.worldMaps.length > 0,
      multiMap: ctx.multiMap,
      activePickables: ctx.getActivePickables(),
    });
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:247

```ts
export function zoomRuntimeByFactorAtScreen(
  ctx: RuntimeViewportContext,factor: number, px: number, py: number): AtlasThreeCameraView {
    ctx.flight = null;
    const { nextTargetView, nextZoomAnchor } = solveAtlasThreeZoomByFactor({
      factor,
      px,
      py,
      clientWidth: ctx.config.canvas.clientWidth,
      clientHeight: ctx.config.canvas.clientHeight,
      targetView: ctx.targetView,
      currentZoomAnchor: ctx.zoomAnchor,
      hasWorldMaps: ctx.worldMaps.length > 0,
      terraConaEnabled: ctx.terraConaEnabled,
      mapScale: ctx.mapScale,
      manualPitchOverride: ctx.manualPitchOverride,
      pickWorldPoint: (x, y) => ctx.pickWorldPointAtScreen(x, y),
      sampleFocusElevation:
        ctx.worldMaps.length > 0
          ? (wx, wz) => ctx.multiMap.getActiveEditorElevationY(wx, wz)
          : undefined,
    });
    ctx.targetView = nextTargetView;
    ctx.zoomAnchor = nextZoomAnchor;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      ctx.view = { ...ctx.targetView };
      ctx.zoomAnchor = null;
      ctx.onCameraChange?.(ctx.view);
    }
    ctx.renderDirty = true;
    return { ...ctx.targetView };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:282

```ts
export function frameRuntimeContentBounds(
  ctx: RuntimeViewportContext,opts?: { readonly animateFrom?: 'in' | 'out' | null }): void {
    ctx.ensureScene();
    const bounds =
      ctx.terraConaEnabled && ctx.mapScale === 'world'
        ? { centerX: TERRA_CONA_WORLD_CENTER, centerZ: TERRA_CONA_WORLD_CENTER, fitSpan: 868 }
        : (ctx.plan?.contentBounds ?? {
            centerX: ctx.mapScale === 'settlement' ? 370 : 500,
            centerZ: ctx.mapScale === 'settlement' ? 485 : 500,
            fitSpan:
              ctx.mapScale === 'world' ? 430 : ctx.mapScale === 'settlement' ? 195 : 130,
          });
    const mode = ctx.targetView.mode;
    const targetSpan = bounds.fitSpan;
    // SWS-05 (E2): preserve current yaw orientation across mode/map framing.
    const targetYaw = ctx.targetView.yawRad;
    const targetPitch = autoAtlasThreePitchForSpan(mode, targetSpan);
    ctx.manualPitchOverride = false;

    if (opts?.animateFrom) {
      const startSpan =
        opts.animateFrom === 'in'
          ? Math.min(3600, targetSpan * 1.48)
          : Math.max(48, targetSpan * 0.68);
      ctx.view = {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: startSpan,
        yawRad: targetYaw,
        pitchRad: autoAtlasThreePitchForSpan(mode, startSpan),
      };
      ctx.targetView = { ...ctx.view };
      ctx.setView(
        {
          mode,
          x: bounds.centerX,
          z: bounds.centerZ,
          span: targetSpan,
          yawRad: targetYaw,
          pitchRad: targetPitch,
        },
        true,
      );
      return;
    }

    ctx.setView(
      {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: targetSpan,
        yawRad: targetYaw,
        pitchRad: targetPitch,
      },
      false,
    );
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:342

```ts
export function resetRuntimeCamera(
  ctx: RuntimeViewportContext,): void {
    ctx.ensureScene();
    const bounds =
      ctx.terraConaEnabled && ctx.mapScale === 'world'
        ? { centerX: TERRA_CONA_WORLD_CENTER, centerZ: TERRA_CONA_WORLD_CENTER, fitSpan: 868 }
        : (ctx.plan?.contentBounds ?? {
            centerX: ctx.mapScale === 'settlement' ? 370 : 500,
            centerZ: ctx.mapScale === 'settlement' ? 485 : 500,
            fitSpan:
              ctx.mapScale === 'world' ? 430 : ctx.mapScale === 'settlement' ? 195 : 130,
          });
    const mode = ctx.targetView.mode;
    ctx.manualPitchOverride = false;
    ctx.setView(
      {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: bounds.fitSpan,
        yawRad: mode === 'ortho-topdown' ? 0 : 0.42,
        pitchRad: autoAtlasThreePitchForSpan(mode, bounds.fitSpan),
      },
      true,
    );
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:370

```ts
export function setRuntimePlacementPreview(
  ctx: RuntimeViewportContext,
    preview: {
      readonly x: number;
      readonly z: number;
      readonly y?: number;
      readonly radius: number;
      readonly angleDeg: number;
      readonly widthScale?: number;
      readonly width?: number;
      readonly depth?: number;
    } | null,
  ): void {
    if (!preview || !Number.isFinite(preview.x) || !Number.isFinite(preview.z)) {
      if (ctx.envRig.placementGhostGroup.visible) {
        ctx.envRig.placementGhostGroup.visible = false;
        ctx.renderDirty = true;
      }
      return;
    }
    const r = Math.max(4, preview.radius);
    const wScale = Math.max(0.4, Math.min(2.5, preview.widthScale ?? 1));
    const width =
      typeof preview.width === 'number' && Number.isFinite(preview.width) && preview.width > 0
        ? preview.width
        : r * 1.4 * wScale;
    const depth =
      typeof preview.depth === 'number' && Number.isFinite(preview.depth) && preview.depth > 0
        ? preview.depth
        : r * 1.4;
    const groundY =
      typeof preview.y === 'number' && Number.isFinite(preview.y)
        ? preview.y
        : ctx.worldMaps.length > 0
          ? ctx.multiMap.getActiveEditorElevationY(preview.x, preview.z)
          : 0;
    ctx.envRig.placementGhostGroup.position.set(preview.x, groundY + 0.35, preview.z);
    ctx.envRig.placementGhostGroup.rotation.set(0, (preview.angleDeg * Math.PI) / 180, 0);
    ctx.envRig.placementGhostRing.scale.set(width * 0.62, 1, depth * 0.62);
    ctx.envRig.placementGhostFootprint.scale.set(width, 1, depth);
    const arrowScale = Math.max(6, Math.min(28, Math.min(width, depth) * 0.45));
    ctx.envRig.placementGhostArrow.scale.set(arrowScale, arrowScale, arrowScale);
    ctx.envRig.placementGhostArrow.position.set(0, 0.28, depth * 0.5 + arrowScale * 0.45 + 2);
    ctx.envRig.placementGhostGroup.visible = true;
    ctx.renderDirty = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:417

```ts
export function screenToRuntimeGround(
  ctx: RuntimeViewportContext,px: number, py: number, elevationY?: number): { readonly x: number; readonly z: number } | null {
    const w = ctx.config.canvas.clientWidth || 1;
    const h = ctx.config.canvas.clientHeight || 1;
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    ctx.raycaster.setFromCamera(ndc, ctx.camera);
    const out = new THREE.Vector3();
    const plane =
      typeof elevationY === 'number' && Number.isFinite(elevationY)
        ? ctx.editPlane.set(ctx.editPlaneNormal, -elevationY)
        : ctx.groundPlane;
    if (!ctx.raycaster.ray.intersectPlane(plane, out)) return null;
    return { x: out.x, z: out.z };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:432

```ts
export function projectRuntimeWorldPointToScreen(
  ctx: RuntimeViewportContext,
    x: number,
    z: number,
    y?: number,
  ): { readonly px: number; readonly py: number; readonly visible: boolean } {
    const w = Math.max(1, ctx.config.canvas.clientWidth || 1);
    const h = Math.max(1, ctx.config.canvas.clientHeight || 1);
    const pyWorld = y ?? (ctx.worldMaps.length > 0 ? ctx.multiMap.getActiveEditorElevationY(x, z) : 0);
    const v = new THREE.Vector3(x, pyWorld, z).project(ctx.camera);
    const px = ((v.x + 1) * 0.5) * w;
    const py = ((1 - v.y) * 0.5) * h;
    return {
      px: Math.round(px * 100) / 100,
      py: Math.round(py * 100) / 100,
      visible: v.z >= -1 && v.z <= 1 && px >= 0 && px <= w && py >= 0 && py <= h,
    };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:451

```ts
export function setRuntimeTerrainBrushPreview(
  ctx: RuntimeViewportContext,
  spec: AtlasThreeTerrainBrushSpec | null,
): void {
  if (ctx.disposed) return;
  if (!spec) {
    if (ctx.envRig.terrainBrush.group.visible) {
      ctx.envRig.terrainBrush.hide();
      ctx.renderDirty = true;
    }
    return;
  }
  const sampleY =
    spec.sampleY ??
    ((wx: number, wz: number): number => {
      if (ctx.worldMaps.length > 0) return ctx.multiMap.getActiveEditorElevationY(wx, wz);
      if (ctx.terraConaEnabled && ctx.mapScale === 'world') return sampleTerraConaReliefElevation(wx, wz);
      return 0;
    });
  ctx.envRig.terrainBrush.update(spec, sampleY);
  ctx.renderDirty = true;
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:474

```ts
export function setRuntimeRoadSplinePreview(
  ctx: RuntimeViewportContext,
  spec: AtlasThreeRoadSplinePreviewSpec | null,
): void {
  if (ctx.disposed) return;
  if (!spec) {
    if (ctx.envRig.roadSplinePreview.group.visible) {
      ctx.envRig.roadSplinePreview.hide();
      ctx.renderDirty = true;
    }
    return;
  }
  const sampleY =
    spec.sampleY ??
    ((wx: number, wz: number): number => {
      if (ctx.worldMaps.length > 0) return ctx.multiMap.getActiveEditorElevationY(wx, wz);
      if (ctx.terraConaEnabled && ctx.mapScale === 'world') return sampleTerraConaReliefElevation(wx, wz);
      return 0;
    });
  ctx.envRig.roadSplinePreview.update(spec, sampleY);
  ctx.renderDirty = true;
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts:497

```ts
export function setRuntimeZonePropPreview(
  ctx: RuntimeViewportContext,
  spec: AtlasThreeZonePropPreviewSpec | null,
): void {
  if (ctx.disposed) return;
  if (!spec) {
    if (ctx.envRig.zonePropPreview.group.visible) {
      ctx.envRig.zonePropPreview.hide();
      ctx.renderDirty = true;
    }
    return;
  }
  const sampleY =
    spec.sampleY ??
    ((wx: number, wz: number): number => {
      if (ctx.worldMaps.length > 0) return ctx.multiMap.getActiveEditorElevationY(wx, wz);
      if (ctx.terraConaEnabled && ctx.mapScale === 'world') return sampleTerraConaReliefElevation(wx, wz);
      return 0;
    });
  ctx.envRig.zonePropPreview.update(spec, sampleY);
  ctx.renderDirty = true;
}
```

### src/infrastructure/world/atlas-three/atlas-three-runtime.ts:82

```ts
export class AtlasThreeRuntime {
  private readonly solavisEngine: SolavisEngine;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly root = new THREE.Group();
  private readonly midDetailGroup = new THREE.Group();
  private readonly nearDetailGroup = new THREE.Group();
  private readonly multiMap: AtlasThreeMultiMapGraph;
  private worldMaps: readonly AtlasWorldSceneMapInput[] = [];
  private terraCona: AtlasThreeTerraConaLayer | null = null;
  private terraConaLoad: Promise<void> | null = null;
  private terraConaEnabled = false;
  private terraConaMapStyle: TerraConaMapStyle = 'satellite';
  private readonly scratchProjVec = new THREE.Vector3();
  private terraConaBuildingEdits: TerraConaBuildingEditsState | null = null;
  private terraConaSettlementCapital: string | null = null;
  private terraConaSyncAt = 0;
  private worldSources = new Map<string, AtlasThreeWorldMapSource>();
  private worldScenePlan: AtlasWorldScenePlan | null = null;
  private focusTargetMapId: string | null = null;
  private lastReportedEditorMapId: string | null | undefined = undefined;
  private clearRootCount = 0;
  private lodTier: AtlasGeometryLodTier = 'mid';
  private scatterInstanceCount = 0;
  private singleDocMaxElevation = 0;
  private readonly lightingCache: LightingSyncCache = {
    cachedWorldElevKey: '',
    cachedWorldFocusElev: 0,
    cachedWorldMaxElev: 0,
    lastAtmosphereKey: '',
    lastAtmosphereSpec: null,
    lastFogExpDensity: 0,
    lastShadowHalf: 0,
    lastVisibleGroundSpanWu: 0,
  };
  private readonly scatterTierMeshes: AtlasThreeScatterTierMesh[] = [];
  private activeGizmoAxis: 'x' | 'z' | null = null;
  private readonly envRig: AtlasThreeEnvironmentRig;
  private readonly hemi = new THREE.HemisphereLight();
  private readonly sun = new THREE.DirectionalLight();
  private readonly fill = new THREE.DirectionalLight();
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = new THREE.OrthographicCamera();
  private readonly materialKit: AtlasThreeMaterialKit;
  private readonly smokePuffs: AtlasThreeSmokePuff[] = [];
  private readonly torchLights: AtlasThreeTorchLight[] = [];
  private readonly fx: AtlasThreeRuntimeFx;
  private readonly pickables: THREE.Mesh[] = [];
  private readonly interiorPbrCache = new AtlasThreePbrMapCache(4);
  private readonly interiorPbrMaterials = new Map<AtlasThreeSurfaceKey, THREE.MeshStandardMaterial>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly editPlaneNormal = new THREE.Vector3(0, 1, 0);
  private readonly editPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private presetId: AtlasGraphicsPresetId;
  private doc: UnifiedCanvasDoc | null = null;
  private mapScale: AtlasMapScale = 'world';
  private look: AtlasThreeLook = 'outdoor';
  /** True when SWS active editor (or local look) is indoor — drives meadow/terrain/shadow budgets. */
  private deepIndoorFocus = false;
  private needReapplyTerraConaOverride = false;
  private seed = 'dornhain.unified.v4';
  private hideRoofs = false;
  private hideRoads = false;
  private activeFloorLevel: number | null = null;
  private lightingMode: AtlasThreeLightingMode = 'day';
  private atmosphereState: AtlasAtmosphereState | null = null;
  private readonly tmpHorizon = new THREE.Color();
  private readonly tmpMist = new THREE.Color();
  private readonly sceneBg = new THREE.Color('#98bec3');
  private readonly sceneFog = new THREE.FogExp2('#98bec3', 0.0012);
  private readonly rainSystem: AtlasThreeRainSystem;
  private readonly referenceImageLayer = new AtlasThreeReferenceImageLayer({
    onReady: () => {
      this.renderDirty = true;
    },
  });
  private referenceImageState: AtlasReferenceImageLayer | null = null;
  private referenceImageUrl: string | null = null;
  private styleMode: AtlasThreeStyleMode = 'pbr';
  private showGrid = false;
  private pins: readonly AtlasMapPin[] = [];
  private selectedId: string | null = null;
  private selectedTerraConaBuildingId: string | null = null;
  private gizmoVisible = false;
  private isPlayerView = false;
  private worldId = 'default';
  private ownerId: string | null = null;
  private sagaPublicId: string | null = null;
  private streamingAuthScopeKey = buildAtlasStreamingAuthScopeKey({
    worldId: 'default',
    isPlayerView: false,
    sagaPublicId: null,
  });
  private lastAppliedStyleMode: AtlasThreeStyleMode | null = null;
  private lastAppliedStyleLook: AtlasThreeLook | null = null;
  private lastAppliedMaterialCount = -1;
  private lastAppliedMaterialMutationVersion = -1;
  private lastAppliedMultiMapGroupCount = -1;
  private fogOverlayHandle: AtlasThreeFogOverlayHandle | null = null;
  private plan: AtlasThreeScenePlan | null = null;
  private sceneKey = '';
  private docRevision = 0;
  private manualPitchOverride = false;
  private view: AtlasThreeCameraView = {
    mode: 'diorama-oblique',
    x: 775,
    z: 775,
    span: 660,
    yawRad: 0.42,
    pitchRad: autoAtlasThreePitchForSpan('diorama-oblique', 660),
  };
  private targetView: AtlasThreeCameraView = { ...this.view };
  /** Active cursor-pinned 3D world anchor maintained across every intermediate damped frame (Phase A). */
  private zoomAnchor: AtlasThreeZoomAnchor | null = null;
  private flight: {
    readonly from: AtlasThreeCameraView;
    readonly to: AtlasThreeCameraView;
    readonly startMs: number;
    readonly durationMs: number;
  } | null = null;
  private rafId = 0;
  private startTime = performance.now();
  private lastFrameMs = performance.now();
  private lastCameraNotifyMs = 0;
  private lastIdleRenderMs = 0;
  private renderDirty = true;
  /** Rolling full-rate render FPS (only samples frames that actually call renderer.render). */
  private fpsSamples: number[] = [];
  private lastRenderAtMs = 0;
  private lastFps = 0;
  private worldMapsTopologySig = '';
  private lastPinEmitKey = '';
  private disposed = false;
  private contextLost = false;
  private readonly onCameraChange?: (view: AtlasThreeCameraView) => void;
  private readonly onProjectedPins?: (pins: readonly AtlasThreeProjectedPin[]) => void;
  private readonly onContextLostChange?: (lost: boolean) => void;
  private readonly onContextLostListener: (ev: Event) => void;
  private readonly onContextRestoredListener: () => void;

  constructor(private readonly config: AtlasThreeRuntimeConfig) {
    this.presetId = config.presetId;
    this.onCameraChange = config.onCameraChange;
    this.onProjectedPins = config.onProjectedPins;
    this.onContextLostChange = config.onContextLostChange;

    this.solavisEngine = createSolavisRenderer({
      canvas: config.canvas,
      qualityTier: config.presetId,
      antialias: config.presetId !== 'lite',
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
      shadowMapEnabled: true,
      shadowMapType: THREE.PCFShadowMap,
    });
    this.renderer = this.solavisEngine.renderer;
    this.applyQualityProfile(config.presetId);

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.materialKit = new AtlasThreeMaterialKit({
      presetId: config.presetId,
      maxAnisotropy: aniso,
      seed: this.seed,
      authScope: {
        worldId: this.worldId,
        ownerId: this.ownerId,
        visibility: this.isPlayerView ? 'player' : 'gm',
        sagaPublicId: this.sagaPublicId,
      },
    });
    this.envRig = createAtlasThreeEnvironmentRig();
    this.fx = new AtlasThreeRuntimeFx(this.renderer, this.scene, this.envRig, () => {
      this.renderDirty = true;
    });
    this.sun.castShadow = true;
    this.scene.add(
      this.envRig.skyDome,
      this.envRig.infiniteOcean,
      this.envRig.infiniteMeadow,
      this.envRig.gridMesh,
      this.hemi,
      this.sun,
      this.sun.target,
      this.fill,
      this.fill.target,
      this.root,
      this.envRig.gizmoGroup, this.envRig.placementGhostGroup, this.envRig.terrainBrush.group, this.envRig.roadSplinePreview.group, this.envRig.committedSplineRoadsHost, this.envRig.zonePropPreview.group, this.envRig.committedStreetPropsHost,
    );

    this.onContextLostListener = (ev: Event) => {
      ev.preventDefault();
      this.contextLost = true;
      this.rainSystem.handleContextLost();
      this.fx.handleContextLost();
      this.referenceImageLayer.handleContextLost();
      this.onContextLostChange?.(true);
    };
    this.onContextRestoredListener = () => {
      if (this.disposed) return;
      this.contextLost = false;
      this.fx.handleContextRestored(() => {
        this.renderDirty = true;
      });
      this.envRig.haloTex.needsUpdate = true;
      this.envRig.aoTex.needsUpdate = true;
      this.envRig.mistTex.needsUpdate = true;
      this.materialKit.handleContextRestored();
      this.multiMap.worldTerrain.handleContextRestored();
      this.terraCona?.handleContextRestored();
      this.referenceImageLayer.handleContextRestored();
      this.lightingCache.lastAtmosphereSpec = null;
      this.lightingCache.lastAtmosphereKey = '';
      this.sceneKey = '';
      this.renderDirty = true;
      this.onContextLostChange?.(false);
    };
    this.rainSystem = new AtlasThreeRainSystem(this.scene);
    this.scene.add(this.referenceImageLayer.group);
    this.multiMap = new AtlasThreeMultiMapGraph(
      (key, seedOverride) => this.getMaterial(key, seedOverride),
      this.envRig.waterMat,
      this.envRig.aoMat,
      {
        register: (base, clone) => this.materialKit.registerMaterialClone(base, clone),
        unregister: (clone) => this.materialKit.unregisterMaterialClone(clone),
      },
    );
    this.multiMap.worldTerrain.setPresetId(this.presetId);
    this.scene.add(this.multiMap.rootGroup);
    config.canvas.addEventListener('webglcontextlost', this.onContextLostListener);
    config.canvas.addEventListener('webglcontextrestored', this.onContextRestoredListener);

    this.startLoop();
  }

  applyQualityProfile(presetId: AtlasGraphicsPresetId): void {
    if (this.disposed) return;
    this.presetId = presetId;
    this.applyScaleQualityHints();
    const shadowSize = presetId === 'high' ? 2048 : 1024;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.enabled = true;
    const prevShadow = this.sun.shadow.mapSize.x;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    if (prevShadow !== shadowSize && this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.shadow.radius = presetId === 'high' ? 3 : 1.5;
    this.sun.castShadow = true;
    this.materialKit?.applyPreset(presetId);
    this.multiMap?.worldTerrain.setPresetId(presetId);
    this.lastAppliedStyleMode = null;
    if (this.materialKit) {
      this.applyStyleToMaterials(true);
    }
    this.sceneKey = '';
    this.renderDirty = true;
  }

  /**
   * Indoor / settlement scale DPR cap without flipping shadow modes/targets
   * (avoiding SwiftShader full-scene shader recompilations during zoom transitions).
   */

  private ctx() {
    const s = this;
    return {
      config: s.config, renderer: s.renderer, scene: s.scene, root: s.root,
      midDetailGroup: s.midDetailGroup, nearDetailGroup: s.nearDetailGroup,
      multiMap: s.multiMap, envRig: s.envRig, fx: s.fx, hemi: s.hemi, sun: s.sun, fill: s.fill,
      rainSystem: s.rainSystem, referenceImageLayer: s.referenceImageLayer,
      lightingCache: s.lightingCache, groundPlane: s.groundPlane,
      editPlane: s.editPlane, editPlaneNormal: s.editPlaneNormal, raycaster: s.raycaster,
      scratchProjVec: s.scratchProjVec, tmpHorizon: s.tmpHorizon, tmpMist: s.tmpMist,
      sceneBg: s.sceneBg, sceneFog: s.sceneFog, materialKit: s.materialKit,
      interiorPbrCache: s.interiorPbrCache, interiorPbrMaterials: s.interiorPbrMaterials,
      pickables: s.pickables, scatterTierMeshes: s.scatterTierMeshes,
      smokePuffs: s.smokePuffs, torchLights: s.torchLights, presetId: s.presetId,
      startTime: s.startTime, onCameraChange: s.onCameraChange, onProjectedPins: s.onProjectedPins,
      getActivePickables: () => s.getActivePickables(),
      getMaterial: (k: AtlasThreeSurfaceKey, so?: string) => s.getMaterial(k, so),
      getWorldCameraState: () => s.getWorldCameraState(),
      setWorldCameraState: (n: AtlasWorldCameraState, a?: boolean, o?: { readonly preserveMinSpan?: boolean }) => s.setWorldCameraState(n, a, o),
      setActiveGizmoAxis: (a: 'x' | 'z' | null) => s.setActiveGizmoAxis(a),
      updateStreamingAuthScopeKey: () => s.updateStreamingAuthScopeKey(),
      applyScaleQualityHints: (fi?: boolean) => s.applyScaleQualityHints(fi),
      applyStyleToMaterials: (mm?: boolean) => s.applyStyleToMaterials(mm),
      applyTerraConaWorldOverride: () => s.applyTerraConaWorldOverride(),
      ensureTerraConaLayer: () => s.ensureTerraConaLayer(),
      ensureScene: (dt?: number) => s.ensureScene(dt),
      syncActiveCamera: (w: number, h: number) => s.syncActiveCamera(w, h),
      syncCameraAndLighting: (w: number, h: number, e: number) => s.syncCameraAndLighting(w, h, e),
      emitProjectedPins: (w: number, h: number) => s.emitProjectedPins(w, h),
      setView: (n: Partial<AtlasThreeCameraView>, a?: boolean, o?: { readonly manualPitch?: boolean; readonly preserveMinSpan?: boolean; readonly durationMs?: number }) => s.setView(n, a, o),
      pickWorldPointAtScreen: (px: number, py: number) => s.pickWorldPointAtScreen(px, py),
      zoomByFactorAtScreen: (f: number, px: number, py: number) => s.zoomByFactorAtScreen(f, px, py),
      computeEffectiveLodSpan: () => s.computeEffectiveLodSpan(),
      applyLodTierVisibility: () => s.applyLodTierVisibility(),
      updateSelectionGizmo: () => s.updateSelectionGizmo(),
      clearRoot: () => s.clearRoot(),
      get doc() { return s.doc; }, set doc(v) { s.doc = v; }, get docRevision() { return s.docRevision; }, set docRevision(v) { s.docRevision = v; }, get mapScale() { return s.mapScale; }, set mapScale(v) { s.mapScale = v; },
      get deepIndoorFocus() { return s.deepIndoorFocus; }, set deepIndoorFocus(v) { s.deepIndoorFocus = v; }, get look() { return s.look; }, set look(v) { s.look = v; }, get seed() { return s.seed; }, set seed(v) { s.seed = v; },
      get hideRoofs() { return s.hideRoofs; }, set hideRoofs(v) { s.hideRoofs = v; }, get hideRoads() { return s.hideRoads; }, set hideRoads(v) { s.hideRoads = v; }, get activeFloorLevel() { return s.activeFloorLevel; }, set activeFloorLevel(v) { s.activeFloorLevel = v; },
      get lightingMode() { return s.lightingMode; }, set lightingMode(v) { s.lightingMode = v; }, get atmosphereState() { return s.atmosphereState; }, set atmosphereState(v) { s.atmosphereState = v; }, get styleMode() { return s.styleMode; }, set styleMode(v) { s.styleMode = v; },
      get showGrid() { return s.showGrid; }, set showGrid(v) { s.showGrid = v; }, get pins() { return s.pins; }, set pins(v) { s.pins = v; }, get selectedId() { return s.selectedId; }, set selectedId(v) { s.selectedId = v; },
      get selectedTerraConaBuildingId() { return s.selectedTerraConaBuildingId; }, set selectedTerraConaBuildingId(v) { s.selectedTerraConaBuildingId = v; }, get gizmoVisible() { return s.gizmoVisible; }, set gizmoVisible(v) { s.gizmoVisible = v; }, get isPlayerView() { return s.isPlayerView; }, set isPlayerView(v) { s.isPlayerView = v; },
      get worldId() { return s.worldId; }, set worldId(v) { s.worldId = v; }, get ownerId() { return s.ownerId; }, set ownerId(v) { s.ownerId = v; }, get sagaPublicId() { return s.sagaPublicId; }, set sagaPublicId(v) { s.sagaPublicId = v; },
      get streamingAuthScopeKey() { return s.streamingAuthScopeKey; }, set streamingAuthScopeKey(v) { s.streamingAuthScopeKey = v; }, get lastAppliedStyleMode() { return s.lastAppliedStyleMode; }, set lastAppliedStyleMode(v) { s.lastAppliedStyleMode = v; }, get lastAppliedStyleLook() { return s.lastAppliedStyleLook; }, set lastAppliedStyleLook(v) { s.lastAppliedStyleLook = v; },
      get lastAppliedMaterialCount() { return s.lastAppliedMaterialCount; }, set lastAppliedMaterialCount(v) { s.lastAppliedMaterialCount = v; }, get lastAppliedMaterialMutationVersion() { return s.lastAppliedMaterialMutationVersion; }, set lastAppliedMaterialMutationVersion(v) { s.lastAppliedMaterialMutationVersion = v; }, get lastAppliedMultiMapGroupCount() { return s.lastAppliedMultiMapGroupCount; }, set lastAppliedMultiMapGroupCount(v) { s.lastAppliedMultiMapGroupCount = v; },
      get lastPinEmitKey() { return s.lastPinEmitKey; }, set lastPinEmitKey(v) { s.lastPinEmitKey = v; }, get renderDirty() { return s.renderDirty; }, set renderDirty(v) { s.renderDirty = v; }, get worldMaps() { return s.worldMaps; }, set worldMaps(v) { s.worldMaps = v; },
      get worldSources() { return s.worldSources; }, set worldSources(v) { s.worldSources = v; }, get worldMapsTopologySig() { return s.worldMapsTopologySig; }, set worldMapsTopologySig(v) { s.worldMapsTopologySig = v; }, get worldScenePlan() { return s.worldScenePlan; }, set worldScenePlan(v) { s.worldScenePlan = v; },
      get focusTargetMapId() { return s.focusTargetMapId; }, set focusTargetMapId(v) { s.focusTargetMapId = v; }, get lastReportedEditorMapId() { return s.lastReportedEditorMapId; }, set lastReportedEditorMapId(v) { s.lastReportedEditorMapId = v; }, get sceneKey() { return s.sceneKey; }, set sceneKey(v) { s.sceneKey = v; },
      get lodTier() { return s.lodTier; }, set lodTier(v) { s.lodTier = v; }, get terraCona() { return s.terraCona; }, set terraCona(v) { s.terraCona = v; }, get terraConaLoad() { return s.terraConaLoad; }, set terraConaLoad(v) { s.terraConaLoad = v; }, get terraConaEnabled() { return s.terraConaEnabled; }, set terraConaEnabled(v) { s.terraConaEnabled = v; },
      get terraConaMapStyle() { return s.terraConaMapStyle; }, set terraConaMapStyle(v) { s.terraConaMapStyle = v; }, get terraConaBuildingEdits() { return s.terraConaBuildingEdits; }, set terraConaBuildingEdits(v) { s.terraConaBuildingEdits = v; }, get terraConaSettlementCapital() { return s.terraConaSettlementCapital; }, set terraConaSettlementCapital(v) { s.terraConaSettlementCapital = v; },
      get terraConaSyncAt() { return s.terraConaSyncAt; }, set terraConaSyncAt(v) { s.terraConaSyncAt = v; }, get needReapplyTerraConaOverride() { return s.needReapplyTerraConaOverride; }, set needReapplyTerraConaOverride(v) { s.needReapplyTerraConaOverride = v; }, get referenceImageState() { return s.referenceImageState; }, set referenceImageState(v) { s.referenceImageState = v; },
      get referenceImageUrl() { return s.referenceImageUrl; }, set referenceImageUrl(v) { s.referenceImageUrl = v; }, get camera() { return s.camera; }, set camera(v) { s.camera = v; }, get fogOverlayHandle() { return s.fogOverlayHandle; }, set fogOverlayHandle(v) { s.fogOverlayHandle = v; },
      get plan() { return s.plan; }, set plan(v) { s.plan = v; }, get clearRootCount() { return s.clearRootCount; }, set clearRootCount(v) { s.clearRootCount = v; }, get scatterInstanceCount() { return s.scatterInstanceCount; }, set scatterInstanceCount(v) { s.scatterInstanceCount = v; },
      get singleDocMaxElevation() { return s.singleDocMaxElevation; }, set singleDocMaxElevation(v) { s.singleDocMaxElevation = v; }, get view() { return s.view; }, set view(v) { s.view = v; }, get targetView() { return s.targetView; }, set targetView(v) { s.targetView = v; },
      get zoomAnchor() { return s.zoomAnchor; }, set zoomAnchor(v) { s.zoomAnchor = v; }, get flight() { return s.flight; }, set flight(v) { s.flight = v; }, get manualPitchOverride() { return s.manualPitchOverride; }, set manualPitchOverride(v) { s.manualPitchOverride = v; },
      get disposed() { return s.disposed; }, get rafId() { return s.rafId; }, set rafId(v) { s.rafId = v; }, get contextLost() { return s.contextLost; }, get lastFrameMs() { return s.lastFrameMs; }, set lastFrameMs(v) { s.lastFrameMs = v; },
      get lastCameraNotifyMs() { return s.lastCameraNotifyMs; }, set lastCameraNotifyMs(v) { s.lastCameraNotifyMs = v; }, get lastIdleRenderMs() { return s.lastIdleRenderMs; }, set lastIdleRenderMs(v) { s.lastIdleRenderMs = v; }, get lastRenderAtMs() { return s.lastRenderAtMs; }, set lastRenderAtMs(v) { s.lastRenderAtMs = v; },
      get lastFps() { return s.lastFps; }, set lastFps(v) { s.lastFps = v; }, get fpsSamples() { return s.fpsSamples; }, set fpsSamples(v) { s.fpsSamples = v; },
    };
  }

  private applyScaleQualityHints(forceIndoor = false): void {
    applyRuntimeScaleQualityHints(this.ctx(), forceIndoor);
  }

  setSceneState(input: RuntimeStateSceneInput): void {
    applyRuntimeSceneState(this.ctx(), input);
  }

  setActiveFloorLevel(level: number | null): void {
    const normalized = level === null ? null : Math.round(level);
    if (this.activeFloorLevel === normalized) return;
    this.activeFloorLevel = normalized;
    this.docRevision += 1;
    this.sceneKey = '';
    this.renderDirty = true;
  }

  private applyStyleToMaterials(applyToMultiMap = false): void {
    applyRuntimeStyleToMaterials(this.ctx(), applyToMultiMap);
  }

  setFocusTargetMapId(mapId: string | null): void {
    this.focusTargetMapId = mapId;
    this.renderDirty = true;
  }

  isFlightActive(): boolean {
    return this.flight !== null;
  }

  getActiveScenePlan(): AtlasWorldScenePlan | null {
    return this.worldScenePlan;
  }

  private applyTerraConaWorldOverride(): void {
    applyRuntimeTerraConaWorldOverride(this.ctx());
  }

  setTerraConaPresentation(input: {
    readonly enabled: boolean;
    readonly settlementCapital?: string | null;
    readonly buildingEdits?: TerraConaBuildingEditsState | null;
  }): void {
    applyRuntimeTerraConaPresentation(this.ctx(), input);
  }

  getTerraConaBuildingCanvasTransform(
    buildingId: string,
  ): { readonly canvasX: number; readonly canvasY: number; readonly canvasZ: number; readonly radius: number } | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    return this.terraCona.getBuildingCanvasTransform(buildingId);
  }

  terraConaCanvasPointToWorld(canvasX: number, canvasZ: number): { readonly x: number; readonly z: number } { return this.terraCona ? this.terraCona.canvasPointToWorld(canvasX, canvasZ) : { x: canvasX, z: canvasZ }; }
  getTerraConaSettlementTransform() { return this.terraCona?.getSettlementTransform() ?? null; }
  getTerrainWaterLevel(): number | null { const wt = this.worldMaps.length > 0 ? this.multiMap.worldTerrain.getSource() : null; if (wt) return wt.waterLevel; const hf = this.doc?.heightfield && !this.doc.heightfield.biomeOnly ? this.doc.heightfield : null; if (hf) return hf.waterLevel; return this.terraConaEnabled && this.mapScale === 'world' ? 0 : null; }
  snapTerraConaWorldPointToStreet(worldX: number, worldZ: number) { return this.terraCona?.snapWorldPointToActiveStreet(worldX, worldZ) ?? null; }
  setTerrainBrushPreview(spec: AtlasThreeTerrainBrushSpec | null): void { setRuntimeTerrainBrushPreview(this.ctx(), spec); }
  setRoadSplinePreview(spec: AtlasThreeRoadSplinePreviewSpec | null): void { setRuntimeRoadSplinePreview(this.ctx(), spec); }
  setZonePropPreview(spec: AtlasThreeZonePropPreviewSpec | null): void { setRuntimeZonePropPreview(this.ctx(), spec); }

  getTerraConaBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    return this.terraCona.getBuildingHitById(buildingId);
  }

  setReferenceImagePresentation(input: { readonly layer: AtlasReferenceImageLayer | null | undefined; readonly resolvedUrl: string | null }): void { applyRuntimeReferenceImage(this.ctx(), input); }
  setTerraConaMapStyle(style: TerraConaMapStyle): void { applyRuntimeTerraConaMapStyle(this.ctx(), style); }
  getTerraConaMapStyle(): TerraConaMapStyle {
    return this.terraConaMapStyle;
  }



  projectWorldPoints(points: readonly { readonly id: string; readonly x: number; readonly z: number }[]) {
    return projectRuntimeWorldPoints(this.ctx(), points);
  }

  getTerraConaStats(): AtlasThreeTerraConaStats {
    return this.terraCona?.getStats() ?? EMPTY_TERRA_CONA_STATS;
  }

  pickTerraConaBuildingAtScreen(px: number, py: number): TerraConaBuildingPickHit | null { return pickRuntimeTerraConaBuilding(this.ctx(), px, py); }
  setTerraConaBuildingHighlight(kind: 'hover' | 'selected', hit: TerraConaBuildingPickHit | null): void { setRuntimeTerraConaHighlight(this.ctx(), kind, hit); }
  listTerraConaBuildings(capital?: string): readonly TerraConaBuildingPickHit[] { return listRuntimeTerraConaBuildings(this.ctx(), capital); }
  projectTerraConaBuildingToScreen(buildingId: string): { readonly px: number; readonly py: number; readonly visible: boolean } | null { return projectRuntimeTerraConaBuilding(this.ctx(), buildingId); }
  private ensureTerraConaLayer(): void { ensureRuntimeTerraConaLayer(this.ctx()); }
  setWorldSceneGraph(input: {
    readonly maps: readonly AtlasWorldSceneMapInput[];
    readonly sources: readonly AtlasThreeWorldMapSource[];
  }): void {
    applyRuntimeWorldSceneGraph(this.ctx(), input);
  }

  getWorldCameraState(): AtlasWorldCameraState {
    return createAtlasWorldCameraState({
      focusWorld: { x: this.view.x, y: this.view.z, z: 0 },
      span: this.view.span,
      yawRad: this.view.yawRad,
      pitchRad: this.view.pitchRad,
      projection: this.view.mode,
    });
  }

  setWorldCameraState(
    state: AtlasWorldCameraState,
    animate = false,
    opts?: { readonly preserveMinSpan?: boolean },
  ): void {
    this.setView(
      {
        mode: state.projection,
        x: state.focusWorld.x,
        z: state.focusWorld.y,
        span: state.span,
        yawRad: state.yawRad,
        pitchRad: state.pitchRad,
      },
      animate,
      opts,
    );
  }


  panByScreenDelta(deltaPxX: number, deltaPxY: number): AtlasThreeCameraView {
    return panRuntimeByScreenDelta(this.ctx(), deltaPxX, deltaPxY);
  }

  orbitByDelta(deltaYawRad: number, deltaPitchRad: number): AtlasThreeCameraView {
    return orbitRuntimeByDelta(this.ctx(), deltaYawRad, deltaPitchRad);
  }

  getMultiMapStats(): AtlasThreeMultiMapStats {
    const stats = this.multiMap.getStats();
    return {
      ...stats,
      clearRootCount: this.clearRootCount,
    };
  }

  getView(): AtlasThreeCameraView {
    return { ...this.view };
  }

  getTargetView(): AtlasThreeCameraView {
    return { ...this.targetView };
  }

  setView(
    next: Partial<AtlasThreeCameraView>,
    animate = false,
    opts?: { readonly manualPitch?: boolean; readonly preserveMinSpan?: boolean; readonly durationMs?: number },
  ): void {
    applyRuntimeView(this.ctx(), next, animate, opts);
  }

  pickWorldPointAtScreen(px: number, py: number) {
    return pickRuntimeWorldPointAtScreen(this.ctx(), px, py);
  }

  zoomByFactorAtScreen(factor: number, px: number, py: number): AtlasThreeCameraView {
    return zoomRuntimeByFactorAtScreen(this.ctx(), factor, px, py);
  }

  zoomAtScreen(deltaY: number, px: number, py: number): AtlasThreeCameraView {
    const clampedDelta = Math.max(-240, Math.min(240, Number.isFinite(deltaY) ? deltaY : 0));
    const factor = Math.exp(clampedDelta * 0.00125);
    return this.zoomByFactorAtScreen(factor, px, py);
  }

  /** Smoothly ease yaw (e.g. clicking the compass dial snaps smoothly back to 0° North). */
  setYawAnimated(yawRad: number): void {
    this.setView({ yawRad }, true);
  }

  flyTo(x: number, z: number, span: number): void {
    this.manualPitchOverride = false;
    this.setView(
      {
        x,
        z,
        span,
        pitchRad: autoAtlasThreePitchForSpan(this.targetView.mode, span),
      },
      true,
    );
  }

  /** Capture the current WebGL frame as a lightweight JPEG data URL for seamless flight transitions. */
  captureFrameDataUrl(): string | null {
    try {
      if (this.disposed || this.contextLost) return null;
      if (this.renderDirty || !this.sceneKey) {
        this.ensureScene();
      }
      const w = Math.max(1, this.config.canvas.clientWidth || 1);
      const h = Math.max(1, this.config.canvas.clientHeight || 1);
      this.syncActiveCamera(w, h);
      this.renderer.render(this.scene, this.camera);
      return this.config.canvas.toDataURL('image/jpeg', 0.84);
    } catch {
      return null;
    }
  }


  frameContentBounds(opts?: { readonly animateFrom?: 'in' | 'out' | null }): void {
    frameRuntimeContentBounds(this.ctx(), opts);
  }

  resetCamera(): void {
    resetRuntimeCamera(this.ctx());
  }

  setPlacementPreview(preview: { readonly x: number; readonly z: number; readonly y?: number; readonly radius: number; readonly angleDeg: number; readonly widthScale?: number; readonly width?: number; readonly depth?: number } | null): void {
    setRuntimePlacementPreview(this.ctx(), preview);
  }

  screenToGround(px: number, py: number, elevationY?: number) {
    return screenToRuntimeGround(this.ctx(), px, py, elevationY);
  }

  sampleTerrainElevation(wx: number, wz: number): number {
    if (this.worldMaps.length > 0 && this.multiMap.worldTerrain.getSource()) return this.multiMap.worldTerrain.sampleElevation(wx, wz);
    const hf = this.doc?.heightfield && !this.doc.heightfield.biomeOnly ? this.doc.heightfield : null;
    if (this.terraConaEnabled && this.mapScale === 'world') return sampleTerraConaBaseElevation(wx, wz) + (hf?.deltaMode ? sampleHeightfield(hf, wx, wz) : 0);
    return hf ? sampleHeightfield(hf, wx, wz) : 0;
  }

  projectWorldPointToScreen(x: number, z: number, y?: number) {
    return projectRuntimeWorldPointToScreen(this.ctx(), x, z, y);
  }

  /** Read-only WebGL renderer identification (hardware vs software labelling, A.3). */
  getRendererInfo(): AtlasThreeRendererInfo {
    return readAtlasThreeRendererInfo({
      renderer: this.renderer,
      contextLost: this.contextLost,
      fps: this.lastFps,
      deepIndoorFocus: this.deepIndoorFocus,
      mapScale: this.mapScale,
      look: this.look,
    });
  }

  /** Raycast screen pointer against visible transform gizmo axis handles (`x` | `z`). */
  pickGizmoAxis(px: number, py: number): 'x' | 'z' | null {
    if (!this.envRig.gizmoGroup.visible || !this.gizmoVisible) return null;
    const w = this.config.canvas.clientWidth || 1;
    const h = this.config.canvas.clientHeight || 1;
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    this.envRig.gizmoGroup.updateMatrixWorld(true);
    const hits = this.raycaster.intersectObjects([this.envRig.gizmoAxisX, this.envRig.gizmoAxisZ], false);
    const first = hits[0]?.object;
    if (first === this.envRig.gizmoAxisX) return 'x';
    if (first === this.envRig.gizmoAxisZ) return 'z';
    return null;
  }

  /** Highlight active gizmo drag axis (`x` | `z` | null). */
  setActiveGizmoAxis(axis: 'x' | 'z' | null): void {
    if (this.activeGizmoAxis === axis) return;
    this.activeGizmoAxis = axis;
    const matX = this.envRig.gizmoAxisX.material;
    const matZ = this.envRig.gizmoAxisZ.material;
    if (matX instanceof THREE.MeshBasicMaterial) {
      matX.color.setHex(axis === 'x' ? 0xfbbf24 : 0xf59e0b);
      matX.opacity = axis === 'z' ? 0.45 : 0.96;
    }
    if (matZ instanceof THREE.MeshBasicMaterial) {
      matZ.color.setHex(axis === 'z' ? 0x22d3ee : 0x06b6d4);
      matZ.opacity = axis === 'x' ? 0.45 : 0.96;
    }
    this.renderDirty = true;
  }

  getLodTier(): AtlasGeometryLodTier {
    return this.lodTier;
  }

  private getActivePickables(): THREE.Object3D[] {
    if (this.worldMaps.length > 0) {
      return [...this.multiMap.getAllPickables()];
    }
    return this.pickables.filter((obj) => obj.visible);
  }

  /**
   * Project a live Multi-Map / local feature id to canvas pixels from its pickable
   * mesh/instance world center (not a flat ground estimate). Elevated indoor props
   * (e.g. `g.tav.table`) miss ground-plane projectWorldPointToScreen on software GL.
   */
  projectFeatureIdToScreen(
    featureId: string,
  ): { readonly px: number; readonly py: number; readonly visible: boolean; readonly y: number } | null {
    return projectAtlasThreeFeatureIdToScreen({
      featureId,
      allPickables: this.getActivePickables(),
      projectWorldPointToScreen: (x, z, elevationY) => this.projectWorldPointToScreen(x, z, elevationY),
    });
  }

  /** Raycast screen coordinates to canonical feature ID (tokens -> doors -> objects -> terrain/floors). */
  pickCanonicalId(px: number, py: number): string | null {
    return pickAtlasThreeCanonicalId({
      px,
      py,
      clientWidth: this.config.canvas.clientWidth,
      clientHeight: this.config.canvas.clientHeight,
      raycaster: this.raycaster,
      camera: this.camera,
      allPickables: this.getActivePickables(),
      doc: this.doc,
      hasWorldMaps: this.worldMaps.length > 0,
      worldSources: this.worldSources,
    });
  }

  getRenderedIds(): string[] {
    if (this.worldMaps.length > 0) {
      return this.multiMap.getRenderedIds();
    }
    return [...(this.plan?.ids ?? [])].sort();
  }

  private updateStreamingAuthScopeKey(): void {
    updateRuntimeStreamingAuthScopeKey(this.ctx());
  }

  setStreamingAuthScope(input: {
    readonly worldId?: string;
    readonly ownerId?: string | null;
    readonly sagaPublicId?: string | null;
    readonly isPlayerView?: boolean;
  }): void {
    applyRuntimeStreamingAuthScope(this.ctx(), input);
  }

  getStats(): {
    readonly calls: number;
    readonly triangles: number;
    readonly geometries: number;
    readonly textures: number;
    readonly contextLost: boolean;
    readonly rooms: number;
    readonly clearRootCount: number;
    readonly activeMapCount: number;
    readonly lodTier: AtlasGeometryLodTier;
    readonly scatterInstances: number;
    readonly cameraMode: AtlasThreeCameraMode;
    readonly pitchRad: number;
    readonly yawRad: number;
    readonly fogExpDensity: number;
    readonly shadowHalf: number;
    readonly visibleGroundSpanWu: number;
  } {
    return {
      calls: this.contextLost ? 0 : this.renderer.info.render.calls,
      triangles: this.contextLost ? 0 : this.renderer.info.render.triangles,
      geometries: this.contextLost ? 0 : this.renderer.info.memory.geometries,
      textures: this.contextLost ? 0 : this.renderer.info.memory.textures,
      contextLost: this.contextLost,
      rooms: this.doc?.rooms.length ?? 0,
      clearRootCount: this.clearRootCount,
      activeMapCount: this.worldMaps.length > 0 ? this.multiMap.getStats().groupCount : 1,
      lodTier: this.lodTier,
      scatterInstances:
        this.worldMaps.length > 0 ? this.multiMap.getScatterCount() : this.scatterInstanceCount,
      cameraMode: this.view.mode,
      pitchRad: this.view.pitchRad,
      yawRad: this.view.yawRad,
      fogExpDensity: this.lightingCache.lastFogExpDensity,
      shadowHalf: this.lightingCache.lastShadowHalf,
      visibleGroundSpanWu: this.lightingCache.lastVisibleGroundSpanWu,
    };
  }

  getAtmosphereStats(): AtlasThreeAtmosphereStats {
    return buildAtlasThreeAtmosphereStats({
      cachedSpec: this.lightingCache.lastAtmosphereSpec,
      atmosphereState: this.atmosphereState,
      lightingMode: this.lightingMode,
      presetId: this.presetId,
      seed: this.seed,
      indoor: this.deepIndoorFocus || this.look === 'indoor' || this.mapScale === 'interior',
      isTopDown: this.view.mode === 'ortho-topdown',
      lastFogExpDensity: this.lightingCache.lastFogExpDensity,
      rain: this.rainSystem.getStats(),
    });
  }

  getStreamingStats(): AtlasThreeStreamingStats {
    return buildAtlasThreeStreamingStats({
      presetId: this.presetId,
      worldMapCount: this.worldMaps.length,
      authScopeKey: this.streamingAuthScopeKey,
      multiMapStats: this.multiMap.getStats(),
      contextLost: this.contextLost,
      renderTriangles: this.renderer.info.render.triangles,
    });
  }

  getMaterialKitStats(): AtlasThreeMaterialKitStats {
    return this.materialKit.getStats();
  }

  private getMaterial(key: AtlasThreeSurfaceKey, seedOverride?: string): THREE.Material {
    return resolveRuntimeMaterial(this.ctx(), key, seedOverride);
  }

  private clearRoot(): void {
    clearRuntimeRoot(this.ctx());
  }

  private computeEffectiveLodSpan() {
    return computeRuntimeEffectiveLodSpan(this.ctx());
  }

  private applyLodTierVisibility(): void {
    applyRuntimeLodTierVisibility(this.ctx());
  }

  private ensureScene(dtSec?: number): void {
    if (this.worldMaps.length > 0) {
      ensureRuntimeMultiMapScene(this.ctx(), dtSec);
      return;
    }
    this.root.visible = true;
    this.multiMap.rootGroup.visible = false;
    const mmStats = this.multiMap.getStats();
    if (
      mmStats.groupCount > 0 ||
      mmStats.terrain.enabled ||
      mmStats.terrain.chunkCount > 0 ||
      mmStats.terrain.cache.cachedCount > 0
    ) {
      this.rainSystem.releaseGpuResources();
      this.multiMap.releaseSceneResources();
      this.needReapplyTerraConaOverride = true;
    }
    if (this.deepIndoorFocus) {
      this.deepIndoorFocus = false;
      this.applyScaleQualityHints(false);
    }
    if (!this.doc) return;
    const autoCutaway = this.mapScale === 'settlement' && this.view.span < 58;
    const effectiveHideRoofs = this.hideRoofs || autoCutaway;
    const key = `${this.docRevision}|${this.presetId}|${effectiveHideRoofs ? 'cut' : 'full'}|f${this.activeFloorLevel ?? 'all'}|p${this.isPlayerView ? 1 : 0}|${this.streamingAuthScopeKey}`;
    if (key === this.sceneKey && this.plan) return;
    ensureRuntimeSingleDocScene(this.ctx(), key, effectiveHideRoofs);
  }

  private updateSelectionGizmo(): void {
    updateAtlasThreeSelectionGizmo({
      gizmoGroup: this.envRig.gizmoGroup,
      selectionRing: this.envRig.selectionRing,
      gizmoAxisX: this.envRig.gizmoAxisX,
      gizmoAxisZ: this.envRig.gizmoAxisZ,
      gizmoVisible: this.gizmoVisible,
      selectedId: this.selectedId,
      terraConaEnabled: this.terraConaEnabled,
      selectedTerraConaBuildingId: this.selectedTerraConaBuildingId,
      terraCona: this.terraCona,
      doc: this.doc,
      activeFloorLevel: this.activeFloorLevel,
    });
  }

  private syncActiveCamera(w: number, h: number) {
    return syncRuntimeActiveCamera(this.ctx(), w, h);
  }

  private syncCameraAndLighting(w: number, h: number, elapsedSec: number): void {
    syncRuntimeCameraAndLighting(this.ctx(), w, h, elapsedSec);
  }

  private emitProjectedPins(w: number, h: number): void {
    emitRuntimeProjectedPins(this.ctx(), w, h);
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = window.requestAnimationFrame(tick);
      stepRuntimeFrame(this.ctx(), now);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  setAudioMuted(muted: boolean): void { this.fx.setAudioMuted(muted); }
  setAudioMasterVolume(volume: number): void { this.fx.setAudioMasterVolume(volume); } getAudioState() { return this.fx.getAudioState(); }
  applySolavisStage(stage: import('../../solavis-engine').SolavisStageSnapshot): void { this.fx.applySolavisStage(stage, this.camera); }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    this.config.canvas.removeEventListener('webglcontextlost', this.onContextLostListener);
    this.config.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredListener);
    this.rainSystem.dispose();
    this.referenceImageLayer.dispose();
    this.scene.remove(this.referenceImageLayer.group);
    this.multiMap.dispose();
    if (this.terraCona) {
      this.scene.remove(this.terraCona.group);
      this.terraCona.dispose();
      this.terraConaBuildingEdits = null;
      this.terraCona = null;
    }
    this.selectedTerraConaBuildingId = null;
    this.setActiveGizmoAxis(null);
    this.envRig.gizmoGroup.visible = false;
    this.clearRoot();
    this.worldSources.clear();
    for (const mat of this.interiorPbrMaterials.values()) mat.dispose();
    this.interiorPbrMaterials.clear();
    this.interiorPbrCache.dispose();
    this.fx.dispose();
    this.materialKit.dispose();
    disposeAtlasThreeEnvironmentRig(this.envRig);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.dispose();
    this.hemi.dispose();
    this.fill.dispose();
    this.solavisEngine.dispose({ forceContextLoss: true });
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-scene-scatter.ts:10

```ts
export function scatterKindHasTierGeometry(kind: AtlasScatterKind): boolean {
  return (
    kind === 'pine' ||
    kind === 'birch' ||
    kind === 'oak' ||
    kind === 'bush' ||
    kind === 'mountain' ||
    kind === 'rock'
  );
}
```

### src/infrastructure/world/atlas-three/atlas-three-scene-scatter.ts:22

```ts
export function buildAtlasScatterGeometry(
  kind: AtlasScatterKind,
  lodTier: AtlasGeometryLodTier = 'near',
): {
  readonly parts: readonly { readonly geo: THREE.BufferGeometry; readonly surface: AtlasThreeSurfaceKey }[];
} {
  switch (kind) {
    case 'pine': {
      const segs = lodTier === 'far' ? 5 : 8;
      const trunk = new THREE.CylinderGeometry(2.2, 4.6, 17, 6);
      trunk.translate(0, 8.5, 0);
      const c1 = new THREE.ConeGeometry(23, 28, segs);
      c1.scale(1.08, 1, 0.94);
      c1.translate(0, 22, 0);
      const parts: Array<{ readonly geo: THREE.BufferGeometry; readonly surface: AtlasThreeSurfaceKey }> = [
        { geo: trunk, surface: 'wood-dark' },
        { geo: c1, surface: 'leaf-pine' },
      ];
      if (lodTier !== 'far') {
        const c2 = new THREE.ConeGeometry(18.5, 26, segs);
        c2.rotateY(0.42);
        c2.translate(0.8, 36, -0.6);
        parts.push({ geo: c2, surface: 'leaf-pine' });
      }
      if (lodTier === 'near') {
        const c3 = new THREE.ConeGeometry(13.5, 22, 7);
        c3.rotateY(0.85);
        c3.translate(-0.6, 49, 0.5);
        const c4 = new THREE.ConeGeometry(7.8, 16, 6);
        c4.translate(0, 59, 0);
        parts.push({ geo: c3, surface: 'leaf' }, { geo: c4, surface: 'leaf-sun' });
      }
      return { parts };
    }
    case 'birch': {
      const detail = lodTier === 'far' ? 0 : 1;
      const trunk = new THREE.CylinderGeometry(2.0, 3.8, 21, 6);
      trunk.translate(0, 10.5, 0);
      const c1 = new THREE.DodecahedronGeometry(16.5, detail);
      c1.scale(1.12, 0.95, 1.04);
      c1.translate(0, 28, 0);
      const parts: Array<{ readonly geo: THREE.BufferGeometry; readonly surface: AtlasThreeSurfaceKey }> = [
        { geo: trunk, surface: 'bark-birch' },
        { geo: c1, surface: 'leaf-birch' },
      ];
      if (lodTier !== 'far') {
        const c2 = new THREE.DodecahedronGeometry(13, detail);
        c2.translate(8, 34, 4);
        parts.push({ geo: c2, surface: 'leaf-sun' });
      }
      if (lodTier === 'near') {
        const c3 = new THREE.DodecahedronGeometry(11, 1);
        c3.translate(-7, 35, -5);
        parts.push({ geo: c3, surface: 'leaf-birch' });
      }
      return { parts };
    }
    case 'oak': {
      const detail = lodTier === 'far' ? 0 : 1;
      const trunk = new THREE.CylinderGeometry(3.4, 5.8, 18, 7);
      trunk.translate(0, 9, 0);
      const base = new THREE.DodecahedronGeometry(19, detail);
      base.scale(1.16, 0.88, 1.08);
      base.translate(0, 27, 0);
      const parts: Array<{ readonly geo: THREE.BufferGeometry; readonly surface: AtlasThreeSurfaceKey }> = [
        { geo: trunk, surface: 'wood-dark' },
        { geo: base, surface: 'leaf' },
      ];
      if (lodTier !== 'far') {
        const sideA = new THREE.DodecahedronGeometry(13.5, detail);
        sideA.translate(-11, 29, 7);
        const sideB = new THREE.DodecahedronGeometry(12.5, detail);
        sideB.translate(10, 28, -8);
        parts.push({ geo: sideA, surface: 'leaf' }, { geo: sideB, surface: 'leaf' });
      }
      if (lodTier === 'near') {
        const top = new THREE.DodecahedronGeometry(14.5, 1);
        top.translate(4, 37, -2);
        parts.push({ geo: top, surface: 'leaf-sun' });
      }
      return { parts };
    }
    case 'bush': {
      const g = new THREE.DodecahedronGeometry(11, lodTier === 'near' ? 1 : 0);
      g.scale(1.28, 0.72, 1.12);
      g.translate(0, 6, 0);
      return { parts: [{ geo: g, surface: 'leaf-sun' }] };
    }
    case 'flower': {
      const g = new THREE.DodecahedronGeometry(5.5, 0);
      g.scale(1.3, 0.48, 1.3);
      g.translate(0, 2.4, 0);
      return { parts: [{ geo: g, surface: 'flower' }] };
    }
    case 'mountain': {
      const segs = lodTier === 'far' ? 5 : 7;
      const base = new THREE.ConeGeometry(46, 78, segs);
      base.scale(1.22, 1, 0.92);
      base.translate(0, 35, 0);
      const parts: Array<{ readonly geo: THREE.BufferGeometry; readonly surface: AtlasThreeSurfaceKey }> = [
        { geo: base, surface: 'rock' },
      ];
      if (lodTier !== 'far') {
        const shoulder = new THREE.ConeGeometry(31, 56, 6);
        shoulder.rotateY(0.5);
        shoulder.translate(23, 24, -14);
        const capMain = new THREE.ConeGeometry(16, 30, segs);
        capMain.scale(1.18, 1, 0.9);
        capMain.translate(0, 61, 0);
        parts.push({ geo: shoulder, surface: 'rock' }, { geo: capMain, surface: 'snow' });
      }
      if (lodTier === 'near') {
        const ridge = new THREE.ConeGeometry(25, 44, 6);
        ridge.rotateY(-0.4);
        ridge.translate(-20, 19, 13);
        const capSub = new THREE.ConeGeometry(10.5, 19, 6);
        capSub.translate(23, 44, -14);
        parts.push({ geo: ridge, surface: 'rock' }, { geo: capSub, surface: 'snow' });
      }
      return { parts };
    }
    case 'fence': {
      const postL = new THREE.BoxGeometry(2.6, 13, 2.6);
      postL.translate(-9, 6.5, 0);
      const postR = new THREE.BoxGeometry(2.6, 13, 2.6);
      postR.translate(9, 6.5, 0);
      const railTop = new THREE.BoxGeometry(21, 2.2, 1.8);
      railTop.translate(0, 10.5, 0);
      const railLow = new THREE.BoxGeometry(21, 2.0, 1.8);
      railLow.translate(0, 5.2, 0);
      return {
        parts: [
          { geo: postL, surface: 'wood-dark' },
          { geo: postR, surface: 'wood-dark' },
          { geo: railTop, surface: 'wood' },
          { geo: railLow, surface: 'wood' },
        ],
      };
    }
    case 'milestone': {
      const plinth = new THREE.BoxGeometry(9.5, 4, 7.5);
      plinth.translate(0, 2, 0);
      const stele = new THREE.CylinderGeometry(3.2, 4.2, 14, 6);
      stele.translate(0, 10, 0);
      return {
        parts: [
          { geo: plinth, surface: 'rock' },
          { geo: stele, surface: 'wall' },
        ],
      };
    }
    case 'scree': {
      const a = new THREE.DodecahedronGeometry(8.5, 0);
      a.scale(1.4, 0.55, 1.1);
      a.translate(-3, 3.2, 1.5);
      const b = new THREE.DodecahedronGeometry(6.2, 0);
      b.scale(1.25, 0.5, 1.15);
      b.translate(5.5, 2.4, -2.5);
      return {
        parts: [
          { geo: a, surface: 'rock' },
          { geo: b, surface: 'rock' },
        ],
      };
    }
    case 'barrel': {
      const g = new THREE.CylinderGeometry(7, 8, 15, 8);
      g.translate(0, 7.5, 0);
      return { parts: [{ geo: g, surface: 'wood' }] };
    }
    case 'crate': {
      const g = new THREE.BoxGeometry(13, 13, 13);
      g.translate(0, 6.5, 0);
      return { parts: [{ geo: g, surface: 'wood-dark' }] };
    }
    case 'rubble': {
      const g = new THREE.DodecahedronGeometry(6.5, 0);
      g.scale(1.3, 0.48, 1.1);
      g.translate(0, 2.5, 0);
      return { parts: [{ geo: g, surface: 'rock' }] };
    }
    case 'bone_pile': {
      const femurA = new THREE.CylinderGeometry(1.1, 1.2, 11, 6);
      femurA.rotateZ(Math.PI / 2);
      femurA.rotateY(0.45);
      femurA.translate(0, 1.2, 0);
      const femurB = new THREE.CylinderGeometry(1.0, 1.1, 10, 6);
      femurB.rotateZ(Math.PI / 2);
      femurB.rotateY(-0.62);
      femurB.translate(0.5, 1.1, 0.6);
      const skull = new THREE.DodecahedronGeometry(2.6, 0);
      skull.scale(0.95, 1.05, 1.1);
      skull.translate(-1.2, 2.73, -1.0);
      return {
        parts: [
          { geo: femurA, surface: 'wall' },
          { geo: femurB, surface: 'wall' },
          { geo: skull, surface: 'wall' },
        ],
      };
    }
    case 'urn': {
      const body = new THREE.CylinderGeometry(3.4, 2.4, 9, 8);
      body.translate(0, 4.5, 0);
      const neck = new THREE.CylinderGeometry(2.0, 2.6, 2.8, 8);
      neck.translate(0, 10.2, 0);
      const rim = new THREE.CylinderGeometry(2.5, 2.0, 1.0, 8);
      rim.translate(0, 11.9, 0);
      return {
        parts: [
          { geo: body, surface: 'roof-tile' },
          { geo: neck, surface: 'roof-tile' },
          { geo: rim, surface: 'rock' },
        ],
      };
    }
    case 'pillar_stump': {
      const plinth = new THREE.BoxGeometry(11, 3.2, 11);
      plinth.translate(0, 1.6, 0);
      const shaft = new THREE.CylinderGeometry(3.8, 4.2, 13, 8);
      shaft.translate(0, 9.7, 0);
      return {
        parts: [
          { geo: plinth, surface: 'rock' },
          { geo: shaft, surface: 'wall-indoor' },
        ],
      };
    }
    case 'rock':
    default: {
      const g = new THREE.DodecahedronGeometry(13, lodTier === 'near' ? 1 : 0);
      g.scale(1.25, 0.75, 1.05);
      g.translate(0, 7, 0);
      return { parts: [{ geo: g, surface: 'rock' }] };
    }
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:21

```ts
export type AtlasThreeLook = 'outdoor' | 'indoor';
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:23

```ts
export type AtlasThreeSurfaceSpec = {
  readonly pbr: AtlasPbrKind | null;
  readonly color: string;
  readonly roughness: number;
  readonly normalScale: number;
  readonly tile: number;
  readonly emissive?: string;
  readonly metalness?: number;
  readonly vertexColors?: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:34

```ts
export const ATLAS_THREE_SURFACES = {
  terrain: {
    pbr: 'grass',
    color: '#ffffff',
    roughness: 0.94,
    normalScale: 0.72,
    tile: 74,
    vertexColors: true,
  },
  'sheet-outdoor': { pbr: 'grass', color: '#bdd0a8', roughness: 0.96, normalScale: 0.52, tile: 74 },
  'sheet-indoor': { pbr: 'rock', color: '#465056', roughness: 0.95, normalScale: 0.7, tile: 54 },
  'floor-cobble': { pbr: 'cobble', color: '#e2d7be', roughness: 0.86, normalScale: 0.72, tile: 20 },
  'floor-stone': { pbr: 'cobble', color: '#b0aca0', roughness: 0.88, normalScale: 0.74, tile: 18 },
  'floor-wood': { pbr: 'wood', color: '#deb486', roughness: 0.72, normalScale: 0.58, tile: 34 },
  'floor-dirt': { pbr: 'dirt', color: '#c8b28d', roughness: 0.96, normalScale: 0.58, tile: 42 },
  'floor-sand': { pbr: 'sand', color: '#e4d5af', roughness: 0.9, normalScale: 0.54, tile: 46 },
  'floor-grass': { pbr: 'grass', color: '#d7e2c2', roughness: 0.95, normalScale: 0.65, tile: 62 },
  'floor-moss': { pbr: 'moss', color: '#9fc29b', roughness: 0.94, normalScale: 0.6, tile: 42 },
  wall: { pbr: 'wall', color: '#ded7c2', roughness: 0.92, normalScale: 0.62, tile: 26 },
  'wall-indoor': { pbr: 'wall', color: '#b6b09f', roughness: 0.94, normalScale: 0.7, tile: 22 },
  plaster: { pbr: 'plaster', color: '#f2e3c7', roughness: 0.95, normalScale: 0.36, tile: 22 },
  'roof-tile': { pbr: 'roofTile', color: '#e69b78', roughness: 0.82, normalScale: 0.88, tile: 16 },
  'roof-slate': { pbr: 'roofSlate', color: '#90a3b5', roughness: 0.74, normalScale: 0.82, tile: 16 },
  'roof-moss': { pbr: 'roofMoss', color: '#a5bd88', roughness: 0.88, normalScale: 0.84, tile: 16 },
  wood: { pbr: 'wood', color: '#c8986b', roughness: 0.84, normalScale: 0.62, tile: 15 },
  'wood-dark': { pbr: 'wood', color: '#5c412c', roughness: 0.86, normalScale: 0.66, tile: 14 },
  'bark-birch': { pbr: 'plaster', color: '#dfd8c8', roughness: 0.86, normalScale: 0.44, tile: 14 },
  rock: { pbr: 'rock', color: '#9ea89e', roughness: 0.92, normalScale: 0.9, tile: 30 },
  snow: { pbr: 'snow', color: '#f2f7fa', roughness: 0.74, normalScale: 0.36, tile: 34 },
  leaf: { pbr: 'moss', color: '#5f9458', roughness: 0.9, normalScale: 0.6, tile: 16 },
  'leaf-sun': { pbr: 'moss', color: '#8fbe65', roughness: 0.88, normalScale: 0.56, tile: 16 },
  'leaf-birch': { pbr: 'moss', color: '#9bc46e', roughness: 0.88, normalScale: 0.52, tile: 16 },
  'leaf-pine': { pbr: 'moss', color: '#3b6f54', roughness: 0.92, normalScale: 0.62, tile: 16 },
  'gold-accent': { pbr: null, color: '#eab95a', roughness: 0.28, normalScale: 0, tile: 1, metalness: 0.72 },
  'iron-dark': { pbr: null, color: '#394048', roughness: 0.42, normalScale: 0, tile: 1, metalness: 0.68 },
  'fabric-crimson': { pbr: 'fabric', color: '#d85852', roughness: 0.92, normalScale: 0.35, tile: 32 },
  'bottle-emerald': { pbr: null, color: '#2b8a64', roughness: 0.14, normalScale: 0, tile: 1, metalness: 0.12 },
  flower: { pbr: null, color: '#f3d474', roughness: 0.85, normalScale: 0, tile: 1 },
  window: { pbr: null, color: '#2b3e4f', roughness: 0.22, normalScale: 0, tile: 1, metalness: 0.18 },
  'window-warm': {
    pbr: null,
    color: '#ffd584',
    roughness: 0.35,
    normalScale: 0,
    tile: 1,
    emissive: '#ffae45',
  },
  flame: { pbr: null, color: '#ffbe66', roughness: 1, normalScale: 0, tile: 1, emissive: '#ffa342' },
  'token-pc': { pbr: null, color: '#06b6d4', roughness: 0.35, normalScale: 0, tile: 1, emissive: '#0891b2' },
  'token-npc': { pbr: null, color: '#f59e0b', roughness: 0.38, normalScale: 0, tile: 1, emissive: '#b45309' },
  'token-creature': { pbr: null, color: '#ef4444', roughness: 0.42, normalScale: 0, tile: 1, emissive: '#991b1b' },
  'token-marker': { pbr: null, color: '#94a3b8', roughness: 0.5, normalScale: 0, tile: 1 },
  'floor-dungeon-moss': { pbr: 'cobble', color: '#86977d', roughness: 0.92, normalScale: 0.78, tile: 20 },
  'wall-dungeon-moss': { pbr: 'moss', color: '#7d9b76', roughness: 0.95, normalScale: 0.78, tile: 20 },
  'floor-dungeon-basalt': { pbr: 'cobble', color: '#5d4f4b', roughness: 0.84, normalScale: 0.84, tile: 22 },
  'wall-dungeon-basalt': { pbr: 'rock', color: '#6e605b', roughness: 0.88, normalScale: 0.86, tile: 22 },
  'floor-dungeon-frost': { pbr: 'cobble', color: '#a3b5c4', roughness: 0.76, normalScale: 0.7, tile: 20 },
  'wall-dungeon-frost': { pbr: 'snow', color: '#8ea4b5', roughness: 0.8, normalScale: 0.7, tile: 20 },
} as const satisfies Record<string, AtlasThreeSurfaceSpec>;
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:94

```ts
export type AtlasThreeSurfaceKey = keyof typeof ATLAS_THREE_SURFACES;
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:105

```ts
export function resolveDungeonSurfaceKeys(
  seed: string | number,
): { readonly wall: AtlasThreeSurfaceKey; readonly floor: AtlasThreeSurfaceKey } {
  const variant = resolveAtlasMaterialVariant('dungeon', seed);
  return DUNGEON_SURFACE_MAP[variant];
}
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:112

```ts
export function atlasThreeFloorSurface(
  material: string | undefined,
  scale: AtlasMapScale,
): AtlasThreeSurfaceKey | 'water' {
  const m = (material ?? '').toLowerCase();
  if (m === 'wasser' || m === 'water') return 'water';
  if (m === 'holz' || m === 'wood') return 'floor-wood';
  if (m === 'pflaster' || m === 'paving') return 'floor-cobble';
  if (m === 'stein' || m === 'stone') return scale === 'interior' ? 'floor-stone' : 'rock';
  if (m === 'erde' || m === 'earth') return 'floor-dirt';
  if (m === 'sand') return 'floor-sand';
  if (m === 'moos' || m === 'moss') return 'floor-moss';
  if (m === 'schnee' || m === 'snow') return 'snow';
  return 'floor-grass';
}
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:128

```ts
export class AtlasThreeGeoBuilder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly triIds: string[] = [];

  constructor(private readonly tile: number) { }

  get triangleCount(): number {
    return this.triIds.length;
  }

  tri(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    id: string,
    normal?: THREE.Vector3,
  ): void {
    const n =
      normal ??
      new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (const p of [a, b, c]) {
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(n.x, n.y, n.z);
      if (ay >= ax && ay >= az) this.uvs.push(p.x / this.tile, p.z / this.tile);
      else if (az >= ax) this.uvs.push(p.x / this.tile, p.y / this.tile);
      else this.uvs.push(p.z / this.tile, p.y / this.tile);
    }
    this.triIds.push(id);
  }

  geometry(source: THREE.BufferGeometry, matrix: THREE.Matrix4, id: string): void {
    const g = source.index ? source.toNonIndexed() : source.clone();
    g.applyMatrix4(matrix);
    const pos = g.getAttribute('position');
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, i);
      const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
      const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
      this.tri(a, b, c, id);
    }
    g.dispose();
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.computeBoundingSphere();
    return g;
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:213

```ts
export type AtlasThreeScatterBatch = {
  readonly kind: AtlasScatterKind;
  readonly minLodTier: AtlasGeometryLodTier;
  readonly matrices: readonly THREE.Matrix4[];
};
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:219

```ts
export type AtlasThreeAoDisc = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:226

```ts
export type AtlasThreeContentBounds = {
  readonly centerX: number;
  readonly centerZ: number;
  readonly fitSpan: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:232

```ts
export type AtlasThreeScenePlan = {
  readonly builders: Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>;
  readonly midDetailBuilders: Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>;
  readonly nearDetailBuilders: Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>;
  readonly initialLodTier: AtlasGeometryLodTier;
  readonly water: AtlasThreeGeoBuilder;
  readonly terrain: THREE.BufferGeometry | null;
  readonly waterLevel: number;
  readonly contentBounds: AtlasThreeContentBounds;
  readonly doorInstances: { readonly matrices: THREE.Matrix4[]; readonly ids: string[] };
  readonly scatterBatches: readonly AtlasThreeScatterBatch[];
  readonly aoDiscs: readonly AtlasThreeAoDisc[];
  readonly smokePoints: readonly THREE.Vector3[];
  readonly mistPoints: readonly { readonly position: THREE.Vector3; readonly scale: number }[];
  readonly torches: readonly {
    readonly id: string;
    readonly position: THREE.Vector3;
    readonly radius: number;
  }[];
  readonly ids: ReadonlySet<string>;
  readonly look: AtlasThreeLook;
  readonly mapScale: AtlasMapScale;
  readonly fogOverlay?: {
    readonly fogOfWar: AtlasFogOfWarState;
    readonly activeFloorLevel: number;
    readonly floorY: number;
  } | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:262

```ts
export type SharedWorldTerrainBinding = {
  /** Sample the single authoritative world elevation at `(worldX, worldZ)`. */
  readonly sampleElevationWorld: (worldX: number, worldZ: number) => number;
  /** Map this map's local `(x, z)` into World Space `(worldX, worldZ)`. */
  readonly mapToWorld: (localX: number, localZ: number) => readonly [number, number];
  /** Group pivot's vertical scale factor and Y lift so local Y lands flush on the world terrain. */
  readonly verticalScale: number;
  readonly depthLiftY: number;
  readonly waterLevel: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts:273

```ts
export type BuildAtlasThreeSceneOptions = {
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly span: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly seed: string;
  readonly hideRoofs?: boolean;
  /** Play / explore mode: hide path/border wire ribbons (keep water). */
  readonly hideRoads?: boolean;
  readonly warmWindows?: boolean;
  /** Active cutaway story ceiling (#1315): null = show all stories; integer = cut above level. */
  readonly activeFloorLevel?: number | null;
  /** When true, strips `secret === true` entities before derived scatter & exclusions (ATL3-D01 #1327). */
  readonly isPlayerView?: boolean;
  /**
   * Phase 1.3: When present (Multi-Map outdoor maps), this map renders ONLY overlays
   * (borders, roads, rivers, plazas, buildings, props) sampled onto the single shared
   * chunked world terrain — NEVER generating a second separate landmass terrain mesh.
   */
  readonly sharedWorldTerrain?: SharedWorldTerrainBinding;
  /** Local-space rects occupied by active child maps (keeps coarse parent scatter clear of settlements). */
  readonly exclusionRects?: ReadonlyArray<{
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
    readonly oriented?: {
      readonly centerX: number;
      readonly centerY: number;
      readonly extentX: number;
      readonly extentY: number;
      readonly rotationRad: number;
    };
  }>;
};
```

### src/infrastructure/world/atlas-three/atlas-three-scene-terrain.ts:20

```ts
export function terrainColorAt(
  height: number,
  waterLevel: number,
  slope: number,
  variant: AtlasTerrainMaterialVariant = 'temperate-meadow',
): THREE.Color {
  const { rgb } = evaluateAtlasTerrainMaterialBlend({
    elevation: height,
    waterLevel,
    slope,
    variant,
  });
  return new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
}
```

### src/infrastructure/world/atlas-three/atlas-three-scene-terrain.ts:36

```ts
export function blendTerrainVertexColor(
  baseColor: THREE.Color,
  biomeSample: AtlasBiomeBlendSample | null | undefined,
): THREE.Color {
  if (!biomeSample || biomeSample.weight <= 0.005) return baseColor;
  const biomeColor = new THREE.Color().setRGB(
    biomeSample.rgb[0] / 255,
    biomeSample.rgb[1] / 255,
    biomeSample.rgb[2] / 255,
    THREE.SRGBColorSpace,
  );
  return baseColor.clone().lerp(biomeColor, Math.max(0, Math.min(1, biomeSample.weight)));
}
```

### src/infrastructure/world/atlas-three/atlas-three-scene.ts:220

```ts
export function buildAtlasThreeScenePlan(
  doc: UnifiedCanvasDoc,
  opts: BuildAtlasThreeSceneOptions,
): AtlasThreeScenePlan {
  const plan = buildAtlasProductGeometryPlan(doc, { mapScale: opts.mapScale });
  const builders = new Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>();
  const midDetailBuilders = new Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>();
  const nearDetailBuilders = new Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>();
  const initialLodTier = resolveAtlasGeometryLodTier(opts.span, opts.mapScale, opts.presetId);
  const ensureBuilder = (
    map: Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>,
    k: AtlasThreeSurfaceKey,
  ): AtlasThreeGeoBuilder => {
    let b = map.get(k);
    if (!b) {
      b = new AtlasThreeGeoBuilder(ATLAS_THREE_SURFACES[k].tile);
      map.set(k, b);
    }
    return b;
  };
  const get = (k: AtlasThreeSurfaceKey): AtlasThreeGeoBuilder => ensureBuilder(builders, k);
  const getMid = (k: AtlasThreeSurfaceKey): AtlasThreeGeoBuilder =>
    ensureBuilder(midDetailBuilders, k);
  const getNear = (k: AtlasThreeSurfaceKey): AtlasThreeGeoBuilder =>
    ensureBuilder(nearDetailBuilders, k);
  const water = new AtlasThreeGeoBuilder(56);
  const ids = new Set<string>();
  const torches: { id: string; position: THREE.Vector3; radius: number }[] = [];
  const aoDiscs: AtlasThreeAoDisc[] = [];
  const smokePoints: THREE.Vector3[] = [];
  const mistPoints: { position: THREE.Vector3; scale: number }[] = [];
  const doorInstances: { matrices: THREE.Matrix4[]; ids: string[] } = { matrices: [], ids: [] };
  const up = new THREE.Vector3(0, 1, 0);

  // Phase 1.3: When shared world terrain is active on outdoor Multi-Map maps, sample
  // directly from the ONE chunked world heightfield and NEVER build a per-map terrain mesh!
  const hasAuthoredElevation = Boolean(doc.heightfield && !doc.heightfield.biomeOnly);
  const sharedTerrain = opts.look === 'outdoor' ? opts.sharedWorldTerrain ?? null : null;
  const syntheticRelief =
    !sharedTerrain && opts.look === 'outdoor' && !hasAuthoredElevation && doc.layers.terrain !== false
      ? synthesizeWorldReliefHeightfield(doc, opts.seed)
      : null;
  const activeTerrainHf = sharedTerrain
    ? null
    : hasAuthoredElevation
      ? doc.heightfield!
      : opts.look === 'outdoor'
        ? (syntheticRelief ?? doc.heightfield ?? null)
        : null;
  const activeBiomeHf = doc.heightfield?.biomeMask ? doc.heightfield : activeTerrainHf;
  const waterLevel = sharedTerrain
    ? sharedTerrain.waterLevel
    : activeTerrainHf
      ? activeTerrainHf.waterLevel
      : -0.52;
  const sampleGroundY = (x: number, z: number, fallback: number, clampMin = true): number => {
    if (sharedTerrain) {
      const [wx, wz] = sharedTerrain.mapToWorld(x, z);
      const worldY = sharedTerrain.sampleElevationWorld(wx, wz);
      if (!Number.isFinite(worldY)) return fallback;
      const safeScale = Math.max(1e-4, sharedTerrain.verticalScale);
      return (worldY - sharedTerrain.depthLiftY) / safeScale;
    }
    if (!activeTerrainHf) return fallback;
    const sampled = sampleHeightfield(activeTerrainHf, x, z);
    if (sampled === null || !Number.isFinite(sampled)) return fallback;
    if (!clampMin) return sampled;
    return syntheticRelief ? Math.max(0.2, sampled) : sampled > fallback ? sampled : fallback;
  };
  const terrainDrivenElevation =
    opts.look !== 'indoor' && Boolean(sharedTerrain || activeTerrainHf);

  // NOTE: Infinite ocean / infinite meadow / infinite dark cavern horizon surround is rendered
  // by AtlasThreeRuntime (camera-following 28k×28k plane + sky dome + FogExp2) so zero
  // rectangular edges ever appear when zooming out!

  const maxFloorLevel =
    typeof opts.activeFloorLevel === 'number' && Number.isFinite(opts.activeFloorLevel)
      ? Math.round(opts.activeFloorLevel)
      : null;
  const floorVisible = (lvl: number): boolean => {
    if (maxFloorLevel === null) return true;
    if (maxFloorLevel >= 0) return lvl >= 0 && lvl <= maxFloorLevel;
    return lvl === maxFloorLevel;
  };
  const dungeonKeys = opts.look === 'indoor' ? resolveDungeonSurfaceKeys(opts.seed) : null;

  const rooms = plan.primitives.filter(
    (q): q is Extract<AtlasProductGeometryPrimitive, { kind: 'area' | 'room' }> =>
      (q.kind === 'area' || q.kind === 'room') && floorVisible(q.floorLevel),
  );
  const dyR = Math.min(0.075, 0.3 / Math.max(1, rooms.length));
  const roomMaterial = new Map(doc.rooms.map((r) => [r.id, r.material] as const));
  rooms.forEach((rm, i) => {
    ids.add(rm.id);
    const matName = roomMaterial.get(rm.id);
    // Skip ocean backdrop polygons — handled seamlessly by the infinite camera-following surround.
    if (rm.id === 'g.ocean' || rm.id === 'w.ocean') {
      return;
    }
    // When shared chunked world terrain (or standalone suggestive relief) renders the ground,
    // skip landmass/biome polygons so zero stacked island slabs ever appear.
    // On settlement maps, preserve built architectural ground surfaces (`pflaster`, `holz`, `stein`)
    // such as paved plazas, timber docks/platforms, and stone courtyards!
    const isBuiltSettlementSurface =
      opts.mapScale === 'settlement' &&
      (matName === 'pflaster' || matName === 'holz' || matName === 'stein');
    const isIndoorRoom = opts.look === 'indoor' || opts.mapScale === 'interior';
    const keepOverlaySurface = matName === 'pflaster' || isBuiltSettlementSurface;
    if (terrainDrivenElevation && !keepOverlaySurface && !isIndoorRoom && rm.floorLevel <= 0) {
      return;
    }
    const cx = rm.points.reduce((a, p) => a + p[0], 0) / Math.max(1, rm.points.length);
    const cz = rm.points.reduce((a, p) => a + p[1], 0) / Math.max(1, rm.points.length);
    const baseY =
      terrainDrivenElevation && !isIndoorRoom && (keepOverlaySurface || rm.floorLevel > 0)
        ? sampleGroundY(cx, cz, 4.5) +
        (sharedTerrain
          ? (0.04 + i * 0.004) / Math.max(1e-4, sharedTerrain.verticalScale)
          : 0.38 + i * dyR)
        : -0.45 + i * dyR;
    const y = baseY + rm.floorElevationY;
    const rawSurface: AtlasThreeSurfaceKey | 'water' = atlasThreeFloorSurface(matName, opts.mapScale);
    const surface: AtlasThreeSurfaceKey | 'water' =
      dungeonKeys && rawSurface === 'floor-stone' ? dungeonKeys.floor : rawSurface;
    const b = surface === 'water' ? water : get(surface);
    for (const [ia, ib, ic] of rm.triangles) {
      const a = rm.points[ia];
      const c = rm.points[ib];
      const d = rm.points[ic];
      if (!a || !c || !d) continue;
      const va = new THREE.Vector3(a[0], y, a[1]);
      const vb = new THREE.Vector3(c[0], y, c[1]);
      const vc = new THREE.Vector3(d[0], y, d[1]);
      const n = new THREE.Vector3().subVectors(vb, va).cross(new THREE.Vector3().subVectors(vc, va));
      if (n.y >= 0) b.tri(va, vb, vc, rm.id, up);
      else b.tri(va, vc, vb, rm.id, up);
      if (rm.floorLevel > 0 && surface !== 'water') {
        const slabY = y - 1.4;
        const ua = new THREE.Vector3(a[0], slabY, a[1]);
        const ub = new THREE.Vector3(c[0], slabY, c[1]);
        const uc = new THREE.Vector3(d[0], slabY, d[1]);
        const down = new THREE.Vector3(0, -1, 0);
        if (n.y >= 0) get('wood-dark').tri(ua, uc, ub, rm.id, down);
        else get('wood-dark').tri(ua, ub, uc, rm.id, down);
      }
    }

    // V7/V8 Dornhain touch: stone village fountain, glowing corner lanterns, striped market stall & fences on plazas!
    if (opts.mapScale === 'settlement' && matName === 'pflaster' && opts.presetId !== 'lite') {
      const minX = Math.min(...rm.points.map((p) => p[0]));
      const maxX = Math.max(...rm.points.map((p) => p[0]));
      const minZ = Math.min(...rm.points.map((p) => p[1]));
      const maxZ = Math.max(...rm.points.map((p) => p[1]));
      if (maxX - minX >= 100 && maxZ - minZ >= 80) {
        const fx = (minX + maxX) * 0.5;
        const fz = (minZ + maxZ) * 0.5;
        const rimGeo = new THREE.CylinderGeometry(12, 13.8, 5, 14);
        get('wall').geometry(rimGeo, composeMatrix(fx, y + 2.5, fz, 1, 1, 1), '__fountain');
        rimGeo.dispose();
        const spireGeo = new THREE.CylinderGeometry(2.3, 3.8, 11.5, 8);
        get('wall').geometry(spireGeo, composeMatrix(fx, y + 5.7, fz, 1, 1, 1), '__fountain');
        spireGeo.dispose();
        const capGeo = new THREE.CylinderGeometry(5.8, 2.5, 2.6, 12);
        get('wall').geometry(capGeo, composeMatrix(fx, y + 10.2, fz, 1, 1, 1), '__fountain');
        capGeo.dispose();
        const poolGeo = new THREE.CylinderGeometry(10.2, 10.2, 0.7, 14);
        water.geometry(poolGeo, composeMatrix(fx, y + 4.3, fz, 1, 1, 1), '__fountain-water');
        poolGeo.dispose();
        aoDiscs.push({ x: fx, y: y + 0.14, z: fz, radius: 19 });

        // Warm medieval wooden street lanterns at plaza corners (V7/V8 evening magic!)
        const lampCorners: readonly [number, number][] = [
          [minX + 12, minZ + 12],
          [maxX - 12, minZ + 12],
          [minX + 12, maxZ - 12],
          [maxX - 12, maxZ - 12],
        ];
        for (let lc = 0; lc < lampCorners.length; lc += 1) {
          const [lx, lz] = lampCorners[lc]!;
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(lx, y + 11, lz, 2.6, 22, 2.6), '__streetlamp');
          get('iron-dark').geometry(UNIT_BOX, composeMatrix(lx + 2.2, y + 21, lz, 6, 1.4, 1.8), '__streetlamp');
          get('flame').geometry(UNIT_BOX, composeMatrix(lx + 4.2, y + 19, lz, 3.2, 4, 3.2), '__streetlamp');
          torches.push({
            id: `__streetlamp-${lc}`,
            position: new THREE.Vector3(lx + 4.2, y + 19.5, lz),
            radius: 68,
          });
        }

        // Festive crimson & oak market stall tucked near the northeast plaza edge
        const sx = maxX - 30;
        const sz = minZ + 22;
        get('wood').geometry(UNIT_BOX, composeMatrix(sx, y + 5.5, sz, 24, 11, 12), '__market-stall');
        for (const px of [-11, 11]) {
          for (const pz of [-5, 5]) {
            get('wood-dark').geometry(UNIT_BOX, composeMatrix(sx + px, y + 13, sz + pz, 2, 16, 2), '__market-stall');
          }
        }
        get('fabric-crimson').geometry(UNIT_BOX, composeMatrix(sx, y + 21.5, sz, 28, 2.6, 16), '__market-stall');
        aoDiscs.push({ x: sx, y: y + 0.14, z: sz, radius: 18 });
      }
    }

    // Dungeon-Alchemist Interior Dressing: transform bare wooden/stone ground-floor rooms into rich cozy taverns!
    if (opts.mapScale === 'interior' && opts.presetId !== 'lite' && rm.floorLevel === 0) {
      const minX = Math.min(...rm.points.map((p) => p[0]));
      const maxX = Math.max(...rm.points.map((p) => p[0]));
      const minZ = Math.min(...rm.points.map((p) => p[1]));
      const maxZ = Math.max(...rm.points.map((p) => p[1]));
      const rw = maxX - minX;
      const rh = maxZ - minZ;

      // 1) Main wooden tavern hall: grand stone fireplace, crimson hearth rug, oak benches, bookshelves, wall sconces & entrance double door!
      if (matName === 'holz' && rw >= 180 && rh >= 160) {
        // Grand stone hearth fireplace on the east-north wall
        const hx = maxX - 18;
        const hz = minZ + rh * 0.48;
        get('wall-indoor').geometry(UNIT_BOX, composeMatrix(hx + 6, y + 16, hz, 24, 32, 64), '__hearth');
        get('iron-dark').geometry(UNIT_BOX, composeMatrix(hx - 2, y + 9, hz, 12, 17, 36), '__hearth');
        get('wood-dark').geometry(UNIT_BOX, composeMatrix(hx - 2, y + 21, hz, 18, 4, 72), '__hearth');
        get('wood-dark').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 3, hz, 8, 5, 22), '__hearth-logs');
        get('flame').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 8, hz, 7, 10, 20), '__hearth-fire');
        // Mantlepiece candles
        for (const mz of [-22, 22]) {
          get('gold-accent').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 24, hz + mz, 3.5, 2, 3.5), '__hearth');
          get('plaster').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 27.5, hz + mz, 2.2, 6, 2.2), '__hearth');
          get('flame').geometry(UNIT_BOX, composeMatrix(hx - 4, y + 31.5, hz + mz, 2.4, 3, 2.4), '__hearth');
        }
        torches.push({
          id: '__hearth-light',
          position: new THREE.Vector3(hx - 14, y + 18, hz),
          radius: 290,
        });

        // Cozy woven crimson-gold hearth rug in front of fireplace + central hall runner
        get('fabric-crimson').geometry(
          UNIT_BOX,
          composeMatrix(hx - 54, y + 0.7, hz, 64, 1.2, 92),
          '__tavern-rug',
        );
        get('fabric-crimson').geometry(
          UNIT_BOX,
          composeMatrix(minX + rw * 0.44, y + 0.65, maxZ - 64, 118, 1.1, 46),
          '__tavern-runner',
        );

        // Second cozy tavern booth (oak trestle table + dual wooden benches + glowing candle) in southeast corner
        const bx = maxX - 88;
        const bz = maxZ - 68;
        const boothClear = !doc.objects.some((o) => Math.hypot(o.x - bx, o.y - bz) < 75);
        if (boothClear) {
          get('wood').geometry(UNIT_BOX, composeMatrix(bx, y + 18, bz, 62, 4.5, 34), '__booth');
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(bx - 22, y + 9, bz, 5, 18, 28), '__booth');
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(bx + 22, y + 9, bz, 5, 18, 28), '__booth');
          get('wood').geometry(UNIT_BOX, composeMatrix(bx, y + 10.5, bz - 28, 56, 3.5, 12), '__booth');
          get('wood').geometry(UNIT_BOX, composeMatrix(bx, y + 10.5, bz + 28, 56, 3.5, 12), '__booth');
          get('gold-accent').geometry(UNIT_BOX, composeMatrix(bx + 12, y + 22.5, bz + 4, 4, 5, 4), '__booth');
          get('plaster').geometry(UNIT_BOX, composeMatrix(bx - 4, y + 23.5, bz, 2.4, 7, 2.4), '__booth');
          get('flame').geometry(UNIT_BOX, composeMatrix(bx - 4, y + 28, bz, 2.8, 3.4, 2.8), '__booth');
          torches.push({
            id: '__booth-candle',
            position: new THREE.Vector3(bx - 4, y + 30, bz),
            radius: 175,
          });
          aoDiscs.push({ x: bx, y: y + 0.14, z: bz, radius: 46 });
        }

        // Tall oak wall bookshelf / trophy cabinet along the north wall (east of bar)
        const sx = maxX - 96;
        const sz = minZ + 14;
        get('wood-dark').geometry(UNIT_BOX, composeMatrix(sx, y + 15, sz, 66, 30, 14), '__shelf');
        get('wood').geometry(UNIT_BOX, composeMatrix(sx, y + 8, sz + 3, 58, 2, 10), '__shelf');
        get('wood').geometry(UNIT_BOX, composeMatrix(sx, y + 17, sz + 3, 58, 2, 10), '__shelf');
        get('bottle-emerald').geometry(UNIT_BOX, composeMatrix(sx - 18, y + 12.5, sz + 3, 4.5, 8, 4.5), '__shelf');
        get('fabric-crimson').geometry(UNIT_BOX, composeMatrix(sx + 4, y + 12.5, sz + 3, 14, 7.5, 8), '__shelf');
        get('gold-accent').geometry(UNIT_BOX, composeMatrix(sx + 20, y + 21, sz + 3, 5, 6, 5), '__shelf');

        // Heavy carved oak tavern double entrance doors on south wall
        const dxDoor = minX + rw * 0.44;
        get('wood-dark').geometry(UNIT_BOX, composeMatrix(dxDoor, y + 13, maxZ - 3, 52, 26, 11), '__tavern-door');
        get('iron-dark').geometry(UNIT_BOX, composeMatrix(dxDoor, y + 8, maxZ - 8.5, 48, 2.2, 1.2), '__tavern-door');
        get('iron-dark').geometry(UNIT_BOX, composeMatrix(dxDoor, y + 19, maxZ - 8.5, 48, 2.2, 1.2), '__tavern-door');
        get('gold-accent').geometry(UNIT_BOX, composeMatrix(dxDoor - 4, y + 13, maxZ - 9, 2.4, 2.4, 2.4), '__tavern-door');
        get('gold-accent').geometry(UNIT_BOX, composeMatrix(dxDoor + 4, y + 13, maxZ - 9, 2.4, 2.4, 2.4), '__tavern-door');

        // Warm wrought-iron wall sconces around perimeter for rich golden-amber ambiance
        const sconces: readonly [number, number][] = [
          [minX + 12, minZ + rh * 0.52],
          [minX + 12, maxZ - 48],
          [minX + rw * 0.55, minZ + 12],
          [maxX - 48, maxZ - 12],
        ];
        for (let sc = 0; sc < sconces.length; sc += 1) {
          const [scx, scz] = sconces[sc]!;
          get('iron-dark').geometry(UNIT_BOX, composeMatrix(scx, y + 17, scz, 4, 8, 4), '__sconce');
          get('flame').geometry(UNIT_BOX, composeMatrix(scx, y + 22, scz, 3.6, 4.5, 3.6), '__sconce');
          torches.push({
            id: `__sconce-${sc}`,
            position: new THREE.Vector3(scx, y + 24, scz),
            radius: 195,
          });
        }
      }

      // 2) Tavern stone bar corner (e.g. `g.tav.bar`): carved L-shaped oak counter, tap kegs, bottle shelf & barstools!
      if (matName === 'stein' && rw >= 80 && rw <= 200 && rh >= 50 && rh <= 130) {
        const hasWoodHall = doc.rooms.some((r) => r.material === 'holz' && r.w >= 180);
        if (hasWoodHall) {
          // Main front bar counter along south edge + return along east edge
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(minX + rw * 0.5, y + 10, maxZ - 6, rw - 8, 20, 14), '__bar-counter');
          get('wood').geometry(UNIT_BOX, composeMatrix(minX + rw * 0.5, y + 20.8, maxZ - 6, rw - 2, 3, 18), '__bar-counter');
          get('gold-accent').geometry(UNIT_BOX, composeMatrix(minX + rw * 0.5, y + 3.5, maxZ + 3, rw - 10, 1.8, 1.8), '__bar-counter');
          get('wood-dark').geometry(UNIT_BOX, composeMatrix(maxX - 6, y + 10, minZ + rh * 0.5, 14, 20, rh - 10), '__bar-counter');
          get('wood').geometry(UNIT_BOX, composeMatrix(maxX - 6, y + 20.8, minZ + rh * 0.5, 18, 3, rh - 4), '__bar-counter');

          // 3 brass-tapped ale kegs + emerald bottles along the back bar
          for (let k = 0; k < 3; k += 1) {
            const kx = minX + 26 + k * 34;
            const kz = minZ + 18;
            const kegGeo = new THREE.CylinderGeometry(8.5, 9, 18, 10);
            get('wood').geometry(kegGeo, composeMatrix(kx, y + 11, kz, 1, 1, 1), '__bar-keg');
            kegGeo.dispose();
            const hoopGeo = new THREE.CylinderGeometry(9.4, 9.4, 2, 10);
            get('iron-dark').geometry(hoopGeo, composeMatrix(kx, y + 16, kz, 1, 1, 1), '__bar-keg');
            hoopGeo.dispose();
            get('bottle-emerald').geometry(UNIT_BOX, composeMatrix(kx + 14, y + 25.5, maxZ - 6, 3.2, 8.5, 3.2), '__bar-bottle');
          }
          // 3 carved oak barstools along the front of the bar
          for (let s = 0; s < 3; s += 1) {
            const stx = minX + 28 + s * 38;
            const stz = maxZ + 18;
            const seatGeo = new THREE.CylinderGeometry(8, 8, 2.5, 10);
            get('wood').geometry(seatGeo, composeMatrix(stx, y + 14, stz, 1, 1, 1), '__barstool');
            seatGeo.dispose();
            const legGeo = new THREE.CylinderGeometry(2.4, 4.5, 13, 6);
            get('wood-dark').geometry(legGeo, composeMatrix(stx, y + 7, stz, 1, 1, 1), '__barstool');
            legGeo.dispose();
            aoDiscs.push({ x: stx, y: y + 0.14, z: stz, radius: 11 });
          }
          // Warm bar lantern
          get('gold-accent').geometry(UNIT_BOX, composeMatrix(maxX - 8, y + 25, maxZ - 6, 5, 6, 5), '__bar-lamp');
          get('flame').geometry(UNIT_BOX, composeMatrix(maxX - 8, y + 29, maxZ - 6, 3.5, 4, 3.5), '__bar-lamp');
          torches.push({
            id: '__bar-lantern',
            position: new THREE.Vector3(maxX - 8, y + 31, maxZ - 6),
            radius: 210,
          });
        }
      }
    }
  });

  if (doc.layers.roads !== false) {
    const paths = plan.primitives.filter(
      (q): q is Extract<AtlasProductGeometryPrimitive, { kind: 'path' }> =>
        q.kind === 'path' && floorVisible(q.floorLevel),
    );
    const dyS = Math.min(0.03, 0.12 / Math.max(1, paths.length));
    const strokeMaterial = new Map(doc.strokes.map((s) => [s.id, s.material] as const));
    const hideRoadWires = Boolean(opts.hideRoads);
    paths.forEach((pt, i) => {
      ids.add(pt.id);
      const matName = strokeMaterial.get(pt.id);
      // Rivers & mountain ridges are already sculpted directly into the suggestive 3D terrain!
      if (syntheticRelief && (matName === 'wasser' || matName === 'stein')) {
        return;
      }
      const surface = atlasThreeFloorSurface(matName, opts.mapScale);
      // Play mode: drop world path/border wire clutter; keep settlement streets + water.
      if (hideRoadWires && opts.mapScale !== 'settlement' && surface !== 'water') {
        return;
      }
      // World shared terrain: political stein borders are cartography, not 3D wire fences.
      if (sharedTerrain && opts.mapScale === 'world' && matName === 'stein') {
        return;
      }
      const isSharedMacroStroke = Boolean(sharedTerrain && opts.mapScale === 'world');
      const effectiveWidth = isSharedMacroStroke
        ? Math.min(pt.width, surface === 'water' ? 3.2 : 4.8)
        : pt.width;
      // Skip hairline strokes that read as debug wires even in edit mode.
      if (effectiveWidth < 2.4 && surface !== 'water') {
        return;
      }
      const lift = 0.55 + i * dyS;
      const strokeBaseY = -0.14 + i * dyS + pt.floorElevationY;
      buildRibbon(
        surface === 'water' ? water : get(surface),
        pt.points,
        effectiveWidth,
        strokeBaseY,
        pt.id,
        terrainDrivenElevation && pt.floorElevationY === 0
          ? (rx, rz) =>
            sampleGroundY(
              rx,
              rz,
              sharedTerrain ? 4.5 : hasAuthoredElevation ? 0 : 4.5,
              !hasAuthoredElevation,
            ) +
            (sharedTerrain
              ? (0.18 + i * 0.015) / Math.max(1e-4, sharedTerrain.verticalScale)
              : hasAuthoredElevation
                ? 0.38 + i * dyS
                : lift)
          : undefined,
      );
    });
  }

  const defaultWallH = opts.mapScale === 'interior' ? 24 : opts.mapScale === 'settlement' ? 9 : 4;
  const doorsByWall = new Map<string, Extract<AtlasProductGeometryPrimitive, { kind: 'door' }>[]>();
  for (const q of plan.primitives) {
    if (q.kind !== 'door' || !floorVisible(q.floorLevel)) continue;
    const list = doorsByWall.get(q.wallId) ?? [];
    list.push(q);
    doorsByWall.set(q.wallId, list);
  }
  const wallKey: AtlasThreeSurfaceKey = dungeonKeys ? dungeonKeys.wall : 'wall';
  for (const q of plan.primitives) {
    if (q.kind !== 'wall' || !floorVisible(q.floorLevel)) continue;
    ids.add(q.id);
    const wallH = typeof q.height === 'number' && q.height > 0 ? q.height : defaultWallH;
    const wallBaseY = -0.42 + q.floorElevationY;
    const dx = q.end[0] - q.start[0];
    const dz = q.end[1] - q.start[1];
    const length = Math.hypot(dx, dz);
    if (length < 0.02) continue;
    const thick = Math.max(0.4, q.width);
    const doors = (doorsByWall.get(q.id) ?? []).slice().sort((a, b) => a.t - b.t);
    const pt = (t: number): readonly [number, number] => [
      q.start[0] + dx * t,
      q.start[1] + dz * t,
    ];
    let cursor = 0;
    for (const dr of doors) {
      ids.add(dr.id);
      const half = Math.min(0.45, Math.max(0.2, dr.width) / (2 * length));
      const a = Math.max(cursor, dr.t - half);
      const b = Math.min(1, dr.t + half);
      if (a - cursor > 1e-3) wallBox(get(wallKey), pt(cursor), pt(a), thick, wallBaseY, wallH, q.id);
      const rot = Math.atan2(-dz, dx);
      const jambW = Math.max(0.25, thick * 0.45);
      const [mx, mz] = pt((a + b) / 2);
      const spanW = Math.max(0.2, (b - a) * length);

      if (dr.openingKind === 'window') {
        const sillH = wallH * 0.34;
        const winTop = wallH * 0.78;
        const lintelH = wallH - winTop;
        wallBox(get(wallKey), pt(a), pt(b), thick, wallBaseY, sillH, q.id);
        if (lintelH > 0.2) wallBox(get(wallKey), pt(a), pt(b), thick, wallBaseY + winTop, lintelH, q.id);
        const winH = winTop - sillH;
        const winCenterY = wallBaseY + sillH + winH * 0.5;
        get(opts.warmWindows ? 'window-warm' : 'window').geometry(
          UNIT_BOX,
          composeMatrix(mx, winCenterY, mz, spanW, winH * 0.88, Math.max(0.2, thick * 0.28), rot),
          dr.id,
        );
        get('wood-dark').geometry(
          UNIT_BOX,
          composeMatrix(mx, winCenterY, mz, jambW, winH, thick * 1.15, rot),
          dr.id,
        );
        get('wood-dark').geometry(
          UNIT_BOX,
          composeMatrix(mx, wallBaseY + sillH, mz, spanW + jambW, jambW, thick * 1.24, rot),
          dr.id,
        );
      } else {
        const doorH = dr.openingKind === 'arch' ? wallH * 0.84 : wallH * 0.72;
        const lintelH = wallH - doorH;
        if (lintelH > 0.2) wallBox(get(wallKey), pt(a), pt(b), thick, wallBaseY + doorH, lintelH, q.id);
        for (const endT of [a, b]) {
          const [jx, jz] = pt(endT);
          doorInstances.matrices.push(
            composeMatrix(jx, wallBaseY + doorH / 2, jz, jambW, doorH, thick * 1.18, rot),
          );
          doorInstances.ids.push(dr.id);
        }
        doorInstances.matrices.push(
          composeMatrix(mx, wallBaseY + doorH, mz, spanW, jambW, thick * 1.2, rot),
        );
        doorInstances.ids.push(dr.id);
        if (dr.openingKind === 'door') {
          const [hx, hz] = pt(a);
          emitAtlasThreeDoorLeaf(get, getMid, {
            id: dr.id,
            doorState: dr.doorState ?? 'closed',
            centerX: mx,
            centerZ: mz,
            hingeX: hx,
            hingeZ: hz,
            baseY: wallBaseY,
            doorH,
            spanW,
            thick,
            wallRotY: rot,
            presetId: opts.presetId,
            allowMid: opts.presetId !== 'lite',
          });
        }
      }
      cursor = Math.max(cursor, b);
    }
    if (1 - cursor > 1e-3) wallBox(get(wallKey), pt(cursor), pt(1), thick, wallBaseY, wallH, q.id);

    // Architectural interior detailing: oak wainscoting baseboard, beveled capstone & corner timber pilasters!
    if (opts.mapScale === 'interior' && opts.presetId !== 'lite') {
      const capKey: AtlasThreeSurfaceKey = doc.rooms.some((r) => r.material === 'holz') ? 'wood-dark' : 'rock';
      wallBox(get(capKey), q.start, q.end, thick * 1.24, wallBaseY + wallH, 1.8, '__wall-cap');
      wallBox(get(capKey), q.start, q.end, thick * 1.22, wallBaseY, 4.2, '__wall-base');
      const postCount = Math.max(2, Math.round(length / 95) + 1);
      for (let pi = 0; pi < postCount; pi += 1) {
        const [px, pz] = pt(pi / Math.max(1, postCount - 1));
        get(capKey).geometry(
          UNIT_BOX,
          composeMatrix(px, wallBaseY + wallH * 0.5, pz, thick * 1.45, wallH + 2.4, thick * 1.45),
          '__wall-pilaster',
        );
      }
    }
  }

  const objAngles = new Map(doc.objects.map((o) => [o.id, o.angle ?? 0] as const));
  const resolvedFloors = resolveDocFloors(doc);
  // Settlement outdoor must keep full fachwerk stamps even when localSpan is inflated by tiny world scale.
  const fullDetail =
    opts.presetId === 'high' || opts.span < 380 || opts.mapScale === 'settlement';
  const showCanonicalObjects =
    opts.mapScale === 'world' ? doc.layers.terrain !== false : doc.layers.objects !== false;
  if (showCanonicalObjects) {
    for (const q of plan.primitives) {
      if (q.kind !== 'prop' && q.kind !== 'building_footprint') continue;
      if (!floorVisible(q.floorLevel)) continue;
      if (sharedTerrain && opts.mapScale === 'world') {
        const [wx, wz] = sharedTerrain.mapToWorld(q.x, q.y);
        const worldElev = sharedTerrain.sampleElevationWorld(wx, wz);
        // Prevent legacy world-overview landmarks from floating in open deep ocean
        if (worldElev < sharedTerrain.waterLevel - 0.6) continue;
      }
      ids.add(q.id);
      const groundElevation = sampleGroundY(q.x, q.y, -0.35) + q.floorElevationY;
      if (sharedTerrain && opts.mapScale === 'world') {
        emitMacroLandmarkMarker(get, q, { groundElevation });
      } else {
        let stairRiseTotal: number | undefined;
        if (q.stamp === 'treppe' && !q.id.endsWith('-stair-top')) {
          const upperFloor = resolvedFloors.find((fl) => fl.level > q.floorLevel);
          if (upperFloor) {
            const span = floorElevationY(resolvedFloors, upperFloor.level) - q.floorElevationY;
            if (span > 1) stairRiseTotal = span;
          }
        }
        const propAngle = objAngles.get(q.id) ?? 0;
        const commonPropOpts = {
          presetId: opts.presetId,
          fullDetail,
          hideRoofs: Boolean(opts.hideRoofs),
          warmWindows: Boolean(opts.warmWindows),
          groundElevation,
          stairRiseTotal,
          sampleGroundY,
          sampleRawGroundY: (rx: number, rz: number, fallback: number) => sampleGroundY(rx, rz, fallback, false),
        };
        const handledByPrefab =
          q.prefab != null &&
          emitAtlasPrefabGeometry(
            get,
            getMid,
            getNear,
            q,
            q.prefab,
            propAngle,
            torches,
            aoDiscs,
            smokePoints,
            mistPoints,
            commonPropOpts,
          );
        if (!handledByPrefab) {
          emitCanonicalProp(get, getMid, getNear, q, propAngle, torches, aoDiscs, smokePoints, mistPoints, commonPropOpts);
        }
      }
    }
  }

  if (doc.tokens && doc.tokens.length > 0 && doc.layers.objects !== false) {
    emitAtlasThreeTokens(get, getMid, getNear, doc.tokens, ids, aoDiscs, {
      presetId: opts.presetId,
      fullDetail,
      sampleGroundY: (tx, tz, fb) => sampleGroundY(tx, tz, fb),
      floorElevationY: (fl) => floorElevationY(resolvedFloors, fl),
      floorVisible,
    });
  }

  const terrain =
    !sharedTerrain && doc.layers.terrain !== false && activeTerrainHf
      ? buildBlendedTerrain(
          activeTerrainHf,
          opts.span,
          activeBiomeHf?.biomeSeed ?? hashAtlasFeatureSeed(opts.seed),
          activeBiomeHf,
        )
      : null;

  // Suggestive scenery scatter (ATL3-D01 #1327) grouped by kind for InstancedMesh rendering.
  // On macro world/continent/country maps in continuous Shared World Space, skip giant macro
  // scatter trees/mountains completely so real 4-WE settlements never sit beside 40-WE macro props.
  const scatter =
    sharedTerrain && opts.mapScale === 'world'
      ? { format: 'atl3-d01-scatter-plan-v1' as const, seed: opts.seed, presetId: opts.presetId, maxBudget: 0, instances: [] }
      : buildAtlasSceneScatter({
          doc,
          seed: opts.seed,
          mapScale: opts.mapScale,
          presetId: opts.presetId,
          elevationSampler:
            sharedTerrain || activeTerrainHf ? (x, y) => sampleGroundY(x, y, 0, false) : undefined,
          exclusionRects: opts.exclusionRects,
          isPlayerView: opts.isPlayerView,
        });
  const scatterByGroup = new Map<string, {
    readonly kind: AtlasScatterKind;
    readonly minLodTier: AtlasGeometryLodTier;
    readonly matrices: THREE.Matrix4[];
  }>();
  for (const inst of scatter.instances) {
    const minLodTier = inst.minLodTier ?? 'far';
    const groupKey = `${inst.kind}|${minLodTier}`;
    let group = scatterByGroup.get(groupKey);
    if (!group) {
      group = { kind: inst.kind, minLodTier, matrices: [] };
      scatterByGroup.set(groupKey, group);
    }
    group.matrices.push(
      composeMatrix(
        inst.x,
        inst.elevation,
        inst.y,
        inst.scale,
        inst.scale,
        inst.scale,
        inst.rotationRad,
      ),
    );
    if (inst.kind === 'oak' || inst.kind === 'birch' || inst.kind === 'pine' || inst.kind === 'mountain') {
      aoDiscs.push({
        x: inst.x,
        y: inst.elevation + 0.14,
        z: inst.y,
        radius: inst.kind === 'mountain' ? inst.scale * 46 : inst.scale * 24,
      });
    }
    if (inst.kind === 'mountain' && mistPoints.length < 18) {
      mistPoints.push({
        position: new THREE.Vector3(inst.x, inst.elevation + inst.scale * 36, inst.y),
        scale: inst.scale * 72,
      });
    }
  }
  const scatterBatches: AtlasThreeScatterBatch[] = [];
  for (const group of scatterByGroup.values()) {
    if (group.matrices.length > 0) scatterBatches.push(group);
  }

  // Compute exact content bounding box so every map (e.g. Taverne at 200..600) frames dead-center!
  let minCX = Infinity;
  let maxCX = -Infinity;
  let minCZ = Infinity;
  let maxCZ = -Infinity;
  for (const r of doc.rooms) {
    if (r.id === 'w.ocean' || r.id === 'g.ocean') continue;
    const pts = r.points && r.points.length >= 3
      ? r.points
      : [
        [r.x, r.y],
        [r.x + r.w, r.y + r.h],
      ];
    for (const [px, pz] of pts) {
      if (px < minCX) minCX = px;
      if (px > maxCX) maxCX = px;
      if (pz < minCZ) minCZ = pz;
      if (pz > maxCZ) maxCZ = pz;
    }
  }
  for (const o of doc.objects) {
    if (o.x < minCX) minCX = o.x;
    if (o.x > maxCX) maxCX = o.x;
    if (o.y < minCZ) minCZ = o.y;
    if (o.y > maxCZ) maxCZ = o.y;
  }
  const hasBounds = Number.isFinite(minCX) && Number.isFinite(maxCX) && maxCX > minCX;
  const contentBounds: AtlasThreeContentBounds = hasBounds
    ? {
      centerX: (minCX + maxCX) * 0.5,
      centerZ: (minCZ + maxCZ) * 0.5,
      fitSpan:
        opts.mapScale === 'world'
          ? Math.max(360, Math.min(500, Math.max(maxCX - minCX, maxCZ - minCZ) * 0.54))
          : opts.mapScale === 'settlement'
            ? Math.max(175, Math.min(280, Math.max(maxCX - minCX, maxCZ - minCZ) * 0.58))
            : // Interior: prefer a room-scale frame (not the entire 0..1000 floor plate).
              Math.max(95, Math.min(165, Math.max(maxCX - minCX, maxCZ - minCZ) * 0.28)),
    }
    : {
      centerX: 500,
      centerZ: 500,
      fitSpan: opts.mapScale === 'world' ? 430 : opts.mapScale === 'settlement' ? 210 : 130,
    };

  const fogFloorLevel = opts.activeFloorLevel ?? 0;
  const maxVisibleFloorLevel =
    opts.activeFloorLevel !== null && opts.activeFloorLevel !== undefined
      ? opts.activeFloorLevel
      : Math.max(0, ...resolvedFloors.map((f) => f.level));
  const fogBaseY =
    opts.look === 'indoor' || fogFloorLevel !== 0 || maxVisibleFloorLevel > 0
      ? floorElevationY(resolvedFloors, maxVisibleFloorLevel) + 34
      : sampleGroundY(500, 500, 0) + 46;

  return {
    builders,
    midDetailBuilders,
    nearDetailBuilders,
    initialLodTier,
    water,
    terrain,
    waterLevel,
    contentBounds,
    doorInstances,
    scatterBatches,
    aoDiscs,
    smokePoints,
    mistPoints,
    torches,
    ids,
    look: opts.look,
    mapScale: opts.mapScale,
    ...(doc.fogOfWar?.enabled
      ? {
          fogOverlay: {
            fogOfWar: doc.fogOfWar,
            activeFloorLevel: fogFloorLevel,
            floorY: fogBaseY,
          },
        }
      : {}),
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-single-scene-builder.ts:25

```ts
export type AtlasThreeSmokePuff = {
  readonly sprite: THREE.Sprite;
  readonly base: THREE.Vector3;
  readonly phase: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-single-scene-builder.ts:31

```ts
export type AtlasThreeTorchLight = {
  readonly light: THREE.PointLight;
  readonly baseIntensity: number;
  readonly phase: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-single-scene-builder.ts:37

```ts
export type AtlasThreeScatterTierMesh = {
  readonly mesh: THREE.InstancedMesh;
  readonly minLodTier: AtlasGeometryLodTier;
  readonly exactLodTier?: AtlasGeometryLodTier;
};
```

### src/infrastructure/world/atlas-three/atlas-three-single-scene-builder.ts:43

```ts
export type MountSingleDocSceneParams = {
  readonly plan: AtlasThreeScenePlan;
  readonly root: THREE.Group;
  readonly midDetailGroup: THREE.Group;
  readonly nearDetailGroup: THREE.Group;
  readonly pickables: THREE.Object3D[];
  readonly scatterTierMeshes: AtlasThreeScatterTierMesh[];
  readonly smokePuffs: AtlasThreeSmokePuff[];
  readonly torchLights: AtlasThreeTorchLight[];
  readonly getMaterial: (key: AtlasThreeSurfaceKey) => THREE.Material;
  readonly waterMat: THREE.ShaderMaterial;
  readonly aoMat: THREE.MeshBasicMaterial;
  readonly mistMat: THREE.SpriteMaterial;
  readonly haloMat: THREE.SpriteMaterial;
  readonly presetId: AtlasGraphicsPresetId;
  readonly deepIndoorFocus: boolean;
  readonly look: AtlasThreeLook;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly isPlayerView: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-single-scene-builder.ts:64

```ts
export function mountAtlasThreeSingleDocScene(params: MountSingleDocSceneParams): {
  readonly scatterInstanceCount: number;
  readonly fogOverlayHandle: AtlasThreeFogOverlayHandle | null;
} {
  const {
    plan,
    root,
    midDetailGroup,
    nearDetailGroup,
    pickables,
    scatterTierMeshes,
    smokePuffs,
    torchLights,
    getMaterial,
    waterMat,
    aoMat,
    mistMat,
    haloMat,
    presetId,
    deepIndoorFocus,
    look,
    lightingMode,
    isPlayerView,
  } = params;

  const mountBuilderMap = (
    builderMap: ReadonlyMap<
      AtlasThreeSurfaceKey,
      AtlasThreeScenePlan['builders'] extends Map<AtlasThreeSurfaceKey, infer B> ? B : never
    >,
    targetGroup: THREE.Group,
    includePickable: boolean,
    castDetailShadow = true,
  ): void => {
    for (const [surfaceKey, builder] of builderMap) {
      if (builder.triangleCount === 0) continue;
      const mesh = new THREE.Mesh(builder.build(), getMaterial(surfaceKey));
      const flat = surfaceKey.startsWith('sheet') || surfaceKey.startsWith('floor');
      mesh.castShadow = !flat && castDetailShadow;
      mesh.receiveShadow = true;
      mesh.userData.triIds = builder.triIds;
      mesh.name = `atlas3:${surfaceKey}`;
      targetGroup.add(mesh);
      if (includePickable) pickables.push(mesh);
    }
  };

  mountBuilderMap(plan.builders, root, true, true);
  root.add(midDetailGroup, nearDetailGroup);
  mountBuilderMap(plan.midDetailBuilders, midDetailGroup, true, true);
  mountBuilderMap(plan.nearDetailBuilders, nearDetailGroup, true, false);

  if (plan.water.triangleCount > 0) {
    const mesh = new THREE.Mesh(plan.water.build(), waterMat);
    mesh.userData.triIds = plan.water.triIds;
    mesh.name = 'atlas3:water';
    mesh.renderOrder = 2;
    root.add(mesh);
    pickables.push(mesh);
  }

  if (plan.terrain) {
    const mesh = new THREE.Mesh(plan.terrain, getMaterial('terrain'));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'atlas3:terrain';
    root.add(mesh);
  }

  if (plan.doorInstances.matrices.length > 0) {
    const inst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      getMaterial('wood-dark'),
      plan.doorInstances.matrices.length,
    );
    plan.doorInstances.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.userData.instanceIds = plan.doorInstances.ids;
    inst.name = 'atlas3:doors';
    root.add(inst);
    pickables.push(inst);
  }

  // Instanced suggestive scenery scatter (1 draw call per mesh part + progressive LOD tier!)
  let scatterInstanceCount = 0;
  for (const batch of plan.scatterBatches) {
    scatterInstanceCount += batch.matrices.length;
    if (scatterKindHasTierGeometry(batch.kind)) {
      const tiers = (['far', 'mid', 'near'] as const).filter(
        (t) => atlasGeometryLodRank(t) >= atlasGeometryLodRank(batch.minLodTier),
      );
      for (const tier of tiers) {
        const { parts } = buildAtlasScatterGeometry(batch.kind, tier);
        for (const part of parts) {
          const inst = new THREE.InstancedMesh(
            part.geo,
            getMaterial(part.surface),
            batch.matrices.length,
          );
          batch.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          inst.castShadow =
            batch.kind !== 'flower' &&
            batch.kind !== 'rubble' &&
            batch.kind !== 'scree' &&
            batch.kind !== 'bone_pile';
          inst.receiveShadow = true;
          inst.name = `atlas3:scatter:${batch.kind}:${tier}`;
          root.add(inst);
          scatterTierMeshes.push({
            mesh: inst,
            minLodTier: batch.minLodTier,
            exactLodTier: tier,
          });
        }
      }
    } else {
      const { parts } = buildAtlasScatterGeometry(batch.kind, batch.minLodTier);
      for (const part of parts) {
        const inst = new THREE.InstancedMesh(
          part.geo,
          getMaterial(part.surface),
          batch.matrices.length,
        );
        batch.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.castShadow =
          batch.kind !== 'flower' &&
          batch.kind !== 'rubble' &&
          batch.kind !== 'scree' &&
          batch.kind !== 'bone_pile';
        inst.receiveShadow = true;
        inst.name = `atlas3:scatter:${batch.kind}:${batch.minLodTier}`;
        root.add(inst);
        scatterTierMeshes.push({ mesh: inst, minLodTier: batch.minLodTier });
      }
    }
  }

  // Soft Ground Contact Shadow AO Discs (single InstancedMesh draw call!)
  if (plan.aoDiscs.length > 0) {
    const discGeo = new THREE.PlaneGeometry(2, 2);
    discGeo.rotateX(-Math.PI / 2);
    const aoInst = new THREE.InstancedMesh(discGeo, aoMat, plan.aoDiscs.length);
    const mat4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    plan.aoDiscs.forEach((d, i) => {
      mat4.compose(new THREE.Vector3(d.x, d.y, d.z), quat, new THREE.Vector3(d.radius, 1, d.radius));
      aoInst.setMatrixAt(i, mat4);
    });
    aoInst.instanceMatrix.needsUpdate = true;
    aoInst.computeBoundingSphere();
    aoInst.renderOrder = 2;
    aoInst.name = 'atlas3:ao';
    root.add(aoInst);
  }

  // Animated Chimney Smoke Puffs (V7/V8 Dornhain cozy life!)
  for (const base of plan.smokePoints.slice(0, 12)) {
    for (let k = 0; k < 3; k += 1) {
      const sprite = new THREE.Sprite(mistMat);
      sprite.position.copy(base);
      sprite.scale.setScalar(10);
      sprite.renderOrder = 4;
      root.add(sprite);
      smokePuffs.push({ sprite, base: base.clone(), phase: k / 3 });
    }
  }

  // Subtle Alpine Peak Mist Sprites
  for (const m of plan.mistPoints.slice(0, 14)) {
    const sprite = new THREE.Sprite(mistMat);
    sprite.position.copy(m.position);
    sprite.scale.set(m.scale * 1.4, m.scale * 0.65, 1);
    sprite.renderOrder = 3;
    root.add(sprite);
  }

  // Warm Torches, Hearth Fires, Tavern Candles & Street Lanterns
  const torchColor = new THREE.Color(0xffb154);
  const torchCap = presetId === 'high' ? 12 : presetId === 'balanced' ? 6 : 3;
  const initialTorchScale =
    deepIndoorFocus || look === 'indoor' || lightingMode === 'night'
      ? 1.18
      : lightingMode === 'evening'
        ? 0.84
        : 0.36;
  for (let ti = 0; ti < Math.min(torchCap, plan.torches.length); ti += 1) {
    const t = plan.torches[ti]!;
    const baseIntensity = 1.9 * (t.radius / 4) ** 2;
    const light = new THREE.PointLight(
      torchColor,
      baseIntensity * initialTorchScale,
      t.radius,
      2,
    );
    light.position.copy(t.position);
    root.add(light);
    torchLights.push({ light, baseIntensity, phase: ti * 1.37 });
    const sprite = new THREE.Sprite(haloMat);
    sprite.position.copy(t.position);
    sprite.scale.setScalar(t.radius * 0.24);
    sprite.renderOrder = 3;
    root.add(sprite);
  }

  let fogOverlayHandle: AtlasThreeFogOverlayHandle | null = null;
  if (plan.fogOverlay?.fogOfWar.enabled && plan.fogOverlay.fogOfWar.defaultHidden) {
    fogOverlayHandle = createAtlasThreeFogOverlay({
      fogOfWar: plan.fogOverlay.fogOfWar,
      activeFloorLevel: plan.fogOverlay.activeFloorLevel,
      elevationY: plan.fogOverlay.floorY,
      isPlayerView,
    });
    if (fogOverlayHandle) {
      root.add(fogOverlayHandle.mesh);
    }
  }

  return { scatterInstanceCount, fogOverlayHandle };
}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:58

```ts
export type TerraConaMaterialsContext = {
  readonly pbrMapCache: AtlasThreePbrMapCache;
  readonly apronMaterials: Map<TerraConaCityApronStyle, THREE.MeshStandardMaterial>;
  readonly wallMaterials: Map<Exclude<TerraConaCityWallStyle, 'none'>, THREE.MeshStandardMaterial>;
  readonly crownGeos: Map<TerraConaTreeKind, THREE.BufferGeometry>;
  readonly crownMats: Map<TerraConaTreeKind, THREE.MeshStandardMaterial>;
  cobbleTexture: THREE.CanvasTexture | null;
  contactShadowTex: THREE.CanvasTexture | null;
  buildingShadowGeo: THREE.BufferGeometry | null;
  buildingShadowMat: THREE.MeshBasicMaterial | null;
  roadMaterial: THREE.MeshStandardMaterial | null;
  canalMaterial: THREE.MeshStandardMaterial | null;
  towerGeo: THREE.BufferGeometry | null;
  trunkGeo: THREE.BufferGeometry | null;
  palmTrunkGeo: THREE.BufferGeometry | null;
  trunkMat: THREE.MeshStandardMaterial | null;
  treeShadowGeo: THREE.BufferGeometry | null;
  treeShadowMat: THREE.MeshBasicMaterial | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:78

```ts
export function ensureTerraConaRoadMaterial(ctx: TerraConaMaterialsContext): THREE.MeshStandardMaterial {
    if (!ctx.roadMaterial) {
      const cc0 = ctx.pbrMapCache.loadSet('cobble');
      if (cc0) {
        ctx.roadMaterial = new THREE.MeshStandardMaterial({
          map: cc0.diff,
          normalMap: cc0.nor,
          roughnessMap: cc0.rough,
          normalScale: new THREE.Vector2(0.85, 0.85),
          color: 0xe6dccf,
          roughness: 0.92,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
      } else {
        ctx.cobbleTexture = createCobblestoneTexture();
        ctx.roadMaterial = new THREE.MeshStandardMaterial({
          map: ctx.cobbleTexture ?? undefined,
          color: ctx.cobbleTexture ? 0xd8cec0 : 0x8f826e,
          roughness: 0.9,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
      }
    }
    return ctx.roadMaterial;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:110

```ts
export function ensureTerraConaApronMaterial(ctx: TerraConaMaterialsContext,style: TerraConaCityApronStyle): THREE.MeshStandardMaterial {
    let mat = ctx.apronMaterials.get(style);
    if (!mat) {
      const cc0 = ctx.pbrMapCache.loadSet('cobble');
      if (!cc0 && !ctx.cobbleTexture) ctx.cobbleTexture = createCobblestoneTexture();
      mat = new THREE.MeshStandardMaterial({
        map: cc0 ? cc0.diff : (ctx.cobbleTexture ?? undefined),
        normalMap: cc0?.nor ?? undefined,
        roughnessMap: cc0?.rough ?? undefined,
        normalScale: cc0 ? new THREE.Vector2(0.75, 0.75) : undefined,
        color: apronColorForStyle(style),
        roughness: 0.95,
        metalness: 0.0,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      // Softly feather the urban apron into surrounding terrain via per-vertex `aApronAlpha`.
      mat.customProgramCacheKey = () => 'terra-cona-apron-v1';
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
attribute float aApronAlpha;
varying float vApronAlpha;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
vApronAlpha = aApronAlpha;`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
varying float vApronAlpha;`,
          )
          .replace(
            '#include <dithering_fragment>',
            `gl_FragColor.a *= clamp(vApronAlpha, 0.0, 1.0);
#include <dithering_fragment>`,
          );
      };
      ctx.apronMaterials.set(style, mat);
    }
    return mat;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:161

```ts
export function ensureTerraConaWallMaterial(ctx: TerraConaMaterialsContext,
    style: Exclude<TerraConaCityWallStyle, 'none'>,
  ): THREE.MeshStandardMaterial {
    let mat = ctx.wallMaterials.get(style);
    if (!mat) {
      const cc0 = ctx.pbrMapCache.loadSet('rock');
      const color =
        style === 'kremlin' ? 0x9c483a : style === 'basalt' ? 0x3b3d44 : 0xc0b7a8;
      mat = new THREE.MeshStandardMaterial({
        map: cc0?.diff ?? undefined,
        normalMap: cc0?.nor ?? undefined,
        roughnessMap: cc0?.rough ?? undefined,
        normalScale: cc0 ? new THREE.Vector2(0.75, 0.75) : undefined,
        color,
        roughness: style === 'basalt' ? 0.86 : 0.9,
        metalness: style === 'basalt' ? 0.06 : 0.02,
        side: THREE.DoubleSide,
      });
      ctx.wallMaterials.set(style, mat);
    }
    return mat;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:184

```ts
export function ensureTerraConaContactShadowResources(ctx: TerraConaMaterialsContext): {
    readonly geo: THREE.BufferGeometry;
    readonly mat: THREE.MeshBasicMaterial;
  } {
    if (!ctx.buildingShadowGeo) {
      const g = new THREE.CircleGeometry(1.0, 16);
      g.rotateX(-Math.PI / 2);
      ctx.buildingShadowGeo = g;
    }
    if (!ctx.buildingShadowMat) {
      if (!ctx.contactShadowTex && typeof document !== 'undefined') {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const c2d = canvas.getContext('2d');
        if (c2d) {
          const half = size / 2;
          const grad = c2d.createRadialGradient(half, half, 0, half, half, half);
          grad.addColorStop(0, 'rgba(6, 10, 12, 1.0)');
          grad.addColorStop(0.55, 'rgba(6, 10, 12, 0.65)');
          grad.addColorStop(1, 'rgba(6, 10, 12, 0.0)');
          c2d.fillStyle = grad;
          c2d.fillRect(0, 0, size, size);
          const tex = new THREE.CanvasTexture(canvas);
          tex.needsUpdate = true;
          ctx.contactShadowTex = tex;
        }
      }
      ctx.buildingShadowMat = new THREE.MeshBasicMaterial({
        map: ctx.contactShadowTex ?? undefined,
        color: 0x05080a,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    }
    return { geo: ctx.buildingShadowGeo, mat: ctx.buildingShadowMat };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:228

```ts
export function mountTerraConaBuildingContactShadows(ctx: TerraConaMaterialsContext,
    city: THREE.Group,
    items: readonly ResolvedRenderItem[],
    towers: readonly { readonly x: number; readonly z: number; readonly radius: number }[],
    anchorX: number,
    anchorZ: number,
    cityScale: number,
    sampleY: (wx: number, wz: number) => number,
    tag: string,
    shadowRole?: 'building-shadow-blob',
  ): void {
    const total = items.length + towers.length;
    if (total === 0) return;
    const { geo, mat } = ensureTerraConaContactShadowResources(ctx);
    const shadows = new THREE.InstancedMesh(geo, mat, total);
    shadows.name = `atlas3:terra-cona-building-shadows:${tag}`;
    if (shadowRole) shadows.userData.atlasShadowRole = shadowRole;
    shadows.castShadow = false;
    shadows.receiveShadow = false;
    shadows.renderOrder = 1;
    shadows.frustumCulled = true;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const item of items) {
      const lx = item.localX * cityScale;
      const lz = item.localZ * cityScale;
      const wy = Math.max(0.05, sampleY(anchorX + lx, anchorZ + lz)) + 0.05 * cityScale;
      const r = Math.max(0.45, item.footprintRadius * 0.78) * cityScale;
      dummy.position.set(lx, wy, lz);
      dummy.rotation.set(0, item.rotationRad, 0);
      dummy.scale.set(r * (item.scaleX ?? 1), 1, r * (item.scaleZ ?? 1));
      dummy.updateMatrix();
      shadows.setMatrixAt(idx, dummy.matrix);
      idx += 1;
    }
    for (const t of towers) {
      const lx = t.x * cityScale;
      const lz = t.z * cityScale;
      const wy = Math.max(0.05, sampleY(anchorX + lx, anchorZ + lz)) + 0.05 * cityScale;
      const r = Math.max(0.6, t.radius * 1.45) * cityScale;
      dummy.position.set(lx, wy, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(r, 1, r);
      dummy.updateMatrix();
      shadows.setMatrixAt(idx, dummy.matrix);
      idx += 1;
    }
    shadows.instanceMatrix.needsUpdate = true;
    shadows.computeBoundingSphere();
    city.add(shadows);
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:280

```ts
export function ensureTerraConaCanalMaterial(ctx: TerraConaMaterialsContext): THREE.MeshStandardMaterial {
    if (!ctx.canalMaterial) {
      ctx.canalMaterial = new THREE.MeshStandardMaterial({
        color: 0x2884a6,
        roughness: 0.16,
        metalness: 0.24,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
    }
    return ctx.canalMaterial;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:294

```ts
export function ensureTerraConaTowerGeometry(ctx: TerraConaMaterialsContext): THREE.BufferGeometry {
    if (!ctx.towerGeo) {
      const geo = new THREE.CylinderGeometry(0.92, 1.06, 1.0, 8);
      geo.translate(0, 0.5, 0);
      ctx.towerGeo = geo;
    }
    return ctx.towerGeo;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:303

```ts
export function ensureTerraConaTreeResources(ctx: TerraConaMaterialsContext,kind: TerraConaTreeKind): {
    trunkGeo: THREE.BufferGeometry;
    trunkMat: THREE.MeshStandardMaterial;
    crownGeo: THREE.BufferGeometry;
    crownMat: THREE.MeshStandardMaterial;
    shadowGeo: THREE.BufferGeometry;
    shadowMat: THREE.MeshBasicMaterial;
  } {
    let trunkMap = branchedTrunkGeoCache.get(ctx.crownGeos);
    if (!trunkMap) {
      trunkMap = new Map<TerraConaTreeKind, THREE.BufferGeometry>();
      branchedTrunkGeoCache.set(ctx.crownGeos, trunkMap);
    }
    let trunkGeo = trunkMap.get(kind);
    if (!trunkGeo) {
      trunkGeo = buildBranchedTreeTrunk(kind);
      trunkMap.set(kind, trunkGeo);
    }
    let trunkMat = barkMatCache.get(ctx.crownGeos);
    if (!trunkMat) {
      trunkMat = createBarkMaterial(ctx.pbrMapCache);
      barkMatCache.set(ctx.crownGeos, trunkMat);
    }
    if (!ctx.treeShadowGeo) {
      const sGeo = new THREE.PlaneGeometry(2.6, 2.6);
      sGeo.rotateX(-Math.PI / 2);
      ctx.treeShadowGeo = sGeo;
    }
    if (!ctx.treeShadowMat) {
      let sTex = softTreeShadowTexCache.get(ctx.crownGeos);
      if (!sTex) {
        const created = createSoftRadialShadowTex();
        if (created) {
          sTex = created;
          softTreeShadowTexCache.set(ctx.crownGeos, created);
        }
      }
      ctx.treeShadowMat = new THREE.MeshBasicMaterial({
        color: sTex ? 0xffffff : 0x0b120c,
        map: sTex ?? undefined,
        transparent: true,
        opacity: sTex ? 0.62 : 0.22,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
    }
    let crownGeo = ctx.crownGeos.get(kind);
    if (!crownGeo) {
      crownGeo = buildFoliageCardCrown(kind);
      ctx.crownGeos.set(kind, crownGeo);
    }
    let crownMat = ctx.crownMats.get(kind);
    if (!crownMat) {
      crownMat = createFoliageMaterial(kind, crownColorForTree(kind));
      ctx.crownMats.set(kind, crownMat);
    }
    return {
      trunkGeo,
      trunkMat,
      crownGeo,
      crownMat,
      shadowGeo: ctx.treeShadowGeo,
      shadowMat: ctx.treeShadowMat,
    };

}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts:372

```ts
export function disposeTerraConaMaterials(ctx: TerraConaMaterialsContext): void {
  if (ctx.roadMaterial) { ctx.roadMaterial.dispose(); ctx.roadMaterial = null; }
  for (const m of ctx.apronMaterials.values()) m.dispose();
  ctx.apronMaterials.clear();
  for (const m of ctx.wallMaterials.values()) m.dispose();
  ctx.wallMaterials.clear();
  if (ctx.canalMaterial) { ctx.canalMaterial.dispose(); ctx.canalMaterial = null; }
  if (ctx.towerGeo) { ctx.towerGeo.dispose(); ctx.towerGeo = null; }
  if (ctx.treeShadowGeo) { ctx.treeShadowGeo.dispose(); ctx.treeShadowGeo = null; }
  if (ctx.treeShadowMat) { ctx.treeShadowMat.dispose(); ctx.treeShadowMat = null; }
  const sTex = softTreeShadowTexCache.get(ctx.crownGeos);
  if (sTex) { sTex.dispose(); softTreeShadowTexCache.delete(ctx.crownGeos); }
  if (ctx.cobbleTexture) { ctx.cobbleTexture.dispose(); ctx.cobbleTexture = null; }
  if (ctx.buildingShadowGeo) { ctx.buildingShadowGeo.dispose(); ctx.buildingShadowGeo = null; }
  if (ctx.buildingShadowMat) { ctx.buildingShadowMat.dispose(); ctx.buildingShadowMat = null; }
  if (ctx.contactShadowTex) { ctx.contactShadowTex.dispose(); ctx.contactShadowTex = null; }
  ctx.pbrMapCache.dispose();
  disposeSharedNatureTextures();
  const trunkMap = branchedTrunkGeoCache.get(ctx.crownGeos);
  if (trunkMap) {
    for (const g of trunkMap.values()) g.dispose();
    trunkMap.clear();
    branchedTrunkGeoCache.delete(ctx.crownGeos);
  }
  const barkMat = barkMatCache.get(ctx.crownGeos);
  if (barkMat) { barkMat.dispose(); barkMatCache.delete(ctx.crownGeos); }
  if (ctx.trunkGeo) { ctx.trunkGeo.dispose(); ctx.trunkGeo = null; }
  if (ctx.palmTrunkGeo) { ctx.palmTrunkGeo.dispose(); ctx.palmTrunkGeo = null; }
  if (ctx.trunkMat) { ctx.trunkMat.dispose(); ctx.trunkMat = null; }
  for (const g of ctx.crownGeos.values()) g.dispose();
  ctx.crownGeos.clear();
  for (const m of ctx.crownMats.values()) m.dispose();
  ctx.crownMats.clear();
}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts:44

```ts
export type TerraConaMountContext = {
  readonly group: THREE.Group;
  readonly cityGroups: Map<string, THREE.Group>;
  readonly siteGroups: Map<string, THREE.Group>;
  readonly cityAnchors: Map<string, { x: number; z: number; radius: number }>;
  readonly cache: Map<string, LoadedAsset>;
  readonly pbrMapCache?: import('./atlas-three-pbr-maps').AtlasThreePbrMapCache;
  readonly disposed: boolean;
  readonly pendingSync: AtlasThreeTerraConaSyncInput | null;
  readonly activeSettlementTransform: {
    readonly capital: string;
    readonly worldAnchorX: number;
    readonly worldAnchorZ: number;
    readonly canvasAnchorX: number;
    readonly canvasAnchorZ: number;
    readonly cityScale: number;
  } | null;
  readonly loadAsset: (assetId: string, lod: 'game' | 'lod1') => Promise<LoadedAsset | null>;
  readonly resolveRenderAssetId: (item: ResolvedRenderItem) => string;
  readonly ensureTreeResources: (kind: TerraConaTreeKind) => {
    readonly trunkGeo: THREE.BufferGeometry;
    readonly trunkMat: THREE.MeshStandardMaterial;
    readonly shadowGeo: THREE.BufferGeometry;
    readonly shadowMat: THREE.MeshBasicMaterial;
    readonly crownGeo: THREE.BufferGeometry;
    readonly crownMat: THREE.MeshStandardMaterial;
  };
  readonly ensureRoadMaterial: () => THREE.MeshStandardMaterial;
  readonly resolveOverrideItems: (
    baseItems: readonly TerraConaBuildingInstance[],
    meta: { readonly capital: string; readonly realm: string; readonly kind: TerraConaBuildingKind; readonly siteName?: string },
    canvasAnchorX: number,
    canvasAnchorZ: number,
    worldAnchorX: number,
    worldAnchorZ: number,
    cityScale: number,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
  ) => ResolvedRenderItem[];
  readonly mountBuildingContactShadows: (
    city: THREE.Group,
    items: readonly ResolvedRenderItem[],
    towers: readonly { readonly x: number; readonly z: number; readonly radius: number }[],
    anchorX: number,
    anchorZ: number,
    cityScale: number,
    sampleY: (wx: number, wz: number) => number,
    tag: string,
  ) => void;
  readonly disposeSite: (siteId: string, group: THREE.Group) => void;
  readonly disposeForests: () => void;
  readonly canvasPointToWorld: (canvasX: number, canvasZ: number) => { readonly x: number; readonly z: number };
  customGroup: THREE.Group | null;
  forestGroup: THREE.Group | null;
  lastForestKey: string;
  lastCustomBuildingCount: number;
  cachedCityExclusions: readonly { x: number; z: number; rSq: number }[] | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts:102

```ts
export function mountTerraConaResolvedInstances(
  ctx: TerraConaMountContext,
    targetGroup: THREE.Group,
    items: readonly ResolvedRenderItem[],
    anchorX: number,
    anchorZ: number,
    cityScale: number,
    assetLod: 'game' | 'lod1',
    sampleY: (wx: number, wz: number) => number,
    tag: string,
    castShadows = false,
  ): number {
    const byAsset = new Map<string, ResolvedRenderItem[]>();
    for (const inst of items) {
      const renderAssetId = ctx.resolveRenderAssetId(inst);
      const list = byAsset.get(renderAssetId) ?? [];
      list.push(inst);
      byAsset.set(renderAssetId, list);
    }
    const dummy = new THREE.Object3D();
    let mountedMeshCount = 0;
    for (const [assetId, list] of byAsset) {
      const loaded = ctx.cache.get(`${assetId}:${assetLod}`);
      if (!loaded) continue;
      for (const part of loaded.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = castShadows;
        inst.receiveShadow = true;
        inst.frustumCulled = true;
        inst.name = `atlas3:terra-cona-inst:${tag}:${assetLod}:${assetId}`;
        if (!castShadows && assetLod === 'game') inst.userData.atlasShadowRole = 'city-fabric';
        inst.userData.terraConaAssetId = assetId;
        inst.userData.terraConaCacheKey = `${assetId}:${assetLod}`;
        inst.userData.terraConaAssetRadius = loaded.maxHorizRadius;
        inst.userData.terraConaInstances = list;
        list.forEach((item, index) => {
          const lx = item.localX;
          const lz = item.localZ;
          const wx = anchorX + lx;
          const wz = anchorZ + lz;
          const r = item.footprintRadius * 0.55 * cityScale * Math.max(item.scaleX ?? 1, item.scaleZ ?? 1);
          const centerY = sampleY(wx, wz);
          const maxCornerY = Math.max(
            centerY,
            sampleY(wx + r, wz),
            sampleY(wx - r, wz),
            sampleY(wx, wz + r),
            sampleY(wx, wz - r),
          );
          const groundY = centerY + (maxCornerY - centerY) * 0.45 + 0.04 * cityScale;
          dummy.position.set(lx, groundY, lz);
          dummy.rotation.set(0, item.rotationRad, 0);
          const sx = item.scaleX ?? 1; const sz = item.scaleZ ?? 1;
          dummy.scale.set(item.scale * cityScale * sx, item.scale * cityScale, item.scale * cityScale * sz);
          dummy.updateMatrix();
          inst.setMatrixAt(index, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        targetGroup.add(inst);
        mountedMeshCount += 1;
      }
    }
    return mountedMeshCount;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts:169

```ts
export function mountTerraConaTrees(
  ctx: TerraConaMountContext,
    target: THREE.Group,
    trees: readonly TerraConaTreeInstance[],
    tag: string,
    anchorX: number,
    anchorZ: number,
    scale: number,
    sampleY: (wx: number, wz: number) => number,
  ): void {
    if (trees.length === 0) return;
    const dummy = new THREE.Object3D();
    const byKind = new Map<TerraConaTreeKind, TerraConaTreeInstance[]>();
    for (const tree of trees) {
      const list = byKind.get(tree.kind) ?? [];
      list.push(tree);
      byKind.set(tree.kind, list);
    }
    for (const [kind, list] of byKind) {
      const res = ctx.ensureTreeResources(kind);
      const trunks = new THREE.InstancedMesh(res.trunkGeo, res.trunkMat, list.length);
      const crowns = new THREE.InstancedMesh(res.crownGeo, res.crownMat, list.length);
      const shadows = new THREE.InstancedMesh(res.shadowGeo, res.shadowMat, list.length);
      trunks.castShadow = false;
      trunks.receiveShadow = true;
      crowns.castShadow = false;
      crowns.receiveShadow = true;
      shadows.castShadow = false;
      shadows.receiveShadow = false;
      shadows.renderOrder = 1;
      trunks.frustumCulled = true;
      crowns.frustumCulled = true;
      shadows.frustumCulled = true;
      trunks.name = `atlas3:terra-cona-trunks:${tag}:${kind}`;
      crowns.name = `atlas3:terra-cona-crowns:${tag}:${kind}`;
      shadows.name = `atlas3:terra-cona-tree-shadows:${tag}:${kind}`;
      trunks.userData.atlasShadowRole = 'tree';
      crowns.userData.atlasShadowRole = 'tree';
      shadows.userData.atlasShadowRole = 'tree-shadow-blob';
      const autumnTints = [0xffffff, 0xf2b574, 0xd9734e, 0xf7d882];
      const cherryTints = [0xffffff, 0xfbc7d9, 0xffe8f0];
      const pineTints = [0xffffff, 0xe8f2e5, 0xf2f7ef, 0xdbe8d8];
      const broadleafTints = [0xffffff, 0xeef5e4, 0xf7f3de, 0xe0ecd2];
      const cypressTints = [0xffffff, 0xe6eee2, 0xf0f4ec];
      const palmTints = [0xffffff, 0xf0f5df, 0xf8f3d8];
      const volcanicTints = [0xffffff, 0x8f8276, 0x6f645c];
      const tintColor = new THREE.Color();
      const shadowDummy = new THREE.Object3D();
      const slopeNormal = new THREE.Vector3();
      const upVec = new THREE.Vector3(0, 1, 0);
      const hashTreeId = (id: string): number => {
        let h = 2166136261;
        for (let i = 0; i < id.length; i += 1) {
          h ^= id.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return h >>> 0;
      };
      list.forEach((tree, index) => {
        const lx = tree.x * scale;
        const lz = tree.z * scale;
        const wx = anchorX + lx;
        const wz = anchorZ + lz;
        const groundY = sampleY(wx, wz);
        const wy = groundY - 0.08 * scale;
        const h = hashTreeId(tree.id);
        const sVar = tree.scale * scale;
        dummy.position.set(lx, wy, lz);
        dummy.rotation.set(0, ((h % 3600) / 3600) * Math.PI * 2, 0);
        dummy.scale.set(sVar * (0.92 + (h % 17) * 0.01), sVar * (0.90 + ((h >>> 5) % 21) * 0.01), sVar * (0.92 + ((h >>> 9) % 17) * 0.01));
        dummy.updateMatrix();
        trunks.setMatrixAt(index, dummy.matrix);
        crowns.setMatrixAt(index, dummy.matrix);
        const eps = 1.2 * scale;
        const sx = (sampleY(wx + eps, wz) - sampleY(wx - eps, wz)) / (2 * eps);
        const sz = (sampleY(wx, wz + eps) - sampleY(wx, wz - eps)) / (2 * eps);
        slopeNormal.set(-sx, 1, -sz).normalize();
        shadowDummy.position.set(lx, Math.max(0.10, groundY + 0.085 * scale), lz);
        shadowDummy.quaternion.setFromUnitVectors(upVec, slopeNormal);
        shadowDummy.scale.setScalar(sVar * (kind === 'cypress' ? 0.62 : 0.90));
        shadowDummy.updateMatrix();
        shadows.setMatrixAt(index, shadowDummy.matrix);
        if (kind === 'autumn') tintColor.setHex(autumnTints[h % autumnTints.length]!);
        else if (kind === 'cherry') tintColor.setHex(cherryTints[h % cherryTints.length]!);
        else if (kind === 'pine') tintColor.setHex(pineTints[h % pineTints.length]!);
        else if (kind === 'cypress') tintColor.setHex(cypressTints[h % cypressTints.length]!);
        else if (kind === 'palm') tintColor.setHex(palmTints[h % palmTints.length]!);
        else if (kind === 'volcanic') tintColor.setHex(volcanicTints[h % volcanicTints.length]!);
        else tintColor.setHex(broadleafTints[h % broadleafTints.length]!);
        crowns.setColorAt(index, tintColor);
      });
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      shadows.computeBoundingSphere();
      target.add(shadows);
      target.add(trunks);
      target.add(crowns);
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts:273

```ts
export async function ensureTerraConaWorldSite(
  ctx: TerraConaMountContext,
    site: TerraConaWorldSite,
    blueprint: TerraConaSiteBlueprint,
    lod: TerraConaLodBand,
    input: AtlasThreeTerraConaSyncInput,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
    editsFp: string,
  ): Promise<number | null> {
    const resolvedItems = ctx.resolveOverrideItems(
      blueprint.instances,
      {
        capital: site.capital,
        realm: site.realm,
        kind: site.kind,
        siteName: site.name,
      },
      site.x,
      site.z,
      site.x,
      site.z,
      1.0,
      overrides,
    );
    const mapStyle: TerraConaMapStyle = input.mapStyle ?? 'satellite';
    const baseKey = `${site.id}:${lod}:${mapStyle}:${editsFp}:${resolvedItems.length}`;
    const revKey = input.terrainRevisionKey ?? '';
    const key = `${baseKey}:${revKey}`;
    const existing = ctx.siteGroups.get(site.id);
    if (existing) {
      if (existing.userData.terraKey === key) return resolvedItems.length;
      const dirty = input.terrainDirtyBounds;
      const movedOverrideHit =
        dirty !== null &&
        dirty !== undefined &&
        resolvedItems.some(
          (item) =>
            item.hasOverride &&
            boundsOverlapCircle(dirty, item.worldX, item.worldZ, item.footprintRadius + 4),
        );
      if (
        existing.userData.terraBaseKey === baseKey &&
        dirty &&
        dirty.revisionKey === revKey &&
        dirty.prevRevisionKey === existing.userData.terraRevKey &&
        !movedOverrideHit &&
        !boundsOverlapCircle(dirty, site.x, site.z, site.radiusWu + 12)
      ) {
        existing.userData.terraKey = key;
        existing.userData.terraRevKey = revKey;
        return resolvedItems.length;
      }
    }

    // If every building at a site was tombstoned/deleted, remove its plaza/road/trees too.
    if (resolvedItems.length === 0) {
      if (existing) ctx.disposeSite(site.id, existing);
      return 0;
    }

    const distToCam = Math.hypot(site.x - input.cameraX, site.z - input.cameraZ);
    const assetLod = lod === 'game' && input.span <= 65 && distToCam <= 55 ? 'game' : 'lod1';
    const assetIds = [...new Set(resolvedItems.map((inst) => ctx.resolveRenderAssetId(inst)))];
    await Promise.all(assetIds.map((id) => ctx.loadAsset(id, assetLod)));
    if (ctx.disposed || ctx.pendingSync !== null) return resolvedItems.length;

    if (existing) ctx.disposeSite(site.id, existing);
    const sampleY = input.sampleGroundY ?? (() => 1);
    const group = new THREE.Group();
    group.name = `atlas3:terra-cona-site:${site.id}`;
    group.userData.terraKey = key;
    group.userData.terraBaseKey = baseKey;
    group.userData.terraRevKey = revKey;
    group.position.set(site.x, 0, site.z);

    if (blueprint.plaza) {
      const roadMat = ctx.ensureRoadMaterial();
      const fakeBp: TerraConaCityBlueprint = {
        capital: site.id,
        realm: site.realm,
        seed: 0,
        radius: site.radiusWu,
        anchorX: site.x,
        anchorZ: site.z,
        morphology: getTerraConaCityMorphology(site.capital),
        apronRadius: 0,
        plaza: blueprint.plaza,
        roads: blueprint.roads,
        ringWall: null,
        canals: [],
        instances: blueprint.instances,
        trees: blueprint.trees,
      };
      group.add(buildTerrainConformingPlaza(fakeBp, site.x, site.z, 1.0, sampleY, roadMat));
      for (const road of blueprint.roads) {
        const mesh = buildTerrainConformingRoadMesh(road, site.x, site.z, 1.0, sampleY, roadMat);
        if (mesh) group.add(mesh);
      }
    }

    const mountedMeshCount = mountTerraConaResolvedInstances(ctx, 
      group,
      resolvedItems,
      site.x,
      site.z,
      1.0,
      assetLod,
      sampleY,
      site.id,
    );
    if (mountedMeshCount === 0 && resolvedItems.length > 0) {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh && (obj.name.includes('-plaza:') || obj.name.includes('-road:'))) {
          obj.geometry.dispose();
        } else if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      return null;
    }
    if (input.mapStyle !== 'political') {
      mountTerraConaTrees(ctx, group, blueprint.trees, site.id, site.x, site.z, 1.0, sampleY);
    }
    ctx.siteGroups.set(site.id, group);
    ctx.group.add(group);
    ctx.group.updateMatrixWorld(true);
    return resolvedItems.length;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts:402

```ts
export async function ensureTerraConaCustomBuildings(
  ctx: TerraConaMountContext,
    customList: readonly NonNullable<AtlasThreeTerraConaSyncInput['buildingEdits']>['customBuildings'][number][],
    lod: TerraConaLodBand,
    input: AtlasThreeTerraConaSyncInput,
    editsFp: string,
  ): Promise<number | null> {
    const settlementKey = input.mapScale === 'settlement' ? (input.settlementCapital ?? '') : '';
    const key = `custom:${lod}:${input.mapScale}:${settlementKey}:${input.terrainRevisionKey ?? ''}:${editsFp}`;
    if (ctx.customGroup && ctx.customGroup.userData.terraKey === key) {
      return customList.filter((b) => TERRA_CONA_ASSET_BY_ID.has(b.assetId)).length;
    }

    const disposeCustomGroup = (): void => {
      if (!ctx.customGroup) return;
      ctx.customGroup.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      ctx.group.remove(ctx.customGroup);
      ctx.customGroup = null;
    };

    const validList = customList.filter((b) => TERRA_CONA_ASSET_BY_ID.has(b.assetId));
    if (validList.length === 0) {
      disposeCustomGroup();
      return 0;
    }

    // Preload BEFORE disposing existing customGroup so buildings never flicker or vanish on pendingSync/failure!
    // Custom buildings (`isCustom: true`) always render their exact chosen asset (never substituted).
    const assetLod = lod === 'game' ? 'game' : 'lod1';
    const assetIds = [...new Set(validList.map((b) => b.assetId))];
    await Promise.all(assetIds.map((id) => ctx.loadAsset(id, assetLod)));
    if (ctx.disposed || ctx.pendingSync !== null) return validList.length;

    const anyLoaded = assetIds.some((id) => ctx.cache.has(`${id}:${assetLod}`));
    if (!anyLoaded && validList.length > 0) {
      return null;
    }

    disposeCustomGroup();

    const tr = ctx.activeSettlementTransform;
    const isSettlement = input.mapScale === 'settlement' && tr !== null;
    const cityScale = isSettlement ? tr.cityScale : 1.0;
    const anchorX = isSettlement ? tr.canvasAnchorX : 0;
    const anchorZ = isSettlement ? tr.canvasAnchorZ : 0;
    const sampleY = input.sampleGroundY ?? (() => 1);
    const items: ResolvedRenderItem[] = validList.map((b) => {
      const localX = isSettlement ? (b.x - tr.worldAnchorX) * tr.cityScale : b.x;
      const localZ = isSettlement ? (b.z - tr.worldAnchorZ) * tr.cityScale : b.z;
      return {
        id: b.id,
        assetId: b.assetId,
        landmark: b.landmark,
        kind: 'custom_building' as const,
        ...(b.customName ? { customName: b.customName } : {}),
        ...(b.gmNote ? { gmNote: b.gmNote } : {}),
        ...(b.interiorUpperFloors !== undefined ? { interiorUpperFloors: b.interiorUpperFloors } : {}),
        ...(b.interiorHasCellar !== undefined ? { interiorHasCellar: b.interiorHasCellar } : {}),
        ...(b.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: b.interiorHasSecretDungeon } : {}),
        ...(b.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: b.interiorDungeonTheme } : {}),
        ...(b.interiorSeedOffset !== undefined ? { interiorSeedOffset: b.interiorSeedOffset } : {}),
        ...(b.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: b.interiorSecretForPlayers } : {}),
        worldX: b.x,
        worldZ: b.z,
        localX,
        localZ,
        rotationRad: b.rotationRad,
        scale: b.scale,
        ...(b.scaleX !== undefined ? { scaleX: b.scaleX } : {}),
        ...(b.scaleZ !== undefined ? { scaleZ: b.scaleZ } : {}),
        footprintRadius: b.landmark ? 2.2 : 1.5,
        isCustom: true,
        hasOverride: false,
        capital: b.capital,
        realm: b.realm,
      };
    });
    const group = new THREE.Group();
    group.name = 'atlas3:terra-cona-custom-buildings';
    group.userData.terraKey = key;
    group.position.set(anchorX, 0, anchorZ);
    const mountedMeshCount = mountTerraConaResolvedInstances(ctx, 
      group,
      items,
      anchorX,
      anchorZ,
      cityScale,
      assetLod,
      sampleY,
      'custom',
      true,
    );
    if (mountedMeshCount === 0 && items.length > 0) {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      return null;
    }
    ctx.customGroup = group;
    ctx.group.add(group);
    ctx.group.updateMatrixWorld(true);
    return items.length;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts:515

```ts
export function syncTerraConaRegionalForests(
  ctx: TerraConaMountContext,
    input: AtlasThreeTerraConaSyncInput,
    mapStyle: TerraConaMapStyle,
    terrainRev: string,
  ): number {
    if (input.mapScale !== 'world' || mapStyle === 'political' || input.span >= 420 * TERRA_CONA_WORLD_SCALE) {
      ctx.disposeForests();
      return 0;
    }
    const maxTrees =
      input.presetId === 'high' ? 1850 : input.presetId === 'balanced' ? 1050 : 280;
    const reach = Math.min(280, Math.max(105, input.span * 0.96));
    const cellSize = 15;
    const cxCell = Math.round(input.cameraX / cellSize);
    const czCell = Math.round(input.cameraZ / cellSize);
    const forestKey = `${input.presetId}:${terrainRev}:${Math.round(reach / 45)}:${cxCell}:${czCell}`;
    if (forestKey === ctx.lastForestKey) {
      let existing = 0;
      ctx.forestGroup?.traverse((o) => {
        if (o instanceof THREE.InstancedMesh && o.name.includes('-crowns:')) existing += o.count;
      });
      return existing;
    }

    ctx.disposeForests();
    if (!ctx.cachedCityExclusions) {
      ctx.cachedCityExclusions = TERRA_CONA_REALMS.map((r) => {
        const dry = findNearestTerraConaDryLand(r.capitalX, r.capitalY);
        const ax = dry ? dry.x : r.capitalX;
        const az = dry ? dry.z : r.capitalY;
        return {
          x: ax,
          z: az,
          rSq: Math.pow(terraConaCityWorldRadius(r) + 4.5, 2),
        };
      });
    }
    const cityExclusions = ctx.cachedCityExclusions;
    const siteExclusions = CACHED_SITE_EXCLUSIONS;

    const sampleY = input.sampleGroundY ?? sampleTerraConaReliefElevation;
    const ecology = buildTerraConaEcologyScatter({
      cameraX: input.cameraX,
      cameraZ: input.cameraZ,
      reachWu: reach,
      maxTrees,
      maxShrubs: input.presetId === 'high' ? 680 : input.presetId === 'balanced' ? 380 : 0,
      maxBoulders: 0,
      sampleElevation: sampleY,
    });
    const trees: TerraConaTreeInstance[] = ecology.trees.map((t) => ({
      id: t.id,
      x: t.x,
      z: t.z,
      kind: t.kind,
      scale: t.scale,
    }));

    const group = new THREE.Group();
    group.name = 'atlas3:terra-cona-regional-forests';
    let maxForestCellDist = 0;
    let hasForestCellTrees = false;
    for (let i = 0; i < ecology.trees.length; i += 1) {
      const t = ecology.trees[i]!;
      if (t.zone === 'roadside') continue;
      hasForestCellTrees = true;
      const d = Math.hypot(t.x - input.cameraX, t.z - input.cameraZ);
      if (d > maxForestCellDist) maxForestCellDist = d;
    }
    const capped = trees.length >= maxTrees;
    const populatedRadius = !hasForestCellTrees
      ? 0
      : capped
        ? Math.max(48, maxForestCellDist)
        : reach;
    const innerR = populatedRadius > 0 ? Math.min(reach * 0.72, populatedRadius * 0.80) : 0;
    const outerR =
      populatedRadius > 0
        ? Math.max(innerR + 18, Math.min(reach * 0.98, populatedRadius * 1.05))
        : 0;
    group.userData.bubble = {
      active: hasForestCellTrees && populatedRadius > 0,
      centerX: input.cameraX,
      centerZ: input.cameraZ,
      innerR,
      outerR,
    };
    if (trees.length > 0) {
      mountTerraConaTrees(ctx, group, trees, 'regional', 0, 0, 1.0, sampleY);
    }
    const shrubsMesh = buildTerraConaShrubsMesh(ecology.shrubs, sampleY);
    if (shrubsMesh) {
      group.add(shrubsMesh);
    }
    const roadsGroup = buildTerraConaWorldRoadsGroup({
      cameraX: input.cameraX,
      cameraZ: input.cameraZ,
      reachWu: reach,
      presetId: input.presetId,
      sampleY,
      pbrMapCache: ctx.pbrMapCache,
    });
    if (roadsGroup) {
      group.add(roadsGroup);
    }
    const rockShadowRes = ctx.ensureTreeResources('broadleaf');
    const maxRocks = input.presetId === 'high' ? 340 : input.presetId === 'balanced' ? 190 : 80;
    const roadNetwork = getTerraConaWorldRoadNetwork();
    const rocks = buildRegionalRocksGroup({
      cameraX: input.cameraX,
      cameraZ: input.cameraZ,
      span: input.span,
      maxRocks,
      sampleY,
      cityExclusions,
      siteExclusions,
      isBlocked: (rx, rz) => {
        const hit = queryNearestWorldRoad(roadNetwork, rx, rz);
        if (hit.distance < hit.halfWidth + 2.4) return true;
        for (let i = 0; i < roadNetwork.farmlands.length; i += 1) {
          const f = roadNetwork.farmlands[i]!;
          const exR = Math.max(f.rx, f.rz) + 1.5;
          const dx = rx - f.x;
          const dz = rz - f.z;
          if (dx * dx + dz * dz < exR * exR) return true;
        }
        return false;
      },
      shadowGeo: rockShadowRes.shadowGeo,
      shadowMat: rockShadowRes.shadowMat,
      pbrMapCache: ctx.pbrMapCache,
    });
    if (rocks) {
      group.add(rocks.group);
    }
    if (group.children.length === 0) {
      ctx.lastForestKey = forestKey;
      return 0;
    }
    ctx.group.add(group);
    ctx.forestGroup = group;
    ctx.lastForestKey = forestKey;
    return trees.length;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:26

```ts
export type TerraConaSettlementTransform = {
  readonly capital: string;
  readonly worldAnchorX: number;
  readonly worldAnchorZ: number;
  readonly canvasAnchorX: number;
  readonly canvasAnchorZ: number;
  readonly cityScale: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:35

```ts
export type TerraConaPickingContext = {
  readonly group: THREE.Group;
  readonly cityGroups: Map<string, THREE.Group>;
  readonly pickableMeshes: THREE.InstancedMesh[];
  readonly tmpMat: THREE.Matrix4;
  readonly tmpPos: THREE.Vector3;
  readonly tmpScale: THREE.Vector3;
  readonly tmpQuat: THREE.Quaternion;
  readonly disposed: boolean;
  hoverRing: THREE.Mesh | null;
  selectedRing: THREE.Mesh | null;
  hoverRingGeo: THREE.BufferGeometry | null;
  selectedRingGeo: THREE.BufferGeometry | null;
  hoverRingMat: THREE.MeshBasicMaterial | null;
  selectedRingMat: THREE.MeshBasicMaterial | null;
  hoveredCapital: string | null;
  hoveredBuildingId: string | null;
  selectedCapital: string | null;
  selectedBuildingId: string | null;
  activeSettlementTransform: TerraConaSettlementTransform | null;
  highlightDisposedCount: number;
  lastSampleGroundY: ((wx: number, wz: number) => number) | null;
  lastMetadataFp: string;
  readonly customGroup: THREE.Group | null;
  readonly cityBlueprintGroup?: THREE.Group | null;
  readonly siteGroups: Map<string, THREE.Group>;
  readonly enabled: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:64

```ts
export function ensureTerraConaHighlightRings(ctx: TerraConaPickingContext): void {
    if (ctx.disposed) return;
    if (!ctx.hoverRing) {
      ctx.hoverRingGeo = new THREE.BufferGeometry();
      ctx.hoverRingMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b, // Gold / Amber = hover feedback (SagaTree THEME_GUIDE)
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      ctx.hoverRing = new THREE.Mesh(ctx.hoverRingGeo, ctx.hoverRingMat);
      ctx.hoverRing.name = 'atlas3:terra-cona-hover-ring';
      ctx.hoverRing.visible = false;
      ctx.hoverRing.renderOrder = 25;
      ctx.group.add(ctx.hoverRing);
    }
    if (!ctx.selectedRing) {
      ctx.selectedRingGeo = new THREE.BufferGeometry();
      ctx.selectedRingMat = new THREE.MeshBasicMaterial({
        color: 0x06b6d4, // Cyan / Teal = selected / active (SagaTree THEME_GUIDE)
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      ctx.selectedRing = new THREE.Mesh(ctx.selectedRingGeo, ctx.selectedRingMat);
      ctx.selectedRing.name = 'atlas3:terra-cona-selected-ring';
      ctx.selectedRing.visible = false;
      ctx.selectedRing.renderOrder = 26;
      ctx.group.add(ctx.selectedRing);
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:106

```ts
export function disposeTerraConaHighlightRings(ctx: TerraConaPickingContext): void {
    ctx.hoveredCapital = null;
    ctx.hoveredBuildingId = null;
    ctx.selectedCapital = null;
    ctx.selectedBuildingId = null;
    if (ctx.hoverRing) {
      ctx.group.remove(ctx.hoverRing);
      ctx.hoverRing = null;
    }
    if (ctx.selectedRing) {
      ctx.group.remove(ctx.selectedRing);
      ctx.selectedRing = null;
    }
    if (ctx.hoverRingGeo) {
      ctx.hoverRingGeo.dispose();
      ctx.hoverRingGeo = null;
      ctx.highlightDisposedCount += 1;
    }
    if (ctx.selectedRingGeo) {
      ctx.selectedRingGeo.dispose();
      ctx.selectedRingGeo = null;
      ctx.highlightDisposedCount += 1;
    }
    if (ctx.hoverRingMat) {
      ctx.hoverRingMat.dispose();
      ctx.hoverRingMat = null;
    }
    if (ctx.selectedRingMat) {
      ctx.selectedRingMat.dispose();
      ctx.selectedRingMat = null;
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:139

```ts
export function findTerraConaInstanceWorldTransform(ctx: TerraConaPickingContext,
    buildingId: string,
  ): { readonly x: number; readonly y: number; readonly z: number; readonly radius: number } | null {
    for (const mesh of ctx.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      const idx = instances.findIndex((item) => item.id === buildingId);
      if (idx < 0) continue;
      const item = instances[idx]!;
      mesh.getMatrixAt(idx, ctx.tmpMat);
      ctx.tmpMat.premultiply(mesh.matrixWorld);
      ctx.tmpMat.decompose(ctx.tmpPos, ctx.tmpQuat, ctx.tmpScale);
      const assetRadius =
        typeof mesh.userData.terraConaAssetRadius === 'number'
          ? mesh.userData.terraConaAssetRadius
          : item.landmark
            ? 3.2
            : 2.1;
      const worldScale = Math.max(Math.abs(ctx.tmpScale.x), Math.abs(ctx.tmpScale.z));
      return {
        x: ctx.tmpPos.x,
        y: ctx.tmpPos.y,
        z: ctx.tmpPos.z,
        radius: Math.max(1.6, assetRadius * worldScale),
      };
    }
    return null;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:168

```ts
export function getTerraConaCanvasRingPosForId(ctx: TerraConaPickingContext,
    buildingId: string,
  ): { readonly x: number; readonly y: number; readonly z: number } | null {
    const tr = findTerraConaInstanceWorldTransform(ctx, buildingId);
    return tr ? { x: tr.x, y: tr.y, z: tr.z } : null;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:175

```ts
export function setTerraConaHoveredBuilding(ctx: TerraConaPickingContext,hit: TerraConaBuildingPickHit | null): void {
    if (ctx.disposed) return;
    if (!hit) {
      ctx.hoveredCapital = null;
      ctx.hoveredBuildingId = null;
      if (ctx.hoverRing) ctx.hoverRing.visible = false;
      return;
    }
    ensureTerraConaHighlightRings(ctx);
    if (!ctx.hoverRing) return;
    ctx.hoveredCapital = hit.capital;
    ctx.hoveredBuildingId = hit.buildingId;
    const pos = getTerraConaCanvasRingPosForId(ctx, hit.buildingId);
    const cityScale = ctx.activeSettlementTransform?.cityScale ?? 1.0;
    const fallbackY = pos ? pos.y : hit.worldY;
    const rx = pos ? pos.x : hit.worldX;
    const rz = pos ? pos.z : hit.worldZ;
    const baseRadius = Math.max(1.8, hit.radiusWu);
    const sampleY = pos && ctx.lastSampleGroundY ? ctx.lastSampleGroundY : () => fallbackY;
    const nextGeo = buildTerrainConformingRingGeometry(
      rx,
      rz,
      baseRadius * 0.88,
      baseRadius * 1.06,
      sampleY,
      0.24 * cityScale,
      fallbackY,
    );
    if (ctx.hoverRingGeo) {
      ctx.hoverRingGeo.dispose();
      ctx.highlightDisposedCount += 1;
    }
    ctx.hoverRingGeo = nextGeo;
    ctx.hoverRing.geometry = nextGeo;
    ctx.hoverRing.position.set(0, 0, 0);
    ctx.hoverRing.scale.set(1, 1, 1);
    ctx.hoverRing.visible = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:215

```ts
export function terraConaCanvasPointToWorld(ctx: TerraConaPickingContext,canvasX: number, canvasZ: number): { readonly x: number; readonly z: number } {
    const tr = ctx.activeSettlementTransform;
    if (!tr) return { x: canvasX, z: canvasZ };
    return {
      x: tr.worldAnchorX + (canvasX - tr.canvasAnchorX) / tr.cityScale,
      z: tr.worldAnchorZ + (canvasZ - tr.canvasAnchorZ) / tr.cityScale,
    };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:224

```ts
export function setTerraConaSelectedBuilding(ctx: TerraConaPickingContext,hit: TerraConaBuildingPickHit | null): void {
    if (ctx.disposed) return;
    if (!hit) {
      ctx.selectedCapital = null;
      ctx.selectedBuildingId = null;
      if (ctx.selectedRing) ctx.selectedRing.visible = false;
      return;
    }
    ensureTerraConaHighlightRings(ctx);
    if (!ctx.selectedRing) return;
    ctx.selectedCapital = hit.capital;
    ctx.selectedBuildingId = hit.buildingId;
    const hitMesh = getTerraConaCanvasRingPosForId(ctx, hit.buildingId);
    const cityScale = ctx.activeSettlementTransform?.cityScale ?? 1.0;
    const fallbackY = hitMesh ? hitMesh.y : hit.worldY;
    const rx = hitMesh ? hitMesh.x : hit.worldX;
    const rz = hitMesh ? hitMesh.z : hit.worldZ;
    const baseRadius = Math.max(2.0, hit.radiusWu * 1.06);
    const sampleY = hitMesh && ctx.lastSampleGroundY ? ctx.lastSampleGroundY : () => fallbackY;
    const nextGeo = buildTerrainConformingRingGeometry(
      rx,
      rz,
      baseRadius * 0.85,
      baseRadius * 1.08,
      sampleY,
      0.26 * cityScale,
      fallbackY,
    );
    if (ctx.selectedRingGeo) {
      ctx.selectedRingGeo.dispose();
      ctx.highlightDisposedCount += 1;
    }
    ctx.selectedRingGeo = nextGeo;
    ctx.selectedRing.geometry = nextGeo;
    ctx.selectedRing.position.set(0, 0, 0);
    ctx.selectedRing.scale.set(1, 1, 1);
    ctx.selectedRing.visible = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:263

```ts
export function toTerraConaPickHit(ctx: TerraConaPickingContext,
    inst: THREE.InstancedMesh,
    instanceId: number,
  ): TerraConaBuildingPickHit | null {
    const instances = inst.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
    if (!instances || instanceId < 0 || instanceId >= instances.length) return null;
    const item = instances[instanceId];
    if (!item) return null;
    inst.getMatrixAt(instanceId, ctx.tmpMat);
    ctx.tmpMat.premultiply(inst.matrixWorld);
    ctx.tmpMat.decompose(ctx.tmpPos, ctx.tmpQuat, ctx.tmpScale);
    const assetRadius =
      typeof inst.userData.terraConaAssetRadius === 'number'
        ? inst.userData.terraConaAssetRadius
        : item.landmark
          ? 3.2
          : 2.1;
    const worldScale = Math.max(Math.abs(ctx.tmpScale.x), Math.abs(ctx.tmpScale.z));
    const radiusWu = Math.max(1.6, assetRadius * worldScale);
    const worldPos = ctx.tmpPos.clone();
    const meta = getTerraConaAssetPhysicalMeta(item.assetId);
    return {
      capital: item.capital,
      realm: item.realm,
      buildingId: item.id,
      assetId: item.assetId,
      landmark: item.landmark,
      kind: item.kind,
      ...(item.siteName ? { siteName: item.siteName } : {}),
      ...(item.customName ? { customName: item.customName } : {}),
      ...(item.gmNote ? { gmNote: item.gmNote } : {}),
      ...(item.interiorUpperFloors !== undefined ? { interiorUpperFloors: item.interiorUpperFloors } : {}),
      ...(item.interiorHasCellar !== undefined ? { interiorHasCellar: item.interiorHasCellar } : {}),
      ...(item.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: item.interiorHasSecretDungeon } : {}),
      ...(item.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: item.interiorDungeonTheme } : {}),
      ...(item.interiorSeedOffset !== undefined ? { interiorSeedOffset: item.interiorSeedOffset } : {}),
      ...(item.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: item.interiorSecretForPlayers } : {}),
      rotationRad: item.rotationRad,
      scale: item.scale,
      ...(item.scaleX !== undefined ? { scaleX: item.scaleX } : {}),
      ...(item.scaleZ !== undefined ? { scaleZ: item.scaleZ } : {}),
      isCustom: item.isCustom,
      hasOverride: item.hasOverride,
      worldX: item.worldX,
      worldY: worldPos.y,
      worldZ: item.worldZ,
      radiusWu,
      widthM: item.widthM ?? meta.widthM,
      depthM: item.depthM ?? meta.depthM,
      heightM: item.heightM ?? meta.heightM,
      archetype: item.archetype ?? meta.archetype,
      roofStyle: item.roofStyle ?? meta.roofStyle,
      defaultBasement: item.defaultBasement ?? meta.defaultBasement,
    };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:320

```ts
export function pickTerraConaBuildingWithDistance(
    ctx: TerraConaPickingContext,
    raycaster: THREE.Raycaster,
  ): { readonly hit: TerraConaBuildingPickHit; readonly distance: number } | null {
    if (ctx.disposed || !ctx.enabled || ctx.pickableMeshes.length === 0) return null;
    ctx.group.updateMatrixWorld(true);
    const hits = raycaster.intersectObjects(ctx.pickableMeshes, false);
    for (const hit of hits) {
      if (!(hit.object instanceof THREE.InstancedMesh)) continue;
      if (typeof hit.instanceId !== 'number') continue;
      const mapped = toTerraConaPickHit(ctx, hit.object, hit.instanceId);
      if (mapped) return { hit: mapped, distance: hit.distance };
    }
    return null;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:337

```ts
export function pickTerraConaBuilding(ctx: TerraConaPickingContext,raycaster: THREE.Raycaster): TerraConaBuildingPickHit | null {
    return pickTerraConaBuildingWithDistance(ctx, raycaster)?.hit ?? null;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:342

```ts
export function listTerraConaRenderedBuildings(ctx: TerraConaPickingContext,capital?: string): TerraConaBuildingPickHit[] {
    if (ctx.disposed || !ctx.enabled) return [];
    ctx.group.updateMatrixWorld(true);
    const seen = new Set<string>();
    const out: TerraConaBuildingPickHit[] = [];
    for (const mesh of ctx.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      for (let i = 0; i < instances.length; i += 1) {
        const item = instances[i]!;
        if (capital && item.capital !== capital) continue;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        const hit = toTerraConaPickHit(ctx, mesh, i);
        if (hit) out.push(hit);
      }
    }
    return out;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:362

```ts
export function getTerraConaBuildingHitById(ctx: TerraConaPickingContext,buildingId: string): TerraConaBuildingPickHit | null {
    if (ctx.disposed || !ctx.enabled) return null;
    ctx.group.updateMatrixWorld(true);
    for (const mesh of ctx.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      const idx = instances.findIndex((item) => item.id === buildingId);
      if (idx >= 0) return toTerraConaPickHit(ctx, mesh, idx);
    }
    return null;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:375

```ts
export function getTerraConaBuildingCanvasTransform(ctx: TerraConaPickingContext,
    buildingId: string,
  ): { readonly canvasX: number; readonly canvasY: number; readonly canvasZ: number; readonly radius: number } | null {
    if (ctx.disposed || !ctx.enabled) return null;
    ctx.group.updateMatrixWorld(true);
    const tr = findTerraConaInstanceWorldTransform(ctx, buildingId);
    return tr
      ? { canvasX: tr.x, canvasY: tr.y, canvasZ: tr.z, radius: tr.radius }
      : null;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:387

```ts
export function syncTerraConaPickMetadata(ctx: TerraConaPickingContext,edits: TerraConaBuildingEditsState | null | undefined): void {
    const overrides = edits?.overrides ?? {};
    const customById = new Map<string, TerraConaBuildingEditsState['customBuildings'][number]>();
    if (edits) {
      for (const b of edits.customBuildings) {
        customById.set(b.id, b);
      }
    }
    for (const mesh of ctx.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      const baseDefaults = mesh.userData.terraConaBaseDefaults as
        | ReadonlyArray<{ readonly customName?: string; readonly gmNote?: string; readonly secretForPlayers?: boolean }>
        | undefined;
      mesh.userData.terraConaInstances = instances.map((item, idx) => {
        if (item.isCustom) {
          const cb = customById.get(item.id);
          if (!cb) return item;
          return {
            ...item,
            customName: cb.customName,
            gmNote: cb.gmNote,
            interiorUpperFloors: cb.interiorUpperFloors,
            interiorHasCellar: cb.interiorHasCellar,
            interiorHasSecretDungeon: cb.interiorHasSecretDungeon,
            interiorDungeonTheme: cb.interiorDungeonTheme,
            interiorSeedOffset: cb.interiorSeedOffset,
            interiorSecretForPlayers: cb.interiorSecretForPlayers,
          };
        }
        const ov = Object.hasOwn(overrides, item.id) ? overrides[item.id] : undefined;
        const base = baseDefaults?.[idx];
        return {
          ...item,
          customName: ov?.customName ?? base?.customName,
          gmNote: ov?.gmNote ?? base?.gmNote,
          interiorUpperFloors: ov?.interiorUpperFloors,
          interiorHasCellar: ov?.interiorHasCellar,
          interiorHasSecretDungeon: ov?.interiorHasSecretDungeon,
          interiorDungeonTheme: ov?.interiorDungeonTheme,
          interiorSeedOffset: ov?.interiorSeedOffset,
          interiorSecretForPlayers: ov?.interiorSecretForPlayers ?? base?.secretForPlayers,
          hasOverride: Boolean(ov),
        };
      });
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:435

```ts
export function rebuildTerraConaPickableMeshes(ctx: TerraConaPickingContext): void {
    ctx.pickableMeshes.length = 0;
    const collect = (group: THREE.Group): void => {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh && Array.isArray(obj.userData.terraConaInstances)) {
          ctx.pickableMeshes.push(obj);
        }
      });
    };
    for (const city of ctx.cityGroups.values()) collect(city);
    for (const site of ctx.siteGroups.values()) collect(site);
    if (ctx.customGroup) collect(ctx.customGroup);
    if (ctx.cityBlueprintGroup) collect(ctx.cityBlueprintGroup);
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:450

```ts
export function resolveTerraConaOverrideItems(ctx: TerraConaPickingContext,
    baseItems: readonly TerraConaBuildingInstance[],
    meta: {
      readonly capital: string;
      readonly realm: string;
      readonly kind: TerraConaBuildingKind;
      readonly siteName?: string;
    },
    canvasAnchorX: number,
    canvasAnchorZ: number,
    worldAnchorX: number,
    worldAnchorZ: number,
    cityScale: number,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
  ): ResolvedRenderItem[] {
    const out: ResolvedRenderItem[] = [];
    for (const item of baseItems) {
      const ov = Object.hasOwn(overrides, item.id) ? overrides[item.id] : undefined;
      if (ov?.deleted === true) continue;
      const assetId = ov?.assetId && TERRA_CONA_ASSET_BY_ID.has(ov.assetId) ? ov.assetId : item.assetId;
      // Canonical world-space coordinates persisted in overrides
      const worldX = ov?.x !== undefined ? ov.x : worldAnchorX + item.x;
      const worldZ = ov?.z !== undefined ? ov.z : worldAnchorZ + item.z;
      const localX = (worldX - worldAnchorX) * cityScale;
      const localZ = (worldZ - worldAnchorZ) * cityScale;
      out.push({
        id: item.id,
        assetId,
        landmark: item.landmark,
        kind: meta.kind,
        ...(meta.siteName ? { siteName: meta.siteName } : {}),
        ...(ov?.customName ? { customName: ov.customName } : {}),
        ...(ov?.gmNote ? { gmNote: ov.gmNote } : {}),
        ...(ov?.interiorUpperFloors !== undefined ? { interiorUpperFloors: ov.interiorUpperFloors } : {}),
        ...(ov?.interiorHasCellar !== undefined ? { interiorHasCellar: ov.interiorHasCellar } : {}),
        ...(ov?.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: ov.interiorHasSecretDungeon } : {}),
        ...(ov?.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: ov.interiorDungeonTheme } : {}),
        ...(ov?.interiorSeedOffset !== undefined ? { interiorSeedOffset: ov.interiorSeedOffset } : {}),
        ...(ov?.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: ov.interiorSecretForPlayers } : {}),
        worldX,
        worldZ,
        localX,
        localZ,
        rotationRad: ov?.rotationRad !== undefined ? ov.rotationRad : item.rotationRad,
        scale: ov?.scale !== undefined ? ov.scale : item.scale,
        ...(ov?.scaleX !== undefined ? { scaleX: ov.scaleX } : {}),
        ...(ov?.scaleZ !== undefined ? { scaleZ: ov.scaleZ } : {}),
        footprintRadius: item.footprintRadius,
        isCustom: false,
        hasOverride: Boolean(ov),
        capital: meta.capital,
        realm: meta.realm,
      });
    }
    return out;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:507

```ts
export function refreshTerraConaSelectedRing(ctx: TerraConaPickingContext): void {
    if (!ctx.selectedBuildingId) return;
    const updated = getTerraConaBuildingHitById(ctx, ctx.selectedBuildingId);
    if (!updated) {
      ctx.selectedCapital = null;
      ctx.selectedBuildingId = null;
      if (ctx.selectedRing) ctx.selectedRing.visible = false;
      return;
    }
    setTerraConaSelectedBuilding(ctx, updated);
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts:519

```ts
export function refreshTerraConaHoveredRing(ctx: TerraConaPickingContext): void {
    if (!ctx.hoveredBuildingId) return;
    const updated = getTerraConaBuildingHitById(ctx, ctx.hoveredBuildingId);
    if (!updated) {
      ctx.hoveredCapital = null;
      ctx.hoveredBuildingId = null;
      if (ctx.hoverRing) ctx.hoverRing.visible = false;
      return;
    }
    setTerraConaHoveredBuilding(ctx, updated);
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:40

```ts
export type TerraConaCityHubInfo = {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly active: boolean;
  readonly tintHex: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:48

```ts
export type TerraConaBuildingPickHit = {
  readonly capital: string;
  readonly realm: string;
  readonly buildingId: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly kind: TerraConaBuildingKind;
  readonly siteName?: string;
  readonly customName?: string;
  readonly gmNote?: string;
  readonly rotationRad: number;
  readonly scale: number;
  readonly scaleX?: number;
  readonly scaleZ?: number;
  readonly isCustom: boolean;
  readonly hasOverride: boolean;
  readonly worldX: number;
  readonly worldY: number;
  readonly worldZ: number;
  readonly radiusWu: number;
  readonly widthM?: number;
  readonly depthM?: number;
  readonly heightM?: number;
  readonly archetype?: TerraConaBuildingArchetype;
  readonly roofStyle?: TerraConaRoofStyle;
  readonly defaultBasement?: boolean;
} & TerraConaInteriorOptionsFields;
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:105

```ts
export type AtlasThreeTerraConaStats = {
  readonly enabled: boolean;
  readonly lod: TerraConaLodBand;
  readonly visibleCities: number;
  readonly visibleSites: number;
  readonly customBuildingCount: number;
  readonly instanceCount: number;
  readonly roadCount: number;
  readonly treeCount: number;
  readonly loadedAssets: number;
  readonly mapReady: boolean;
  readonly highlightDisposedCount: number;
  readonly cityBlueprint?: {
    readonly activeSlug: string | null;
    readonly activePlaceName: string | null;
    readonly activeTier: 'capital' | 'medium' | 'small' | null;
    readonly loadedLots: number;
    readonly loadedLandmarks: number;
    readonly worldSettlementNodes: number;
    readonly disposedCount: number;
    readonly isPlayerView: boolean;
  };
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:129

```ts
export type AtlasThreeTerraConaDirtyBounds = {
  readonly prevRevisionKey: string;
  readonly revisionKey: string;
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:138

```ts
export type AtlasThreeTerraConaSyncInput = {
  readonly enabled: boolean;
  readonly mapScale: 'world' | 'settlement' | 'interior';
  readonly span: number;
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly settlementCapital: string | null;
  readonly buildingEdits?: TerraConaBuildingEditsState | null;
  readonly terrainRevisionKey?: string;
  readonly terrainDirtyBounds?: AtlasThreeTerraConaDirtyBounds | null;
  readonly mapReady?: boolean;
  readonly mapStyle?: TerraConaMapStyle;
  readonly sampleGroundY?: (x: number, z: number) => number;
  readonly isPlayerView?: boolean;
  readonly activeBlueprintSlug?: string | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:354

```ts
export function findNearestTerraConaCityHub(
  cameraX: number,
  cameraZ: number,
  hubScratch: { x: number; z: number; radius: number; active: boolean; tintHex: number },
  enabled: boolean,
  cityAnchors: ReadonlyMap<string, { x: number; z: number; radius: number }>,
): TerraConaCityHubInfo {
  if (!enabled) {
    hubScratch.x = 0;
    hubScratch.z = 0;
    hubScratch.radius = 0;
    hubScratch.active = false;
    hubScratch.tintHex = 0x9c9484;
    return hubScratch;
  }
  let bestDistSq = Infinity;
  let bestX = 0;
  let bestZ = 0;
  let bestR = 0;
  let bestTint = 0x9c9484;
  let found = false;

  for (const [capital, anchor] of cityAnchors) {
    const activateCapR = Math.max(95, anchor.radius * 3.4);
    const dx = anchor.x - cameraX;
    const dz = anchor.z - cameraZ;
    const dSq = dx * dx + dz * dz;
    if (dSq <= activateCapR * activateCapR && dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = anchor.x;
      bestZ = anchor.z;
      bestR = anchor.radius;
      const realm = REALM_BY_CAPITAL.get(capital);
      bestTint = resolveCityGroundTintHex(realm?.stylePack ?? 'euro-civic', capital);
      found = true;
    }
  }

  // Also cover all 184 visited/nearby secondary settlements (precomputed, zero per-frame Map lookups).
  const settlements = getSettlementHubs();
  for (let i = 0; i < settlements.length; i += 1) {
    const s = settlements[i]!;
    const dx = s.x - cameraX;
    const dz = s.z - cameraZ;
    const dSq = dx * dx + dz * dz;
    if (dSq <= s.activateRSq && dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = s.x;
      bestZ = s.z;
      bestR = s.radius;
      bestTint = s.tintHex;
      found = true;
    }
  }

  if (!found) {
    hubScratch.x = 0;
    hubScratch.z = 0;
    hubScratch.radius = 0;
    hubScratch.active = false;
    hubScratch.tintHex = 0x9c9484;
    return hubScratch;
  }
  hubScratch.x = bestX;
  hubScratch.z = bestZ;
  hubScratch.radius = bestR;
  hubScratch.active = true;
  hubScratch.tintHex = bestTint;
  return hubScratch;
}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:425

```ts
export function dequantizeGeometryToFloat32(geometry: THREE.BufferGeometry): void {
  for (const key of Object.keys(geometry.attributes)) {
    const attr = geometry.getAttribute(key);
    if (!attr || !('array' in attr) || (attr.array instanceof Float32Array && !attr.normalized)) continue;
    const { count, itemSize } = attr;
    const out = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i += 1) {
      if (itemSize >= 1) out[i * itemSize] = attr.getX(i);
      if (itemSize >= 2) out[i * itemSize + 1] = attr.getY(i);
      if (itemSize >= 3) out[i * itemSize + 2] = attr.getZ(i);
      if (itemSize >= 4) out[i * itemSize + 3] = attr.getW(i);
    }
    geometry.setAttribute(key, new THREE.BufferAttribute(out, itemSize, false));
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:441

```ts
export function disposeRawGltfScene(scene: THREE.Object3D): void {
  const rawGeosToDispose: THREE.BufferGeometry[] = [];
  const rawMatsToDispose: THREE.Material[] = [];
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    rawGeosToDispose.push(obj.geometry);
    const m = obj.material;
    if (Array.isArray(m)) rawMatsToDispose.push(...m);
    else if (m) rawMatsToDispose.push(m);
  });
  for (const g of rawGeosToDispose) g.dispose();
  disposeMaterialList(rawMatsToDispose, true);
}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:455

```ts
export function normalizeMergedAssetParts(
  merged: readonly LoadedAssetPart[],
  role: string,
): number {
  const box = new THREE.Box3();
  for (const part of merged) {
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
  }
  const size = new THREE.Vector3();
  box.getSize(size);
  const horizMax = Math.max(size.x, size.z, 0.001);
  const maxDim = Math.max(horizMax, size.y, 0.001);
  const targetExtent = role === 'landmark' ? 4.8 : 3.4;
  const scale = targetExtent / maxDim;
  const center = new THREE.Vector3();
  box.getCenter(center);
  for (const part of merged) {
    part.geometry.translate(-center.x, -box.min.y, -center.z);
    part.geometry.scale(scale, scale, scale);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return Math.hypot(size.x, size.z) * 0.5 * scale;
}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:481

```ts
export function resolveVisibleTerraConaRealms(input: AtlasThreeTerraConaSyncInput): TerraConaRealm[] {
  if (input.mapScale === 'settlement' && input.settlementCapital) {
    const found = TERRA_CONA_REALMS.find((r) => r.capital === input.settlementCapital);
    return found ? [found] : [];
  }
  const reach = Math.max(95, input.span * 1.45);
  return TERRA_CONA_REALMS.filter((realm) => {
    const d = Math.hypot(input.cameraX - realm.capitalX, input.cameraZ - realm.capitalY);
    return d <= reach;
  });
}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts:493

```ts
export function evictUnusedTerraConaAssets(
  cache: Map<string, LoadedAsset>,
  cityGroups: ReadonlyMap<string, THREE.Group>,
  siteGroups: ReadonlyMap<string, THREE.Group>,
  customGroup: THREE.Group | null,
  maxCachedAssets: number,
  extraGroup?: THREE.Group | null,
): void {
    if (cache.size <= maxCachedAssets) return;
    const inUse = new Set<string>();
    const collect = (group: THREE.Group): void => {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh && typeof obj.userData.terraConaCacheKey === 'string') {
          inUse.add(obj.userData.terraConaCacheKey);
        }
      });
    };
    for (const city of cityGroups.values()) collect(city);
    for (const site of siteGroups.values()) collect(site);
    if (customGroup) collect(customGroup);
    if (extraGroup) collect(extraGroup);

    const keys = [...cache.keys()];
    for (const cacheKey of keys) {
      if (cache.size <= maxCachedAssets) break;
      if (inUse.has(cacheKey)) continue;
      const asset = cache.get(cacheKey);
      if (!asset) continue;
      const mats: THREE.Material[] = [];
      for (const part of asset.parts) {
        part.geometry.dispose();
        mats.push(part.material);
      }
      disposeMaterialList(mats, true);
      cache.delete(cacheKey);
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-world-foliage.ts:53

```ts
export const BIOME_GROUND_BOUNCE_TINTS: Readonly<Record<number, string>> = {
  1: '#6e874a',
  2: '#3f5a30',
  3: '#c29f66',
  4: '#7d8287',
  5: '#526245',
  6: '#9e8855',
  7: '#b7c8d6',
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-world-foliage.ts:168

```ts
export function resolveTerraConaGroundBounceTint(focusX: number, focusZ: number): string {
  if (sampleTerraConaReliefElevation(focusX, focusZ) <= 0) {
    return '#26495c'; // Open ocean bounce tint
  }
  const biome = sampleTerraConaCanonicalBiomeCode(focusX, focusZ);
  return BIOME_GROUND_BOUNCE_TINTS[biome] ?? '#6e874a';
}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-world-foliage.ts:176

```ts
export type MountedForestBubbleState = {
  readonly active: boolean;
  readonly centerX: number;
  readonly centerZ: number;
  readonly innerR: number;
  readonly outerR: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-world-foliage.ts:184

```ts
export type TerraConaWorldFoliageSyncInput = {
  readonly enabled: boolean;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly topDown: boolean;
  readonly qualityTier: SolavisQualityTier;
  readonly viewSpan: number;
  readonly focusX: number;
  readonly focusZ: number;
  readonly elapsedSec: number;
  readonly terrainRevKey?: string;
  readonly sampleGroundY?: (x: number, z: number) => number;
  readonly mountedForestBubble?: MountedForestBubbleState | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona-world-foliage.ts:199

```ts
export class AtlasThreeTerraConaWorldFoliage {
  readonly impostors = new SolavisWorldImpostorForest('atlas3:terra-cona-impostor-forest');
  readonly focusRug = new SolavisWorldFocusRug('atlas3:terra-cona-focus-rug');
  private readonly exclusions = getTerraConaEcologyExclusions();
  private readonly network = getTerraConaWorldRoadNetwork();
  private lastImpostorTier: SolavisQualityTier | null = null;
  private lastImpostorRevKey: string | null = null;
  private lastReducedMotion = false;
  private cachedImpostorSamples: readonly SolavisImpostorTreeSample[] | null = null;
  private externalImpostorOverride = false;
  private externalGrassOverride = false;
  private disposed = false;

  getCachedImpostorSamples(): readonly SolavisImpostorTreeSample[] {
    return this.cachedImpostorSamples ?? [];
  }

  setExternalImpostorOverride(active: boolean): void {
    this.externalImpostorOverride = active;
    if (active) this.impostors.setVisible(false);
  }

  setExternalGrassOverride(active: boolean): void {
    this.externalGrassOverride = active;
    if (active) this.focusRug.setVisible(false);
  }

  attachToScene(scene: THREE.Scene): void {
    scene.add(this.impostors.group, this.focusRug.group);
  }

  detachFromScene(scene: THREE.Scene): void {
    scene.remove(this.impostors.group, this.focusRug.group);
  }

  sync(input: TerraConaWorldFoliageSyncInput): void {
    if (this.disposed) return;
    const sampleY = input.sampleGroundY ?? sampleTerraConaReliefElevation;
    const revKey = input.terrainRevKey ?? '';
    const useDefaultCache = revKey === '' && input.sampleGroundY === undefined;
    // Keep continental sample cache warm even in top-down when external octahedral impostors consume it
    if (
      input.enabled &&
      !input.political &&
      !input.indoor &&
      (this.lastImpostorRevKey !== revKey || !this.cachedImpostorSamples)
    ) {
      this.cachedImpostorSamples = buildContinentalImpostorSamples(sampleY, useDefaultCache);
      this.lastImpostorRevKey = revKey;
      this.lastImpostorTier = null;
    }
    // Hide legacy vertical crossed impostors in political, indoor, straight top-down, or when octahedral takes over
    const showImpostors = input.enabled && !input.political && !input.indoor && !input.topDown;
    if (!showImpostors) {
      this.impostors.setVisible(false);
      this.focusRug.setVisible(false);
      return;
    }
    if (this.lastImpostorTier !== input.qualityTier) {
      const cap = SOLAVIS_WORLD_IMPOSTOR_CAPS[input.qualityTier];
      this.impostors.setInstances(this.cachedImpostorSamples ?? [], cap);
      this.lastImpostorTier = input.qualityTier;
    }

    // Drive Bubble cutout directly from the currently mounted 3D forest state (no bald ring / lag).
    const bubble = input.mountedForestBubble;
    if (bubble && bubble.active) {
      this.impostors.updateBubble(bubble.centerX, bubble.centerZ, bubble.innerR, bubble.outerR, 1.0);
    } else if (bubble === undefined && input.viewSpan < 420 * TERRA_CONA_WORLD_SCALE) {
      const reach = Math.min(280, Math.max(105, input.viewSpan * 0.96));
      this.impostors.updateBubble(input.focusX, input.focusZ, reach * 0.72, reach * 0.98, 1.0);
    } else {
      this.impostors.updateBubble(0, 0, 0, 0, 1.0);
    }
    this.impostors.setVisible(!this.externalImpostorOverride);

    const reducedMotion = detectPrefersReducedMotion();
    this.lastReducedMotion = reducedMotion;
    this.focusRug.updateTime(input.elapsedSec, reducedMotion);
    if (this.externalGrassOverride) {
      this.focusRug.setVisible(false);
      return;
    }
    this.focusRug.sync({
      cameraX: input.focusX,
      cameraZ: input.focusZ,
      span: input.viewSpan,
      qualityTier: input.qualityTier,
      enabled: !input.topDown && !input.political && !input.indoor,
      revisionKey: revKey,
      samplePoint: (wx: number, wz: number): SolavisFocusRugPointSample | null => {
        const elev = sampleY(wx, wz);
        if (elev < 0.75 || elev > 18.5) return null;
        if (isInTerraConaWaterOrBuffer(wx, wz, 2.5)) return null;
        const biome = sampleTerraConaCanonicalBiomeCode(wx, wz);
        if (biome === 3 || biome === 7) return null;
        if (sampleSlope(wx, wz, sampleY) > 0.34) return null;
        if (isExcludedPoint(wx, wz, this.exclusions, this.network, 2.0)) return null;
        return {
          y: elev,
          scale: biome === 5 ? 1.25 : 0.92,
          tintHex: FOCUS_RUG_TINT_BY_BIOME[biome] ?? 0x5d8237,
          allowed: true,
        };
      },
    });
  }

  handleContextLost(): void {
    this.impostors.handleContextLost();
    this.focusRug.handleContextLost();
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    this.lastImpostorTier = null;
    this.impostors.handleContextRestored();
    this.focusRug.handleContextRestored();
  }

  hasActiveWindAnimation(): boolean {
    if (this.disposed || this.lastReducedMotion) return false;
    const stats = this.focusRug.getStats();
    return stats.visible && stats.count > 0 && stats.windStrength > 0;
  }

  getStats(): {
    readonly impostors: SolavisWorldImpostorStats;
    readonly focusRug: SolavisFocusRugStats;
  } {
    return {
      impostors: this.impostors.getStats(),
      focusRug: this.focusRug.getStats(),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cachedImpostorSamples = null;
    this.lastImpostorRevKey = null;
    this.impostors.dispose();
    this.focusRug.dispose();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts:61

```ts
export class AtlasThreeTerraConaLayer {
  private static readonly MAX_CACHED_ASSETS = 28;
  readonly group = new THREE.Group();
  private readonly cityBlueprint: AtlasThreeCityBlueprintLayer;
  private loader: GLTFLoader | null = null;
  private loaderLoad: Promise<GLTFLoader> | null = null;
  private readonly cache = new Map<string, LoadedAsset>();
  private readonly inflight = new Map<string, Promise<LoadedAsset | null>>();
  private readonly cityGroups = new Map<string, THREE.Group>();
  private readonly siteGroups = new Map<string, THREE.Group>();
  private customGroup: THREE.Group | null = null;
  private forestGroup: THREE.Group | null = null;
  private lastForestKey = '';
  private readonly cityAnchors = new Map<string, { x: number; z: number; radius: number }>();
  private readonly pickableMeshes: THREE.InstancedMesh[] = [];
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private hoverRing: THREE.Mesh | null = null; private selectedRing: THREE.Mesh | null = null;
  private hoverRingGeo: THREE.BufferGeometry | null = null; private selectedRingGeo: THREE.BufferGeometry | null = null;
  private hoverRingMat: THREE.MeshBasicMaterial | null = null; private selectedRingMat: THREE.MeshBasicMaterial | null = null;
  private hoveredCapital: string | null = null; private hoveredBuildingId: string | null = null;
  private selectedCapital: string | null = null; private selectedBuildingId: string | null = null;
  private activeSettlementTransform: TerraConaSettlementTransform | null = null;
  private highlightDisposedCount = 0;
  private cobbleTexture: THREE.CanvasTexture | null = null;
  private readonly pbrMapCache = new AtlasThreePbrMapCache(4);
  private contactShadowTex: THREE.CanvasTexture | null = null;
  private buildingShadowGeo: THREE.BufferGeometry | null = null;
  private buildingShadowMat: THREE.MeshBasicMaterial | null = null;
  private roadMaterial: THREE.MeshStandardMaterial | null = null;
  private apronMaterials = new Map<TerraConaCityApronStyle, THREE.MeshStandardMaterial>();
  private wallMaterials = new Map<Exclude<TerraConaCityWallStyle, 'none'>, THREE.MeshStandardMaterial>();
  private canalMaterial: THREE.MeshStandardMaterial | null = null;
  private towerGeo: THREE.BufferGeometry | null = null;
  private trunkGeo: THREE.BufferGeometry | null = null;
  private palmTrunkGeo: THREE.BufferGeometry | null = null;
  private trunkMat: THREE.MeshStandardMaterial | null = null;
  private treeShadowGeo: THREE.BufferGeometry | null = null;
  private treeShadowMat: THREE.MeshBasicMaterial | null = null;
  private lastSampleGroundY: ((wx: number, wz: number) => number) | null = null;
  private crownGeos = new Map<TerraConaTreeKind, THREE.BufferGeometry>();
  private crownMats = new Map<TerraConaTreeKind, THREE.MeshStandardMaterial>();
  private enabled = false;
  private lastLod: TerraConaLodBand = 'hidden';
  private lastInstanceCount = 0; private lastRoadCount = 0; private lastTreeCount = 0;
  private lastVisibleCities = 0; private lastVisibleSites = 0; private lastCustomBuildingCount = 0;
  private lastMapReady = false;
  private lastSyncKey = '';
  private lastMetadataFp = '';
  private cachedCityExclusions: readonly { x: number; z: number; rSq: number }[] | null = null;
  private disposed = false;
  private syncing = false;
  private pendingSync: AtlasThreeTerraConaSyncInput | null = null;
  private readonly hubScratch: { x: number; z: number; radius: number; active: boolean; tintHex: number } = { x: 0, z: 0, radius: 0, active: false, tintHex: 0x9c9484 };
  constructor() {
    this.group.name = 'atlas3:terra-cona';
    this.cityBlueprint = new AtlasThreeCityBlueprintLayer(undefined, {
      loadAsset: (id, lod) => this.loadAsset(id, lod), getCachedAsset: (id, lod) => this.cache.get(`${id}:${lod}`) ?? null, ensureTreeResources: (k) => this.ensureTreeResources(k),
    }, this.pbrMapCache);
    this.group.add(this.cityBlueprint.group);
  }


  private pickingCtx() {
    const s = this;
    return {
      group: s.group, cityGroups: s.cityGroups, siteGroups: s.siteGroups, customGroup: s.customGroup, cityBlueprintGroup: s.cityBlueprint.group, enabled: s.enabled,
      pickableMeshes: s.pickableMeshes, tmpMat: s.tmpMat, tmpPos: s.tmpPos, tmpScale: s.tmpScale,
      tmpQuat: s.tmpQuat, disposed: s.disposed,
      get hoverRing() { return s.hoverRing; }, set hoverRing(v) { s.hoverRing = v; }, get selectedRing() { return s.selectedRing; }, set selectedRing(v) { s.selectedRing = v; }, get hoverRingGeo() { return s.hoverRingGeo; }, set hoverRingGeo(v) { s.hoverRingGeo = v; },
      get selectedRingGeo() { return s.selectedRingGeo; }, set selectedRingGeo(v) { s.selectedRingGeo = v; }, get hoverRingMat() { return s.hoverRingMat; }, set hoverRingMat(v) { s.hoverRingMat = v; }, get selectedRingMat() { return s.selectedRingMat; }, set selectedRingMat(v) { s.selectedRingMat = v; },
      get hoveredCapital() { return s.hoveredCapital; }, set hoveredCapital(v) { s.hoveredCapital = v; }, get hoveredBuildingId() { return s.hoveredBuildingId; }, set hoveredBuildingId(v) { s.hoveredBuildingId = v; }, get selectedCapital() { return s.selectedCapital; }, set selectedCapital(v) { s.selectedCapital = v; },
      get selectedBuildingId() { return s.selectedBuildingId; }, set selectedBuildingId(v) { s.selectedBuildingId = v; }, get activeSettlementTransform() { return s.activeSettlementTransform; }, set activeSettlementTransform(v) { s.activeSettlementTransform = v; }, get highlightDisposedCount() { return s.highlightDisposedCount; }, set highlightDisposedCount(v) { s.highlightDisposedCount = v; },
      get lastSampleGroundY() { return s.lastSampleGroundY; }, set lastSampleGroundY(v) { s.lastSampleGroundY = v; }, get lastMetadataFp() { return s.lastMetadataFp; }, set lastMetadataFp(v) { s.lastMetadataFp = v; },
    };
  }

  private materialsCtx() {
    const s = this;
    return {
      pbrMapCache: s.pbrMapCache, apronMaterials: s.apronMaterials, wallMaterials: s.wallMaterials,
      crownGeos: s.crownGeos, crownMats: s.crownMats,
      get cobbleTexture() { return s.cobbleTexture; }, set cobbleTexture(v) { s.cobbleTexture = v; }, get contactShadowTex() { return s.contactShadowTex; }, set contactShadowTex(v) { s.contactShadowTex = v; }, get buildingShadowGeo() { return s.buildingShadowGeo; }, set buildingShadowGeo(v) { s.buildingShadowGeo = v; },
      get buildingShadowMat() { return s.buildingShadowMat; }, set buildingShadowMat(v) { s.buildingShadowMat = v; }, get roadMaterial() { return s.roadMaterial; }, set roadMaterial(v) { s.roadMaterial = v; }, get canalMaterial() { return s.canalMaterial; }, set canalMaterial(v) { s.canalMaterial = v; },
      get towerGeo() { return s.towerGeo; }, set towerGeo(v) { s.towerGeo = v; }, get trunkGeo() { return s.trunkGeo; }, set trunkGeo(v) { s.trunkGeo = v; }, get palmTrunkGeo() { return s.palmTrunkGeo; }, set palmTrunkGeo(v) { s.palmTrunkGeo = v; },
      get trunkMat() { return s.trunkMat; }, set trunkMat(v) { s.trunkMat = v; }, get treeShadowGeo() { return s.treeShadowGeo; }, set treeShadowGeo(v) { s.treeShadowGeo = v; }, get treeShadowMat() { return s.treeShadowMat; }, set treeShadowMat(v) { s.treeShadowMat = v; },
    };
  }

  private mountCtx() {
    const s = this;
    return {
      group: s.group, cityGroups: s.cityGroups, siteGroups: s.siteGroups, cityAnchors: s.cityAnchors, cache: s.cache, pbrMapCache: s.pbrMapCache, get disposed() { return s.disposed; }, get pendingSync() { return s.pendingSync; }, get activeSettlementTransform() { return s.activeSettlementTransform; },
      loadAsset: (a: string, l: 'game' | 'lod1') => s.loadAsset(a, l),
      resolveRenderAssetId: (item: ResolvedRenderItem) => resolveRenderAssetId(item),
      ensureTreeResources: (k: TerraConaTreeKind) => s.ensureTreeResources(k),
      ensureRoadMaterial: () => s.ensureRoadMaterial(),
      mountBuildingContactShadows: (city: THREE.Group, items: readonly ResolvedRenderItem[], towers: readonly { readonly x: number; readonly z: number; readonly radius: number }[], ax: number, az: number, sc: number, sy: (wx: number, wz: number) => number, tag: string) => s.mountBuildingContactShadows(city, items, towers, ax, az, sc, sy, tag),
      disposeSite: (id: string, g: THREE.Group) => s.disposeSite(id, g),
      disposeForests: () => s.disposeForests(),
      canvasPointToWorld: (cx: number, cz: number) => s.canvasPointToWorld(cx, cz),
      get customGroup() { return s.customGroup; }, set customGroup(v) { s.customGroup = v; }, get forestGroup() { return s.forestGroup; }, set forestGroup(v) { s.forestGroup = v; }, get lastForestKey() { return s.lastForestKey; }, set lastForestKey(v) { s.lastForestKey = v; },
      resolveOverrideItems: (bi: readonly import('../../../domains/world/terra-cona').TerraConaBuildingInstance[], meta: { readonly capital: string; readonly realm: string; readonly kind: import('../../../domains/world/terra-cona').TerraConaBuildingKind; readonly siteName?: string }, cx: number, cz: number, wx: number, wz: number, sc: number, ov: Readonly<Record<string, TerraConaBuildingOverride>>) => s.resolveOverrideItems(bi, meta, cx, cz, wx, wz, sc, ov),
      get lastCustomBuildingCount() { return s.lastCustomBuildingCount; }, set lastCustomBuildingCount(v) { s.lastCustomBuildingCount = v; }, get cachedCityExclusions() { return s.cachedCityExclusions; }, set cachedCityExclusions(v) { s.cachedCityExclusions = v; },
    };
  }

  private ensureHighlightRings(): void { ensureTerraConaHighlightRings(this.pickingCtx()); }
  private disposeHighlightRings(): void { disposeTerraConaHighlightRings(this.pickingCtx()); }
  setHoveredBuilding(hit: TerraConaBuildingPickHit | null): void { setTerraConaHoveredBuilding(this.pickingCtx(), hit); }
  getSettlementTransform(): TerraConaSettlementTransform | null { return this.activeSettlementTransform; }
  canvasPointToWorld(canvasX: number, canvasZ: number) { return terraConaCanvasPointToWorld(this.pickingCtx(), canvasX, canvasZ); }
  snapWorldPointToActiveStreet(worldX: number, worldZ: number) { return this.cityBlueprint.snapWorldPointToActiveStreet(worldX, worldZ); }
  setSelectedBuilding(hit: TerraConaBuildingPickHit | null): void { setTerraConaSelectedBuilding(this.pickingCtx(), hit); }
  pickBuilding(raycaster: THREE.Raycaster): TerraConaBuildingPickHit | null {
    const bp = this.cityBlueprint.pickBuildingWithDistance(raycaster);
    const tc = pickTerraConaBuildingWithDistance(this.pickingCtx(), raycaster);
    if (bp && tc) return bp.distance <= tc.distance ? bp.hit : tc.hit;
    return bp?.hit ?? tc?.hit ?? null;
  }
  listRenderedBuildings(capital?: string): TerraConaBuildingPickHit[] {
    const seen = new Set<string>();
    return [...this.cityBlueprint.listRenderedBuildings(capital), ...listTerraConaRenderedBuildings(this.pickingCtx(), capital)].filter((h) => (seen.has(h.buildingId) ? false : (seen.add(h.buildingId), true)));
  }
  getBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    const direct = this.cityBlueprint.getBuildingHitById(buildingId) ?? getTerraConaBuildingHitById(this.pickingCtx(), buildingId);
    if (direct) return direct;
    const match = /^(.+):(\d+)$/.exec(buildingId);
    if (!match) return null;
    const idx = Number(match[2]!);
    const landmarks = this.cityBlueprint.listRenderedBuildings(match[1]!).filter((h) => h.landmark);
    return Number.isInteger(idx) && idx >= 0 && idx < landmarks.length ? landmarks[idx]! : null;
  }
  getBuildingCanvasTransform(buildingId: string) { return getTerraConaBuildingCanvasTransform(this.pickingCtx(), buildingId); }
  private syncPickMetadata(edits: TerraConaBuildingEditsState | null | undefined): void { syncTerraConaPickMetadata(this.pickingCtx(), edits); }
  private rebuildPickableMeshes(): void { rebuildTerraConaPickableMeshes(this.pickingCtx()); }
  private resolveOverrideItems(baseItems: readonly import('../../../domains/world/terra-cona').TerraConaBuildingInstance[], meta: { readonly capital: string; readonly realm: string; readonly kind: import('../../../domains/world/terra-cona').TerraConaBuildingKind; readonly siteName?: string }, canvasAnchorX: number, canvasAnchorZ: number, worldAnchorX: number, worldAnchorZ: number, cityScale: number, overrides: Readonly<Record<string, TerraConaBuildingOverride>>): ResolvedRenderItem[] {
    return resolveTerraConaOverrideItems(this.pickingCtx(), baseItems, meta, canvasAnchorX, canvasAnchorZ, worldAnchorX, worldAnchorZ, cityScale, overrides);
  }
  private refreshSelectedRing(): void { refreshTerraConaSelectedRing(this.pickingCtx()); }
  private refreshHoveredRing(): void { refreshTerraConaHoveredRing(this.pickingCtx()); }

  private ensureRoadMaterial(): THREE.MeshStandardMaterial {
    if (!this.roadMaterial) this.pbrMapCache.loadSet('cobble');
    return ensureTerraConaRoadMaterial(this.materialsCtx());
  }
  private ensureApronMaterial(style: TerraConaCityApronStyle): THREE.MeshStandardMaterial {
    if (TERRA_CONA_APRON_ALPHA_ATTR && !this.apronMaterials.has(style)) this.pbrMapCache.loadSet('cobble');
    return ensureTerraConaApronMaterial(this.materialsCtx(), style);
  }
  private ensureWallMaterial(style: Exclude<TerraConaCityWallStyle, 'none'>): THREE.MeshStandardMaterial {
    if (!this.wallMaterials.has(style)) this.pbrMapCache.loadSet('rock');
    return ensureTerraConaWallMaterial(this.materialsCtx(), style);
  }
  private mountBuildingContactShadows(city: THREE.Group, items: readonly ResolvedRenderItem[], towers: readonly { readonly x: number; readonly z: number; readonly radius: number }[], anchorX: number, anchorZ: number, cityScale: number, sampleY: (wx: number, wz: number) => number, tag: string, shadowRole?: 'building-shadow-blob'): void {
    mountTerraConaBuildingContactShadows(this.materialsCtx(), city, items, towers, anchorX, anchorZ, cityScale, sampleY, tag, shadowRole);
  }
  private ensureCanalMaterial(): THREE.MeshStandardMaterial { return ensureTerraConaCanalMaterial(this.materialsCtx()); }
  private ensureTowerGeometry(): THREE.BufferGeometry { return ensureTerraConaTowerGeometry(this.materialsCtx()); }
  private ensureTreeResources(kind: TerraConaTreeKind) { return ensureTerraConaTreeResources(this.materialsCtx(), kind); }
  protected buildSelectionRingGeometry = buildTerrainConformingRingGeometry;

  private ensureLoader(): Promise<GLTFLoader> {
    if (this.loader) return Promise.resolve(this.loader);
    if (!this.loaderLoad) {
      this.loaderLoad = Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
      ]).then(([gltf, meshopt]) => {
        if (this.disposed) {
          throw new Error('TerraConaLayer disposed before GLTFLoader ready');
        }
        const loader = new gltf.GLTFLoader();
        loader.setMeshoptDecoder(meshopt.MeshoptDecoder);
        loader.crossOrigin = 'anonymous';
        this.loader = loader;
        return loader;
      });
    }
    return this.loaderLoad;
  }

  getStats(): AtlasThreeTerraConaStats {
    return {
      enabled: this.enabled, lod: this.lastLod, visibleCities: this.lastVisibleCities, visibleSites: this.lastVisibleSites,
      customBuildingCount: this.lastCustomBuildingCount, instanceCount: this.lastInstanceCount, roadCount: this.lastRoadCount,
      treeCount: this.lastTreeCount, loadedAssets: this.cache.size, mapReady: this.lastMapReady,
      highlightDisposedCount: this.highlightDisposedCount, cityBlueprint: this.cityBlueprint.getStats(),
    };
  }


  getNearestCityHub(cameraX: number, cameraZ: number): TerraConaCityHubInfo {
    return findNearestTerraConaCityHub(cameraX, cameraZ, this.hubScratch, this.enabled, this.cityAnchors);
  }

  handleContextRestored(): void {
    this.cityBlueprint.handleContextRestored();
    if (this.cobbleTexture) this.cobbleTexture.needsUpdate = true;
    const seen = new Set<THREE.Texture>();
    for (const asset of this.cache.values()) {
      for (const part of asset.parts) {
        collectTextures(part.material, seen);
      }
    }
    for (const tex of seen) {
      tex.needsUpdate = true;
    }
  }

  async sync(input: AtlasThreeTerraConaSyncInput): Promise<boolean> {
    if (this.disposed) return false;
    if (this.syncing) {
      this.pendingSync = input;
      return false;
    }
    this.syncing = true;
    let changed = false;
    let current: AtlasThreeTerraConaSyncInput | null = input;
    try {
      while (current && !this.disposed) {
        const subChanged = await this.syncNow(current);
        changed = changed || subChanged;
        current = this.pendingSync;
        this.pendingSync = null;
      }
    } finally {
      this.syncing = false;
    }
    return changed;
  }

  private async syncNow(input: AtlasThreeTerraConaSyncInput): Promise<boolean> {
    if (this.disposed) return false;
    this.lastSampleGroundY = input.sampleGroundY ?? null;
    if (typeof input.mapReady === 'boolean') {
      this.lastMapReady = input.mapReady;
    }
    const mapStyle: TerraConaMapStyle = input.mapStyle ?? 'satellite';
    const hiddenForPolitical =
      mapStyle === 'political' && input.mapScale === 'world' && input.span >= 140;
    const lod =
      input.enabled && !hiddenForPolitical
        ? resolveTerraConaCityLod({ span: input.span, mapScale: input.mapScale })
        : 'hidden';
    const terrainRev = input.terrainRevisionKey ?? '';
    const geomFp = fingerprintTerraConaGeometryEdits(input.buildingEdits);
    const metaFp = fingerprintTerraConaBuildingEdits(input.buildingEdits);
    const spanBucket = Math.round(input.span / 20);
    const syncKey = input.enabled
      ? `${input.mapScale}:${mapStyle}:${lod}:${input.presetId}:${input.settlementCapital ?? ''}:${input.activeBlueprintSlug ?? ''}:${input.isPlayerView === false ? 'gm' : 'pl'}:${terrainRev}:${geomFp}:${spanBucket}:${Math.round(input.cameraX / 12)}:${Math.round(input.cameraZ / 12)}`
      : 'disabled';
    if (syncKey === this.lastSyncKey && this.enabled === input.enabled && this.lastLod === lod) {
      if (metaFp !== this.lastMetadataFp) {
        this.syncPickMetadata(input.buildingEdits);
        this.lastMetadataFp = metaFp;
      }
      return false;
    }
    this.enabled = input.enabled;
    this.group.visible = input.enabled;
    const bpChanged = await this.cityBlueprint.sync(input);
    if (this.disposed) return true;
    if (!input.enabled || lod === 'hidden') {
      const hadAny =
        bpChanged ||
        this.cityGroups.size > 0 ||
        this.siteGroups.size > 0 ||
        this.customGroup !== null ||
        this.forestGroup !== null;
      this.clearCities(Boolean(input.enabled && !hiddenForPolitical));
      this.lastSyncKey = syncKey;
      this.lastLod = lod;
      this.lastInstanceCount = 0;
      this.lastRoadCount = 0;
      this.lastTreeCount = 0;
      this.lastVisibleCities = 0;
      this.lastVisibleSites = 0;
      this.lastCustomBuildingCount = 0;
      return hadAny;
    }

    const overrides = input.buildingEdits?.overrides ?? {};
    const activeBpCapital = this.cityBlueprint.getActiveCapitalName();
    const cities = this.resolveVisibleRealms(input);
    const needed = new Set<string>();
    const neededSites = new Set<string>();
    let instanceCount = this.cityBlueprint.getMountedInstanceCount();
    let roadCount = this.cityBlueprint.getMountedRoadCount();
    let treeCount = this.cityBlueprint.getMountedTreeCount();
    let anyFailed = false;
    this.activeSettlementTransform = null;

    const finalizeSyncState = (): void => {
      this.rebuildPickableMeshes();
      this.refreshSelectedRing();
      this.refreshHoveredRing();
    };

    // Determine single nearest focused capital so peripheral cities stay fast (landmarks + capped lod1 fabric).
    let focusedCapital: string | null = input.settlementCapital;
    if (input.mapScale !== 'settlement' && cities.length > 0) {
      let bestDistSq = Infinity;
      for (const r of cities) {
        const dx = r.capitalX - input.cameraX;
        const dz = r.capitalY - input.cameraZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          focusedCapital = r.capital;
        }
      }
    }

    for (const realm of cities) {
      if (input.mapScale === 'world' || realm.capital === activeBpCapital) {
        const stale = this.cityGroups.get(realm.capital);
        if (stale) this.disposeCity(realm.capital, stale, false);
        const bpAnchor = realm.capital === activeBpCapital ? this.cityBlueprint.getActiveAnchor() : null;
        if (input.mapScale === 'settlement') {
          const bpTr = realm.capital === activeBpCapital ? this.cityBlueprint.getActiveSettlementTransform() : null;
          if (bpTr) this.activeSettlementTransform = bpTr;
          else { const refBp = buildTerraConaCityBlueprint({ capital: realm.capital, radius: terraConaCityWorldRadius(realm), maxInstances: 16 }); this.activeSettlementTransform = { capital: realm.capital, worldAnchorX: refBp?.anchorX ?? realm.capitalX, worldAnchorZ: refBp?.anchorZ ?? realm.capitalY, canvasAnchorX: 500, canvasAnchorZ: 500, cityScale: 4.5 }; }
        }
        if (bpAnchor) this.cityAnchors.set(realm.capital, { x: bpAnchor.x, z: bpAnchor.z, radius: bpAnchor.radius });
        else if (input.mapScale === 'world') this.cityAnchors.set(realm.capital, { x: realm.capitalX, z: realm.capitalY, radius: terraConaCityWorldRadius(realm) });
        continue;
      }
      needed.add(realm.capital);
      const isFocused = realm.capital === focusedCapital;
      const isSettlement = input.mapScale === 'settlement';
      const morph = getTerraConaCityMorphology(realm.capital);
      const budget = terraConaCityInstanceBudget(input.presetId, morph.sizeTier);
      const worldRadius = terraConaCityWorldRadius(realm);
      const radius = isSettlement ? 64 : worldRadius;
      const blueprint = buildTerraConaCityBlueprint({
        capital: realm.capital,
        radius,
        maxInstances: budget,
        skipWorldLandCheck: isSettlement,
      });
      if (!blueprint) continue;
      let worldAnchorX = blueprint.anchorX;
      let worldAnchorZ = blueprint.anchorZ;
      if (isSettlement) {
        const worldRefBp = buildTerraConaCityBlueprint({
          capital: realm.capital,
          radius: worldRadius,
          maxInstances: 16,
        });
        if (worldRefBp) {
          worldAnchorX = worldRefBp.anchorX;
          worldAnchorZ = worldRefBp.anchorZ;
        }
        this.activeSettlementTransform = {
          capital: realm.capital,
          worldAnchorX,
          worldAnchorZ,
          canvasAnchorX: 500,
          canvasAnchorZ: 500,
          cityScale: 4.5,
        };
      }
      const mountedCount = await this.ensureCity(
        realm,
        blueprint,
        lod,
        isFocused,
        input,
        overrides,
        geomFp,
        worldAnchorX,
        worldAnchorZ,
      );
      if (this.disposed) return true;
      if (this.pendingSync !== null) {
        this.lastSyncKey = '';
        finalizeSyncState();
        return true;
      }
      if (mountedCount === null) {
        anyFailed = true;
      } else if (this.cityGroups.has(realm.capital)) {
        instanceCount += mountedCount;
        roadCount += blueprint.roads.length;
        treeCount += mapStyle === 'political' ? 0 : blueprint.trees.length;
      }
    }

    // 2) Secondary towns & Dungeon/POI landmarks from terra-cona-canonical-world.ts (world scale)
    if (input.mapScale === 'world') {
      const reach = Math.max(105, input.span * 1.45);
      const reachSq = reach * reach;
      const visibleSites = listTerraConaWorldSites().filter((site) => {
        if (site.kind === 'secondary_town') return false; // Unified via CityBlueprintV1 Meshy settlements
        const dx = site.x - input.cameraX;
        const dz = site.z - input.cameraZ;
        return dx * dx + dz * dz <= reachSq;
      });
      for (const site of visibleSites) {
        neededSites.add(site.id);
        const bp = buildTerraConaSiteBlueprint(site.id);
        if (!bp) continue;
        const mountedSiteCount = await this.ensureWorldSite(site, bp, lod, input, overrides, geomFp);
        if (this.disposed) return true;
        if (this.pendingSync !== null) {
          this.lastSyncKey = '';
          finalizeSyncState();
          return true;
        }
        if (mountedSiteCount === null) {
          anyFailed = true;
        } else if (this.siteGroups.has(site.id)) {
          instanceCount += mountedSiteCount;
          roadCount += bp.roads.length;
          treeCount += mapStyle === 'political' ? 0 : bp.trees.length;
        }
      }
    }

    // 3) Custom GM-placed buildings using any of the 54 Meshopt assets
    const customList = (input.buildingEdits?.customBuildings ?? []).filter((b) =>
      input.mapScale === 'world' ? true : b.capital === input.settlementCapital,
    );
    const mountedCustomCount = await this.ensureCustomBuildings(customList, lod, input, geomFp);
    if (this.disposed) return true;
    if (this.pendingSync !== null) {
      this.lastSyncKey = '';
      finalizeSyncState();
      return true;
    }
    if (mountedCustomCount === null) {
      anyFailed = true;
    } else {
      instanceCount += mountedCustomCount;
    }

    // 4) Lush regional 3D forest clusters on forested biomes near the camera (span < 420, satellite mode)
    const regionalTreeCount = this.syncRegionalForests(input, mapStyle, terrainRev);
    treeCount += regionalTreeCount;

    for (const [capital, group] of [...this.cityGroups.entries()]) {
      if (!needed.has(capital)) {
        this.disposeCity(capital, group, false);
      }
    }
    for (const [siteId, group] of [...this.siteGroups.entries()]) {
      if (!neededSites.has(siteId)) {
        this.disposeSite(siteId, group);
      }
    }
    this.evictUnusedCachedAssets();
    finalizeSyncState();
    this.lastMetadataFp = metaFp;
    this.lastLod = lod;
    // Do NOT latch syncKey if any city/site/custom group failed to mount (allows automatic retry).
    this.lastSyncKey = anyFailed ? '' : syncKey;
    this.lastVisibleCities = this.cityGroups.size + (activeBpCapital ? 1 : 0);
    this.lastVisibleSites = this.siteGroups.size;
    this.lastCustomBuildingCount = mountedCustomCount ?? 0;
    this.lastInstanceCount = instanceCount;
    this.lastRoadCount = roadCount;
    this.lastTreeCount = treeCount;
    return true;
  }

  dispose(): void {
    this.disposed = true;
    this.clearCities();
    this.cityBlueprint.dispose();
    this.disposeHighlightRings();
    this.inflight.clear();
    this.pendingSync = null;
    this.loader = null;
    this.loaderLoad = null;
    const allMats: THREE.Material[] = [];
    for (const asset of this.cache.values()) {
      for (const part of asset.parts) {
        part.geometry.dispose();
        allMats.push(part.material);
      }
    }
    disposeMaterialList(allMats, true);
    this.cache.clear();
    this.lastSampleGroundY = null;
    disposeTerraConaMaterials(this.materialsCtx());
    this.group.clear();
  }

  private resolveVisibleRealms(input: AtlasThreeTerraConaSyncInput): TerraConaRealm[] {
    return resolveVisibleTerraConaRealms(input);
  }

  // Mounted meshes carry `userData.terraConaInstances` metadata for raycast picking.
  private mountResolvedInstances(targetGroup: THREE.Group, items: readonly ResolvedRenderItem[], anchorX: number, anchorZ: number, cityScale: number, assetLod: 'game' | 'lod1', sampleY: (wx: number, wz: number) => number, tag: string, castShadows = false): number {
    return mountTerraConaResolvedInstances(this.mountCtx(), targetGroup, items, anchorX, anchorZ, cityScale, assetLod, sampleY, tag, castShadows);
  }

  private async ensureCity(
    realm: TerraConaRealm,
    blueprint: TerraConaCityBlueprint,
    lod: TerraConaLodBand,
    isFocused: boolean,
    input: AtlasThreeTerraConaSyncInput,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
    editsFp: string,
    worldAnchorX: number,
    worldAnchorZ: number,
  ): Promise<number | null> {
    const isSettlement = input.mapScale === 'settlement';
    const cityScale = isSettlement ? 4.5 : 1.0;
    const anchorX = isSettlement ? 500 : blueprint.anchorX;
    const anchorZ = isSettlement ? 500 : blueprint.anchorZ;
    const resolvedItems = this.resolveOverrideItems(
      blueprint.instances,
      { capital: realm.capital, realm: realm.name, kind: 'capital_building' },
      anchorX,
      anchorZ,
      worldAnchorX,
      worldAnchorZ,
      cityScale,
      overrides,
    );
    const mapStyle: TerraConaMapStyle = input.mapStyle ?? 'satellite';
    const focusTag = isFocused ? 'focus' : 'bg';
    const baseKey = `${realm.capital}:${lod}:${focusTag}:${input.presetId}:${mapStyle}:${input.mapScale}:${editsFp}:${resolvedItems.length}:${Math.round(anchorX)}:${Math.round(anchorZ)}`;
    const revKey = input.terrainRevisionKey ?? '';
    const key = `${baseKey}:${revKey}`;
    const existing = this.cityGroups.get(realm.capital);
    if (existing) {
      if (existing.userData.terraKey === key) {
        return resolvedItems.length;
      }
      // Skip remounting distant cities ONLY when `dirty` chains strictly from the city's last terrain revision,
      // misses the full outer-tree radius, and misses every GM-moved overridden building!
      const dirty = input.terrainDirtyBounds;
      const movedOverrideHit =
        dirty !== null &&
        dirty !== undefined &&
        resolvedItems.some(
          (item) =>
            item.hasOverride &&
            boundsOverlapCircle(dirty, item.worldX, item.worldZ, item.footprintRadius + 4),
        );
      if (
        !isSettlement &&
        existing.userData.terraBaseKey === baseKey &&
        dirty &&
        dirty.revisionKey === revKey &&
        dirty.prevRevisionKey === existing.userData.terraRevKey &&
        !movedOverrideHit &&
        !boundsOverlapCircle(dirty, anchorX, anchorZ, blueprint.radius * 1.2 + 4)
      ) {
        existing.userData.terraKey = key;
        existing.userData.terraRevKey = revKey;
        return resolvedItems.length;
      }
    }

    // 2-Tier 100%-Textured Meshy LOD (ZERO untextured placeholder boxes — S6!):
    //  - Tier 1 (`game-glb`, castShadow on hero/custom/override): landmarks + GM-edited overrides + tight inner core on focused capital
    //  - Tier 2 (`lod1-glb`, castShadow=false): dense radial city blocks (heavy fabric substituted with lightweight textured GLB)
    const gameItems: ResolvedRenderItem[] = [];
    const lod1Items: ResolvedRenderItem[] = [];

    const fabricCandidates: Array<{ item: ResolvedRenderItem; distSq: number }> = [];
    const focusRefX = isSettlement ? 0 : (input.cameraX - anchorX);
    const focusRefZ = isSettlement ? 0 : (input.cameraZ - anchorZ);
    const maxGameFabric = input.presetId === 'high' ? 36 : input.presetId === 'lite' ? 12 : 22;
    const maxLod1FocusedGame = input.presetId === 'high' ? 180 : input.presetId === 'lite' ? 56 : 110;
    const maxLod1FocusedLod1 = input.presetId === 'high' ? 140 : input.presetId === 'lite' ? 44 : 88;
    const maxLod1Unfocused = input.presetId === 'high' ? 72 : input.presetId === 'lite' ? 20 : 44;

    for (const item of resolvedItems) {
      if (item.hasOverride) {
        gameItems.push(item);
      } else if (item.landmark) {
        if (lod === 'game' && isFocused) gameItems.push(item);
        else lod1Items.push(item);
      } else {
        const dx = item.localX - focusRefX;
        const dz = item.localZ - focusRefZ;
        const plazaDistSq = item.localX * item.localX + item.localZ * item.localZ;
        fabricCandidates.push({ item, distSq: Math.min(dx * dx + dz * dz, plazaDistSq) });
      }
    }
    fabricCandidates.sort((a, b) => a.distSq - b.distSq);

    if (lod === 'game' && isFocused) {
      let gameFabricUsed = 0;
      let lod1FabricUsed = 0;
      for (let i = 0; i < fabricCandidates.length; i += 1) {
        const candidate = fabricCandidates[i]!.item;
        if (gameFabricUsed < maxGameFabric && !HEAVY_FABRIC_ASSET_IDS.has(candidate.assetId)) {
          gameItems.push(candidate);
          gameFabricUsed += 1;
        } else if (lod1FabricUsed < maxLod1FocusedGame) {
          lod1Items.push(candidate);
          lod1FabricUsed += 1;
        }
      }
    } else if (lod === 'lod1' && isFocused) {
      const cap = Math.min(fabricCandidates.length, maxLod1FocusedLod1);
      for (let i = 0; i < cap; i += 1) {
        lod1Items.push(fabricCandidates[i]!.item);
      }
    } else {
      const cap = Math.min(fabricCandidates.length, maxLod1Unfocused);
      for (let i = 0; i < cap; i += 1) {
        lod1Items.push(fabricCandidates[i]!.item);
      }
    }

    const gameAssetIds = [...new Set(gameItems.map((inst) => resolveRenderAssetId(inst)))];
    const lod1AssetIds = [...new Set(lod1Items.map((inst) => resolveRenderAssetId(inst)))];
    await Promise.all([
      ...gameAssetIds.map((id) => this.loadAsset(id, 'game')),
      ...lod1AssetIds.map((id) => this.loadAsset(id, 'lod1')),
    ]);
    if (this.disposed || this.pendingSync !== null) return resolvedItems.length;

    if (existing) this.disposeCity(realm.capital, existing, false);

    const sampleY = input.sampleGroundY ?? (() => 1);
    const city = new THREE.Group();
    city.name = `atlas3:terra-cona-city:${realm.capital}`;
    city.userData.terraKey = key;
    city.userData.terraBaseKey = baseKey;
    city.userData.terraRevKey = revKey;
    city.position.set(anchorX, 0, anchorZ);

    // 1) Grounding urban apron + central Market Plaza + radial/ring/grid cobblestone streets
    const apronMat = this.ensureApronMaterial(blueprint.morphology.apronStyle);
    const apronMesh = buildTerrainConformingApron(blueprint, anchorX, anchorZ, cityScale, sampleY, apronMat);
    if (apronMesh) city.add(apronMesh);

    const roadMat = this.ensureRoadMaterial();
    city.add(buildTerrainConformingPlaza(blueprint, anchorX, anchorZ, cityScale, sampleY, roadMat));
    for (const road of blueprint.roads) {
      const mesh = buildTerrainConformingRoadMesh(road, anchorX, anchorZ, cityScale, sampleY, roadMat);
      if (mesh) city.add(mesh);
    }

    // 2) Urban canals (Dornell compact Amsterdam quarter, Lanthir, Kuputh, Kapontano, Shima Bay, Qasab)
    if (blueprint.canals.length > 0 && input.mapStyle !== 'political') {
      const canalMat = this.ensureCanalMaterial();
      for (const canal of blueprint.canals) {
        const mesh = buildTerrainConformingCanalMesh(canal, anchorX, anchorZ, cityScale, sampleY, canalMat);
        if (mesh) city.add(mesh);
      }
    }

    // 3) Fortified ring walls & bastion watchtowers (kremlin / basalt / stone)
    if (blueprint.ringWall && input.mapStyle !== 'political') {
      const wallMat = this.ensureWallMaterial(blueprint.ringWall.style);
      const wallMesh = buildTerrainConformingWallMesh(
        realm.capital,
        blueprint.ringWall,
        anchorX,
        anchorZ,
        cityScale,
        sampleY,
        wallMat,
      );
      if (wallMesh) city.add(wallMesh);
      if (blueprint.ringWall.towers.length > 0) {
        const towerGeo = this.ensureTowerGeometry();
        const towers = new THREE.InstancedMesh(towerGeo, wallMat, blueprint.ringWall.towers.length);
        towers.name = `atlas3:terra-cona-wall-towers:${realm.capital}`;
        towers.castShadow = false;
        towers.receiveShadow = true;
        const dummy = new THREE.Object3D();
        blueprint.ringWall.towers.forEach((t, idx) => {
          const lx = t.x * cityScale;
          const lz = t.z * cityScale;
          const wy = sampleY(anchorX + lx, anchorZ + lz) - 0.3 * cityScale;
          dummy.position.set(lx, wy, lz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(t.radius * cityScale, t.height * cityScale, t.radius * cityScale);
          dummy.updateMatrix();
          towers.setMatrixAt(idx, dummy.matrix);
        });
        towers.instanceMatrix.needsUpdate = true;
        towers.computeBoundingSphere();
        city.add(towers);
      }
    }

    // 4) 2-tier 100%-textured Meshy InstancedMesh buildings (ALL mounted tiers pickable/editable/enterable!)
    // Only landmarks & GM-edited overrides cast shadows; fabric buildings receiveShadow only (~95% fewer shadow tris!).
    const heroGameItems = gameItems.filter((item) => item.landmark || item.hasOverride || item.isCustom);
    const fabricGameItems = gameItems.filter((item) => !item.landmark && !item.hasOverride && !item.isCustom);
    const mountedGameHeroCount =
      heroGameItems.length > 0
        ? this.mountResolvedInstances(city, heroGameItems, anchorX, anchorZ, cityScale, 'game', sampleY, realm.capital, true)
        : 0;
    const mountedGameFabricCount =
      fabricGameItems.length > 0
        ? this.mountResolvedInstances(city, fabricGameItems, anchorX, anchorZ, cityScale, 'game', sampleY, realm.capital, false)
        : 0;
    const mountedLod1Count =
      lod1Items.length > 0
        ? this.mountResolvedInstances(city, lod1Items, anchorX, anchorZ, cityScale, 'lod1', sampleY, realm.capital, false)
        : 0;

    if (mountedGameHeroCount + mountedGameFabricCount + mountedLod1Count === 0 && resolvedItems.length > 0) {
      city.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh &&
          (obj.name.includes('-plaza:') ||
            obj.name.includes('-road:') ||
            obj.name.includes('-apron:') ||
            obj.name.includes('-canal:') ||
            obj.name.includes('-wall:'))
        ) {
          obj.geometry.dispose();
        } else if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      return null;
    }

    // 5) Split contact shadows (#1429 #4): game-tier blobs toggle with real shadows; lod1/tower blobs stay on
    if (input.mapStyle !== 'political') {
      this.mountBuildingContactShadows(city, [...heroGameItems, ...fabricGameItems], [], anchorX, anchorZ, cityScale, sampleY, `${realm.capital}:game`, 'building-shadow-blob');
      this.mountBuildingContactShadows(city, lod1Items, blueprint.ringWall?.towers ?? [], anchorX, anchorZ, cityScale, sampleY, `${realm.capital}:lod1`);
      this.mountTrees(city, blueprint.trees, realm.capital, anchorX, anchorZ, cityScale, sampleY);
    }

    this.cityGroups.set(realm.capital, city);
    this.cityAnchors.set(realm.capital, {
      x: anchorX,
      z: anchorZ,
      radius: blueprint.radius * cityScale,
    });
    this.group.add(city);
    this.group.updateMatrixWorld(true);
    return gameItems.length + lod1Items.length;
  }

  private mountTrees(target: THREE.Group, trees: readonly TerraConaTreeInstance[], tag: string, anchorX: number, anchorZ: number, scale: number, sampleY: (wx: number, wz: number) => number): void {
    mountTerraConaTrees(this.mountCtx(), target, trees, tag, anchorX, anchorZ, scale, sampleY);
  }
  private ensureWorldSite(site: TerraConaWorldSite, blueprint: import('../../../domains/world/terra-cona').TerraConaSiteBlueprint, lod: TerraConaLodBand, input: AtlasThreeTerraConaSyncInput, overrides: Readonly<Record<string, TerraConaBuildingOverride>>, editsFp: string): Promise<number | null> {
    return ensureTerraConaWorldSite(this.mountCtx(), site, blueprint, lod, input, overrides, editsFp);
  }
  private ensureCustomBuildings(customList: readonly NonNullable<AtlasThreeTerraConaSyncInput['buildingEdits']>['customBuildings'][number][], lod: TerraConaLodBand, input: AtlasThreeTerraConaSyncInput, editsFp: string): Promise<number | null> {
    return ensureTerraConaCustomBuildings(this.mountCtx(), customList, lod, input, editsFp);
  }

  private disposeSite(siteId: string, group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      } else if (obj instanceof THREE.Mesh && (obj.name.includes('-plaza:') || obj.name.includes('-road:'))) {
        obj.geometry.dispose();
      }
    });
    this.group.remove(group);
    this.siteGroups.delete(siteId);
  }

  private evictUnusedCachedAssets(): void {
    evictUnusedTerraConaAssets(this.cache, this.cityGroups, this.siteGroups, this.customGroup, AtlasThreeTerraConaLayer.MAX_CACHED_ASSETS, this.cityBlueprint.group);
  }

  private async loadAsset(assetId: string, lod: 'game' | 'lod1'): Promise<LoadedAsset | null> {
    if (this.disposed) return null;
    const cacheKey = `${assetId}:${lod}`;
    const hit = this.cache.get(cacheKey);
    if (hit) {
      // Touch entry to maintain true LRU order in Map iteration.
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, hit);
      return hit;
    }
    const pending = this.inflight.get(cacheKey);
    if (pending) return pending;
    const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
    if (!def) return null;
    const url = lod === 'game' ? def.gameUrl : def.lod1Url;
    const task = this.ensureLoader()
      .then((loader) => loader.loadAsync(url))
      .then((gltf) => {
        const rawGeosToDispose: THREE.BufferGeometry[] = [];
        const rawMatsToDispose: THREE.Material[] = [];
        if (this.disposed) {
          disposeRawGltfScene(gltf.scene);
          return null;
        }
        const rawParts: RawPart[] = [];
        gltf.scene.updateWorldMatrix(true, true);
        gltf.scene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const geometry = obj.geometry.clone();
          dequantizeGeometryToFloat32(geometry);
          geometry.applyMatrix4(obj.matrixWorld);
          if (!geometry.getAttribute('normal')) {
            geometry.computeVertexNormals();
          }
          const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          rawGeosToDispose.push(obj.geometry);
          if (Array.isArray(obj.material)) {
            if (obj.material[0]) rawMatsToDispose.push(obj.material[0]);
            // Avoid disposing textures shared with slot 0; dispose material wrapper only.
            const unused = obj.material.slice(1).filter(Boolean);
            if (unused.length > 0) disposeMaterialList(unused, false);
          } else if (obj.material) {
            rawMatsToDispose.push(obj.material);
          }
          if (!mat) {
            geometry.dispose();
            return;
          }
          rawParts.push({ geometry, sourceMat: mat });
        });
        const merged = mergeRawParts(rawParts);
        // Dispose original GLTF scene geometries & raw materials (textures stay referenced by tuned clones).
        for (const g of rawGeosToDispose) g.dispose();
        disposeMaterialList(rawMatsToDispose, false);
        if (merged.length === 0) return null;

        const maxHorizRadius = normalizeMergedAssetParts(merged, def.role);
        const asset: LoadedAsset = {
          parts: merged,
          maxHorizRadius,
        };
        this.cache.set(cacheKey, asset);
        return asset;
      })
      .catch((err: unknown) => {
        if (!this.disposed) {
          console.error('[atlas] Terra Cona GLB load failed', url, err);
        }
        return null;
      })
      .finally(() => {
        this.inflight.delete(cacheKey);
      });
    this.inflight.set(cacheKey, task);
    return task;
  }

  private disposeCity(capital: string, group: THREE.Group, rebuild = true): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      else if (obj instanceof THREE.Mesh && /-(plaza|road|apron|canal|wall):/.test(obj.name)) obj.geometry.dispose();
    });
    this.group.remove(group);
    this.cityGroups.delete(capital);
    this.cityAnchors.delete(capital);
    if (rebuild) { this.rebuildPickableMeshes(); this.refreshHoveredRing(); this.refreshSelectedRing(); }
  }

  private disposeForests(): void {
    if (this.forestGroup) { disposeTerraConaForestGroup(this.forestGroup); this.group.remove(this.forestGroup); this.forestGroup = null; }
    this.lastForestKey = '';
  }

    private syncRegionalForests(input: AtlasThreeTerraConaSyncInput, mapStyle: TerraConaMapStyle, terrainRev: string): number {
    return syncTerraConaRegionalForests(this.mountCtx(), input, mapStyle, terrainRev);
  }

  private clearCities(keepCityBlueprint = false): void {
    this.disposeForests();
    if (!keepCityBlueprint) this.cityBlueprint.clear();
    this.lastSampleGroundY = null;
    for (const [capital, group] of [...this.cityGroups.entries()]) {
      this.disposeCity(capital, group, false);
    }
    for (const [siteId, group] of [...this.siteGroups.entries()]) {
      this.disposeSite(siteId, group);
    }
    if (this.customGroup) {
      this.customGroup.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      this.group.remove(this.customGroup);
      this.customGroup = null;
    }
    this.cityAnchors.clear();
    this.pickableMeshes.length = 0;
    this.hoveredCapital = null;
    this.hoveredBuildingId = null;
    this.selectedCapital = null;
    this.selectedBuildingId = null;
    this.activeSettlementTransform = null;
    if (this.hoverRing) this.hoverRing.visible = false;
    if (this.selectedRing) this.selectedRing.visible = false;
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts:11

```ts
export const TERRAIN_BAKE_COAST_MAX_WU = 24;
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts:12

```ts
export const TERRAIN_BAKE_CHUNK_COAST_MAX_WU = 18;
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts:13

```ts
export const TERRAIN_BAKE_HORIZON_RADIUS_CELLS = 4;
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts:14

```ts
export const TERRAIN_BAKE_HALO_TEXELS = 20;
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts:16

```ts
export type TerrainPixelRect = {
  readonly minCol: number;
  readonly minRow: number;
  readonly maxCol: number;
  readonly maxRow: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts:23

```ts
export type TerrainHeightTexBakeStats = {
  readonly rebakedPixels: number;
  readonly totalPixels: number;
  readonly isIncremental: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts:109

```ts
export function bakeTerrainChunkSurfaceChannels(params: {
  readonly heights: ArrayLike<number>;
  readonly resolution: number;
  readonly stepX: number;
  readonly stepZ: number;
  readonly waterLevel: number;
  readonly sunDir?: readonly [number, number, number];
  readonly sampleOutside?: (c: number, r: number) => number;
}): Float32Array {
  const { heights, resolution: res, sampleOutside } = params;
  const waterLevel = finiteOr(params.waterLevel, 0);
  const stepX = Math.max(1e-3, finiteOr(params.stepX, 1));
  const stepZ = Math.max(1e-3, finiteOr(params.stepZ, 1));
  const avgStep = 0.5 * (stepX + stepZ);
  const stride = res + 1;
  const count = stride * stride;
  const out = new Float32Array(count * 3);

  const hAt = (c: number, r: number): number => {
    if (c >= 0 && c <= res && r >= 0 && r <= res) {
      return finiteOr(heights[r * stride + c], 0);
    }
    if (sampleOutside) return finiteOr(sampleOutside(c, r), 0);
    const cc = Math.max(0, Math.min(res, c));
    const cr = Math.max(0, Math.min(res, r));
    return finiteOr(heights[cr * stride + cc], 0);
  };

  // 1) Cross-chunk padded height + SDF cache so inland/coastal borders have ZERO SDF seam
  //    and every outside height sample is fetched AT MOST ONCE (never re-sampled in the 8-dir AO march).
  //    Preserve full world-space SDF radius on fine chunks (cap 64 covers down to ~0.28 wu/cell).
  const minStep = Math.min(stepX, stepZ);
  const maxHorizonRadius = TERRAIN_BAKE_HORIZON_RADIUS_CELLS;
  const sdfPad = sampleOutside
    ? Math.max(1, Math.min(64, Math.ceil(TERRAIN_BAKE_CHUNK_COAST_MAX_WU / minStep) + 1))
    : 0;
  const pad = Math.max(sdfPad, sampleOutside ? maxHorizonRadius : 0);
  const padW = stride + pad * 2;
  const padCount = padW * padW;
  const scratch = ensureScratch(padCount);
  const hBuf = scratch.h;
  const landDist = scratch.land;
  const seaDist = scratch.sea;
  const BIG = 1e6;
  const diag = Math.hypot(stepX, stepZ);

  for (let pr = 0; pr < padW; pr += 1) {
    const r = pr - pad;
    const rowOff = pr * padW;
    for (let pc = 0; pc < padW; pc += 1) {
      const c = pc - pad;
      const h = hAt(c, r);
      const isLand = h >= waterLevel;
      const idx = rowOff + pc;
      hBuf[idx] = h;
      landDist[idx] = isLand ? BIG : 0;
      seaDist[idx] = isLand ? 0 : BIG;
    }
  }
  sweepChamfer(landDist, padW, padW, stepX, stepZ, diag);
  sweepChamfer(seaDist, padW, padW, stepX, stepZ, diag);

  const invCoastMax = 1 / TERRAIN_BAKE_CHUNK_COAST_MAX_WU;
  const subCellOffset = 0.5 * minStep;
  const hCached = (c: number, r: number): number => {
    const pc = Math.max(0, Math.min(padW - 1, c + pad));
    const pr = Math.max(0, Math.min(padW - 1, r + pad));
    return hBuf[pr * padW + pc]!;
  };

  for (let r = 0; r <= res; r += 1) {
    const pRowOff = (r + pad) * padW;
    for (let c = 0; c <= res; c += 1) {
      const idx = r * stride + c;
      const pIdx = pRowOff + (c + pad);
      const h0 = hBuf[pIdx]!;
      const hL = hCached(c - 1, r);
      const hR = hCached(c + 1, r);
      const hU = hCached(c, r - 1);
      const hD = hCached(c, r + 1);

      // 8-direction integer-ring horizon occlusion (time-independent ambient darkening)
      let occSum = 0;
      for (let d = 0; d < EIGHT_GRID_DIRS.length; d += 1) {
        const [dx, dz] = EIGHT_GRID_DIRS[d]!;
        let maxSin = 0;
        for (let step = 1; step <= maxHorizonRadius; step += 1) {
          const sc = c + dx * step;
          const sr = r + dz * step;
          const hs = hCached(sc, sr);
          const dh = hs - h0;
          if (dh > 0) {
            const distWu = Math.max(avgStep * 0.5, Math.hypot((sc - c) * stepX, (sr - r) * stepZ));
            const sinAngle = dh / Math.hypot(distWu, dh);
            if (sinAngle > maxSin) maxSin = sinAngle;
          }
        }
        occSum += maxSin;
      }
      const horizonAo = Math.max(0.35, Math.min(1, 1 - (occSum / EIGHT_GRID_DIRS.length) * 0.92));

      // Signed coastline distance normalized to [-1, 1] with sub-cell crossing offset
      const isLand = h0 >= waterLevel;
      const dRaw = isLand ? landDist[pIdx]! : seaDist[pIdx]!;
      const rawDist = dRaw >= BIG * 0.5 ? (isLand ? BIG : -BIG) : isLand ? Math.max(0, dRaw - subCellOffset) : -Math.max(0, dRaw - subCellOffset);
      const coastNorm =
        rawDist >= BIG * 0.5
          ? 1
          : rawDist <= -BIG * 0.5
            ? -1
            : Math.max(-1, Math.min(1, rawDist * invCoastMax));

      // Local Laplacian cavity (`0.5` flat, `< 0.5` concave hollow/crater, `> 0.5` ridge)
      const avgNeighbors =
        0.25 * (hL + hR + hU + hD) * 0.65 +
        0.25 * (hCached(c - 1, r - 1) + hCached(c + 1, r - 1) + hCached(c - 1, r + 1) + hCached(c + 1, r + 1)) * 0.35;
      const lap = (h0 - avgNeighbors) / Math.max(0.5, avgStep);
      const cavity = Math.max(0, Math.min(1, 0.5 + Math.max(-0.5, Math.min(0.5, lap * 0.85))));

      const o = idx * 3;
      out[o] = horizonAo;
      out[o + 1] = coastNorm;
      out[o + 2] = cavity;
    }
  }
  return out;
}
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts:241

```ts
export function worldBoundsToDirtyPixelRect(params: {
  readonly dirtyWorldBounds: {
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  };
  readonly textureBounds: {
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  };
  readonly width: number;
  readonly height: number;
  readonly haloTexels?: number;
}): TerrainPixelRect | null {
  const { dirtyWorldBounds: d, textureBounds: b, width, height } = params;
  if (width <= 0 || height <= 0) return null;
  if (
    !Number.isFinite(d.minX) ||
    !Number.isFinite(d.maxX) ||
    !Number.isFinite(d.minZ) ||
    !Number.isFinite(d.maxZ)
  ) {
    return null;
  }
  const halo = Math.max(0, Math.floor(params.haloTexels ?? TERRAIN_BAKE_HALO_TEXELS));
  const spanX = Math.max(1e-3, b.maxX - b.minX);
  const spanZ = Math.max(1e-3, b.maxZ - b.minZ);
  const rawMinCol = Math.floor(((d.minX - b.minX) / spanX) * width) - halo;
  const rawMaxCol = Math.ceil(((d.maxX - b.minX) / spanX) * width) + halo;
  const rawMinRow = Math.floor(((d.minZ - b.minZ) / spanZ) * height) - halo;
  const rawMaxRow = Math.ceil(((d.maxZ - b.minZ) / spanZ) * height) + halo;
  if (rawMaxCol < 0 || rawMinCol >= width || rawMaxRow < 0 || rawMinRow >= height) {
    return null;
  }
  return {
    minCol: Math.max(0, Math.min(width - 1, rawMinCol)),
    maxCol: Math.max(0, Math.min(width - 1, rawMaxCol)),
    minRow: Math.max(0, Math.min(height - 1, rawMinRow)),
    maxRow: Math.max(0, Math.min(height - 1, rawMaxRow)),
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts:295

```ts
export function bakeWorldHeightTexDerivedChannels(params: {
  readonly rgba: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly heightMin: number;
  readonly heightMax: number;
  readonly waterLevel: number;
  readonly stepX: number;
  readonly stepZ: number;
  readonly dirtyRect?: TerrainPixelRect | null;
}): TerrainHeightTexBakeStats {
  const { rgba, width, height, heightMin, heightMax } = params;
  const waterLevel = finiteOr(params.waterLevel, 0);
  const stepX = Math.max(1e-3, finiteOr(params.stepX, 1));
  const stepZ = Math.max(1e-3, finiteOr(params.stepZ, 1));
  const minStep = Math.min(stepX, stepZ);
  const diag = Math.hypot(stepX, stepZ);
  const totalPixels = width * height;
  const sdfHalo = Math.ceil(TERRAIN_BAKE_COAST_MAX_WU / minStep) + 2;

  let writeRect: TerrainPixelRect;
  let computeRect: TerrainPixelRect;
  let isIncremental = false;

  if (params.dirtyRect) {
    const dr = params.dirtyRect;
    writeRect = {
      minCol: Math.max(0, dr.minCol - sdfHalo),
      minRow: Math.max(0, dr.minRow - sdfHalo),
      maxCol: Math.min(width - 1, dr.maxCol + sdfHalo),
      maxRow: Math.min(height - 1, dr.maxRow + sdfHalo),
    };
    const writeArea = (writeRect.maxCol - writeRect.minCol + 1) * (writeRect.maxRow - writeRect.minRow + 1);
    if (writeArea < totalPixels * 0.75) {
      isIncremental = true;
      computeRect = {
        minCol: Math.max(0, writeRect.minCol - sdfHalo),
        minRow: Math.max(0, writeRect.minRow - sdfHalo),
        maxCol: Math.min(width - 1, writeRect.maxCol + sdfHalo),
        maxRow: Math.min(height - 1, writeRect.maxRow + sdfHalo),
      };
    } else {
      writeRect = { minCol: 0, minRow: 0, maxCol: width - 1, maxRow: height - 1 };
      computeRect = writeRect;
    }
  } else {
    writeRect = { minCol: 0, minRow: 0, maxCol: width - 1, maxRow: height - 1 };
    computeRect = writeRect;
  }

  const subW = Math.max(1, computeRect.maxCol - computeRect.minCol + 1);
  const subH = Math.max(1, computeRect.maxRow - computeRect.minRow + 1);
  const subCount = subW * subH;
  const inv255 = 1 / 255;
  const hRange = heightMax - heightMin;

  const scratch = ensureScratch(subCount);
  const hBuf = scratch.h;
  const landDist = scratch.land;
  const seaDist = scratch.sea;
  const BIG = 1e6;

  for (let sr = 0; sr < subH; sr += 1) {
    const row = computeRect.minRow + sr;
    const rowOff = row * width;
    const sRowOff = sr * subW;
    for (let sc = 0; sc < subW; sc += 1) {
      const col = computeRect.minCol + sc;
      const hNorm = (rgba[(rowOff + col) * 4] ?? 0) * inv255;
      const h = heightMin + hNorm * hRange;
      const si = sRowOff + sc;
      hBuf[si] = h;
      const isLand = h >= waterLevel;
      landDist[si] = isLand ? BIG : 0;
      seaDist[si] = isLand ? 0 : BIG;
    }
  }

  sweepChamfer(landDist, subW, subH, stepX, stepZ, diag);
  sweepChamfer(seaDist, subW, subH, stepX, stepZ, diag);

  const sunLen = Math.hypot(DEFAULT_SUN_DIR[0], DEFAULT_SUN_DIR[1], DEFAULT_SUN_DIR[2]) || 1;
  const sx = DEFAULT_SUN_DIR[0] / sunLen;
  const sy = DEFAULT_SUN_DIR[1] / sunLen;
  const sz = DEFAULT_SUN_DIR[2] / sunLen;
  const invMax = 1 / TERRAIN_BAKE_COAST_MAX_WU;
  const inv2StepX = 1 / (2 * stepX);
  const inv2StepZ = 1 / (2 * stepZ);

  const readFullH = (c: number, r: number): number => {
    const cc = Math.max(0, Math.min(width - 1, c));
    const rr = Math.max(0, Math.min(height - 1, r));
    return heightMin + (rgba[(rr * width + cc) * 4] ?? 0) * inv255 * hRange;
  };

  let rebakedPixels = 0;
  for (let row = writeRect.minRow; row <= writeRect.maxRow; row += 1) {
    const sr = row - computeRect.minRow;
    const sRowOff = sr * subW;
    const rowOff = row * width;
    for (let col = writeRect.minCol; col <= writeRect.maxCol; col += 1) {
      const sc = col - computeRect.minCol;
      const si = sRowOff + sc;
      const isLand = hBuf[si]! >= waterLevel;
      const rawDist = isLand ? landDist[si]! : -seaDist[si]!;
      const distNorm =
        rawDist >= BIG * 0.5
          ? 1
          : rawDist <= -BIG * 0.5
            ? -1
            : Math.max(-1, Math.min(1, rawDist * invMax));
      const gByte = Math.max(0, Math.min(255, Math.round((distNorm * 0.5 + 0.5) * 255)));

      // Anisotropic slope sampled from full rgba so zero normal seam occurs at writeRect edges
      const hL = readFullH(col - 1, row);
      const hR = readFullH(col + 1, row);
      const hU = readFullH(col, row - 1);
      const hD = readFullH(col, row + 1);
      const nx = (hL - hR) * inv2StepX;
      const nz = (hU - hD) * inv2StepZ;
      const nLen = Math.hypot(nx, 1, nz) || 1;
      const ndl = Math.max(0, (nx / nLen) * sx + (1 / nLen) * sy + (nz / nLen) * sz);
      const bByte = Math.max(0, Math.min(255, Math.round((0.5 + 0.5 * ndl) * 255)));

      const off = (rowOff + col) * 4;
      rgba[off + 1] = gByte;
      rgba[off + 2] = bByte;
      rgba[off + 3] = 255;
      rebakedPixels += 1;
    }
  }
  return {
    rebakedPixels,
    totalPixels,
    isIncremental,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-brush.ts:11

```ts
export type AtlasThreeTerrainBrushSpec = {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly strength: number;
  readonly mode: AtlasTerrainSculptMode;
  readonly active?: boolean;
  readonly sampleY?: (wx: number, wz: number) => number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-brush.ts:136

```ts
export class AtlasThreeTerrainBrushOverlay {
  readonly group = new THREE.Group();
  private readonly outerRingBuf = buildRingGeo();
  private readonly innerRingBuf = buildRingGeo();
  private readonly discBuf = buildDiscGeo();
  private readonly outerRingMat: THREE.MeshBasicMaterial;
  private readonly innerRingMat: THREE.MeshBasicMaterial;
  private readonly discMat: THREE.MeshBasicMaterial;
  private readonly arrowGroup = new THREE.Group();
  private readonly shaftGeo: THREE.CylinderGeometry;
  private readonly headGeo: THREE.ConeGeometry;
  private readonly arrowMat: THREE.MeshBasicMaterial;
  private readonly shaftMesh: THREE.Mesh;
  private readonly headMesh: THREE.Mesh;
  private readonly levelPlateGeo: THREE.CylinderGeometry;
  private readonly levelPlateMat: THREE.MeshBasicMaterial;
  private readonly levelPlateMesh: THREE.Mesh;
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terrain-brush-overlay';
    this.group.visible = false;

    this.outerRingMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.raise,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: false,
    });
    const outerMesh = new THREE.Mesh(this.outerRingBuf.geo, this.outerRingMat);
    outerMesh.renderOrder = 92;
    outerMesh.frustumCulled = false;

    this.innerRingMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.raise,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      depthTest: false,
    });
    const innerMesh = new THREE.Mesh(this.innerRingBuf.geo, this.innerRingMat);
    innerMesh.renderOrder = 91;
    innerMesh.frustumCulled = false;

    this.discMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.raise,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const discMesh = new THREE.Mesh(this.discBuf.geo, this.discMat);
    discMesh.renderOrder = 90;
    discMesh.frustumCulled = false;

    this.shaftGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 10);
    this.headGeo = new THREE.ConeGeometry(0.46, 1, 12);
    this.arrowMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.raise,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: false,
    });
    this.shaftMesh = new THREE.Mesh(this.shaftGeo, this.arrowMat);
    this.headMesh = new THREE.Mesh(this.headGeo, this.arrowMat);
    this.arrowGroup.add(this.shaftMesh, this.headMesh);
    this.arrowGroup.renderOrder = 94;

    this.levelPlateGeo = new THREE.CylinderGeometry(1, 1, 0.18, 24);
    this.levelPlateMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.flatten,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      depthTest: false,
    });
    this.levelPlateMesh = new THREE.Mesh(this.levelPlateGeo, this.levelPlateMat);
    this.levelPlateMesh.renderOrder = 93;

    this.group.add(discMesh, innerMesh, outerMesh, this.arrowGroup, this.levelPlateMesh);
  }

  update(
    spec: AtlasThreeTerrainBrushSpec | null,
    sampleY: (wx: number, wz: number) => number,
  ): void {
    if (this.disposed) return;
    if (!spec || !Number.isFinite(spec.x) || !Number.isFinite(spec.z) || spec.radius <= 0) {
      this.group.visible = false;
      return;
    }
    const r = Math.max(2, spec.radius);
    // UI slider `sculptStrength` spans 0.5..10.0 (default 3.2).
    const normStrength = Math.max(0.05, Math.min(1, spec.strength / 10));
    const color = MODE_COLORS[spec.mode] ?? MODE_COLORS.raise;
    const lift = Math.max(0.45, Math.min(1.8, r * 0.018));
    const outerThick = Math.max(0.6, Math.min(r * 0.075, 4.2));
    const innerR = r * (spec.mode === 'smooth' ? 0.52 : 0.22 + 0.5 * normStrength);
    const innerThick = Math.max(0.42, outerThick * 0.72);

    this.outerRingMat.color.setHex(color);
    this.outerRingMat.opacity = spec.active ? 1.0 : 0.9;
    this.innerRingMat.color.setHex(color);
    this.innerRingMat.opacity = spec.active ? 0.9 : 0.45 + 0.4 * normStrength;
    this.discMat.color.setHex(color);
    this.discMat.opacity = (spec.active ? 0.14 : 0.08) + 0.28 * normStrength;
    this.arrowMat.color.setHex(color);

    writeTerrainRing(
      this.outerRingBuf.pos, this.outerRingBuf.geo, spec.x, spec.z,
      Math.max(0.5, r - outerThick), r, lift, sampleY,
    );
    writeTerrainRing(
      this.innerRingBuf.pos, this.innerRingBuf.geo, spec.x, spec.z,
      Math.max(0.2, innerR - innerThick), innerR, lift + 0.08, sampleY,
    );
    writeTerrainDisc(
      this.discBuf.pos, this.discBuf.geo, spec.x, spec.z,
      r - outerThick * 0.5, lift * 0.65, sampleY,
    );

    const centerY = sampleY(spec.x, spec.z) + lift;
    if (spec.mode === 'raise' || spec.mode === 'lower') {
      const arrowH = Math.max(6, Math.min(48, r * 0.34)) * (0.45 + 1.15 * normStrength);
      const shaftH = arrowH * 0.62;
      const headH = arrowH * 0.38;
      const rad = Math.max(0.95, Math.min(4.8, r * 0.06));
      this.arrowGroup.visible = true;
      this.levelPlateMesh.visible = true;
      this.levelPlateMat.color.setHex(color);
      this.levelPlateMesh.position.set(spec.x, centerY + 0.12, spec.z);
      const baseR = Math.max(1.2, Math.min(6.0, r * 0.065));
      this.levelPlateMesh.scale.set(baseR, 1, baseR);
      this.arrowGroup.position.set(spec.x, centerY, spec.z);
      if (spec.mode === 'raise') {
        this.shaftMesh.scale.set(rad, shaftH, rad);
        this.shaftMesh.position.set(0, shaftH * 0.5, 0);
        this.headMesh.scale.set(rad * 1.45, headH, rad * 1.45);
        this.headMesh.position.set(0, shaftH + headH * 0.5, 0);
        this.headMesh.rotation.set(0, 0, 0);
      } else {
        this.shaftMesh.scale.set(rad, shaftH, rad);
        this.shaftMesh.position.set(0, headH + shaftH * 0.5 + 1.0, 0);
        this.headMesh.scale.set(rad * 1.45, headH, rad * 1.45);
        this.headMesh.position.set(0, headH * 0.5 + 1.0, 0);
        this.headMesh.rotation.set(Math.PI, 0, 0);
      }
    } else if (spec.mode === 'flatten') {
      const plateR = Math.max(1.8, Math.min(r * 0.32, 18)) * (0.6 + 0.5 * normStrength);
      this.arrowGroup.visible = false;
      this.levelPlateMesh.visible = true;
      this.levelPlateMat.color.setHex(color);
      this.levelPlateMesh.position.set(spec.x, centerY + 0.45, spec.z);
      this.levelPlateMesh.scale.set(plateR, 1, plateR);
    } else {
      this.arrowGroup.visible = false;
      this.levelPlateMesh.visible = false;
    }
    this.group.visible = true;
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.outerRingBuf.geo.dispose();
    this.innerRingBuf.geo.dispose();
    this.discBuf.geo.dispose();
    this.shaftGeo.dispose();
    this.headGeo.dispose();
    this.levelPlateGeo.dispose();
    this.outerRingMat.dispose();
    this.innerRingMat.dispose();
    this.discMat.dispose();
    this.arrowMat.dispose();
    this.levelPlateMat.dispose();
    this.group.clear();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts:47

```ts
export function enhanceWorldTerrainMaterial(
  base: THREE.MeshStandardMaterial,
  fallbackMask?: TerrainFallbackMask,
  presetId: AtlasGraphicsPresetId = 'balanced',
  terraCona?: TerraConaTerrainUniforms,
): THREE.MeshStandardMaterial {
  const mat = base.clone();
  mat.vertexColors = true;
  const enableDetailShader = resolveAtlasMaterialQualityTier(presetId).enableTerrainDetailShader;
  if (terraCona) {
    // Clear inherited base grass maps so Terra Cona binds its own multi-layer PBR albedo,
    // normal & roughness uniforms cleanly within the 16-unit WebGL2 fragment sampler budget
    // (worst-case high LOD0: 9 custom + 1 fallbackHeight + 1 cloudShadow + 1 PMREM + 3 CSM = 15/16).
    mat.map = null;
    mat.normalMap = null;
    mat.roughnessMap = null;
    mat.envMapIntensity = 1.05;
  } else if (base.normalMap || base.roughnessMap) {
    mat.normalMap = base.normalMap;
    mat.roughnessMap = base.roughnessMap;
  }
  mat.roughness = 0.88;
  mat.metalness = 0.0;
  if (!enableDetailShader && !fallbackMask && !terraCona) {
    return mat;
  }
  mat.onBeforeCompile = (shader) => {
    if (terraCona) {
      shader.uniforms.uTerraConaActive = terraCona.active;
      shader.uniforms.uTerraConaSpan = terraCona.span;
      shader.uniforms.uTerraConaCityHub = terraCona.cityHub;
      shader.uniforms.uTerraConaCityGroundTint = terraCona.cityGroundTint;
      shader.uniforms.uTerraConaPolitical = terraCona.political;
      shader.uniforms.uTerraConaPoliticalMap = terraCona.politicalMap;
      shader.uniforms.uTerraConaPoliticalReady = terraCona.politicalReady;
      shader.uniforms.uPbrGrass = terraCona.pbrGrass;
      shader.uniforms.uPbrForest = terraCona.pbrForest;
      shader.uniforms.uPbrSand = terraCona.pbrSand;
      shader.uniforms.uPbrRock = terraCona.pbrRock;
      shader.uniforms.uPbrCobble = terraCona.pbrCobble;
      shader.uniforms.uPbrGroundNor = terraCona.pbrGroundNor;
      shader.uniforms.uPbrRockNor = terraCona.pbrRockNor;
      shader.uniforms.uPbrGroundRough = terraCona.pbrGroundRough;
      shader.uniforms.uTerrainSunDir = terraCona.sunDir;
      shader.uniforms.uTerrainRimColor = terraCona.rimColor;
      shader.uniforms.uPbrReady = terraCona.pbrReady;
    }
    if (enableDetailShader || terraCona) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;
varying vec3 vAtlasWorldNormal;
varying vec3 vAtlasVertColor;
varying vec2 vAtlasWpW;
attribute vec3 aTerrainBake;
varying vec3 vAtlasBake;
float atlasVHash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float atlasVVNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(atlasVHash2(i), atlasVHash2(i + vec2(1.0, 0.0)), u.x),
    mix(atlasVHash2(i + vec2(0.0, 1.0)), atlasVHash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 atlasWp = modelMatrix * vec4(transformed, 1.0);
vAtlasWorldPos = atlasWp.xyz;
vAtlasWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
vec2 atlasVwarp = vec2(atlasVVNoise(atlasWp.xz * 0.015 + vec2(1.3, 4.7)), atlasVVNoise(atlasWp.xz * 0.015 + vec2(6.2, -3.1))) - 0.5;
vAtlasWpW = atlasWp.xz + atlasVwarp * 22.0;
vAtlasBake = aTerrainBake;
#ifdef USE_COLOR
vAtlasVertColor = color.rgb;
#else
vAtlasVertColor = vec3(1.0);
#endif`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;
varying vec3 vAtlasWorldNormal;
varying vec3 vAtlasVertColor;
varying vec2 vAtlasWpW;
varying vec3 vAtlasBake;
${terraCona ? `uniform float uTerraConaActive;
uniform float uTerraConaSpan;
uniform vec4 uTerraConaCityHub;
uniform vec3 uTerraConaCityGroundTint;
uniform float uTerraConaPolitical;
uniform sampler2D uTerraConaPoliticalMap;
uniform float uTerraConaPoliticalReady;
uniform sampler2D uPbrGrass;
uniform sampler2D uPbrForest;
uniform sampler2D uPbrSand;
uniform sampler2D uPbrRock;
uniform sampler2D uPbrCobble;
uniform sampler2D uPbrGroundNor;
uniform sampler2D uPbrRockNor;
uniform sampler2D uPbrGroundRough;
uniform vec3 uTerrainSunDir;
uniform vec3 uTerrainRimColor;
uniform float uPbrReady;` : ''}
float atlasHash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float atlasVNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(atlasHash2(i), atlasHash2(i + vec2(1.0, 0.0)), u.x),
    mix(atlasHash2(i + vec2(0.0, 1.0)), atlasHash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
const mat2 ATLAS_ROT = mat2(0.80, 0.60, -0.60, 0.80);
float atlasRotFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  vec2 q = p;
  for (int i = 0; i < 3; i++) {
    v += a * atlasVNoise(q);
    q = ATLAS_ROT * q * 2.07 + vec2(13.7, -7.3);
    a *= 0.48;
  }
  return v;
}
vec3 sampleDualScale(sampler2D tex, vec2 wp, float freq, float mixFactor) {
  vec3 a = texture2D(tex, wp * freq).rgb;
  vec3 b = texture2D(tex, (ATLAS_ROT * wp) * (freq * 0.41) + vec2(0.37, 0.61)).rgb;
  return mix(a, b, clamp(mixFactor, 0.0, 1.0));
}
vec3 sampleTriplanar(sampler2D tex, vec3 wpos, vec3 wnorm, float freq) {
  vec3 w = pow(max(abs(wnorm), vec3(0.0001)), vec3(4.0));
  w /= max(w.x + w.y + w.z, 1e-4);
  vec3 sx = texture2D(tex, wpos.zy * freq).rgb;
  vec3 sy = texture2D(tex, wpos.xz * freq).rgb;
  vec3 sz = texture2D(tex, wpos.xy * freq).rgb;
  return sx * w.x + sy * w.y + sz * w.z;
}
${buildSolavisTerrainScreeGlsl()}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{
  vec2 wp = vAtlasWorldPos.xz;
  float wy = vAtlasWorldPos.y;
  float slopeAmt = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
  ${!enableDetailShader && terraCona ? `if (uTerraConaActive > 0.5) {
    if (uTerraConaPolitical > 0.5 && uTerraConaPoliticalReady > 0.5) {
      if (wy <= 0.015) {
        diffuseColor.rgb = vec3(0.13, 0.30, 0.44);
      } else if (wp.x >= 0.0 && wp.x <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)} && wp.y >= 0.0 && wp.y <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}) {
        vec2 pUv = (clamp(wp / ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}, 0.0, 1.0) * (${(TERRA_CONA_POLITICAL_MAP_SIZE - 1).toFixed(1)} / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)})) + (0.5 / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)});
        diffuseColor.rgb = texture2D(uTerraConaPoliticalMap, pUv).rgb * (0.86 + 0.14 * clamp(vAtlasWorldNormal.y, 0.0, 1.0));
      } else {
        float inkEdge = 1.0 - smoothstep(0.0, 1.6, wy);
        diffuseColor.rgb = mix(vec3(0.56, 0.52, 0.39), vec3(0.08, 0.13, 0.19), inkEdge * 0.68);
      }
    } else {
      float coastBandL = 1.0 - smoothstep(0.0, 1.35, wy);
      float cliffMaskL = smoothstep(0.20, 0.46, slopeAmt);
      float isTomarakL = 1.0 - smoothstep(${TOMARAK_R0}, ${TOMARAK_R1}, length(wp - vec2(${TOMARAK_X}, ${TOMARAK_Z})));
      float fusaiNoiseL = atlasVNoise(wp * 0.09 + vec2(4.2, -3.1)) * 0.65 + atlasVNoise(wp * 0.24) * 0.35;
      float fusaiDistL = length(wp - vec2(${FUSAI_X}, ${FUSAI_Z})) + (fusaiNoiseL - 0.5) * 18.0;
      float isFusaiL = (1.0 - smoothstep(${FUSAI_R0}, ${FUSAI_R1}, fusaiDistL)) * smoothstep(1.2, 7.5, wy);
      float isVolcL = clamp(max(isTomarakL, isFusaiL), 0.0, 1.0);
      float snowMaskL = smoothstep(26.0, 38.0, wy) * (1.0 - smoothstep(0.26, 0.44, slopeAmt)) * (1.0 - isVolcL);
      vec3 colL = vAtlasVertColor;
      colL = mix(colL, vec3(0.32, 0.34, 0.34), cliffMaskL * 0.72);
      colL = mix(colL, vec3(0.11, 0.10, 0.095), isVolcL * smoothstep(3.0, 22.0, wy) * 0.96);
      colL = mix(colL, vec3(0.84, 0.89, 0.94), snowMaskL * 0.88);
      colL = mix(colL, vec3(0.68, 0.58, 0.38), coastBandL * 0.55 * step(-0.05, wy));
      diffuseColor.rgb = colL;
    }
  }` : enableDetailShader ? `
  ${terraCona ? `if (uTerraConaActive > 0.5 && uTerraConaPolitical > 0.5 && uTerraConaPoliticalReady > 0.5) {
    if (wy <= 0.015) {
      diffuseColor.rgb = vec3(0.13, 0.30, 0.44);
    } else if (wp.x >= 0.0 && wp.x <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)} && wp.y >= 0.0 && wp.y <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}) {
      vec2 pUv = (clamp(wp / ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}, 0.0, 1.0) * (${(TERRA_CONA_POLITICAL_MAP_SIZE - 1).toFixed(1)} / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)})) + (0.5 / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)});
      vec3 polCol = texture2D(uTerraConaPoliticalMap, pUv).rgb;
      diffuseColor.rgb = polCol * (0.86 + 0.14 * clamp(vAtlasWorldNormal.y, 0.0, 1.0));
    } else {
      float inkEdge = 1.0 - smoothstep(0.0, 1.6, wy);
      diffuseColor.rgb = mix(vec3(0.56, 0.52, 0.39), vec3(0.08, 0.13, 0.19), inkEdge * 0.68);
    }
  } else` : ''}
  {
  vec2 wpW = vAtlasWpW;
  vec2 warp = (wpW - wp) * (1.0 / 22.0);
  float macro = atlasRotFbm(wpW * 0.009 + vec2(3.7, -2.1));
  float mid = atlasRotFbm(ATLAS_ROT * wpW * 0.068 + vec2(-5.2, 8.4));
  float micro = atlasRotFbm(ATLAS_ROT * wp * 0.72 + warp * 2.2);
  ${terraCona ? `if (uTerraConaActive > 0.5) {
    if (wy <= -0.05) {
      diffuseColor.rgb = mix(vec3(0.018, 0.085, 0.145), vec3(0.28, 0.25, 0.16), smoothstep(-3.8, -0.1, wy) * 0.72) * (0.86 + 0.18 * macro);
    } else {
      float fine = atlasVNoise(ATLAS_ROT * wp * 3.6 + vec2(-3.1, 7.2));
      vec3 vCol = vAtlasVertColor;
      float vLum = dot(vCol, vec3(0.299, 0.587, 0.114));
      float vChroma = max(vCol.r, max(vCol.g, vCol.b)) - min(vCol.r, min(vCol.g, vCol.b));

      float isForest = smoothstep(0.005, 0.055, vCol.g - max(vCol.r, vCol.b)) * (1.0 - smoothstep(0.14, 0.28, vLum));
      float isMeadow = smoothstep(0.015, 0.10, vCol.g - max(vCol.r * 0.95, vCol.b)) * smoothstep(0.12, 0.28, vLum);
      float isSand = smoothstep(0.04, 0.22, vCol.r - vCol.b) * smoothstep(0.20, 0.44, vCol.g) * smoothstep(0.28, 0.50, vLum);
      float isSoil = smoothstep(0.04, 0.16, vCol.r - vCol.b) * (1.0 - smoothstep(0.20, 0.38, vLum));
      float isSwamp = smoothstep(0.005, 0.05, vCol.g - vCol.b) * (1.0 - smoothstep(0.09, 0.18, vLum)) * (1.0 - smoothstep(3.0, 10.0, wy));
      float isPaintedRock = (1.0 - smoothstep(0.03, 0.09, vChroma)) * smoothstep(0.15, 0.22, vLum) * (1.0 - smoothstep(0.30, 0.42, vLum));
      float isCliff = smoothstep(0.12, 0.34, slopeAmt);
      float isRock = clamp(max(isCliff + smoothstep(18.0, 29.0, wy) * 0.72, isPaintedRock), 0.0, 1.0);

      float isDarkVolc = isSoil * (1.0 - smoothstep(0.14, 0.26, vLum));
      float isTomarak = 1.0 - smoothstep(${TOMARAK_R0}, ${TOMARAK_R1}, length(wp - vec2(${TOMARAK_X}, ${TOMARAK_Z})));
      float fusaiNoise = macro * 0.52 + mid * 0.33 + micro * 0.15;
      float fusaiDist = length(wp - vec2(${FUSAI_X}, ${FUSAI_Z})) + (fusaiNoise - 0.5) * 20.0;
      float isFusai = (1.0 - smoothstep(${FUSAI_R0}, ${FUSAI_R1}, fusaiDist)) * clamp(smoothstep(1.0, 8.0, wy) * 0.85 + smoothstep(0.14, 0.36, slopeAmt) * 0.35, 0.0, 1.0);
      float isVolcZone = clamp(max(max(isDarkVolc, isTomarak), isFusai), 0.0, 1.0);

      float snowNoise = macro * 0.58 + mid * 0.42;
      float altSnow = smoothstep(28.0, 39.0, wy + (snowNoise - 0.5) * 9.0) * (1.0 - smoothstep(0.24, 0.44, slopeAmt)) * (1.0 - isVolcZone);
      float isPaintedSnow = smoothstep(0.58, 0.76, vLum) * (1.0 - smoothstep(0.08, 0.18, vChroma));
      float isSnow = clamp(max(altSnow, isPaintedSnow * (1.0 - isVolcZone)), 0.0, 1.0) * (1.0 - isVolcZone);

      // Richer diorama ground palette (lifts pale pastel washout -> readable relief)
      vec3 meadowDark = vec3(0.048, 0.145, 0.030);
      vec3 meadowSun = vec3(0.165, 0.305, 0.068);
      vec3 grassPbr = mix(meadowDark, meadowSun, smoothstep(0.18, 0.82, mid * 0.56 + macro * 0.44));
      grassPbr = mix(grassPbr, vec3(0.215, 0.34, 0.078), smoothstep(0.54, 0.88, micro) * 0.30);

      vec3 forestPbr = mix(vec3(0.018, 0.070, 0.016), vec3(0.056, 0.145, 0.032), mid * 0.60 + fine * 0.40);
      vec3 soilPbr = mix(vec3(0.14, 0.082, 0.038), vec3(0.26, 0.162, 0.080), mid * 0.55 + micro * 0.45);
      vec3 swampPbr = mix(vec3(0.038, 0.062, 0.030), vec3(0.088, 0.115, 0.052), mid * 0.6 + micro * 0.4);
      float duneWave = (0.5 + 0.5 * sin(wpW.x * 0.14 + wpW.y * 0.07 + macro * 6.5))
        * (1.0 - smoothstep(140.0, 420.0, uTerraConaSpan)) * 0.25;
      vec3 sandPbr = mix(vec3(0.42, 0.30, 0.13), vec3(0.62, 0.48, 0.24), clamp(duneWave + micro * 0.78, 0.0, 1.0));
      vec3 beachSand = vec3(0.54, 0.44, 0.27) * (0.86 + 0.22 * micro);

      float cliffFbm = atlasVNoise(vec2((wp.x + wp.y) * 0.12, wy * 0.40));
      float strata = 0.78 + 0.24 * sin(wy * 0.92 + cliffFbm * 4.8);
      vec3 alpineRock = vec3(0.20, 0.215, 0.23) * strata * (0.78 + 0.40 * micro);
      vec3 darkBasalt = vec3(0.068, 0.062, 0.060) * strata * (0.76 + 0.42 * micro);
      vec3 rockPbr = mix(alpineRock, darkBasalt, clamp(isVolcZone * 0.94, 0.0, 0.96));
      vec3 snowPbr = vec3(0.76, 0.83, 0.90) * (0.90 + 0.16 * micro);

      // Safe fallback if a non-chunk geometry omits aTerrainBake (unbound attr reads 0,0,0)
      vec3 bakeSafe = dot(vAtlasBake, vAtlasBake) < 0.0001 ? vec3(1.0, 1.0, 0.5) : vAtlasBake;
      float sandBand = (1.0 - smoothstep(0.0, 1.45, wy)) * (1.0 - smoothstep(0.26, 0.48, slopeAmt)) * (1.0 - isFusai * 0.85) * (1.0 - isTomarak * 0.85);
      // SDF-driven organic coastline transition (#1498 S2): works on any live-sculpted shore,
      // gated by elevation + cliff/volcano masks so sheer peaks never collect sand.
      float coastNoise = (mid - 0.5) * 0.08 + (micro - 0.5) * 0.04;
      float shoreElevGate = 1.0 - smoothstep(1.0, 3.0, wy);
      float sdfBeach = (1.0 - smoothstep(0.02, 0.30, bakeSafe.y + coastNoise)) * smoothstep(-0.08, 0.04, bakeSafe.y) * shoreElevGate * (1.0 - smoothstep(0.26, 0.48, slopeAmt)) * (1.0 - isFusai * 0.85) * (1.0 - isTomarak * 0.85);
      sandBand = max(sandBand, sdfBeach * 0.88);
      // Mid-slope bare-earth / scree transition via Solavis helper (zero extra sampler2D units)
      float screeBand = solavisComputeScreeBand(slopeAmt, mid, isSnow, isSand);
      if (uPbrReady > 0.5 && wy > -0.35) {
        float dualMix = mix(0.28, 0.72, smoothstep(0.20, 0.80, macro));
        if (isRock < 0.96 && isSnow < 0.96) {
          vec3 grassTex = sampleDualScale(uPbrGrass, wpW, 0.075, dualMix);
          grassPbr = mix(grassPbr, grassTex * vec3(0.64, 0.84, 0.52), 0.74);
        }
        if (isForest > 0.01) {
          vec3 forestTex = sampleDualScale(uPbrForest, wpW, 0.095, dualMix);
          forestPbr = mix(forestPbr, forestTex * vec3(0.42, 0.60, 0.36), 0.76);
        }
        if (isSand > 0.01 || sandBand > 0.01) {
          vec3 sandTex = sampleDualScale(uPbrSand, wpW, 0.068, dualMix);
          sandPbr = mix(sandPbr, sandTex * vec3(0.88, 0.78, 0.60), 0.76);
          beachSand = mix(beachSand, sandTex * vec3(0.84, 0.76, 0.62), 0.68);
        }
        if (isRock > 0.01 || screeBand > 0.01) {
          vec3 rockTri = sampleTriplanar(uPbrRock, vAtlasWorldPos, vAtlasWorldNormal, 0.115);
          vec3 rockTriLit = rockTri * strata * (0.86 + 0.28 * micro);
          rockPbr = mix(rockTriLit, rockTriLit * vec3(0.36, 0.34, 0.33), clamp(isVolcZone * 0.92, 0.0, 0.95));
        }
        if (isSnow > 0.01) {
          float snowGrain = dot(sampleDualScale(uPbrSand, wp, 0.082, dualMix), vec3(0.299, 0.587, 0.114));
          vec3 snowSparkle = mix(vec3(0.76, 0.84, 0.92), vec3(0.94, 0.97, 1.0), clamp(0.45 + 0.35 * snowGrain + 0.25 * fine, 0.0, 1.0));
          snowPbr = mix(snowPbr, snowSparkle, 0.72);
        }
      }

      vec3 pbrGround = grassPbr;
      pbrGround = mix(pbrGround, forestPbr, clamp(isForest * 0.92, 0.0, 0.95));
      pbrGround = mix(pbrGround, soilPbr, clamp(isSoil * 0.85, 0.0, 0.90));
      pbrGround = mix(pbrGround, swampPbr, clamp(isSwamp * 0.72, 0.0, 0.78));
      pbrGround = mix(pbrGround, grassPbr, clamp(isMeadow * 0.75, 0.0, 0.80));
      pbrGround = mix(pbrGround, sandPbr, clamp(isSand * 0.94, 0.0, 0.96));
      pbrGround = solavisBlendScree(pbrGround, soilPbr, rockPbr, screeBand);
      pbrGround = mix(pbrGround, rockPbr, isRock * 0.94);
      pbrGround = mix(pbrGround, snowPbr, isSnow * 0.94);
      pbrGround = mix(pbrGround, beachSand, sandBand * 0.78);
      pbrGround = mix(pbrGround, vCol * (0.92 + 0.16 * (micro - 0.5)), 0.16 * (1.0 - isVolcZone));

      // Wet shoreline darkening right above sea level (#1429 + SDF shoreline rim #1498 S2)
      float wetLip = (1.0 - smoothstep(-0.05, 0.65, wy)) * (1.0 - isRock * 0.55);
      float wetRimElev = 1.0 - smoothstep(0.8, 2.4, wy);
      float sdfWetRim = (1.0 - smoothstep(-0.03, 0.14, bakeSafe.y + (micro - 0.5) * 0.02)) * smoothstep(-0.08, 0.04, bakeSafe.y) * wetRimElev * (1.0 - isRock * 0.55);
      pbrGround *= mix(1.0, 0.62, clamp(max(wetLip * 0.72, sdfWetRim * 0.88), 0.0, 0.92));

      // Unified culture-calibrated cobblestone/earth city-ground zone (zero new sampler2D units)
      if (uTerraConaCityHub.w > 0.5) {
        float cityDist = length(wp - uTerraConaCityHub.xy);
        float hubR = max(uTerraConaCityHub.z, 0.001);
        float edgeNoise = (macro - 0.5) * hubR * 0.18 + (mid - 0.5) * hubR * 0.10;
        float cityMask = (1.0 - smoothstep(hubR * 0.56, hubR * 0.88, cityDist + edgeNoise))
          * smoothstep(0.18, 0.75, wy) * (1.0 - isCliff * 0.85);
        vec3 baseTint = uTerraConaCityGroundTint;
        vec3 cobbleCol = baseTint * (0.80 + 0.32 * micro);
        if (uPbrReady > 0.5) {
          vec3 rawCobble = sampleDualScale(uPbrCobble, wp, 0.19, smoothstep(0.25, 0.75, macro));
          float cLum = dot(rawCobble, vec3(0.2126, 0.7152, 0.0722));
          cobbleCol = mix(baseTint * (0.78 + 0.44 * cLum), rawCobble * baseTint * 1.65, 0.40);
        }
        float districtVar = 0.92 + 0.14 * mid + 0.06 * (fine - 0.5);
        pbrGround = mix(pbrGround, cobbleCol * districtVar, cityMask * 0.92);
      }

      // Subtle biome-tinted atmospheric haze (#1429 #10 light, softened so it never washes out plains)
      float hazeDist = length(vAtlasWorldPos.xz - cameraPosition.xz);
      float hazeAmt = smoothstep(uTerraConaSpan * 1.75, uTerraConaSpan * 4.2, hazeDist)
        * (1.0 - smoothstep(420.0, 960.0, uTerraConaSpan)) * 0.13;
      vec3 coolMist = vec3(0.54, 0.65, 0.74);
      vec3 warmDust = vec3(0.70, 0.62, 0.48);
      vec3 hazeCol = mix(coolMist, warmDust, clamp(isSand + isSoil * 0.6, 0.0, 1.0));
      pbrGround = mix(pbrGround, hazeCol, hazeAmt);

      // Subtle macro relief shade contrast + time-independent horizon AO & cavity (#1498 S2)
      float nearDetailFade = 1.0 - smoothstep(70.0, 240.0, uTerraConaSpan);
      float detailGrainA = atlasVNoise(ATLAS_ROT * wp * 2.7 + vec2(4.3, -2.7));
      float detailGrainB = atlasVNoise(ATLAS_ROT * wp * 5.8 + vec2(-6.1, 1.9));
      float nearMicro = 1.0 + ((detailGrainA * 0.62 + detailGrainB * 0.38) - 0.5) * 0.16 * nearDetailFade;
      float bakedHorizonAo = mix(0.72, 1.0, clamp(bakeSafe.x, 0.0, 1.0));
      float bakedCavity = mix(0.84, 1.04, clamp(bakeSafe.z, 0.0, 1.0));
      float reliefContrast = clamp(0.88 + smoothstep(0.0, 22.0, wy) * 0.12 - slopeAmt * 0.14 * smoothstep(140.0, 520.0, uTerraConaSpan), 0.74, 1.0);
      diffuseColor.rgb = pbrGround * reliefContrast * bakedHorizonAo * bakedCavity * nearMicro * (0.94 + 0.12 * (fine - 0.5) + 0.10 * (mid - 0.5));
    }
  } else` : ''}
  {
    vec3 warmEarth = vec3(0.56, 0.49, 0.34);
    vec3 sunGrass = vec3(0.60, 0.72, 0.38);
    vec3 cliffRock = vec3(0.47, 0.49, 0.46);
    vec3 wetSand = vec3(0.58, 0.55, 0.41);
    float earthPatch = smoothstep(0.54, 0.84, macro) * smoothstep(1.2, 4.0, wy) * (1.0 - smoothstep(10.0, 18.0, wy));
    diffuseColor.rgb = mix(diffuseColor.rgb, warmEarth, earthPatch * 0.28);
    diffuseColor.rgb = mix(diffuseColor.rgb, sunGrass, smoothstep(0.42, 0.78, mid) * 0.16 * (1.0 - slopeAmt));
    float rockMask = smoothstep(0.18, 0.44, slopeAmt);
    float strata = 0.88 + 0.20 * sin(wy * 2.6 + macro * 6.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, cliffRock * strata, rockMask * 0.65);
    float coastBand = 1.0 - smoothstep(0.0, 1.8, abs(wy - 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, wetSand, coastBand * 0.32);
    float grain = (macro - 0.5) * 0.14 + (mid - 0.5) * 0.14 + (micro - 0.5) * 0.16;
    diffuseColor.rgb *= clamp(1.0 + grain, 0.74, 1.24);
  }
  }` : ''}
}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
${enableDetailShader && terraCona ? `{
  if (uTerraConaActive > 0.5 && uTerraConaPolitical < 0.5 && vAtlasWorldPos.y > -0.05) {
    vec2 nWp = vAtlasWorldPos.xz;
    float slopeN = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
    float distFadeN = mix(1.0, 0.36, smoothstep(160.0, 720.0, uTerraConaSpan));
    vec3 worldPerturb;
    if (uPbrReady > 0.5) {
      float rockMaskN = smoothstep(0.09, 0.34, slopeN);
      float cityMaskN = 0.0;
      if (uTerraConaCityHub.w > 0.5) {
        float macroN = atlasRotFbm(vAtlasWpW * 0.009 + vec2(3.7, -2.1));
        float midN = atlasRotFbm(ATLAS_ROT * vAtlasWpW * 0.068 + vec2(-5.2, 8.4));
        float hubRN = max(uTerraConaCityHub.z, 0.001);
        float edgeNoiseN = (macroN - 0.5) * hubRN * 0.18 + (midN - 0.5) * hubRN * 0.10;
        float cliffN = smoothstep(0.12, 0.34, slopeN);
        cityMaskN = (1.0 - smoothstep(hubRN * 0.56, hubRN * 0.88, length(nWp - uTerraConaCityHub.xy) + edgeNoiseN))
          * smoothstep(0.18, 0.75, vAtlasWorldPos.y) * (1.0 - cliffN * 0.85);
      }
      vec3 gNor = rockMaskN < 0.98 ? sampleDualScale(uPbrGroundNor, vAtlasWpW, 0.075, 0.5) * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
      if (cityMaskN > 0.02) {
        vec3 cNor = sampleDualScale(uPbrGroundNor, nWp, 0.18, 0.5) * 2.0 - 1.0;
        gNor = mix(gNor, cNor, cityMaskN * 0.85);
      }
      vec3 rNor = rockMaskN > 0.02 ? sampleTriplanar(uPbrRockNor, vAtlasWorldPos, vAtlasWorldNormal, 0.115) * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
      vec3 mixedNor = mix(gNor, rNor, rockMaskN);
      float bumpStr = mix(0.46, 0.98, rockMaskN) * distFadeN;
      vec3 surfN = normalize(vAtlasWorldNormal);
      vec3 refAxis = abs(surfN.z) < 0.99 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
      vec3 surfT = normalize(cross(surfN, refAxis));
      vec3 surfB = cross(surfN, surfT);
      worldPerturb = (surfT * mixedNor.x + surfB * mixedNor.y) * bumpStr;
    } else {
      float epsN = 0.45;
      float h0 = atlasVNoise(ATLAS_ROT * nWp * 0.55) * 0.65 + atlasVNoise(nWp * 1.9) * 0.35;
      float hx = atlasVNoise(ATLAS_ROT * (nWp + vec2(epsN, 0.0)) * 0.55) * 0.65 + atlasVNoise((nWp + vec2(epsN, 0.0)) * 1.9) * 0.35;
      float hz = atlasVNoise(ATLAS_ROT * (nWp + vec2(0.0, epsN)) * 0.55) * 0.65 + atlasVNoise((nWp + vec2(0.0, epsN)) * 1.9) * 0.35;
      float bumpStr = mix(0.18, 0.55, smoothstep(0.08, 0.35, slopeN)) * distFadeN;
      worldPerturb = vec3((h0 - hx) * bumpStr, 0.0, (h0 - hz) * bumpStr);
    }
    normal = normalize(normal + mat3(viewMatrix) * worldPerturb);
  }
}` : ''}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
{
  ${terraCona ? 'if (uTerraConaActive > 0.5 && uTerraConaPolitical < 0.5) {' : ''}
  float wyR = vAtlasWorldPos.y;
  float slopeR = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
  vec3 bakeSafeR = dot(vAtlasBake, vAtlasBake) < 0.0001 ? vec3(1.0, 1.0, 0.5) : vAtlasBake;
  float isTomarakR = 1.0 - smoothstep(${TOMARAK_R0}, ${TOMARAK_R1}, length(vAtlasWorldPos.xz - vec2(${TOMARAK_X}, ${TOMARAK_Z})));
  float fusaiNoiseR = atlasVNoise(vAtlasWorldPos.xz * 0.09 + vec2(4.2, -3.1));
  float isFusaiR = (1.0 - smoothstep(${FUSAI_R0}, ${FUSAI_R1}, length(vAtlasWorldPos.xz - vec2(${FUSAI_X}, ${FUSAI_Z})) + (fusaiNoiseR - 0.5) * 18.0)) * smoothstep(1.2, 7.5, wyR);
  float rockR = smoothstep(0.09, 0.36, slopeR + max(0.0, wyR - 18.0) * 0.014);
  float sdfWetR = (1.0 - smoothstep(-0.02, 0.12, bakeSafeR.y)) * smoothstep(-0.08, 0.04, bakeSafeR.y) * (1.0 - smoothstep(0.9, 2.2, wyR));
  float wetShore = max(1.0 - smoothstep(-0.2, 0.95, wyR), sdfWetR) * (1.0 - rockR * 0.65) * (1.0 - isFusaiR * 0.7) * (1.0 - isTomarakR * 0.6);
  float snowR = smoothstep(28.0, 39.0, wyR) * (1.0 - smoothstep(0.26, 0.46, slopeR)) * (1.0 - clamp(max(isTomarakR, isFusaiR), 0.0, 1.0));
  float sampledRough = mix(0.92, 0.74, rockR);
  ${enableDetailShader && terraCona ? `if (uPbrReady > 0.5 && wyR > -0.35) {
    float gR = texture2D(uPbrGroundRough, vAtlasWpW * 0.075).g;
    float rR = clamp(sampleTriplanar(uPbrGroundRough, vAtlasWorldPos, vAtlasWorldNormal, 0.115).g * 0.85, 0.56, 0.86);
    sampledRough = mix(gR, rR, rockR);
    if (uTerraConaCityHub.w > 0.5) {
      float macroR = atlasRotFbm(vAtlasWpW * 0.009 + vec2(3.7, -2.1));
      float midR = atlasRotFbm(ATLAS_ROT * vAtlasWpW * 0.068 + vec2(-5.2, 8.4));
      float hubRR = max(uTerraConaCityHub.z, 0.001);
      float edgeNoiseR = (macroR - 0.5) * hubRR * 0.18 + (midR - 0.5) * hubRR * 0.10;
      float cliffR = smoothstep(0.12, 0.34, slopeR);
      float cMaskR = (1.0 - smoothstep(hubRR * 0.56, hubRR * 0.88, length(vAtlasWorldPos.xz - uTerraConaCityHub.xy) + edgeNoiseR))
        * smoothstep(0.18, 0.75, wyR) * (1.0 - cliffR * 0.85);
      if (cMaskR > 0.02) {
        float cBase = texture2D(uPbrGroundRough, vAtlasWorldPos.xz * 0.19).g;
        float cR = clamp(cBase * 0.86, 0.58, 0.90);
        sampledRough = mix(sampledRough, cR, cMaskR * 0.85);
      }
    }
  }` : ''}
  roughnessFactor = clamp(sampledRough, 0.24, 0.98);
  roughnessFactor = mix(roughnessFactor, 0.46, snowR);
  roughnessFactor = mix(roughnessFactor, 0.22, wetShore * 0.76);
  ${terraCona ? '} else if (uTerraConaActive > 0.5) { roughnessFactor = 0.96; }' : ''}
}`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
${enableDetailShader && terraCona ? `{
  // Subtle grazing Fresnel rim light (#1429 #9) on steep cliffs, alpine ridges & volcanic crests
  if (uTerraConaActive > 0.5 && uTerraConaPolitical < 0.5 && vAtlasWorldPos.y > 4.0) {
    float slopeRim = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
    float ridgeMask = smoothstep(0.14, 0.40, slopeRim) * smoothstep(4.0, 16.0, vAtlasWorldPos.y);
    float crestMask = smoothstep(20.0, 34.0, vAtlasWorldPos.y) * 0.65;
    float fresRim = pow(max(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 0.0001), 3.2);
    float sunWrap = 0.45 + 0.55 * max(dot(normalize(vAtlasWorldNormal), normalize(uTerrainSunDir)), 0.0);
    totalEmissiveRadiance += uTerrainRimColor * fresRim * clamp(ridgeMask + crestMask, 0.0, 1.0) * sunWrap * 0.22;
  }
}` : ''}`,
        );
    } else if (fallbackMask) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 atlasWp = modelMatrix * vec4(transformed, 1.0);
vAtlasWorldPos = atlasWp.xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
varying vec3 vAtlasWorldPos;`,
      );
    }
    if (fallbackMask) {
      shader.uniforms.atlasFallbackCount = fallbackMask.count;
      shader.uniforms.atlasFallbackUnionBounds = fallbackMask.unionBounds;
      shader.uniforms.atlasFallbackBounds = fallbackMask.bounds;
      shader.uniforms.atlasFallbackHeight = fallbackMask.heightTexture;
      shader.uniforms.atlasFallbackHeightBounds = fallbackMask.heightBounds;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform int atlasFallbackCount;
uniform vec4 atlasFallbackUnionBounds;
uniform vec4 atlasFallbackBounds[${MAX_FALLBACK_REFINEMENTS}];
uniform sampler2D atlasFallbackHeight;
uniform vec4 atlasFallbackHeightBounds;`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
if (all(greaterThan(atlasFallbackHeightBounds.zw, vec2(0.0)))) {
  bool matchedFallbackBounds = false;
  if (atlasFallbackCount > 0 &&
      all(greaterThanEqual(vAtlasWorldPos.xz, atlasFallbackUnionBounds.xy)) &&
      all(lessThanEqual(vAtlasWorldPos.xz, atlasFallbackUnionBounds.zw))) {
    for (int index = 0; index < ${MAX_FALLBACK_REFINEMENTS}; index++) {
      if (index >= atlasFallbackCount) break;
      vec4 bounds = atlasFallbackBounds[index];
      if (all(greaterThanEqual(vAtlasWorldPos.xz, bounds.xy)) &&
          all(lessThanEqual(vAtlasWorldPos.xz, bounds.zw))) {
        matchedFallbackBounds = true;
        vec2 uv = (vAtlasWorldPos.xz - atlasFallbackHeightBounds.xy) / atlasFallbackHeightBounds.zw;
        float normalizedY = texture2D(atlasFallbackHeight, uv).r;
        float heightY = mix(${HEIGHT_TEX_MIN.toFixed(1)}, ${HEIGHT_TEX_MAX.toFixed(1)}, normalizedY);
        if (normalizedY > 0.0 && normalizedY < 1.0 &&
            vAtlasWorldPos.y > heightY + ${FALLBACK_HEIGHT_TOLERANCE.toFixed(8)}) discard;
        break;
      }
    }
  }${terraCona ? `
  if (!matchedFallbackBounds && atlasFallbackCount > 0 && vAtlasWorldPos.y > -0.04) {
    vec2 seaUv = (vAtlasWorldPos.xz - atlasFallbackHeightBounds.xy) / atlasFallbackHeightBounds.zw;
    if (all(greaterThanEqual(seaUv, vec2(0.0))) && all(lessThanEqual(seaUv, vec2(1.0)))) {
      float seaNormY = texture2D(atlasFallbackHeight, seaUv).r;
      float seaHeightY = mix(${HEIGHT_TEX_MIN.toFixed(1)}, ${HEIGHT_TEX_MAX.toFixed(1)}, seaNormY);
      if (seaNormY > 0.0 && seaNormY < 1.0 && seaHeightY <= -0.5 &&
          vAtlasWorldPos.y > seaHeightY + ${FALLBACK_HEIGHT_TOLERANCE.toFixed(8)}) discard;
    }
  }` : ''}
}`,
        );
    }
  };
  mat.customProgramCacheKey = () =>
    `${enableDetailShader ? 'atlas-world-terrain-triscale' : 'atlas-world-terrain-lite'}${fallbackMask ? '-masked' : ''}${terraCona ? '-tc' : ''}-v24`;
  mat.needsUpdate = true;
  return mat;
}
```

### src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts:22

```ts
export interface AtlasThreeTileWorldBounds {
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
}
```

### src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts:29

```ts
export interface AtlasThreeTileCacheEntryInput {
  readonly key: string;
  readonly authScopeKey: string;
  readonly terrainSourceKey: string;
  readonly chunkId: string;
  readonly chunkResolution: number;
  readonly geometry: THREE.BufferGeometry;
  readonly worldBounds?: AtlasThreeTileWorldBounds;
}
```

### src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts:39

```ts
export interface AtlasThreeTileCacheStats {
  readonly authScopeKey: string;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly scopePurges: number;
  readonly invalidations: number;
  readonly cachedCount: number;
  readonly estimatedBytes: number;
  readonly maxEntries: number;
  readonly maxBytes: number;
}
```

### src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts:96

```ts
export class AtlasThreeTerrainTileCache {
  private authScopeKey: string;
  private maxEntries: number;
  private maxBytes: number;
  private readonly entries = new Map<string, InternalCacheEntry>();
  private estimatedBytes = 0;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private scopePurges = 0;
  private invalidations = 0;

  constructor(opts?: {
    readonly authScopeKey?: string;
    readonly maxEntries?: number;
    readonly maxBytes?: number;
  }) {
    this.authScopeKey = opts?.authScopeKey ?? DEFAULT_AUTH_SCOPE_KEY;
    this.maxEntries = clampMaxEntries(opts?.maxEntries ?? DEFAULT_MAX_ENTRIES);
    this.maxBytes = clampMaxBytes(opts?.maxBytes ?? DEFAULT_MAX_BYTES);
  }

  /**
   * Switches the active AuthZ cache scope. When the scope changes or `force` is true
   * (e.g. owner-only isolation purge), all cached geometries are immediately disposed.
   */
  setAuthScope(nextAuthScopeKey: string, force = false): number {
    if (!force && nextAuthScopeKey === this.authScopeKey) {
      return 0;
    }
    const purged = this.disposeAllEntries();
    this.scopePurges += purged;
    this.authScopeKey = nextAuthScopeKey;
    return purged;
  }

  /**
   * Updates cache capacity limits (clamped to safe minimums) and evicts LRU entries to fit.
   */
  applyLimits(maxEntries: number, maxBytes: number): number {
    this.maxEntries = clampMaxEntries(maxEntries);
    this.maxBytes = clampMaxBytes(maxBytes);
    return this.evictToFit();
  }

  /**
   * Takes ownership of a cached geometry if present and matching the active AuthZ scope.
   * Returns `null` on miss or scope mismatch; callers own disposal of returned geometries.
   */
  take(key: string, expectedAuthScopeKey?: string): THREE.BufferGeometry | null {
    if (expectedAuthScopeKey !== undefined && expectedAuthScopeKey !== this.authScopeKey) {
      this.misses += 1;
      return null;
    }
    const entry = this.entries.get(key);
    if (!entry || entry.authScopeKey !== this.authScopeKey) {
      this.misses += 1;
      return null;
    }
    this.entries.delete(key);
    this.estimatedBytes = Math.max(0, this.estimatedBytes - entry.byteSize);
    this.hits += 1;
    return entry.geometry;
  }

  /**
   * Stores a terrain tile geometry under LRU eviction limits.
   * Fails closed (disposes geometry and returns `false`) on AuthZ scope mismatch or oversize entry.
   */
  put(input: AtlasThreeTileCacheEntryInput): boolean {
    if (input.authScopeKey !== this.authScopeKey) {
      input.geometry.dispose();
      return false;
    }
    const existing = this.entries.get(input.key);
    if (existing) {
      this.entries.delete(input.key);
      if (existing.geometry !== input.geometry) {
        existing.geometry.dispose();
      }
      this.estimatedBytes = Math.max(0, this.estimatedBytes - existing.byteSize);
    }

    const byteSize = estimateGeometryBytes(input.geometry, input.chunkResolution);
    if (byteSize > this.maxBytes) {
      input.geometry.dispose();
      return false;
    }

    this.entries.set(input.key, {
      key: input.key,
      authScopeKey: input.authScopeKey,
      terrainSourceKey: input.terrainSourceKey,
      chunkId: input.chunkId,
      chunkResolution: input.chunkResolution,
      byteSize,
      geometry: input.geometry,
      ...(input.worldBounds ? { worldBounds: input.worldBounds } : {}),
    });
    this.estimatedBytes += byteSize;
    this.evictToFit();
    return true;
  }

  /**
   * Disposes and removes cached tiles matching any of the given chunk IDs.
   */
  invalidateByChunkIds(chunkIds: Iterable<string>): number {
    const targetIds = new Set(chunkIds);
    if (targetIds.size === 0) {
      return 0;
    }
    return this.invalidateWhere((entry) => targetIds.has(entry.chunkId));
  }

  /**
   * Disposes and removes cached tiles whose world AABB intersects `bounds` (#1311 parked tiles).
   */
  invalidateByWorldBounds(bounds: AtlasThreeTileWorldBounds, pad = 0.5): number {
    const minX = bounds.minX - pad;
    const minZ = bounds.minZ - pad;
    const maxX = bounds.maxX + pad;
    const maxZ = bounds.maxZ + pad;
    return this.invalidateWhere((entry) => {
      const b = entry.worldBounds;
      if (!b) return false;
      return b.maxX >= minX && b.minX <= maxX && b.maxZ >= minZ && b.minZ <= maxZ;
    });
  }

  /**
   * Disposes and removes cached tiles whose terrainSourceKey differs from `activeTerrainSourceKey`.
   */
  invalidateByTerrainSourceKeyNot(activeTerrainSourceKey: string): number {
    return this.invalidateWhere((entry) => entry.terrainSourceKey !== activeTerrainSourceKey);
  }

  /**
   * Disposes all cached geometries and empties the cache.
   */
  dispose(): void {
    this.disposeAllEntries();
  }

  /**
   * Returns a point-in-time snapshot of cache counters and memory estimates.
   */
  getStats(): AtlasThreeTileCacheStats {
    return {
      authScopeKey: this.authScopeKey,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      scopePurges: this.scopePurges,
      invalidations: this.invalidations,
      cachedCount: this.entries.size,
      estimatedBytes: this.estimatedBytes,
      maxEntries: this.maxEntries,
      maxBytes: this.maxBytes,
    };
  }

  private invalidateWhere(predicate: (entry: InternalCacheEntry) => boolean): number {
    let count = 0;
    for (const [key, entry] of this.entries) {
      if (!predicate(entry)) {
        continue;
      }
      this.entries.delete(key);
      entry.geometry.dispose();
      this.estimatedBytes = Math.max(0, this.estimatedBytes - entry.byteSize);
      count += 1;
    }
    this.invalidations += count;
    return count;
  }

  private evictToFit(): number {
    let evicted = 0;
    while (this.entries.size > this.maxEntries || this.estimatedBytes > this.maxBytes) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) {
        this.estimatedBytes = 0;
        break;
      }
      const oldest = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (oldest) {
        oldest.geometry.dispose();
        this.estimatedBytes = Math.max(0, this.estimatedBytes - oldest.byteSize);
        this.evictions += 1;
        evicted += 1;
      }
    }
    return evicted;
  }

  private disposeAllEntries(): number {
    let count = 0;
    for (const entry of this.entries.values()) {
      entry.geometry.dispose();
      count += 1;
    }
    this.entries.clear();
    this.estimatedBytes = 0;
    return count;
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-view-curves.ts:11

```ts
export type AtlasViewCurvesInput = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly viewSpan: number;
  readonly pitchRad?: number;
  readonly political: boolean;
  readonly topDown: boolean;
  readonly indoor: boolean;
  readonly reducedMotion?: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-view-curves.ts:21

```ts
export type AtlasViewCurvesOutput = {
  /** 0 = pure parchment/political map, 1 = full 3D lit world. */
  readonly worldLitWeight: number;
  /** Continuous shadow strength factor (fades smoothly out at wide overview zoom). */
  readonly shadowFade: number;
  /** Continuous aerial haze multiplier (0 in political/top-down/indoor). */
  readonly hazeFade: number;
  /** Continuous cloud-shadow zoom fade (0 in political/top-down/indoor/lite). */
  readonly cloudShadowFade: number;
  /** Continuous color-grading strength multiplier (0 in political/indoor/lite). */
  readonly gradingBlend: number;
  /** Subtle top/bottom diorama tilt-shift strength (strictly diorama-oblique high/balanced). */
  readonly tiltShiftStrength: number;
  /** Continuous impostor-to-3D handoff opacity weight (1 = full distant forests). */
  readonly impostorOpacity: number;
};
```

### src/infrastructure/world/atlas-three/atlas-three-view-curves.ts:53

```ts
export function evaluateAtlasViewCurves(input: AtlasViewCurvesInput): AtlasViewCurvesOutput {
  if (input.indoor || !Number.isFinite(input.viewSpan)) {
    return {
      worldLitWeight: input.indoor ? 1 : 0,
      shadowFade: input.indoor && Number.isFinite(input.viewSpan) ? 1 : 0,
      hazeFade: 0,
      cloudShadowFade: 0,
      gradingBlend: 0,
      tiltShiftStrength: 0,
      impostorOpacity: 0,
    };
  }

  const span = Math.max(10, input.viewSpan);
  const worldLitWeight = input.political ? 0 : 1;

  // Pitch factor: 0 near straight top-down (pi/2), 1 at oblique diorama angles (<= 0.95 rad)
  const pitchRad = Number.isFinite(input.pitchRad) ? (input.pitchRad as number) : 0.65;
  const obliqueFactor = input.topDown
    ? 0
    : 1 - smoothstep(0.95, 1.48, pitchRad);

  // Smooth zoom-out fades (no hard pops between near / mid / strategic overview!)
  const shadowFade = worldLitWeight * (1 - smoothstep(520, 1250, span));
  const hazeFade = worldLitWeight * obliqueFactor * (0.28 + 0.72 * smoothstep(95, 680, span)) * (1 - smoothstep(980, 1850, span));
  const cloudShadowFade =
    input.presetId === 'lite' || input.political || input.topDown
      ? 0
      : (1 - smoothstep(580, 1220, span)) * (0.35 + 0.65 * obliqueFactor);

  // Gentle grading blend: full diorama warmth in 3D oblique, dialed back at wide top-down readability
  const gradingBlend =
    input.presetId === 'lite' || input.political
      ? 0
      : 0.45 + 0.55 * (1 - smoothstep(420, 1280, span) * 0.65) * (0.55 + 0.45 * obliqueFactor);

  // Subtle top/bottom diorama tilt-shift ONLY in diorama-oblique on high/balanced (0 in reducedMotion/top-down/political/lite)
  const allowTiltShift =
    input.presetId !== 'lite' &&
    !input.political &&
    !input.topDown &&
    !input.reducedMotion;
  const tiltMax = input.presetId === 'high' ? 0.30 : 0.20;
  const tiltSpanCurve = 1 - smoothstep(140, 480, span);
  const tiltShiftStrength = allowTiltShift
    ? Math.round(tiltMax * tiltSpanCurve * obliqueFactor * 1000) / 1000
    : 0;

  // Impostors fade smoothly in wide strategic overview so borders/labels dominate readability
  const impostorOpacity = worldLitWeight * (1 - smoothstep(920, 1680, span) * 0.65);

  return {
    worldLitWeight,
    shadowFade,
    hazeFade,
    cloudShadowFade,
    gradingBlend,
    tiltShiftStrength,
    impostorOpacity,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-view-curves.ts:118

```ts
export function applyViewCurvesToColorGrading(
  base: SolavisColorGradingParams,
  curves: AtlasViewCurvesOutput,
): SolavisColorGradingParams {
  if (!base.enabled || curves.gradingBlend <= 0.001) {
    return {
      enabled: false,
      contrast: 1,
      saturation: 1,
      warmth: 0,
      exposureBias: 0,
      shadowLift: 0,
      tiltShiftStrength: 0,
    };
  }
  const b = clamp01(curves.gradingBlend);
  return {
    enabled: true,
    contrast: 1 + ((base.contrast ?? 1) - 1) * b,
    saturation: 1 + ((base.saturation ?? 1) - 1) * b,
    warmth: (base.warmth ?? 0) * b,
    exposureBias: (base.exposureBias ?? 0) * b,
    shadowLift: (base.shadowLift ?? 0) * b,
    tiltShiftStrength: clamp01(curves.tiltShiftStrength),
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts:68

```ts
export function buildFusaiVolcanoGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const uv1s: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const stride = RADIAL_SEGMENTS + 1;

  for (let r = 0; r <= RING_SEGMENTS; r += 1) {
    const rt = r / RING_SEGMENTS;
    for (let s = 0; s <= RADIAL_SEGMENTS; s += 1) {
      const st = s / RADIAL_SEGMENTS;
      const ang = st * Math.PI * 2;
      const radWarp = rt > 0.35 ? 1 + (Math.sin(ang * 5 + 0.3) * 0.08 + Math.cos(ang * 9 - 0.7) * 0.05) * smooth01((rt - 0.35) / 0.65) : 1;
      const rad = rt * CONE_RADIUS * radWarp;
      const dx = Math.cos(ang) * rad;
      const dz = Math.sin(ang) * rad;

      const baseElev = sampleTerraConaReliefElevation(
        FUSAI_VOLCANO_CENTER_X + dx,
        FUSAI_VOLCANO_CENTER_Z + dz,
      );
      const skirtFade = 1 - smooth01((rt - 0.68) / 0.32);
      const rimCrest =
        Math.exp(-Math.pow((rad - RIM_RADIUS) / (1.8 * TERRA_CONA_WORLD_SCALE), 2)) *
        (1.6 + Math.sin(ang * 7 + 0.6) * 0.55);
      const flankLift = 0.65 * skirtFade + rimCrest - (1 - skirtFade) * 0.55;
      const y = baseElev + flankLift;

      positions.push(dx, y, dz);
      uvs.push(st * 4.0, rt * 3.0);
      uv1s.push(st, rt);

      const craterT = rad < RIM_RADIUS ? 1 - smooth01(rad / RIM_RADIUS) : 0;
      const highFactor = smooth01((y - 10) / 18);
      const edgeBlend = smooth01((rt - 0.62) / 0.38);
      const rimGlow =
        Math.exp(-Math.pow((rad - RIM_RADIUS * 0.65) / (1.6 * TERRA_CONA_WORLD_SCALE), 2)) * craterT;
      const cr = 0.16 + 0.06 * (1 - highFactor) + rimGlow * 0.35;
      const cg = 0.14 + 0.05 * (1 - highFactor) + rimGlow * 0.11;
      const cb = 0.13 + 0.05 * (1 - highFactor);
      // Feather outer volcano skirt softly toward warm mossy volcanic soil/island olive
      colors.push(
        cr * (1 - edgeBlend) + 0.20 * edgeBlend,
        cg * (1 - edgeBlend) + 0.23 * edgeBlend,
        cb * (1 - edgeBlend) + 0.14 * edgeBlend,
      );
    }
  }

  // CCW outward winding when viewed from +Y (dx=cos, dz=sin increases clockwise from above)
  for (let r = 0; r < RING_SEGMENTS; r += 1) {
    for (let s = 0; s < RADIAL_SEGMENTS; s += 1) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1s, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Fix pole center normals (+Y) and weld normals along s=0 / s=RADIAL_SEGMENTS seam
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let s = 0; s <= RADIAL_SEGMENTS; s += 1) {
    norm.setXYZ(s, 0, 1, 0);
  }
  for (let r = 1; r <= RING_SEGMENTS; r += 1) {
    const i0 = r * stride;
    const i1 = i0 + RADIAL_SEGMENTS;
    const nx = norm.getX(i0) + norm.getX(i1);
    const ny = norm.getY(i0) + norm.getY(i1);
    const nz = norm.getZ(i0) + norm.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i0, nx / len, ny / len, nz / len);
    norm.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  norm.needsUpdate = true;
  return geo;
}
```

### src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts:156

```ts
export class AtlasThreeVolcanoLandmark {
  readonly group = new THREE.Group();
  readonly coneMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly calderaMesh: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly pbrMapCache: AtlasThreePbrMapCache | null;
  private readonly featherAlphaMap: THREE.DataTexture;
  private disposed = false;

  constructor(options?: { readonly loadTextures?: boolean }) {
    this.group.name = 'atlas3:terra-cona-fusai-volcano';
    this.group.position.set(FUSAI_VOLCANO_CENTER_X, 0, FUSAI_VOLCANO_CENTER_Z);

    const loadTex = options?.loadTextures ?? typeof window !== 'undefined';
    this.pbrMapCache = loadTex ? new AtlasThreePbrMapCache(2) : null;
    const rock = this.pbrMapCache?.loadSet('rock');
    this.featherAlphaMap = createFusaiAlphaFeatherMap();

    const coneGeo = buildFusaiVolcanoGeometry();
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      alphaMap: this.featherAlphaMap,
      alphaTest: 0.01,
      transparent: true,
      depthWrite: true,
      ...(rock
        ? {
            map: rock.diff,
            normalMap: rock.nor,
            roughnessMap: rock.rough,
            normalScale: new THREE.Vector2(1.25, 1.25),
          }
        : {}),
      roughness: 0.9,
      metalness: 0.05,
    });
    this.coneMesh = new THREE.Mesh(coneGeo, coneMat);
    this.coneMesh.name = 'atlas3:fusai-volcano-cone';
    // Underlying sculpted terrain relief already casts the mountain shadow; skip unfeathered cone shadow.
    this.coneMesh.castShadow = false;
    this.coneMesh.receiveShadow = true;

    const craterGeo = new THREE.CircleGeometry(RIM_RADIUS * 0.56, 20);
    craterGeo.rotateX(-Math.PI / 2);
    const craterMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 0.46, 0.11),
      transparent: true,
      opacity: 0.88,
      toneMapped: false,
    });
    this.calderaMesh = new THREE.Mesh(craterGeo, craterMat);
    this.calderaMesh.name = 'atlas3:fusai-volcano-caldera-glow';
    const centerElev = sampleTerraConaReliefElevation(FUSAI_VOLCANO_CENTER_X, FUSAI_VOLCANO_CENTER_Z) + 1.05;
    this.calderaMesh.position.set(0, centerElev, 0);

    this.group.add(this.coneMesh, this.calderaMesh);
  }

  sync(params: {
    readonly enabled: boolean;
    readonly political: boolean;
    readonly indoor: boolean;
    readonly presetId: AtlasGraphicsPresetId;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly elapsedSec: number;
    readonly reducedMotion?: boolean;
  }): boolean {
    if (this.disposed) return false;
    const visible = params.enabled && !params.political && !params.indoor;
    this.group.visible = visible;
    if (!visible) return false;

    this.coneMesh.castShadow = false;
    const reduced = params.reducedMotion ?? detectPrefersReducedMotion();
    const pulse = reduced ? 1.0 : 0.88 + 0.12 * Math.sin(params.elapsedSec * 1.9);
    const baseGlow =
      params.lightingMode === 'night' ? 1.0 : params.lightingMode === 'evening' ? 0.92 : 0.72;
    this.calderaMesh.material.opacity = baseGlow * pulse;
    if (params.presetId === 'lite') {
      this.calderaMesh.material.color.setRGB(0.95 * pulse, 0.34 * pulse, 0.10 * pulse);
    } else {
      this.calderaMesh.material.color.setRGB(1.95 * pulse, 0.46 * pulse, 0.12 * pulse);
    }
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.remove(this.coneMesh, this.calderaMesh);
    this.coneMesh.geometry.dispose();
    this.coneMesh.material.dispose();
    this.calderaMesh.geometry.dispose();
    this.calderaMesh.material.dispose();
    this.featherAlphaMap.dispose();
    this.pbrMapCache?.dispose();
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-world-roads.ts:16

```ts
export function buildTerraConaWorldRoadsGroup(input: {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly reachWu: number;
  readonly presetId: 'high' | 'balanced' | 'lite';
  readonly sampleY: (wx: number, wz: number) => number;
  readonly pbrMapCache?: AtlasThreePbrMapCache;
}): THREE.Group | null {
  const network = getTerraConaWorldRoadNetwork();
  const r = input.reachWu * 1.15;
  const cx = input.cameraX;
  const cz = input.cameraZ;

  const visibleRoads = network.roads.filter(
    (rd) =>
      !(cx < rd.minX - r || cx > rd.maxX + r || cz < rd.minZ - r || cz > rd.maxZ + r) &&
      (input.presetId !== 'lite' || rd.tier !== 'village_track'),
  );
  const visibleBridges: WorldBridgePlacement[] = network.bridges.filter(
    (b) => Math.hypot(b.x - cx, b.z - cz) <= r,
  );
  const visibleFarmlands =
    input.presetId === 'lite'
      ? []
      : network.farmlands.filter((f) => Math.hypot(f.x - cx, f.z - cz) <= r);

  const needsCobble =
    visibleRoads.some((rd) => rd.tier === 'imperial_trade') || visibleBridges.length > 0;
  const cobbleSet = needsCobble ? input.pbrMapCache?.loadSet('cobble') : undefined;

  return buildSolavisWorldRoadsGroup({
    roads: visibleRoads,
    bridges: visibleBridges,
    farmlands: visibleFarmlands,
    castBridgeShadows: input.presetId === 'high',
    sampleY: input.sampleY,
    cobbleTexture: cobbleSet?.diff ?? null,
    groupName: 'atlas3:terra-cona-world-roads',
  });
}
```

### src/infrastructure/world/atlas-three/atlas-three-world-roads.ts:57

```ts
export function buildTerraConaShrubsMesh(
  shrubs: readonly WorldShrubScatterItem[],
  sampleY: (wx: number, wz: number) => number,
): THREE.InstancedMesh | null {
  return buildSolavisShrubsMesh(shrubs, sampleY, 'atlas3:terra-cona-edge-shrubs');
}
```

### src/infrastructure/world/atlas-three/atlas-three-world-roads.ts:64

```ts
export function disposeTerraConaForestGroup(group: THREE.Group | null): void {
  disposeSolavisWorldRoadsGroup(group);
}
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts:25

```ts
export const HEIGHT_TEX_RES = 512;
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts:26

```ts
export const HEIGHT_TEX_MIN = -16;
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts:27

```ts
export const HEIGHT_TEX_MAX = 72;
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts:28

```ts
export const FALLBACK_HEIGHT_TOLERANCE = (HEIGHT_TEX_MAX - HEIGHT_TEX_MIN) / 255 * 1.5;
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts:42

```ts
export type TerraConaTerrainUniforms = {
  readonly active: { value: number };
  readonly map: { value: THREE.Texture | null };
  readonly mapReady: { value: number };
  readonly span: { value: number };
  readonly cityHub: { value: THREE.Vector4 };
  readonly cityGroundTint: { value: THREE.Color };
  readonly political: { value: number };
  readonly politicalMap: { value: THREE.DataTexture | null };
  readonly politicalReady: { value: number };
  readonly pbrGrass: { value: THREE.Texture | null };
  readonly pbrForest: { value: THREE.Texture | null };
  readonly pbrSand: { value: THREE.Texture | null };
  readonly pbrRock: { value: THREE.Texture | null };
  readonly pbrCobble: { value: THREE.Texture | null };
  readonly pbrGroundNor: { value: THREE.Texture | null };
  readonly pbrRockNor: { value: THREE.Texture | null };
  readonly pbrGroundRough: { value: THREE.Texture | null };
  readonly sunDir: { value: THREE.Vector3 };
  readonly rimColor: { value: THREE.Color };
  readonly pbrReady: { value: number };
};
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts:87

```ts
export type AtlasThreeWorldTerrainStats = {
  readonly enabled: boolean;
  readonly revisionKey: string | null;
  readonly chunkCount: number;
  readonly maxActiveLod: number;
  readonly coarseBaseCount: number;
  readonly totalTriangles: number;
  readonly liveGeometryCount: number;
  readonly incrementalSyncCount: number;
  readonly dirtyRemeshCount: number;
  readonly activeRegionIds: readonly string[];
  readonly chunks: readonly AtlasTerrainChunkDescriptor[];
  readonly cache: AtlasThreeTileCacheStats;
};
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts:111

```ts
export function buildTerrainChunkGeometry(
  source: AtlasWorldHeightfieldSource,
  descriptor: AtlasTerrainChunkDescriptor,
  stitch?: AtlasTerrainChunkEdgeStitch,
): { readonly geometry: THREE.BufferGeometry; readonly triangleCount: number } {
  const { resolution: res, heights } = sampleWorldChunkHeightGrid(source, descriptor);
  const stride = res + 1;
  const { minX, minZ, maxX, maxZ } = descriptor.boundsWorld;
  const stepX = (maxX - minX) / res;
  const stepZ = (maxZ - minZ) / res;
  if (source.baseRelief) {
    for (let r = 0; r <= res; r += 1) {
      const wz = minZ + r * stepZ;
      for (let c = 0; c <= res; c += 1) {
        const idx = r * stride + c;
        heights[idx] = applyUrbanCoreTerracing(source, minX + c * stepX, wz, heights[idx] ?? 0);
      }
    }
  }
  if (stitch) {
    stitchChunkGridBoundaryHeights(heights, res, stitch);
  }
  // Subtle monotonic lift by LOD level so finer chunks always win depth over L0 coarse base
  // without burying fine settlement architecture (~0.18 wu tall at Dornhain scale).
  const lodLift = descriptor.lodLevel * TERRAIN_LOD_LIFT_STEP;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const bakes: number[] = [];

  const hAt = (c: number, r: number): number => {
    if (c >= 0 && c <= res && r >= 0 && r <= res) {
      return heights[r * stride + c] ?? 0;
    }
    const wx = minX + c * stepX;
    const wz = minZ + r * stepZ;
    return applyUrbanCoreTerracing(source, wx, wz, sampleWorldHeight(source, wx, wz));
  };

  // Pre-bake hillshade/horizon AO (.x), signed coastline distance (.y), and cavity (.z)
  const chunkBake = bakeTerrainChunkSurfaceChannels({
    heights,
    resolution: res,
    stepX,
    stepZ,
    waterLevel: source.waterLevel,
    sampleOutside: hAt,
  });

  for (let r = 0; r <= res; r += 1) {
    const wz = minZ + r * stepZ;
    for (let c = 0; c <= res; c += 1) {
      const wx = minX + c * stepX;
      let elev = hAt(c, r);
      const hL = hAt(c - 1, r);
      const hR = hAt(c + 1, r);
      const hU = hAt(c, r - 1);
      const hD = hAt(c, r + 1);
      // Continuous cross-chunk analytical normal (eliminates chunk border seams & skirt normal bleed!)
      const nx = hL - hR;
      const ny = Math.max(0.25, stepX + stepZ);
      const nz = hU - hD;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const slope = Math.hypot(nx, nz) / ny;
      // Smooth coastline intersection: let sloped bathymetry intersect the ONE opaque ocean plane
      // for natural curved shorelines (no stair-step cliffs). Only keep legacy deep bury far below water.
      const isTerraCona =
        Boolean(source.baseRelief) || source.revisionKey.startsWith(TERRA_CONA_RELIEF_REVISION_KEY);
      const submerged = elev < source.waterLevel + 0.05;
      if (submerged && !isTerraCona) {
        elev = source.waterLevel - 14;
      }
      const baseCol = submerged
        ? new THREE.Color('#0c3548')
        : terrainColorAt(elev, source.waterLevel, slope);
      const col = submerged
        ? baseCol
        : blendTerrainVertexColor(baseCol, sampleWorldBiomeBlend(source, wx, wz));
      positions.push(wx, elev + lodLift, wz);
      normals.push(nx / nLen, ny / nLen, nz / nLen);
      uvs.push(wx / 74, wz / 74);
      colors.push(col.r, col.g, col.b);
      const bIdx = (r * stride + c) * 3;
      bakes.push(chunkBake[bIdx]!, chunkBake[bIdx + 1]!, chunkBake[bIdx + 2]!);
    }
  }

  // Smooth odd border vertices' normals & colors when stitched to a coarser neighbor so
  // shading transitions cleanly without LOD normal bands (#1311).
  if (stitch && (stitch.north || stitch.south || stitch.west || stitch.east)) {
    const blendPair = (idxOut: number, idxA: number, idxB: number): void => {
      const p = idxOut * 3;
      const pa = idxA * 3;
      const pb = idxB * 3;
      const nx = 0.5 * ((normals[pa] ?? 0) + (normals[pb] ?? 0));
      const ny = 0.5 * ((normals[pa + 1] ?? 1) + (normals[pb + 1] ?? 1));
      const nz = 0.5 * ((normals[pa + 2] ?? 0) + (normals[pb + 2] ?? 0));
      const nLen = Math.hypot(nx, ny, nz) || 1;
      normals[p] = nx / nLen;
      normals[p + 1] = ny / nLen;
      normals[p + 2] = nz / nLen;
      colors[p] = 0.5 * ((colors[pa] ?? 0) + (colors[pb] ?? 0));
      colors[p + 1] = 0.5 * ((colors[pa + 1] ?? 0) + (colors[pb + 1] ?? 0));
      colors[p + 2] = 0.5 * ((colors[pa + 2] ?? 0) + (colors[pb + 2] ?? 0));
      bakes[p] = 0.5 * ((bakes[pa] ?? 1) + (bakes[pb] ?? 1));
      bakes[p + 1] = 0.5 * ((bakes[pa + 1] ?? 0) + (bakes[pb + 1] ?? 0));
      bakes[p + 2] = 0.5 * ((bakes[pa + 2] ?? 0.5) + (bakes[pb + 2] ?? 0.5));
    };
    if (stitch.north) {
      for (let c = 1; c < res; c += 2) blendPair(c, c - 1, c + 1);
    }
    if (stitch.south) {
      const base = res * stride;
      for (let c = 1; c < res; c += 2) blendPair(base + c, base + c - 1, base + c + 1);
    }
    if (stitch.west) {
      for (let r = 1; r < res; r += 2) blendPair(r * stride, (r - 1) * stride, (r + 1) * stride);
    }
    if (stitch.east) {
      for (let r = 1; r < res; r += 2) {
        blendPair(r * stride + res, (r - 1) * stride + res, (r + 1) * stride + res);
      }
    }
  }

  const index: number[] = [];
  for (let r = 0; r < res; r += 1) {
    for (let c = 0; c < res; c += 1) {
      const i00 = r * stride + c;
      const i10 = r * stride + c + 1;
      const i01 = (r + 1) * stride + c;
      const i11 = (r + 1) * stride + c + 1;
      index.push(i00, i11, i10, i00, i01, i11);
    }
  }

  // Append downward skirts along chunk borders using copied surface normals
  // so skirts hide T-junction cracks without bleeding vertical normals into chunk edges!
  const appendSkirtEdge = (edgeIndices: readonly number[], drop: number) => {
    const baseStart = positions.length / 3;
    for (let k = 0; k < edgeIndices.length; k += 1) {
      const srcIdx = edgeIndices[k]!;
      const p3 = srcIdx * 3;
      const p2 = srcIdx * 2;
      positions.push(positions[p3]!, positions[p3 + 1]! - drop, positions[p3 + 2]!);
      normals.push(normals[p3]!, normals[p3 + 1]!, normals[p3 + 2]!);
      uvs.push(uvs[p2]!, uvs[p2 + 1]!);
      // Deep ocean-edge skirts match bathymetry tint so the HF AABB never reads as a plate.
      const edgeTint = drop > SKIRT_DROP_INTERNAL + 0.01 ? 0.35 : 0.94;
      colors.push(colors[p3]! * edgeTint, colors[p3 + 1]! * edgeTint, colors[p3 + 2]! * edgeTint);
      bakes.push(bakes[p3]!, bakes[p3 + 1]!, bakes[p3 + 2]!);
    }
    for (let k = 0; k + 1 < edgeIndices.length; k += 1) {
      const top0 = edgeIndices[k]!;
      const top1 = edgeIndices[k + 1]!;
      const bot0 = baseStart + k;
      const bot1 = baseStart + k + 1;
      index.push(top0, bot1, top1, top0, bot0, bot1);
    }
  };

  {
    const wb = source.worldBounds;
    const eps = source.rootHeightfield.cellSize * 0.51;
    const onNorth = Math.abs(minZ - wb.minZ) <= eps;
    const onSouth = Math.abs(maxZ - wb.maxZ) <= eps;
    const onWest = Math.abs(minX - wb.minX) <= eps;
    const onEast = Math.abs(maxX - wb.maxX) <= eps;
    // LOD>0: all four edges get T-junction skirts. L0: only world AABB edges (kill plate).
    const skirtAllInternal = descriptor.lodLevel > 0;
    if (skirtAllInternal || onNorth || onSouth || onWest || onEast) {
      const north: number[] = [];
      const south: number[] = [];
      const west: number[] = [];
      const east: number[] = [];
      for (let i = 0; i <= res; i += 1) {
        north.push(i);
        south.push(res * stride + (res - i));
        west.push((res - i) * stride);
        east.push(i * stride + res);
      }
      if (skirtAllInternal || onNorth) {
        appendSkirtEdge(north, onNorth ? SKIRT_DROP_WORLD_EDGE : SKIRT_DROP_INTERNAL);
      }
      if (skirtAllInternal || onSouth) {
        appendSkirtEdge(south, onSouth ? SKIRT_DROP_WORLD_EDGE : SKIRT_DROP_INTERNAL);
      }
      if (skirtAllInternal || onWest) {
        appendSkirtEdge(west, onWest ? SKIRT_DROP_WORLD_EDGE : SKIRT_DROP_INTERNAL);
      }
      if (skirtAllInternal || onEast) {
        appendSkirtEdge(east, onEast ? SKIRT_DROP_WORLD_EDGE : SKIRT_DROP_INTERNAL);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aTerrainBake', new THREE.Float32BufferAttribute(bakes, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return { geometry, triangleCount: index.length / 3 };
}
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts:36

```ts
export type WorldTerrainLifecycleContext = {
  readonly rootGroup: THREE.Group;
  readonly chunks: Map<string, TerrainChunkNode>;
  readonly stitchSignatures: Map<string, string>;
  readonly tileCache: AtlasThreeTerrainTileCache;
  readonly pbrMapCache: AtlasThreePbrMapCache;
  readonly placeholderWhiteTex: THREE.DataTexture;
  readonly placeholderNormalTex: THREE.DataTexture;
  readonly terraConaUniforms: TerraConaTerrainUniforms;
  pbrMapsRequested: boolean;
  terraConaTexture: THREE.Texture | null;
  terraConaLoading: boolean;
  readonly dirtyChunkInvalidations: Set<string>;
  readonly regionSources: Map<string, AtlasWorldHeightfieldSource>;
  readonly disposeEnhancedMaterial: () => void;
  readonly disposeChunkNode: (node: TerrainChunkNode) => void;
  readonly dispose: () => void;
  readonly rebuildHeightTextureFromBounds: (
    bounds: AtlasWorldTerrainBounds,
    revisionKey: string,
    sampleFn: (wx: number, wz: number) => number,
    options?: {
      readonly waterLevel?: number;
      readonly dirtyWorldBounds?: AtlasWorldTerrainBounds | null;
    },
  ) => void;
  source: AtlasWorldHeightfieldSource | null;
  catalog: AtlasTerrainRegionCatalog | null;
  lastPlan: AtlasWorldTerrainChunkPlan | null;
  lastActiveRegionIds: readonly string[];
  lastDirtyBounds: {
    readonly prevRevisionKey: string;
    readonly revisionKey: string;
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  } | null;
  heightTex: THREE.DataTexture | null;
  heightTexBounds: AtlasWorldTerrainBounds | null;
  heightTexRevision: string;
  readonly fallbackHeightTexture: { value: THREE.DataTexture | null };
  readonly fallbackHeightBounds: { value: THREE.Vector4 };
  terraConaPoliticalTex: THREE.DataTexture | null;
  terraConaLoadToken: number;
  forceFullRemesh: boolean;
  preserveCacheOnNextSync: boolean;
  preserveNonDirtyOnRevisionChange: boolean;
  disposed: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts:87

```ts
export function markTerrainDirtyBounds(
  ctx: WorldTerrainLifecycleContext,
    dirtyWorldBounds: AtlasWorldTerrainBounds | null | undefined,
    opts?: { readonly preserveCache?: boolean },
  ): void {
    const preserveCache = Boolean(opts?.preserveCache);
    ctx.preserveCacheOnNextSync = preserveCache;
    if (!dirtyWorldBounds || ctx.chunks.size === 0) {
      ctx.dirtyChunkInvalidations.clear();
      ctx.preserveNonDirtyOnRevisionChange = false;
      ctx.forceFullRemesh = true;
      if (!preserveCache) {
        ctx.tileCache.invalidateByTerrainSourceKeyNot('__flush_all__');
      }
      return;
    }
    if (ctx.forceFullRemesh) return;
    const activeDescs = [...ctx.chunks.values()].map((c) => c.descriptor);
    let maxCellStep = 0;
    for (const d of activeDescs) {
      const res = Math.max(1, d.resolution);
      const sx = (d.boundsWorld.maxX - d.boundsWorld.minX) / res;
      const sz = (d.boundsWorld.maxZ - d.boundsWorld.minZ) / res;
      if (sx > maxCellStep) maxCellStep = sx;
      if (sz > maxCellStep) maxCellStep = sz;
    }
    const bakeMargin =
      Math.max(TERRAIN_BAKE_CHUNK_COAST_MAX_WU, maxCellStep * TERRAIN_BAKE_HORIZON_RADIUS_CELLS) +
      0.5;
    if (!preserveCache) {
      ctx.tileCache.invalidateByWorldBounds(dirtyWorldBounds, bakeMargin);
    }
    const dirtyIds = computeDirtyTerrainChunkIds(activeDescs, dirtyWorldBounds, bakeMargin);
    for (const id of dirtyIds) {
      ctx.dirtyChunkInvalidations.add(id);
    }
    if (!preserveCache) {
      ctx.tileCache.invalidateByChunkIds(dirtyIds);
    }
    ctx.preserveNonDirtyOnRevisionChange = true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts:129

```ts
export function setTerrainSource(
  ctx: WorldTerrainLifecycleContext,
    source: AtlasWorldHeightfieldSource | null,
    dirtyWorldBounds?: AtlasWorldTerrainBounds | null,
    opts?: { readonly preserveCache?: boolean },
  ): void {
    if (
      !ctx.catalog &&
      ctx.source?.revisionKey === source?.revisionKey &&
      Boolean(ctx.source) === Boolean(source)
    ) {
      return;
    }
    const prevRevKey = ctx.catalog?.revisionKey ?? ctx.source?.revisionKey ?? '';
    if (source && (ctx.catalog !== null || ctx.source)) {
      const effectiveDirty = ctx.catalog !== null ? null : dirtyWorldBounds;
      markTerrainDirtyBounds(ctx, effectiveDirty, opts);
      ctx.lastDirtyBounds =
        effectiveDirty && !ctx.forceFullRemesh
          ? {
              prevRevisionKey: prevRevKey,
              revisionKey: source.revisionKey,
              minX: effectiveDirty.minX,
              minZ: effectiveDirty.minZ,
              maxX: effectiveDirty.maxX,
              maxZ: effectiveDirty.maxZ,
            }
          : null;
    } else {
      ctx.dirtyChunkInvalidations.clear();
      ctx.lastDirtyBounds = null;
      ctx.preserveNonDirtyOnRevisionChange = false;
      ctx.preserveCacheOnNextSync = false;
      ctx.forceFullRemesh = false;
    }
    ctx.catalog = null;
    ctx.regionSources.clear();
    ctx.source = source;
    if (!source) {
      ctx.dispose();
    } else {
      if (source.regionId) ctx.regionSources.set(source.regionId, source);
      ctx.rebuildHeightTextureFromBounds(
        source.worldBounds,
        source.revisionKey,
        (wx, wz) => applyUrbanCoreTerracing(source, wx, wz, sampleWorldHeight(source, wx, wz)),
        { waterLevel: source.waterLevel, dirtyWorldBounds: ctx.lastDirtyBounds },
      );
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts:181

```ts
export function setTerrainCatalog(
  ctx: WorldTerrainLifecycleContext,
    catalog: AtlasTerrainRegionCatalog | null,
    dirtyWorldBounds?: AtlasWorldTerrainBounds | null,
    opts?: { readonly preserveCache?: boolean },
  ): void {
    if (ctx.catalog?.revisionKey === catalog?.revisionKey && Boolean(ctx.catalog) === Boolean(catalog)) {
      return;
    }
    const prevRevKey = ctx.catalog?.revisionKey ?? ctx.source?.revisionKey ?? '';
    if (catalog && (ctx.catalog || ctx.source)) {
      const effectiveDirty = ctx.catalog ? dirtyWorldBounds : null;
      markTerrainDirtyBounds(ctx, effectiveDirty, opts);
      ctx.lastDirtyBounds =
        effectiveDirty && !ctx.forceFullRemesh
          ? {
              prevRevisionKey: prevRevKey,
              revisionKey: catalog.revisionKey,
              minX: effectiveDirty.minX,
              minZ: effectiveDirty.minZ,
              maxX: effectiveDirty.maxX,
              maxZ: effectiveDirty.maxZ,
            }
          : null;
    } else {
      ctx.dirtyChunkInvalidations.clear();
      ctx.lastDirtyBounds = null;
      ctx.preserveNonDirtyOnRevisionChange = false;
      ctx.preserveCacheOnNextSync = false;
      ctx.forceFullRemesh = false;
    }
    ctx.catalog = catalog;
    ctx.source = null;
    ctx.regionSources.clear();
    if (!catalog) {
      ctx.dispose();
      return;
    }
    for (const region of catalog.regions) {
      ctx.regionSources.set(region.regionId, createRegionHeightfieldSource(region));
    }
    const primary = catalog.regions[0]!;
    const primarySource = ctx.regionSources.get(primary.regionId)!;
    ctx.source = primarySource;
    let minX = primarySource.worldBounds.minX;
    let minZ = primarySource.worldBounds.minZ;
    let maxX = primarySource.worldBounds.maxX;
    let maxZ = primarySource.worldBounds.maxZ;
    for (const src of ctx.regionSources.values()) {
      if (src.worldBounds.minX < minX) minX = src.worldBounds.minX;
      if (src.worldBounds.minZ < minZ) minZ = src.worldBounds.minZ;
      if (src.worldBounds.maxX > maxX) maxX = src.worldBounds.maxX;
      if (src.worldBounds.maxZ > maxZ) maxZ = src.worldBounds.maxZ;
    }
    ctx.rebuildHeightTextureFromBounds(
      { minX, minZ, maxX, maxZ },
      catalog.revisionKey,
      (wx, wz) => {
        let src = primarySource;
        for (const candidate of ctx.regionSources.values()) {
          const b = candidate.worldBounds;
          if (wx >= b.minX && wx <= b.maxX && wz >= b.minZ && wz <= b.maxZ) {
            src = candidate;
            break;
          }
        }
        return applyUrbanCoreTerracing(src, wx, wz, sampleCatalogWorldHeight(catalog, wx, wz));
      },
      {
        waterLevel: catalog.waterLevel ?? primarySource.waterLevel,
        dirtyWorldBounds: ctx.lastDirtyBounds,
      },
    );
  }
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts:256

```ts
export function releaseTerrainSceneResources(ctx: WorldTerrainLifecycleContext): void {
    for (const node of ctx.chunks.values()) {
      ctx.disposeChunkNode(node);
    }
    ctx.chunks.clear();
    ctx.stitchSignatures.clear();
    ctx.dirtyChunkInvalidations.clear();
    ctx.lastDirtyBounds = null;
    ctx.preserveCacheOnNextSync = false;
    ctx.preserveNonDirtyOnRevisionChange = false;
    ctx.forceFullRemesh = false;
    if (ctx.heightTex) {
      ctx.heightTex.dispose();
      ctx.heightTex = null;
      ctx.heightTexRevision = '';
      ctx.heightTexBounds = null;
    }
    ctx.fallbackHeightTexture.value = null;
    ctx.fallbackHeightBounds.value.set(0, 0, 0, 0);
    ctx.terraConaUniforms.map.value = null;
    ctx.terraConaUniforms.mapReady.value = 0;
    ctx.terraConaUniforms.active.value = 0;
    ctx.terraConaLoadToken += 1;
    ctx.terraConaLoading = false;
    ctx.terraConaUniforms.political.value = 0;
    ctx.terraConaUniforms.politicalMap.value = null;
    ctx.terraConaUniforms.politicalReady.value = 0;
    ctx.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
    if (ctx.terraConaTexture) {
      ctx.terraConaTexture.dispose();
      ctx.terraConaTexture = null;
    }
    if (ctx.terraConaPoliticalTex) {
      ctx.terraConaPoliticalTex.dispose();
      ctx.terraConaPoliticalTex = null;
    }
    ctx.lastPlan = null;
    ctx.lastActiveRegionIds = [];
    ctx.regionSources.clear();
    ctx.terraConaUniforms.pbrReady.value = 0;
    ctx.pbrMapsRequested = false;
    ctx.disposeEnhancedMaterial();
    ctx.catalog = null;
    ctx.source = null;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts:302

```ts
export function disposeTerrain(ctx: WorldTerrainLifecycleContext): void {
    ctx.disposed = true;
    ctx.tileCache.dispose();
    for (const node of ctx.chunks.values()) {
      ctx.disposeChunkNode(node);
    }
    ctx.chunks.clear();
    ctx.stitchSignatures.clear();
    ctx.dirtyChunkInvalidations.clear();
    ctx.lastDirtyBounds = null;
    ctx.preserveCacheOnNextSync = false;
    ctx.preserveNonDirtyOnRevisionChange = false;
    ctx.forceFullRemesh = false;
    if (ctx.heightTex) {
      ctx.heightTex.dispose();
      ctx.heightTex = null;
      ctx.heightTexRevision = '';
      ctx.heightTexBounds = null;
    }
    ctx.fallbackHeightTexture.value = null;
    ctx.fallbackHeightBounds.value.set(0, 0, 0, 0);
    ctx.terraConaUniforms.map.value = null;
    ctx.terraConaUniforms.mapReady.value = 0;
    ctx.terraConaUniforms.active.value = 0;
    ctx.terraConaUniforms.political.value = 0;
    ctx.terraConaUniforms.politicalMap.value = null;
    ctx.terraConaUniforms.politicalReady.value = 0;
    ctx.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
    if (ctx.terraConaTexture) {
      ctx.terraConaTexture.dispose();
      ctx.terraConaTexture = null;
    }
    if (ctx.terraConaPoliticalTex) {
      ctx.terraConaPoliticalTex.dispose();
      ctx.terraConaPoliticalTex = null;
    }
    ctx.pbrMapCache.dispose();
    ctx.placeholderWhiteTex.dispose();
    ctx.placeholderNormalTex.dispose();
    ctx.terraConaUniforms.pbrReady.value = 0;
    ctx.pbrMapsRequested = false;
    ctx.terraConaLoadToken += 1;
    ctx.terraConaLoading = false;
    ctx.disposeEnhancedMaterial();
    ctx.lastPlan = null;
    ctx.lastActiveRegionIds = [];
    ctx.regionSources.clear();
    ctx.catalog = null;
    ctx.source = null;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts:353

```ts
export function readTerrainHeightFieldTexture(
  heightTex: THREE.DataTexture | null,
  heightTexBounds: AtlasWorldTerrainBounds | null,
  source: AtlasWorldHeightfieldSource | null,
  catalog: AtlasTerrainRegionCatalog | null,
) {
  const b = heightTexBounds ?? source?.worldBounds ?? null;
  const extentX = b ? Math.max(1e-3, b.maxX - b.minX) : 1000;
  const extentZ = b ? Math.max(1e-3, b.maxZ - b.minZ) : 1000;
  return {
    texture: heightTex,
    minH: HEIGHT_TEX_MIN,
    maxH: HEIGHT_TEX_MAX,
    waterLevel: catalog?.waterLevel ?? source?.waterLevel ?? 0,
    worldMinX: b?.minX ?? 0,
    worldMinZ: b?.minZ ?? 0,
    worldExtentX: extentX,
    worldExtentZ: extentZ,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts:374

```ts
export function checkTerrainHitVisible(
  chunks: Map<string, TerrainChunkNode>,
  rootVisible: boolean,
  fallbackHeightTexture: { value: THREE.DataTexture | null },
  fallbackHeightBounds: { value: THREE.Vector4 },
  object: THREE.Object3D, point: { readonly x: number; readonly y: number; readonly z: number }): boolean {
    const node = chunks.get(object.userData.chunkId);
    if (node?.mesh !== object) return !object.name.startsWith('atlas3:terrain-chunk:');
    if (!rootVisible || !object.visible) return false;
    const mask = node.fallbackMask;
    if (!mask || mask.count.value === 0) return true;
    const ub = mask.unionBounds.value;
    if (point.x < ub.x || point.x > ub.z || point.z < ub.y || point.z > ub.w) {
      return true;
    }
    for (let index = 0; index < mask.count.value; index += 1) {
      const bounds = mask.bounds.value[index]!;
      if (point.x >= bounds.x && point.x <= bounds.z && point.z >= bounds.y && point.z <= bounds.w) {
        const height = sampleFallbackHeight(mask, point.x, point.z);
        return height === null || point.y <= height + FALLBACK_HEIGHT_TOLERANCE;
      }
    }
    return true;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts:399

```ts
export function buildTerrainStats(
  chunks: Map<string, TerrainChunkNode>,
  lastPlan: AtlasWorldTerrainChunkPlan | null,
  lastActiveRegionIds: readonly string[],
  catalog: AtlasTerrainRegionCatalog | null,
  source: AtlasWorldHeightfieldSource | null,
  incrementalSyncCount: number,
  dirtyRemeshCount: number,
  tileCache: AtlasThreeTerrainTileCache,
): AtlasThreeWorldTerrainStats {
    let totalTriangles = 0;
    for (const node of chunks.values()) {
      totalTriangles += node.triangleCount;
    }
    return {
      enabled: Boolean(catalog || source),
      revisionKey: catalog?.revisionKey ?? source?.revisionKey ?? null,
      chunkCount: chunks.size,
      maxActiveLod: lastPlan?.maxActiveLod ?? 0,
      coarseBaseCount: lastPlan?.coarseBaseCount ?? 0,
      totalTriangles,
      liveGeometryCount: chunks.size,
      incrementalSyncCount,
      dirtyRemeshCount,
      activeRegionIds: lastActiveRegionIds,
      chunks: lastPlan?.chunks ?? [],
      cache: tileCache.getStats(),
    };
  }
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts:46

```ts
export type WorldTerrainSyncInput = {
  readonly camera: AtlasWorldCameraState;
  readonly viewportPx: { readonly width: number; readonly height: number };
  readonly config?: Partial<AtlasWorldTerrainChunkPlanConfig>;
  readonly authScopeKey?: string;
  readonly streamingBudget?: AtlasStreamingPresetBudget;
};
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts:54

```ts
export type WorldTerrainSyncContext = {
  readonly rootGroup: THREE.Group;
  readonly chunks: Map<string, TerrainChunkNode>;
  readonly stitchSignatures: Map<string, string>;
  readonly tileCache: AtlasThreeTerrainTileCache;
  readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry;
  readonly getTerrainMaterial: () => THREE.Material;
  readonly source: AtlasWorldHeightfieldSource | null;
  readonly catalog: AtlasTerrainRegionCatalog | null;
  readonly presetId: AtlasGraphicsPresetId;
  readonly streamingBudget: AtlasStreamingPresetBudget | null;
  readonly terraConaUniforms: TerraConaTerrainUniforms | null;
  readonly fallbackHeightTexture: { value: THREE.DataTexture | null };
  readonly fallbackHeightBounds: { value: THREE.Vector4 };
  readonly applyStreamingBudget: (budget: AtlasStreamingPresetBudget) => void;
  readonly setAuthScope: (authScopeKey: string, force?: boolean) => number;
  readonly resolveSourceForChunk: (desc: AtlasTerrainChunkDescriptor) => AtlasWorldHeightfieldSource | null;
  readonly resolveChunkMaterial: () => THREE.Material;
  readonly disposeChunkNode: (node: TerrainChunkNode) => void;
  readonly disposeChunkMaterial: (node: TerrainChunkNode) => void;
  readonly enhanceMaterial: (
    baseMaterial: THREE.MeshStandardMaterial,
    fallbackMask: TerrainFallbackMask,
    presetId: AtlasGraphicsPresetId,
    terraConaUniforms?: TerraConaTerrainUniforms,
  ) => THREE.MeshStandardMaterial;
  readonly syncFallbackMasks: () => void;
  readonly dirtyChunkInvalidations: Set<string>;
  dirtyRemeshCount: number;
  incrementalSyncCount: number;
  lastActiveRegionIds: readonly string[];
  lastPlan: AtlasWorldTerrainChunkPlan | null;
  forceFullRemesh: boolean;
  preserveCacheOnNextSync: boolean;
  preserveNonDirtyOnRevisionChange: boolean;
};
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts:91

```ts
export type WorldTerrainHeightTexContext = {
  heightTex: THREE.DataTexture | null;
  heightTexBounds: AtlasWorldTerrainBounds | null;
  heightTexRevision: string;
  heightTexWaterLevel?: number | null;
  readonly fallbackHeightTexture: { value: THREE.DataTexture | null };
  readonly fallbackHeightBounds: { value: THREE.Vector4 };
  lastBakeStats?: TerrainHeightTexBakeStats | null;
};
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts:101

```ts
export function rebuildWorldTerrainHeightTexture(
  ctx: WorldTerrainHeightTexContext,
  bounds: AtlasWorldTerrainBounds,
  revisionKey: string,
  sample: (wx: number, wz: number) => number,
  options?: {
    readonly waterLevel?: number;
    readonly dirtyWorldBounds?: AtlasWorldTerrainBounds | null;
  },
): void {
  const waterLevel = options?.waterLevel ?? 0;
  const sameWaterLevel =
    ctx.heightTexWaterLevel != null && Math.abs(ctx.heightTexWaterLevel - waterLevel) <= 1e-4;
  if (ctx.heightTex && ctx.heightTexRevision === revisionKey && sameWaterLevel) return;
  const spanX = Math.max(1e-3, bounds.maxX - bounds.minX);
  const spanZ = Math.max(1e-3, bounds.maxZ - bounds.minZ);
  const stepX = spanX / HEIGHT_TEX_RES;
  const stepZ = spanZ / HEIGHT_TEX_RES;
  const prevBounds = ctx.heightTexBounds;
  const sameBounds =
    prevBounds != null &&
    Math.abs(prevBounds.minX - bounds.minX) <= 1e-3 &&
    Math.abs(prevBounds.minZ - bounds.minZ) <= 1e-3 &&
    Math.abs(prevBounds.maxX - bounds.maxX) <= 1e-3 &&
    Math.abs(prevBounds.maxZ - bounds.maxZ) <= 1e-3;
  const texExists =
    ctx.heightTex &&
    ctx.heightTex.image.data instanceof Uint8Array &&
    ctx.heightTex.image.data.length === HEIGHT_TEX_RES * HEIGHT_TEX_RES * 4;
  const data = texExists
    ? (ctx.heightTex!.image.data as Uint8Array)
    : new Uint8Array(HEIGHT_TEX_RES * HEIGHT_TEX_RES * 4);
  const invRange = 1 / (HEIGHT_TEX_MAX - HEIGHT_TEX_MIN);
  const wantsIncremental = Boolean(texExists && sameBounds && sameWaterLevel && options?.dirtyWorldBounds);
  const dirtyRect = wantsIncremental
    ? worldBoundsToDirtyPixelRect({
        dirtyWorldBounds: options!.dirtyWorldBounds!,
        textureBounds: bounds,
        width: HEIGHT_TEX_RES,
        height: HEIGHT_TEX_RES,
        haloTexels: 2,
      })
    : null;
  // If dirtyWorldBounds fell completely outside textureBounds on an existing texture, nothing to rebake.
  if (wantsIncremental && !dirtyRect) {
    ctx.heightTexRevision = revisionKey;
    return;
  }
  const minR = dirtyRect?.minRow ?? 0;
  const maxR = dirtyRect?.maxRow ?? HEIGHT_TEX_RES - 1;
  const minC = dirtyRect?.minCol ?? 0;
  const maxC = dirtyRect?.maxCol ?? HEIGHT_TEX_RES - 1;
  for (let r = minR; r <= maxR; r += 1) {
    const wz = bounds.minZ + ((r + 0.5) / HEIGHT_TEX_RES) * spanZ;
    for (let c = minC; c <= maxC; c += 1) {
      const wx = bounds.minX + ((c + 0.5) / HEIGHT_TEX_RES) * spanX;
      const h = sample(wx, wz);
      const norm = Math.max(0, Math.min(1, (h - HEIGHT_TEX_MIN) * invRange));
      const byte = Math.round(norm * 255);
      const off = (r * HEIGHT_TEX_RES + c) * 4;
      data[off] = byte;
      data[off + 3] = 255;
    }
  }
  ctx.lastBakeStats = bakeWorldHeightTexDerivedChannels({
    rgba: data,
    width: HEIGHT_TEX_RES,
    height: HEIGHT_TEX_RES,
    heightMin: HEIGHT_TEX_MIN,
    heightMax: HEIGHT_TEX_MAX,
    waterLevel,
    stepX,
    stepZ,
    dirtyRect,
  });
  if (texExists) {
    ctx.heightTex!.needsUpdate = true;
    ctx.fallbackHeightTexture.value = ctx.heightTex;
    ctx.heightTexRevision = revisionKey;
    ctx.heightTexBounds = bounds;
    ctx.heightTexWaterLevel = waterLevel;
    ctx.fallbackHeightBounds.value.set(bounds.minX, bounds.minZ, spanX, spanZ);
    return;
  }
  const tex = new THREE.DataTexture(data, HEIGHT_TEX_RES, HEIGHT_TEX_RES, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false;
  tex.needsUpdate = true;
  ctx.heightTex = tex;
  ctx.fallbackHeightTexture.value = tex;
  ctx.fallbackHeightBounds.value.set(bounds.minX, bounds.minZ, spanX, spanZ);
  ctx.heightTexRevision = revisionKey;
  ctx.heightTexBounds = bounds;
  ctx.heightTexWaterLevel = waterLevel;
}
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts:201

```ts
export function syncWorldTerrainFallbackMasks(ctx: {
  readonly chunks: Map<string, TerrainChunkNode>;
}): void {
    for (const fallback of ctx.chunks.values()) {
      const mask = fallback.fallbackMask;
      if (!mask) continue;
      const refinements: TerrainChunkNode[] = [];
      for (const candidate of ctx.chunks.values()) {
        if (candidate.descriptor.lodLevel === 0 || candidate.regionId !== fallback.regionId) continue;
        refinements.push(candidate);
      }
      // Prioritize finest-detail refinements if caller exceeds MAX_FALLBACK_REFINEMENTS.
      refinements.sort((left, right) => right.descriptor.lodLevel - left.descriptor.lodLevel);
      const count = Math.min(refinements.length, MAX_FALLBACK_REFINEMENTS);
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      for (let index = 0; index < count; index += 1) {
        const bounds = refinements[index]!.descriptor.boundsWorld;
        mask.bounds.value[index]!.set(bounds.minX, bounds.minZ, bounds.maxX, bounds.maxZ);
        if (bounds.minX < minX) minX = bounds.minX;
        if (bounds.minZ < minZ) minZ = bounds.minZ;
        if (bounds.maxX > maxX) maxX = bounds.maxX;
        if (bounds.maxZ > maxZ) maxZ = bounds.maxZ;
      }
      mask.count.value = count;
      if (count > 0) {
        mask.unionBounds.value.set(minX, minZ, maxX, maxZ);
      } else {
        mask.unionBounds.value.set(1, 1, -1, -1);
      }
    }
  }
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts:236

```ts
export function syncWorldTerrainChunks(
  ctx: WorldTerrainSyncContext,
  input: WorldTerrainSyncInput,
): AtlasWorldTerrainChunkPlan | null {
    if (!ctx.catalog && !ctx.source) return null;
    if (input.authScopeKey !== undefined) {
      ctx.setAuthScope(input.authScopeKey);
    }
    if (input.streamingBudget) {
      ctx.applyStreamingBudget(input.streamingBudget);
    }
    const activeBudget = input.streamingBudget ?? ctx.streamingBudget;
    const effectiveConfig: Partial<AtlasWorldTerrainChunkPlanConfig> & {
      readonly maxActiveRegions?: number;
    } = {
      ...(activeBudget
        ? {
            maxChunks: activeBudget.maxTerrainChunks,
            maxLodLevel: activeBudget.maxTerrainLod,
            chunkResolution: activeBudget.terrainChunkResolution,
            splitScreenPx: activeBudget.terrainSplitScreenPx,
          }
        : {}),
      ...(input.config ?? {}),
    };
    ctx.incrementalSyncCount += 1;

    const plan = ctx.catalog
      ? planMultiRegionTerrainChunks({
          catalog: ctx.catalog,
          camera: input.camera,
          viewportPx: input.viewportPx,
          config: effectiveConfig,
          maxActiveRegions: effectiveConfig.maxActiveRegions,
        })
      : planWorldTerrainChunks({
          source: ctx.source!,
          camera: input.camera,
          viewportPx: input.viewportPx,
          config: effectiveConfig,
        });
    ctx.lastPlan = plan;
    if (ctx.catalog) {
      ctx.lastActiveRegionIds = (plan as AtlasMultiRegionTerrainChunkPlan).activeRegionIds;
    } else if (ctx.source?.regionId) {
      ctx.lastActiveRegionIds = [ctx.source.regionId];
    } else {
      ctx.lastActiveRegionIds = [];
    }

    const planRevision = ctx.catalog?.revisionKey ?? ctx.source!.revisionKey;
    const currentAuthScopeKey = ctx.tileCache.getStats().authScopeKey;
    const wantedIds = new Set(plan.chunks.map((c) => c.chunkId));
    const stitchByChunk = computeChunkEdgeStitchFlags(plan.chunks);
    const keepUnmodifiedChunks = ctx.preserveNonDirtyOnRevisionChange && !ctx.forceFullRemesh;
    const preserveCache = ctx.preserveCacheOnNextSync;
    ctx.preserveNonDirtyOnRevisionChange = false;
    ctx.preserveCacheOnNextSync = false;
    ctx.forceFullRemesh = false;

    for (const [id, node] of [...ctx.chunks.entries()]) {
      const evicted = !wantedIds.has(id);
      const fullRevisionFlush = node.revisionKey !== planRevision && !keepUnmodifiedChunks;
      const dirtyEvictFlush = ctx.dirtyChunkInvalidations.has(id) && !preserveCache;
      if (fullRevisionFlush || (evicted && dirtyEvictFlush)) {
        ctx.disposeChunkNode(node);
        ctx.chunks.delete(id);
        ctx.stitchSignatures.delete(id);
      } else if (evicted) {
        ctx.rootGroup.remove(node.mesh);
        ctx.disposeChunkMaterial(node);
        ctx.tileCache.put({
          key: node.cacheKey,
          authScopeKey: currentAuthScopeKey,
          terrainSourceKey: node.revisionKey,
          chunkId: node.chunkId,
          chunkResolution: node.descriptor.resolution,
          geometry: node.geometry,
          worldBounds: node.descriptor.boundsWorld,
        });
        ctx.chunks.delete(id);
        ctx.stitchSignatures.delete(id);
      }
    }

    const material = ctx.resolveChunkMaterial();
    for (const desc of plan.chunks) {
      const stitch = stitchByChunk.get(desc.chunkId) ?? {
        north: false,
        south: false,
        west: false,
        east: false,
      };
      const stitchMaskBits =
        (stitch.north ? 1 : 0) |
        (stitch.south ? 2 : 0) |
        (stitch.west ? 4 : 0) |
        (stitch.east ? 8 : 0);
      const stitchSig = `${stitch.north ? 1 : 0}${stitch.south ? 1 : 0}${stitch.west ? 1 : 0}${stitch.east ? 1 : 0}`;
      const cacheKey = buildAtlasTerrainTileCacheKey({
        authScopeKey: currentAuthScopeKey,
        terrainSourceKey: planRevision,
        chunkId: desc.chunkId,
        chunkResolution: desc.resolution,
        edgeStitchMask: stitchMaskBits,
      });
      const existing = ctx.chunks.get(desc.chunkId);
      const isDirty = ctx.dirtyChunkInvalidations.has(desc.chunkId);
      const prevStitchSig = ctx.stitchSignatures.get(desc.chunkId);
      const prevB = existing?.descriptor.boundsWorld;
      const sameBounds =
        prevB != null &&
        Math.abs(prevB.minX - desc.boundsWorld.minX) <= 1e-4 &&
        Math.abs(prevB.minZ - desc.boundsWorld.minZ) <= 1e-4 &&
        Math.abs(prevB.maxX - desc.boundsWorld.maxX) <= 1e-4 &&
        Math.abs(prevB.maxZ - desc.boundsWorld.maxZ) <= 1e-4;
      if (
        existing &&
        !isDirty &&
        sameBounds &&
        existing.descriptor.resolution === desc.resolution &&
        prevStitchSig === stitchSig
      ) {
        existing.revisionKey = planRevision;
        existing.cacheKey = cacheKey;
        continue;
      }
      if (existing) {
        if (!isDirty && (existing.revisionKey === planRevision || preserveCache)) {
          ctx.rootGroup.remove(existing.mesh);
          ctx.disposeChunkMaterial(existing);
          ctx.tileCache.put({
            key: existing.cacheKey,
            authScopeKey: currentAuthScopeKey,
            terrainSourceKey: existing.revisionKey,
            chunkId: existing.chunkId,
            chunkResolution: existing.descriptor.resolution,
            geometry: existing.geometry,
            worldBounds: existing.descriptor.boundsWorld,
          });
        } else {
          ctx.disposeChunkNode(existing);
        }
        ctx.chunks.delete(desc.chunkId);
        ctx.stitchSignatures.delete(desc.chunkId);
      }
      let geometry: THREE.BufferGeometry | null = !isDirty
        ? ctx.tileCache.take(cacheKey, currentAuthScopeKey)
        : null;
      let triangleCount = 0;
      if (geometry) {
        const idxCount = geometry.getIndex()?.count ?? geometry.getAttribute('position')?.count ?? 0;
        triangleCount = Math.floor(idxCount / 3);
      } else {
        const chunkSource = ctx.resolveSourceForChunk(desc);
        if (!chunkSource) continue;
        const built = buildTerrainChunkGeometry(chunkSource, desc, stitch);
        geometry = built.geometry;
        triangleCount = built.triangleCount;
      }
      if (isDirty) {
        ctx.dirtyRemeshCount += 1;
      }
      let fallbackMask: TerrainFallbackMask | null = null;
      let chunkMaterial = material;
      const baseTerrainMaterial = ctx.getTerrainMaterial();
      if (
        desc.isCoarseBase &&
        desc.lodLevel === 0 &&
        baseTerrainMaterial instanceof THREE.MeshStandardMaterial
      ) {
        fallbackMask = {
          count: { value: 0 },
          unionBounds: { value: new THREE.Vector4(1, 1, -1, -1) },
          bounds: { value: Array.from({ length: MAX_FALLBACK_REFINEMENTS }, () => new THREE.Vector4()) },
          heightTexture: ctx.fallbackHeightTexture,
          heightBounds: ctx.fallbackHeightBounds,
        };
        const enhancedL0 = ctx.enhanceMaterial(
          baseTerrainMaterial,
          fallbackMask,
          ctx.presetId,
          ctx.terraConaUniforms.active.value > 0.5 ? ctx.terraConaUniforms : undefined,
        );
        if (enhancedL0 !== baseTerrainMaterial) {
          ctx.cloneRegistry?.register(baseTerrainMaterial, enhancedL0);
        }
        chunkMaterial = enhancedL0;
      }
      const mesh = new THREE.Mesh(geometry, chunkMaterial);
      mesh.castShadow = desc.lodLevel >= 1;
      mesh.receiveShadow = true;
      mesh.name = `atlas3:terrain-chunk:${desc.chunkId}`;
      mesh.userData.chunkId = desc.chunkId;
      mesh.userData.lodLevel = desc.lodLevel;
      mesh.userData.regionId = desc.regionId ?? null;
      mesh.renderOrder = desc.isCoarseBase && desc.lodLevel === 0 ? 0 : 1;
      ctx.rootGroup.add(mesh);
      ctx.stitchSignatures.set(desc.chunkId, stitchSig);
      ctx.chunks.set(desc.chunkId, {
        chunkId: desc.chunkId,
        revisionKey: planRevision,
        cacheKey,
        regionId: desc.regionId ?? null,
        descriptor: desc,
        mesh,
        geometry,
        triangleCount,
        fallbackMask,
      });
    }
    ctx.syncFallbackMasks();
    ctx.dirtyChunkInvalidations.clear();

    return plan;
  }
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts:69

```ts
export const TERRAIN_HEIGHT_TEX_RES = HEIGHT_TEX_RES;
```

### src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts:71

```ts
export class AtlasThreeWorldTerrain {
  readonly rootGroup = new THREE.Group();
  private readonly chunks = new Map<string, TerrainChunkNode>();
  private source: AtlasWorldHeightfieldSource | null = null;
  private catalog: AtlasTerrainRegionCatalog | null = null;
  private regionSources = new Map<string, AtlasWorldHeightfieldSource>();
  private lastPlan: AtlasWorldTerrainChunkPlan | null = null;
  private lastActiveRegionIds: readonly string[] = [];
  private incrementalSyncCount = 0;
  private dirtyRemeshCount = 0;
  private readonly stitchSignatures = new Map<string, string>();
  private readonly dirtyChunkInvalidations = new Set<string>();
  private lastDirtyBounds: {
    readonly prevRevisionKey: string;
    readonly revisionKey: string;
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  } | null = null;
  private preserveNonDirtyOnRevisionChange = false;
  private preserveCacheOnNextSync = false;
  private forceFullRemesh = false;
  private enhancedMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly fallbackHeightTexture = { value: null as THREE.DataTexture | null };
  private readonly fallbackHeightBounds = { value: new THREE.Vector4() };
  private readonly placeholderWhiteTex = createPlaceholder1x1Texture(255, 255, 255, true);
  private readonly placeholderNormalTex = createPlaceholder1x1Texture(128, 128, 255, false);
  private readonly pbrMapCache = new AtlasThreePbrMapCache(4);
  private pbrMapsRequested = false;
  private disposed = false;
  private readonly terraConaUniforms: TerraConaTerrainUniforms = {
    active: { value: 0 },
    map: { value: null },
    mapReady: { value: 0 },
    span: { value: 1200 },
    cityHub: { value: new THREE.Vector4(0, 0, 0, 0) },
    cityGroundTint: { value: new THREE.Color(0x9c9484) },
    political: { value: 0 },
    politicalMap: { value: null },
    politicalReady: { value: 0 },
    pbrGrass: { value: this.placeholderWhiteTex },
    pbrForest: { value: this.placeholderWhiteTex },
    pbrSand: { value: this.placeholderWhiteTex },
    pbrRock: { value: this.placeholderWhiteTex },
    pbrCobble: { value: this.placeholderWhiteTex },
    pbrGroundNor: { value: this.placeholderNormalTex },
    pbrRockNor: { value: this.placeholderNormalTex },
    pbrGroundRough: { value: this.placeholderWhiteTex },
    sunDir: { value: new THREE.Vector3(-12, 16, 10).normalize() },
    rimColor: { value: new THREE.Color('#dbe8f2') },
    pbrReady: { value: 0 },
  };
  private terraConaTexture: THREE.Texture | null = null;
  private terraConaPoliticalTex: THREE.DataTexture | null = null;
  private terraConaLoading = false;
  private terraConaLoadToken = 0;
  private heightTex: THREE.DataTexture | null = null;
  private heightTexRevision = '';
  private heightTexBounds: AtlasWorldTerrainBounds | null = null;
  private readonly tileCache = new AtlasThreeTerrainTileCache();
  private streamingBudget: AtlasStreamingPresetBudget | null = null;
  private presetId: AtlasGraphicsPresetId = 'balanced';

  constructor(
    private readonly getTerrainMaterial: () => THREE.Material,
    private readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry,
  ) {
    this.rootGroup.name = 'atlas3:shared-world-terrain';
  }

  private disposeEnhancedMaterial(): void {
    if (!this.enhancedMaterial) return;
    this.cloneRegistry?.unregister(this.enhancedMaterial);
    this.enhancedMaterial.dispose();
    this.enhancedMaterial = null;
  }

  /** Clears cached terrain material and mounted chunk meshes so the next sync rebuilds cleanly. */
  invalidateMaterial(): void {
    this.disposeEnhancedMaterial();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.lastPlan = null;
    this.lastDirtyBounds = null;
    this.forceFullRemesh = true;
  }

  setPresetId(nextPresetId: AtlasGraphicsPresetId): void {
    if (nextPresetId === this.presetId) return;
    this.presetId = nextPresetId;
    this.disposeEnhancedMaterial();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.lastPlan = null;
    this.lastDirtyBounds = null;
    this.forceFullRemesh = true;
  }

  setAuthScope(authScopeKey: string, force = false): number {
    const prevScope = this.tileCache.getStats().authScopeKey;
    if (!force && prevScope === authScopeKey) return 0;
    const purged = this.tileCache.setAuthScope(authScopeKey, force);
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.dirtyChunkInvalidations.clear();
    this.disposeEnhancedMaterial();
    this.lastPlan = null;
    this.lastDirtyBounds = null;
    this.heightTexRevision = '';
    this.preserveNonDirtyOnRevisionChange = false;
    this.preserveCacheOnNextSync = false;
    this.forceFullRemesh = true;
    return purged;
  }

  handleContextRestored(): void {
    if (this.heightTex) this.heightTex.needsUpdate = true;
    if (this.terraConaTexture) this.terraConaTexture.needsUpdate = true;
    if (this.terraConaPoliticalTex) this.terraConaPoliticalTex.needsUpdate = true;
  }

  hasTerraConaTexture(): boolean {
    return this.terraConaPoliticalTex !== null || this.terraConaUniforms.mapReady.value > 0.5;
  }

  private ensureTerraConaPoliticalTexture(): void {
    if (this.terraConaPoliticalTex) return;
    const buf = buildTerraConaPoliticalMapBuffer();
    const copy = new Uint8Array(buf.data);
    const tex = new THREE.DataTexture(copy, buf.width, buf.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    this.terraConaPoliticalTex = tex;
    this.terraConaUniforms.politicalMap.value = tex;
    this.terraConaUniforms.politicalReady.value = 1;
  }

  setTerraConaMapStyle(style: TerraConaMapStyle): void {
    const isPolitical = style === 'political';
    if (isPolitical) this.ensureTerraConaPoliticalTexture();
    this.terraConaUniforms.political.value = isPolitical ? 1 : 0;
  }

  setTerraConaLighting(sunDir: THREE.Vector3, rimHex: string | number): void {
    this.terraConaUniforms.sunDir.value.copy(sunDir).normalize();
    this.terraConaUniforms.rimColor.value.set(rimHex);
  }

  private ensureTerraConaPbrMaps(onReady?: () => void): void {
    if (this.pbrMapsRequested) return;
    if (!resolveAtlasMaterialQualityTier(this.presetId).enableTerrainDetailShader) return;
    this.pbrMapsRequested = true;
    const kinds = ['grass', 'forest', 'sand', 'rock', 'cobble'] as const;
    let remaining = kinds.length;
    const token = this.terraConaLoadToken;
    const markReady = (): void => {
      if (this.disposed || token !== this.terraConaLoadToken) return;
      remaining -= 1;
      if (remaining <= 0) {
        this.terraConaUniforms.pbrReady.value = 1;
        onReady?.();
      }
    };
    const grass = this.pbrMapCache.loadSet('grass', markReady);
    const forest = this.pbrMapCache.loadSet('forest', markReady);
    const sand = this.pbrMapCache.loadSet('sand', markReady);
    const rock = this.pbrMapCache.loadSet('rock', markReady);
    const cobble = this.pbrMapCache.loadSet('cobble', markReady);
    if (!grass || !forest || !sand || !rock || !cobble) return;
    this.terraConaUniforms.pbrGrass.value = grass.diff;
    this.terraConaUniforms.pbrForest.value = forest.diff;
    this.terraConaUniforms.pbrSand.value = sand.diff;
    this.terraConaUniforms.pbrRock.value = rock.diff;
    this.terraConaUniforms.pbrCobble.value = cobble.diff;
    this.terraConaUniforms.pbrGroundNor.value = grass.nor;
    this.terraConaUniforms.pbrRockNor.value = rock.nor;
    this.terraConaUniforms.pbrGroundRough.value = grass.rough;
  }

  setTerraConaEnabled(enabled: boolean, onTextureReady?: () => void): void {
    const prevActive = this.terraConaUniforms.active.value > 0.5;
    this.terraConaUniforms.active.value = enabled ? 1 : 0;
    if (prevActive !== enabled) this.invalidateMaterial();
    if (!enabled) {
      this.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
      this.terraConaUniforms.political.value = 0;
      return;
    }
    this.ensureTerraConaPoliticalTexture();
    this.ensureTerraConaPbrMaps(onTextureReady);
    this.terraConaUniforms.mapReady.value = 1;
    onTextureReady?.();
  }

  updateTerraConaFrame(
    span: number,
    cityHubX = 0,
    cityHubZ = 0,
    cityHubRadius = 0,
    cityHubActive = false,
    cityGroundTintHex?: number,
  ): void {
    this.terraConaUniforms.span.value = Number.isFinite(span) ? span : 1200;
    this.terraConaUniforms.cityHub.value.set(
      cityHubX,
      cityHubZ,
      cityHubRadius,
      cityHubActive ? 1 : 0,
    );
    if (cityGroundTintHex !== undefined && Number.isFinite(cityGroundTintHex)) {
      this.terraConaUniforms.cityGroundTint.value.setHex(cityGroundTintHex);
    }
  }

  applyStreamingBudget(budget: AtlasStreamingPresetBudget): void {
    const prev = this.streamingBudget;
    if (
      prev &&
      prev.presetId === budget.presetId &&
      prev.maxCachedTerrainTiles === budget.maxCachedTerrainTiles &&
      prev.maxCacheBytes === budget.maxCacheBytes &&
      prev.maxTerrainChunks === budget.maxTerrainChunks &&
      prev.maxTerrainLod === budget.maxTerrainLod &&
      prev.terrainChunkResolution === budget.terrainChunkResolution &&
      prev.terrainSplitScreenPx === budget.terrainSplitScreenPx
    ) {
      return;
    }
    this.streamingBudget = budget;
    this.setPresetId(budget.presetId);
    this.tileCache.applyLimits(budget.maxCachedTerrainTiles, budget.maxCacheBytes);
  }

  private createLifecycleContext(): WorldTerrainLifecycleContext {
    const s = this;
    return {
      rootGroup: s.rootGroup, chunks: s.chunks, stitchSignatures: s.stitchSignatures,
      tileCache: s.tileCache, pbrMapCache: s.pbrMapCache,
      placeholderWhiteTex: s.placeholderWhiteTex, placeholderNormalTex: s.placeholderNormalTex,
      terraConaUniforms: s.terraConaUniforms, fallbackHeightTexture: s.fallbackHeightTexture, fallbackHeightBounds: s.fallbackHeightBounds,
      dirtyChunkInvalidations: s.dirtyChunkInvalidations, regionSources: s.regionSources,
      disposeEnhancedMaterial: () => s.disposeEnhancedMaterial(),
      disposeChunkNode: (n) => s.disposeChunkNode(n),
      dispose: () => s.dispose(),
      rebuildHeightTextureFromBounds: (b, r, fn, opts) => s.rebuildHeightTextureFromBounds(b, r, fn, opts),
      get source() { return s.source; }, set source(v) { s.source = v; },
      get catalog() { return s.catalog; }, set catalog(v) { s.catalog = v; },
      get lastPlan() { return s.lastPlan; }, set lastPlan(v) { s.lastPlan = v; },
      get lastActiveRegionIds() { return s.lastActiveRegionIds; }, set lastActiveRegionIds(v) { s.lastActiveRegionIds = v; },
      get lastDirtyBounds() { return s.lastDirtyBounds; }, set lastDirtyBounds(v) { s.lastDirtyBounds = v; },
      get heightTex() { return s.heightTex; }, set heightTex(v) { s.heightTex = v; },
      get heightTexBounds() { return s.heightTexBounds; }, set heightTexBounds(v) { s.heightTexBounds = v; },
      get heightTexRevision() { return s.heightTexRevision; }, set heightTexRevision(v) { s.heightTexRevision = v; },
      get terraConaPoliticalTex() { return s.terraConaPoliticalTex; }, set terraConaPoliticalTex(v) { s.terraConaPoliticalTex = v; },
      get pbrMapsRequested() { return s.pbrMapsRequested; }, set pbrMapsRequested(v) { s.pbrMapsRequested = v; },
      get terraConaTexture() { return s.terraConaTexture; }, set terraConaTexture(v) { s.terraConaTexture = v; },
      get terraConaLoading() { return s.terraConaLoading; }, set terraConaLoading(v) { s.terraConaLoading = v; },
      get terraConaLoadToken() { return s.terraConaLoadToken; }, set terraConaLoadToken(v) { s.terraConaLoadToken = v; },
      get forceFullRemesh() { return s.forceFullRemesh; }, set forceFullRemesh(v) { s.forceFullRemesh = v; },
      get preserveCacheOnNextSync() { return s.preserveCacheOnNextSync; }, set preserveCacheOnNextSync(v) { s.preserveCacheOnNextSync = v; },
      get preserveNonDirtyOnRevisionChange() { return s.preserveNonDirtyOnRevisionChange; }, set preserveNonDirtyOnRevisionChange(v) { s.preserveNonDirtyOnRevisionChange = v; },
      get disposed() { return s.disposed; }, set disposed(v) { s.disposed = v; },
    };
  }

  setSource(
    source: AtlasWorldHeightfieldSource | null,
    dirtyBounds?: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number } | null,
    options?: { readonly preserveCache?: boolean },
  ): void {
    setTerrainSource(this.createLifecycleContext(), source, dirtyBounds, options);
  }

  setCatalog(
    catalog: AtlasTerrainRegionCatalog | null,
    dirtyBounds?: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number } | null,
    options?: { readonly preserveCache?: boolean },
  ): void {
    setTerrainCatalog(this.createLifecycleContext(), catalog, dirtyBounds, options);
  }

  getSource(): AtlasWorldHeightfieldSource | null { return this.source; }
  getRevisionKey(): string | null { return this.catalog?.revisionKey ?? this.source?.revisionKey ?? null; }
  getLastDirtyBounds() { return this.lastDirtyBounds ? { ...this.lastDirtyBounds } : null; }
  getCatalog(): AtlasTerrainRegionCatalog | null { return this.catalog; }
  getHeightFieldTexture() {
    return readTerrainHeightFieldTexture(this.heightTex, this.heightTexBounds, this.source, this.catalog);
  }

  private heightTexWaterLevel: number | null = null;
  private rebuildHeightTextureFromBounds(
    bounds: AtlasWorldTerrainBounds,
    revisionKey: string,
    sampleFn: (wx: number, wz: number) => number,
    options?: {
      readonly waterLevel?: number;
      readonly dirtyWorldBounds?: AtlasWorldTerrainBounds | null;
    },
  ): void {
    const state = {
      heightTex: this.heightTex,
      heightTexBounds: this.heightTexBounds,
      heightTexRevision: this.heightTexRevision,
      heightTexWaterLevel: this.heightTexWaterLevel,
      fallbackHeightTexture: this.fallbackHeightTexture,
      fallbackHeightBounds: this.fallbackHeightBounds,
    };
    rebuildWorldTerrainHeightTexture(state, bounds, revisionKey, sampleFn, options);
    this.heightTex = state.heightTex;
    this.heightTexBounds = state.heightTexBounds;
    this.heightTexRevision = state.heightTexRevision;
    this.heightTexWaterLevel = state.heightTexWaterLevel;
  }

  private resolveSourceForChunk(desc: AtlasTerrainChunkDescriptor): AtlasWorldHeightfieldSource | null {
    return desc.regionId ? (this.regionSources.get(desc.regionId) ?? this.source) : this.source;
  }

  private resolveChunkMaterial(): THREE.Material {
    if (this.enhancedMaterial) return this.enhancedMaterial;
    const base = this.getTerrainMaterial();
    if (base instanceof THREE.MeshStandardMaterial) {
      this.enhancedMaterial = enhanceWorldTerrainMaterial(
        base,
        undefined,
        this.presetId,
        this.terraConaUniforms.active.value > 0.5 ? this.terraConaUniforms : undefined,
      );
      if (this.enhancedMaterial !== base) {
        this.cloneRegistry?.register(base, this.enhancedMaterial);
      }
      return this.enhancedMaterial;
    }
    return base;
  }

  getChunkMeshes(): readonly THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const node of this.chunks.values()) out.push(node.mesh);
    return out;
  }

  isTerrainHitVisible(object: THREE.Object3D, point: { readonly x: number; readonly y: number; readonly z: number }): boolean {
    return checkTerrainHitVisible(this.chunks, this.rootGroup.visible, this.fallbackHeightTexture, this.fallbackHeightBounds, object, point);
  }

  sampleElevation(worldX: number, worldZ: number): number {
    if (this.catalog) {
      const raw = sampleCatalogWorldHeight(this.catalog, worldX, worldZ);
      let src = this.source;
      for (const candidate of this.regionSources.values()) {
        const b = candidate.worldBounds;
        if (worldX >= b.minX && worldX <= b.maxX && worldZ >= b.minZ && worldZ <= b.maxZ) {
          src = candidate;
          break;
        }
      }
      const terraced = src ? applyUrbanCoreTerracing(src, worldX, worldZ, raw) : raw;
      return terraced + ATLAS_TERRAIN_CHUNK_MAX_LOD * TERRAIN_LOD_LIFT_STEP;
    }
    if (!this.source) return 0;
    return applyUrbanCoreTerracing(this.source, worldX, worldZ, sampleWorldHeight(this.source, worldX, worldZ))
      + ATLAS_TERRAIN_CHUNK_MAX_LOD * TERRAIN_LOD_LIFT_STEP;
  }

  sync(input: WorldTerrainSyncInput): AtlasWorldTerrainChunkPlan | null {
    const s = this;
    const ctx: WorldTerrainSyncContext = {
      rootGroup: s.rootGroup, chunks: s.chunks, stitchSignatures: s.stitchSignatures,
      tileCache: s.tileCache, cloneRegistry: s.cloneRegistry,
      getTerrainMaterial: s.getTerrainMaterial,
      get source() { return s.source; },
      get catalog() { return s.catalog; },
      get presetId() { return s.presetId; },
      get streamingBudget() { return s.streamingBudget; },
      get terraConaUniforms() { return s.terraConaUniforms; },
      fallbackHeightTexture: s.fallbackHeightTexture, fallbackHeightBounds: s.fallbackHeightBounds,
      applyStreamingBudget: (b) => s.applyStreamingBudget(b),
      setAuthScope: (k, f) => s.setAuthScope(k, f),
      resolveSourceForChunk: (d) => s.resolveSourceForChunk(d),
      resolveChunkMaterial: () => s.resolveChunkMaterial(),
      disposeChunkNode: (n) => s.disposeChunkNode(n),
      disposeChunkMaterial: (n) => s.disposeChunkMaterial(n),
      enhanceMaterial: enhanceWorldTerrainMaterial,
      syncFallbackMasks: () => s.syncFallbackMasks(),
      dirtyChunkInvalidations: s.dirtyChunkInvalidations,
      get dirtyRemeshCount() { return s.dirtyRemeshCount; }, set dirtyRemeshCount(v) { s.dirtyRemeshCount = v; },
      get incrementalSyncCount() { return s.incrementalSyncCount; }, set incrementalSyncCount(v) { s.incrementalSyncCount = v; },
      get lastActiveRegionIds() { return s.lastActiveRegionIds; }, set lastActiveRegionIds(v) { s.lastActiveRegionIds = v; },
      get lastPlan() { return s.lastPlan; }, set lastPlan(v) { s.lastPlan = v; },
      get forceFullRemesh() { return s.forceFullRemesh; }, set forceFullRemesh(v) { s.forceFullRemesh = v; },
      get preserveCacheOnNextSync() { return s.preserveCacheOnNextSync; }, set preserveCacheOnNextSync(v) { s.preserveCacheOnNextSync = v; },
      get preserveNonDirtyOnRevisionChange() { return s.preserveNonDirtyOnRevisionChange; }, set preserveNonDirtyOnRevisionChange(v) { s.preserveNonDirtyOnRevisionChange = v; },
    };
    return syncWorldTerrainChunks(ctx, input);
  }

  getStats(): AtlasThreeWorldTerrainStats {
    return buildTerrainStats(
      this.chunks, this.lastPlan, this.lastActiveRegionIds, this.catalog, this.source,
      this.incrementalSyncCount, this.dirtyRemeshCount, this.tileCache,
    );
  }

  releaseSceneResources(): void { releaseTerrainSceneResources(this.createLifecycleContext()); }
  dispose(): void { disposeTerrain(this.createLifecycleContext()); }

  private disposeChunkNode(node: TerrainChunkNode): void {
    this.rootGroup.remove(node.mesh);
    node.geometry.dispose();
    this.disposeChunkMaterial(node);
  }

  private disposeChunkMaterial(node: TerrainChunkNode): void {
    if (node.fallbackMask) {
      if (node.mesh.material instanceof THREE.MeshStandardMaterial) {
        this.cloneRegistry?.unregister(node.mesh.material);
      }
      node.mesh.material.dispose();
    }
  }

  private syncFallbackMasks(): void {
    syncWorldTerrainFallbackMasks({ chunks: this.chunks });
  }
}
```

### src/infrastructure/world/atlas-three/atlas-three-zone-prop-preview.ts:26

```ts
export type AtlasThreeZonePropPreviewSpec = SolavisZonePropPreviewSpec;
```

### src/infrastructure/world/atlas-three/atlas-three-zone-prop-preview.ts:30

```ts
export function buildCommittedStreetPropsGroup(input: {
  readonly doc: UnifiedCanvasDoc;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly isNight?: boolean;
  readonly isPlayerView?: boolean;
  readonly activeFloorLevel?: number | null;
  readonly hideProps?: boolean;
}): THREE.Group | null {
  if (input.hideProps) return null;
  const activeFl = typeof input.activeFloorLevel === 'number' ? Math.round(input.activeFloorLevel) : null;
  const props: SolavisCommittedStreetPropInput[] = [];
  for (const obj of input.doc.objects) {
    if (!isValidAtlasStreetPropKind(obj.streetPropKind)) continue;
    if (input.isPlayerView && obj.secret === true) continue;
    if (activeFl !== null && (typeof obj.floorLevel === 'number' ? Math.round(obj.floorLevel) : 0) !== activeFl) {
      continue;
    }
    props.push({
      id: obj.id,
      kind: obj.streetPropKind,
      x: obj.x,
      z: obj.y,
      angleDeg: typeof obj.angle === 'number' && Number.isFinite(obj.angle) ? obj.angle : 0,
      size: typeof obj.size === 'number' && Number.isFinite(obj.size) ? obj.size : 2,
    });
  }
  if (props.length === 0) return null;

  return buildSolavisCommittedStreetPropsGroup({
    props,
    sampleY: input.sampleY,
    castShadows: input.presetId === 'high',
    isNight: input.isNight === true,
    createTreeAssets: () => ({
      trunkGeo: buildBranchedTreeTrunk('broadleaf'),
      crownGeo: buildFoliageCardCrown('broadleaf'),
      crownMat: createFoliageMaterial('broadleaf', 0xdde6c8),
    }),
    groupName: 'atlas3:committed-street-props',
  });
}
```

### src/infrastructure/world/atlas-three/atlas-three-zone-prop-preview.ts:73

```ts
export function disposeCommittedStreetPropsGroup(group: THREE.Group | null): void {
  disposeSolavisCommittedStreetPropsGroup(group);
}
```

### src/infrastructure/world/atlas-three/atlas-unified-input.ts:15

```ts
export type NormalizedWheelInput = {
  readonly deltaX: number;
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly metaKey: boolean;
  readonly clientX: number;
  readonly clientY: number;
  readonly viewportHeight: number;
};
```

### src/infrastructure/world/atlas-three/atlas-unified-input.ts:27

```ts
export type UnifiedWheelAction =
  | {
      readonly kind: 'pinch-zoom';
      readonly zoomDelta: number;
      readonly clientX: number;
      readonly clientY: number;
    }
  | {
      readonly kind: 'wheel-zoom';
      readonly zoomDelta: number;
      readonly clientX: number;
      readonly clientY: number;
    }
  | {
      readonly kind: 'pan';
      readonly deltaX: number;
      readonly deltaY: number;
    }
  | {
      readonly kind: 'orbit';
      readonly deltaYawRad: number;
      readonly deltaPitchRad: number;
    };
```

### src/infrastructure/world/atlas-three/atlas-unified-input.ts:63

```ts
export function normalizeWheelDelta(
  deltaX: number,
  deltaY: number,
  deltaMode: number,
  viewportHeight: number,
): { readonly dx: number; readonly dy: number } {
  const safeH = Math.max(100, Number.isFinite(viewportHeight) ? viewportHeight : 800);
  const mult = deltaMode === 1 ? LINE_HEIGHT_PX : deltaMode === 2 ? safeH : 1;
  return {
    dx: Number.isFinite(deltaX) ? deltaX * mult : 0,
    dy: Number.isFinite(deltaY) ? deltaY * mult : 0,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-unified-input.ts:81

```ts
export function classifyUnifiedWheelGesture(ev: NormalizedWheelInput): UnifiedWheelAction {
  const { dx, dy } = normalizeWheelDelta(ev.deltaX, ev.deltaY, ev.deltaMode, ev.viewportHeight);

  // 1) Chromium / Firefox Trackpad Pinch (or Ctrl+Wheel) → Zoom toward cursor (E3)
  if (ev.ctrlKey) {
    // Trackpad pinch wheel deltas are typically small (~±2..25 px); scale smoothly & clamp.
    return {
      kind: 'pinch-zoom',
      zoomDelta: clampZoomDelta(dy * 4.5),
      clientX: ev.clientX,
      clientY: ev.clientY,
    };
  }

  // 2) Shift + Wheel/Trackpad → Orbit camera
  if (ev.shiftKey) {
    return {
      kind: 'orbit',
      deltaYawRad: -(dx !== 0 ? dx : dy) * 0.0045,
      deltaPitchRad: (dx !== 0 ? dy : 0) * 0.0035,
    };
  }

  // 3) Meta/Cmd + Wheel → Zoom toward cursor
  if (ev.metaKey) {
    return {
      kind: 'wheel-zoom',
      zoomDelta: clampZoomDelta(dy),
      clientX: ev.clientX,
      clientY: ev.clientY,
    };
  }

  // 4) Two-Finger Trackpad Scroll → Pan (E4):
  // macOS trackpad emits pixel-mode (deltaMode===0) events with horizontal deltaX
  // or smooth sub-notch vertical deltas (< 48px, non-120 multiples).
  const isMouseNotch =
    ev.deltaMode !== 0 ||
    (Math.abs(dx) < 0.01 && Math.abs(dy) >= 48 && Math.abs(dy % 40) < 0.5);

  if (!isMouseNotch && (Math.abs(dx) > 0.01 || Math.abs(dy) < 48)) {
    return {
      kind: 'pan',
      deltaX: dx,
      deltaY: dy,
    };
  }

  // 5) Standard physical mouse wheel → Zoom toward cursor
  return {
    kind: 'wheel-zoom',
    zoomDelta: clampZoomDelta(dy),
    clientX: ev.clientX,
    clientY: ev.clientY,
  };
}
```

### src/infrastructure/world/atlas-three/atlas-unified-input.ts:139

```ts
export type SafariGestureEventLike = Event & {
  readonly scale?: number;
  readonly clientX?: number;
  readonly clientY?: number;
};
```

### src/infrastructure/world/atlas-three/atlas-unified-input.ts:149

```ts
export function safariGestureScaleToZoomDelta(prevScale: number, nextScale: number): number {
  const safePrev = Math.max(0.05, Number.isFinite(prevScale) ? prevScale : 1);
  const safeNext = Math.max(0.05, Number.isFinite(nextScale) ? nextScale : safePrev);
  const ratio = safeNext / safePrev;
  // Positive delta zooms out, negative delta zooms in (matches wheel deltaY convention).
  return -Math.log(ratio) * 620;
}
```

### src/infrastructure/world/atlas-three/atlas-unified-input.ts:157

```ts
export type AtlasUnifiedInputCallbacks = {
  readonly onZoomAtScreen: (zoomDelta: number, px: number, py: number) => void;
  readonly onPanByScreen: (deltaX: number, deltaY: number) => void;
  readonly onOrbitByDelta: (deltaYawRad: number, deltaPitchRad: number) => void;
};
```

### src/infrastructure/world/atlas-three/atlas-unified-input.ts:167

```ts
export function bindAtlasUnifiedInput(
  element: HTMLElement,
  callbacks: AtlasUnifiedInputCallbacks,
): () => void {
  let lastSafariScale = 1;

  const onWheel = (ev: WheelEvent) => {
    ev.preventDefault();
    const rect = element.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    const action = classifyUnifiedWheelGesture({
      deltaX: ev.deltaX,
      deltaY: ev.deltaY,
      deltaMode: ev.deltaMode,
      ctrlKey: ev.ctrlKey,
      shiftKey: ev.shiftKey,
      metaKey: ev.metaKey,
      clientX: px,
      clientY: py,
      viewportHeight: rect.height || window.innerHeight || 800,
    });

    if (action.kind === 'pinch-zoom' || action.kind === 'wheel-zoom') {
      callbacks.onZoomAtScreen(action.zoomDelta, action.clientX, action.clientY);
    } else if (action.kind === 'pan') {
      callbacks.onPanByScreen(action.deltaX, action.deltaY);
    } else if (action.kind === 'orbit') {
      callbacks.onOrbitByDelta(action.deltaYawRad, action.deltaPitchRad);
    }
  };

  const onGestureStart = (raw: Event) => {
    const ev = raw as SafariGestureEventLike;
    ev.preventDefault();
    lastSafariScale = typeof ev.scale === 'number' && Number.isFinite(ev.scale) ? ev.scale : 1;
  };

  const onGestureChange = (raw: Event) => {
    const ev = raw as SafariGestureEventLike;
    ev.preventDefault();
    const nextScale = typeof ev.scale === 'number' && Number.isFinite(ev.scale) ? ev.scale : lastSafariScale;
    const zoomDelta = safariGestureScaleToZoomDelta(lastSafariScale, nextScale);
    lastSafariScale = nextScale;
    if (Math.abs(zoomDelta) < 0.01) return;
    const rect = element.getBoundingClientRect();
    const px = typeof ev.clientX === 'number' ? ev.clientX - rect.left : rect.width / 2;
    const py = typeof ev.clientY === 'number' ? ev.clientY - rect.top : rect.height / 2;
    callbacks.onZoomAtScreen(zoomDelta, px, py);
  };

  const onGestureEnd = (ev: Event) => {
    ev.preventDefault();
    lastSafariScale = 1;
  };

  element.addEventListener('wheel', onWheel, { passive: false });
  element.addEventListener('gesturestart', onGestureStart, { passive: false } as AddEventListenerOptions);
  element.addEventListener('gesturechange', onGestureChange, { passive: false } as AddEventListenerOptions);
  element.addEventListener('gestureend', onGestureEnd, { passive: false } as AddEventListenerOptions);

  return () => {
    element.removeEventListener('wheel', onWheel);
    element.removeEventListener('gesturestart', onGestureStart);
    element.removeEventListener('gesturechange', onGestureChange);
    element.removeEventListener('gestureend', onGestureEnd);
  };
}
```

### src/infrastructure/world/atlas-three/pbr-textures.ts:18

```ts
export const ATLAS_PBR_KINDS = ATLAS_PBR_SURFACE_KINDS;
```

### src/infrastructure/world/atlas-three/pbr-textures.ts:20

```ts
export type AtlasPbrKind = AtlasPbrSurfaceKind;
```

### src/infrastructure/world/atlas-three/pbr-textures.ts:22

```ts
export type AtlasPbrTextureSet = {
  readonly map: THREE.Texture;
  readonly normal: THREE.Texture;
  readonly rough: THREE.Texture;
  readonly height: THREE.Texture;
};
```

### src/infrastructure/world/atlas-three/pbr-textures.ts:98

```ts
export class AtlasPbrTextureLibrary {
  private readonly sets = new Map<string, AtlasPbrTextureSet>();

  constructor(
    private readonly size: number,
    private readonly anisotropy: number,
  ) {}

  get(kind: AtlasPbrKind, seed?: string | number): AtlasPbrTextureSet {
    const effectiveSeed = seed !== undefined ? seed : defaultSeedForKind(kind);
    const seedTag =
      typeof effectiveSeed === 'number'
        ? `n:${Number.isFinite(effectiveSeed) ? Math.trunc(effectiveSeed) : 0}`
        : `s:${effectiveSeed}`;
    const cacheKey = `${kind}|${seedTag}`;
    const cached = this.sets.get(cacheKey);
    if (cached) {
      this.sets.delete(cacheKey);
      this.sets.set(cacheKey, cached);
      return cached;
    }

    const created = synthesizeSurface(kind, this.size, this.anisotropy, effectiveSeed);
    this.sets.set(cacheKey, created);
    while (this.sets.size > 32) {
      const oldestKey = this.sets.keys().next().value;
      if (!oldestKey) break;
      const evicted = this.sets.get(oldestKey);
      this.sets.delete(oldestKey);
      if (evicted) {
        evicted.map.dispose();
        evicted.normal.dispose();
        evicted.rough.dispose();
        evicted.height.dispose();
      }
    }
    return created;
  }

  dispose(): void {
    for (const set of this.sets.values()) {
      set.map.dispose();
      set.normal.dispose();
      set.rough.dispose();
      set.height.dispose();
    }
    this.sets.clear();
  }
}
```

### src/infrastructure/world/city-blueprint/city-blueprint-loader.ts:20

```ts
export const DEFAULT_CITY_BLUEPRINT_BASE_URL = '/assets/city-blueprints' as const;
```

### src/infrastructure/world/city-blueprint/city-blueprint-loader.ts:21

```ts
export const DEFAULT_CITY_BLUEPRINT_CACHE_MAX = 24 as const;
```

### src/infrastructure/world/city-blueprint/city-blueprint-loader.ts:23

```ts
export type CityBlueprintLoadOptions = {
  readonly signal?: AbortSignal;
  readonly isPlayerView?: boolean;
};
```

### src/infrastructure/world/city-blueprint/city-blueprint-loader.ts:58

```ts
export class CityBlueprintLoader {
  private readonly baseUrl: string;
  private readonly maxCacheEntries: number;
  private catalogIndexCache: CityBlueprintCatalogIndex | null = null;
  private settlementsIndexCache: CityBlueprintSettlementsCatalogIndex | null = null;
  private readonly blueprintCache = new Map<string, CityBlueprintV1>();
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
    this.catalogIndexCache = null;
    this.settlementsIndexCache = null;
  }
}
```

### src/infrastructure/world/city-blueprint/city-blueprint-loader.ts:302

```ts
export const cityBlueprintLoader = new CityBlueprintLoader();
```

### src/infrastructure/world/host-world-adapter.ts:13

```ts
export type HostWorldAdapter = HostWorldPorts & {
  readonly transport: 'host';
  readonly rpcNames: typeof HOST_WORLD_RPC_NAMES;
};
```

### src/infrastructure/world/host-world-adapter.ts:22

```ts
export function createHostWorldAdapter(ports: HostWorldPorts): HostWorldAdapter {
  return {
    transport: 'host',
    rpcNames: HOST_WORLD_RPC_NAMES,
    listOwnedWorlds: (actorId) => ports.listOwnedWorlds(actorId),
    getWorld: (actorId, worldId) => ports.getWorld(actorId, worldId),
    createOwnedWorld: (actorId, title) => ports.createOwnedWorld(actorId, title),
    updateOwnedWorld: (actorId, worldId, title) => ports.updateOwnedWorld(actorId, worldId, title),
    deleteOwnedWorld: (actorId, worldId) => ports.deleteOwnedWorld(actorId, worldId),
    getWorldMap: (actorId, worldProfileId, playerView) =>
      ports.getWorldMap(actorId, worldProfileId, playerView),
    saveWorldMap: (actorId, worldProfileId, expectedRevision, mapData) =>
      ports.saveWorldMap(actorId, worldProfileId, expectedRevision, mapData),
    ensureWorldAtlasRoot: (actorId, worldProfileId) =>
      ports.ensureWorldAtlasRoot(actorId, worldProfileId),
    listWorldAtlasMaps: (actorId, worldProfileId, playerView, sagaPublicId) =>
      ports.listWorldAtlasMaps(actorId, worldProfileId, playerView, sagaPublicId),
    getWorldAtlasMap: (actorId, mapId, playerView, sagaPublicId) =>
      ports.getWorldAtlasMap(actorId, mapId, playerView, sagaPublicId),
    upsertWorldAtlasMap: (actorId, input) => ports.upsertWorldAtlasMap(actorId, input),
    deleteWorldAtlasMap: (actorId, worldProfileId, mapId) =>
      ports.deleteWorldAtlasMap(actorId, worldProfileId, mapId),
    listWorldPlaces: (actorId, worldProfileId, playerView, sagaPublicId) =>
      ports.listWorldPlaces(actorId, worldProfileId, playerView, sagaPublicId),
    listWorldPlaceMapLinks: (actorId, worldProfileId, playerView, sagaPublicId) =>
      ports.listWorldPlaceMapLinks(actorId, worldProfileId, playerView, sagaPublicId),
    upsertWorldPlace: (actorId, input) => ports.upsertWorldPlace(actorId, input),
    upsertWorldPlaceMapLink: (actorId, input) => ports.upsertWorldPlaceMapLink(actorId, input),
    createWorldNodeWithMaps: (actorId, input) => ports.createWorldNodeWithMaps(actorId, input),
    renameWorldNode: (actorId, input) => ports.renameWorldNode(actorId, input),
    reparentWorldNode: (actorId, input) => ports.reparentWorldNode(actorId, input),
    duplicateWorldNode: (actorId, input) => ports.duplicateWorldNode(actorId, input),
    previewWorldNodeConsequences: (actorId, input) =>
      ports.previewWorldNodeConsequences(actorId, input),
    archiveWorldNodeSubtree: (actorId, input) => ports.archiveWorldNodeSubtree(actorId, input),
    deleteWorldNode: (actorId, input) => ports.deleteWorldNode(actorId, input),
    publishWorldAsset: (actorId, input) => ports.publishWorldAsset(actorId, input),
  };
}
```

### src/infrastructure/world/host-world-ports.contract.ts:16

```ts
export type HostWorldMapDto = {
  readonly worldProfileId: string;
  readonly revision: number;
  readonly mapData: Readonly<Record<string, unknown>>;
  readonly updatedAt: string | null;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:23

```ts
export type HostWorldAtlasMapSummary = {
  readonly id: string;
  readonly worldProfileId: string;
  readonly parentMapId: string | null;
  readonly kind: string;
  readonly title: string;
  readonly sortOrder: number;
  readonly revision: number;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:33

```ts
export type HostWorldAtlasMapVm = HostWorldAtlasMapSummary & {
  readonly bounds: Readonly<Record<string, unknown>>;
  readonly layers: Readonly<Record<string, unknown>>;
  readonly basemapStoragePath: string | null;
  readonly azgaarMapStoragePath: string | null;
  readonly generatorMeta: Readonly<Record<string, unknown>>;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:42

```ts
export type HostWorldPlaceVm = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly worldProfileId: string;
  readonly name: string;
  readonly kind: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:49

```ts
export type HostWorldPlaceMapLinkVm = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly mapId: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:57

```ts
export type HostUpsertWorldAtlasMapInput = Readonly<Record<string, unknown>> & {
  readonly worldProfileId: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:61

```ts
export type HostCreateWorldNodeInput = Readonly<Record<string, unknown>> & {
  readonly worldProfileId: string;
  readonly kind: string;
  readonly name: string;
  readonly idempotencyKey: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:68

```ts
export type HostCreateWorldNodeResult = Readonly<Record<string, unknown>> & {
  readonly targetPlaceId: string;
  readonly worldProfileId: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:73

```ts
export type HostRenameWorldNodeInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly name: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:79

```ts
export type HostReparentWorldNodeInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly newParentPlaceId: string | null;
  readonly confirmRelocate: boolean;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:86

```ts
export type HostDuplicateWorldNodeInput = Readonly<Record<string, unknown>> & {
  readonly worldProfileId: string;
  readonly placeId: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:91

```ts
export type HostPreviewWorldNodeConsequencesInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:96

```ts
export type HostArchiveWorldNodeSubtreeInput = Readonly<Record<string, unknown>> & {
  readonly worldProfileId: string;
  readonly placeId: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:101

```ts
export type HostDeleteWorldNodeInput = Readonly<Record<string, unknown>> & {
  readonly worldProfileId: string;
  readonly placeId: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:106

```ts
export type HostUpsertWorldPlaceInput = Readonly<Record<string, unknown>> & {
  readonly worldProfileId: string;
  readonly kind: string;
  readonly name: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:112

```ts
export type HostUpsertWorldPlaceMapLinkInput = Readonly<Record<string, unknown>> & {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly mapId: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:119

```ts
export type HostWorldAssetPublishInput = {
  readonly worldProfileId: string;
  readonly kind: 'map-pin' | 'world-atlas';
  readonly bytes: Uint8Array;
  readonly contentType: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:126

```ts
export type HostWorldAssetPublishResult = {
  readonly assetId: string;
  readonly contentType: string;
  /** Opaque storage reference (successor of Supabase bucket path). */
  readonly storageRef: string;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:137

```ts
export type HostWorldPorts = HostWorldReadPort & {
  readonly createOwnedWorld: (
    actorId: string,
    title: string,
  ) => Promise<HostWorldReadResult<{ readonly id: string; readonly title: string; readonly createdAt: string }>>;
  readonly updateOwnedWorld: (
    actorId: string,
    worldId: string,
    title: string,
  ) => Promise<HostWorldReadResult<HostWorldReadDto>>;
  readonly deleteOwnedWorld: (
    actorId: string,
    worldId: string,
  ) => Promise<HostWorldReadResult<{ readonly deleted: true }>>;

  readonly getWorldMap: (
    actorId: string,
    worldProfileId: string,
    playerView?: boolean,
  ) => Promise<HostWorldReadResult<HostWorldMapDto>>;
  readonly saveWorldMap: (
    actorId: string,
    worldProfileId: string,
    expectedRevision: number | null,
    mapData: Readonly<Record<string, unknown>>,
  ) => Promise<HostWorldReadResult<HostWorldMapDto>>;

  readonly ensureWorldAtlasRoot: (
    actorId: string,
    worldProfileId: string,
  ) => Promise<HostWorldReadResult<readonly HostWorldAtlasMapSummary[]>>;
  readonly listWorldAtlasMaps: (
    actorId: string,
    worldProfileId: string,
    playerView?: boolean,
    sagaPublicId?: string | null,
  ) => Promise<HostWorldReadResult<readonly HostWorldAtlasMapSummary[]>>;
  readonly getWorldAtlasMap: (
    actorId: string,
    mapId: string,
    playerView?: boolean,
    sagaPublicId?: string | null,
  ) => Promise<HostWorldReadResult<HostWorldAtlasMapVm>>;
  readonly upsertWorldAtlasMap: (
    actorId: string,
    input: HostUpsertWorldAtlasMapInput,
  ) => Promise<HostWorldReadResult<HostWorldAtlasMapVm>>;
  /** ATL2-E01 — delete secondary atlas map (not primary / not root). */
  readonly deleteWorldAtlasMap: (
    actorId: string,
    worldProfileId: string,
    mapId: string,
  ) => Promise<HostWorldReadResult<{ readonly deletedMapId: string }>>;

  readonly listWorldPlaces: (
    actorId: string,
    worldProfileId: string,
    playerView?: boolean,
    sagaPublicId?: string | null,
  ) => Promise<HostWorldReadResult<readonly HostWorldPlaceVm[]>>;
  readonly listWorldPlaceMapLinks: (
    actorId: string,
    worldProfileId: string,
    playerView?: boolean,
    sagaPublicId?: string | null,
  ) => Promise<HostWorldReadResult<readonly HostWorldPlaceMapLinkVm[]>>;
  readonly upsertWorldPlace: (
    actorId: string,
    input: HostUpsertWorldPlaceInput,
  ) => Promise<HostWorldReadResult<HostWorldPlaceVm>>;
  readonly upsertWorldPlaceMapLink: (
    actorId: string,
    input: HostUpsertWorldPlaceMapLinkInput,
  ) => Promise<HostWorldReadResult<HostWorldPlaceMapLinkVm>>;

  readonly createWorldNodeWithMaps: (
    actorId: string,
    input: HostCreateWorldNodeInput,
  ) => Promise<HostWorldReadResult<HostCreateWorldNodeResult>>;
  readonly renameWorldNode: (
    actorId: string,
    input: HostRenameWorldNodeInput,
  ) => Promise<HostWorldReadResult<HostWorldPlaceVm>>;
  readonly reparentWorldNode: (
    actorId: string,
    input: HostReparentWorldNodeInput,
  ) => Promise<HostWorldReadResult<Readonly<Record<string, unknown>>>>;
  readonly duplicateWorldNode: (
    actorId: string,
    input: HostDuplicateWorldNodeInput,
  ) => Promise<HostWorldReadResult<Readonly<Record<string, unknown>>>>;
  readonly previewWorldNodeConsequences: (
    actorId: string,
    input: HostPreviewWorldNodeConsequencesInput,
  ) => Promise<HostWorldReadResult<Readonly<Record<string, unknown>>>>;
  readonly archiveWorldNodeSubtree: (
    actorId: string,
    input: HostArchiveWorldNodeSubtreeInput,
  ) => Promise<HostWorldReadResult<Readonly<Record<string, unknown>>>>;
  readonly deleteWorldNode: (
    actorId: string,
    input: HostDeleteWorldNodeInput,
  ) => Promise<HostWorldReadResult<Readonly<Record<string, unknown>>>>;

  /**
   * Storage successor for `world-map-pins` / `world-atlas` buckets.
   * Must not write pin/atlas bytes into world SQL tables.
   * Implementations MUST authorize `world.edit` for `input.worldProfileId`
   * before publishing bytes (no cross-world asset attach by actor id alone).
   */
  readonly publishWorldAsset: (
    actorId: string,
    input: HostWorldAssetPublishInput,
  ) => Promise<HostWorldReadResult<HostWorldAssetPublishResult>>;
};
```

### src/infrastructure/world/host-world-ports.contract.ts:254

```ts
export const HOST_WORLD_RPC_NAMES = [
  'archive_world_node_subtree',
  'create_world_node_with_maps',
  'delete_world_atlas_map',
  'delete_world_node',
  'duplicate_world_node',
  'ensure_world_atlas_root',
  'get_world_atlas_map',
  'get_world_map',
  'list_world_atlas_maps',
  'list_world_place_map_links',
  'list_world_places',
  'preview_world_node_consequences',
  'rename_world_node',
  'reparent_world_node',
  'save_world_map',
  'upsert_world_atlas_map',
  'upsert_world_place',
  'upsert_world_place_map_link',
] as const;
```

### src/infrastructure/world/host-world-ports.contract.ts:275

```ts
export type HostWorldRpcName = (typeof HOST_WORLD_RPC_NAMES)[number];
```

### src/infrastructure/world/host-world-read.contract.ts:12

```ts
export type HostWorldReadDto = {
  readonly id: string;
  readonly title: string;
  readonly createdAt: string;
};
```

### src/infrastructure/world/host-world-read.contract.ts:18

```ts
export type HostWorldReadResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };
```

### src/infrastructure/world/host-world-read.contract.ts:26

```ts
export type HostWorldReadPort = {
  readonly listOwnedWorlds: (actorId: string) => Promise<HostWorldReadResult<readonly HostWorldReadDto[]>>;
  readonly getWorld: (actorId: string, worldId: string) => Promise<HostWorldReadResult<HostWorldReadDto>>;
};
```

### src/infrastructure/world/world-atlas-service.ts:30

```ts
export class AtlasRevisionConflictError extends Error {
  readonly currentRevision: number | null;
  readonly serverMap: WorldAtlasMapVm | null;

  constructor(currentRevision: number | null, serverMap: WorldAtlasMapVm | null) {
    super('Die Karte wurde inzwischen geändert. Bitte neu laden und erneut speichern.');
    this.name = 'AtlasRevisionConflictError';
    this.currentRevision = currentRevision;
    this.serverMap = serverMap;
  }
}
```

### src/infrastructure/world/world-atlas-service.ts:81

```ts
export type UpsertWorldAtlasMapInput = {
  readonly worldProfileId: string;
  readonly mapId?: string | null;
  readonly parentMapId?: string | null;
  readonly kind: WorldAtlasMapKind;
  readonly title: string;
  readonly sortOrder?: number;
  readonly bounds: WorldAtlasBounds;
  readonly layers: WorldAtlasFeatureCollection;
  readonly basemapStoragePath?: string | null;
  readonly azgaarMapStoragePath?: string | null;
  readonly generatorMeta?: Readonly<Record<string, unknown>>;
  readonly expectedRevision?: number | null;
};
```

### src/infrastructure/world/world-atlas-service.ts:238

```ts
export const worldAtlasService = new WorldAtlasService();
```

### src/infrastructure/world/world-map-service.ts:20

```ts
export type UploadPinImageOptions = {
  readonly alreadyOptimized?: boolean;
  readonly signal?: AbortSignal;
};
```

### src/infrastructure/world/world-map-service.ts:32

```ts
export async function prepareWorldMapPinFile(
  file: File,
  signal?: AbortSignal,
): Promise<File> {
  if (file.size > MAP_PIN_MAX_BYTES) {
    throw new Error('Bild ist zu groß. Maximum 5 MB');
  }
  if (!MAP_PIN_ALLOWED_MIME.has(file.type)) {
    throw new Error('Nur PNG, JPEG oder WebP sind als Pin-Bild erlaubt.');
  }
  const { optimizeMedia } = await import('../media/optimizer');
  let optimizedBytes: Uint8Array | undefined;
  const result = await optimizeMedia({
    kind: 'image',
    profileId: 'map-pin',
    mimeType: file.type || 'application/octet-stream',
    byteSize: file.size,
    bytes: file,
    signal,
    onOptimizedBytes: (bytes) => {
      optimizedBytes = bytes;
    },
  });

  if (result.status === 'unchanged') {
    return file;
  }

  if (result.status === 'optimized') {
    if (!optimizedBytes || optimizedBytes.byteLength === 0) {
      throw new Error('Pin-Bild-Optimierung lieferte keine Bytes (kein stilles Original).');
    }
    if (!MAP_PIN_ALLOWED_MIME.has(result.outputMimeType)) {
      throw new Error(`Optimiertes MIME ${result.outputMimeType} ist nicht erlaubt.`);
    }
    const copy = new Uint8Array(optimizedBytes.byteLength);
    copy.set(optimizedBytes);
    const base = file.name.replace(/\.[^.]+$/, '') || 'pin';
    const ext =
      result.outputMimeType === 'image/webp'
        ? 'webp'
        : result.outputMimeType === 'image/png'
          ? 'png'
          : 'jpg';
    return new File([copy], `${base}.${ext}`, { type: result.outputMimeType });
  }

  if (result.status === 'aborted') {
    throw new Error(result.message || 'Pin-Bild-Optimierung abgebrochen.');
  }

  const message =
    'message' in result && typeof result.message === 'string'
      ? result.message
      : 'Pin-Bild-Optimierung fehlgeschlagen.';
  throw new Error(message);
}
```

### src/infrastructure/world/world-map-service.ts:141

```ts
export const worldMapService = new WorldMapService();
```

### src/infrastructure/world/world-place-service.ts:32

```ts
export type ListWorldPlacesOptions = {
  readonly playerView?: boolean;
  readonly sagaPublicId?: string | null;
};
```

### src/infrastructure/world/world-place-service.ts:37

```ts
export type LinkWorldPlaceMapInput = {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly mapId: string;
  readonly usage: WorldPlaceMapUsage;
  readonly featureId?: string | null;
  readonly anchor?: Readonly<Record<string, unknown>>;
};
```

### src/infrastructure/world/world-place-service.ts:228

```ts
export const worldPlaceService = new WorldPlaceService();
```

### src/infrastructure/world/world-profile-service.ts:177

```ts
export const worldProfileService = new WorldProfileService();
```


## Remaining backend helper operations

All backend operations are included in the public declarations above.

## Verification source manifest

| Path | SHA-256 |
|---|---|
| `src/domains/character/inventory-v2/primitives.ts` | `7fd8dd5bddc63580ede1b8e0d6c89c146531ba7751128b664bf731c405343c86` |
| `src/domains/items/definition.ts` | `d32629e228c9fc2644fed22dead05cbfa3f3137b7c01175fb80ca43b29dc9c17` |
| `src/domains/items/pack.ts` | `3214e2a3cbe1db088fb0eaca3d52503911f3c3601c6b01ed08bb75ef2707d975` |
| `src/domains/items/packs/build-standard-item.ts` | `2a1e5d1be8c243ca648cc0d93a182cddaac5fb95f1b69bfcd16defeca9e19127` |
| `src/domains/items/packs/contemporary-basic.ts` | `784cedfa4648b1e8392efdb96b5323c0b56f27439ca6b987e97e2704cfbefffe` |
| `src/domains/items/packs/context-packs.ts` | `768e1cf834ea03ecb0b6b3e2335da8e4356682da34bf045df5ba18a1dd9df6fb` |
| `src/domains/items/packs/core-snapshots.ts` | `440e4fe239eedb982555c2e4aa82ea45ae3d687cb26e057516c1b36feccbc19e` |
| `src/domains/items/packs/fantasy-basic.ts` | `afc389722e734df2bfe7d756387eb221a2d7137c4d9acea0244c291c436e43d5` |
| `src/domains/items/packs/index.ts` | `6c3277a688e4efe73ab6c1c3cd18b6707d8e07824d41fc5d30e24cbd581eae29` |
| `src/domains/items/packs/scifi-basic.ts` | `c23c12957c30563e47f98e972d8e3225cc74ddc1e8f714af1001be8c01586be3` |
| `src/domains/items/packs/terra-cona-starter.ts` | `bae2325068e03bb2ac9cf9e1628ec51ed739c18506a3e85491635de4ed5b5786` |
| `src/domains/items/taxonomy.ts` | `bcb214621ad07ec084ad6eae6a3f204a0388a4514d013d31a7ad77e2fd02510b` |
| `src/domains/items/world-catalog.ts` | `fc39966cc6290f6c59bfdef799cd9e972e7799978299b8fe83a6a8b4b1162941` |
| `src/domains/media/index.ts` | `768ded2d0f0fd1d510d660924e787817673955dbeff021d7de9e0a8d8e38bdec` |
| `src/domains/media/optimization-contract.ts` | `ba9216dab79a9c03f66a16b77dedf1c26d4d00d6ae2693cc5a68919d1647846d` |
| `src/domains/media/optimization-policy.ts` | `6145574bc08d1eb94f54d488ebc1f8bc030c2a956e3e3fd24cb15a7c8e50c5ec` |
| `src/domains/npc-creature/definition.ts` | `c5cfbd3e9b937142fd04b2d9d8ef1470382062ae1565d4cf3622eb6053c05a45` |
| `src/domains/npc-creature/pack.ts` | `401d1450f6060c6984ec3a937ad4a5127602ce34f0e169fe008b860392892e25` |
| `src/domains/npc-creature/packs/animals.ts` | `728cbea35f072058db6974ce5dd3c80686012a9bd00e4de85c80e0d9f969b021` |
| `src/domains/npc-creature/packs/build-builtin.ts` | `ce343c3558c918920fd328fa1891d5085d00cf4c7fd3360709f749a3fe0c20c7` |
| `src/domains/npc-creature/packs/context-packs.ts` | `a95d23684c4c3687a02b4c98c3437155ef3a1eb01b02e39e8db50d8cf4b36ec6` |
| `src/domains/npc-creature/packs/fantasy-basics.ts` | `81ca439a786d0fcb2fa3bf28d801f68f068d7ff201831c157c2cec876f78561b` |
| `src/domains/npc-creature/packs/index.ts` | `7bb8adddd9ea09409db03785cfcce0656338fe948a86a2f5b4aa14f6a986aeb7` |
| `src/domains/npc-creature/taxonomy.ts` | `3dbc3aaed85858710186551bb41eeaac7475bcb573e1b980a9e64e63852936bc` |
| `src/domains/npc-creature/world-catalog.ts` | `6f87522e1d00aa2ed1b9e1e0310d47f8bb25506fc33d6bee9048f98705ddba2f` |
| `src/domains/rules/sagatree/items/carry-capacity.ts` | `1ea1910d07cbfcbbe5373a78a9256e79a746273f16a3c2e2e82693f1a17037df` |
| `src/domains/rules/sagatree/items/index.ts` | `ab296a0e5462aecb9c94a1e5b530a1afac2b1556d793c09eab631cad6bd62822` |
| `src/domains/rules/sagatree/items/resource-affordability.ts` | `ed42c8faa66a711bd8c7be240df38530bb2d02fff435d1f3aa200538f9388a09` |
| `src/domains/rules/sagatree/items/tool-rules.ts` | `3026c3797388370309b0ea33d1366969abc05b803654cf99c68c4eff42832f18` |
| `src/domains/rules/sagatree/items/types.ts` | `af76e6a5ebcec4a5e8acc3d3fd6461abfe083065c025080ef0b2ca851fdc6ff2` |
| `src/domains/rules/sagatree/items/validators.ts` | `257732bceab776a0afc34f01340eb7e47a94b5c9d984ebf3fff8e0bb7c8ff543` |
| `src/domains/rules/sagatree/npc-creature-power/benchmarks.ts` | `d102fe585bfec2eb44e556fc133d67086fb9915da4ba65497c83869fa82eb54d` |
| `src/domains/rules/sagatree/npc-creature-power/combat-roles.ts` | `28a1ddccaf3a34292e919a768bac20a226e9a4fbb423f17ab7c3cf70be27f512` |
| `src/domains/rules/sagatree/npc-creature-power/compute.ts` | `8085e6151a610bc1465cf129ea22845850042d6cff3c93aa052055039ead49f8` |
| `src/domains/rules/sagatree/npc-creature-power/damage-steps.ts` | `8bc739457eeeb77336b6124153d3f3a3642877c50c23fa7dab1f82b075c26a58` |
| `src/domains/rules/sagatree/npc-creature-power/index.ts` | `ff26d6741c491b687d01d8eaa87722a89df1fe25251794625d98e35a0f3fb5c6` |
| `src/domains/rules/sagatree/npc-creature-power/machtgrad.ts` | `19d4daafb9580b890ed2337feccffed19122a01dfb23c2eeb2dadd2523778f7a` |
| `src/domains/rules/sagatree/npc-creature-power/profiles.ts` | `aa3d450842ddce7548f6e8e826225cdbdeae6de7660e09798fe43663dc9ce1fa` |
| `src/domains/rules/sagatree/npc-creature-power/types.ts` | `de25ba46549bab20e0e55a513fb0745e722449d8f1b61bb51887d986653c4eab` |
| `src/domains/world/atlas/atlas-atmosphere.ts` | `eeb8a2e0b3e077f4c9b4443db0e04caec6091eef11a833b1059bdf12fc321b9d` |
| `src/domains/world/atlas/atlas-biome-brush.ts` | `2d1abc86c8e1571efb3982e3fab53649b1f0c132276da9f2fe1b9f4b0cdf4214` |
| `src/domains/world/atlas/atlas-building-interior.ts` | `6c01b810f71c79fb7b093b35c94afa9a27d59516084deae47c4289c1b23873fb` |
| `src/domains/world/atlas/atlas-canonical-features.ts` | `a7e2b9471c960d3839e39f93fe1f6b332f5822620ef589ba4e1a0805dda6c3bd` |
| `src/domains/world/atlas/atlas-collab-merge.ts` | `af3ad0103f0aae6c1f2c83d934b3b017181400b7b2d82a3c663ae69098734adc` |
| `src/domains/world/atlas/atlas-continuous-zoom.ts` | `e91303c0fee7b8365286f5c50a8dc6d2cbaa9213ab2e5e829999829942991ca0` |
| `src/domains/world/atlas/atlas-default-world-blueprints.ts` | `8ea77e6d2b3273b019b5af84ff297b48cf7a6560e32ed31a2a4d402ab788adfa` |
| `src/domains/world/atlas/atlas-default-world-heightfield.ts` | `e89231b3ecfbe2c1fc6d250b08b59fd62c84c64f93295fadd73e1baa7ee69e4e` |
| `src/domains/world/atlas/atlas-default-world-helpers.ts` | `13ad7aef185b0d71ca8ee03e672dcca3ff50ceb9da9e260f58aefe55eccc5846` |
| `src/domains/world/atlas/atlas-default-world-places.ts` | `eb3a2caa6900cd5fd45c5b6656256c36e3cdaa14c5e5f3f950db1e71f6acbfdb` |
| `src/domains/world/atlas/atlas-default-world.ts` | `6ee885cffda5de0461b768a6a8d908cfefdbbb05c11fc1a583039df9486b6142` |
| `src/domains/world/atlas/atlas-diorama-look.ts` | `a0c2f5ea6af2faabed685d4eff4035dad43b1e82f3d6b2a67e017ddcddf99ea6` |
| `src/domains/world/atlas/atlas-dungeon-look.ts` | `b28dfd123ebb46472258442834d636b2962ed78a7261d458bc57a5ad1d3f352c` |
| `src/domains/world/atlas/atlas-edit-history.ts` | `13a91efde301ec766d3b0f183affcd794abba9f4c4872c00549e9f631947e294` |
| `src/domains/world/atlas/atlas-geometry-ownership.ts` | `fc0edfa99d2215bdc33255fbb842855f98a4a85030388ce5baba066789055a14` |
| `src/domains/world/atlas/atlas-golden-visual.ts` | `8c753deedc9c1631cc26050630cc5f228ce0d4db33ad0d5163592e5ee5252fbd` |
| `src/domains/world/atlas/atlas-heightfield.ts` | `34a35d51c3f98544d1af7b8b6a55914a54c1e1beffdf50188b5a08242ebf030a` |
| `src/domains/world/atlas/atlas-hierarchy-lod.ts` | `d8f476a6aab1a6f8c63ee4d465401869e5b4191154b89b238f60fdba6c8b9bff` |
| `src/domains/world/atlas/atlas-hierarchy-nav.ts` | `d9df6c10f147e7f325dfc735306fe481e4aa1fc601e215a1f79df0f53b190be7` |
| `src/domains/world/atlas/atlas-label-hierarchy.ts` | `7c20ee1cc38106d37906b1f4a0d9ae694b017a8445aab505ab0201a20549db02` |
| `src/domains/world/atlas/atlas-map-doc-adapter.ts` | `d85a2ed7b2e6cd9650c4d87664fb09e7b4621779f2a820ed65c421e353caf04a` |
| `src/domains/world/atlas/atlas-map-pins.ts` | `9387a6a93e6ea62800c6fd67abf11371fa50d24299f5228e9c55f3f8cebf1777` |
| `src/domains/world/atlas/atlas-perf-budgets.ts` | `3a74334bd3b91af40731ea970d9a79cd189ca672b830e40025adfc71dbe4cf33` |
| `src/domains/world/atlas/atlas-persist-state.ts` | `84ab0edbd0b525c95b5db85afeb683d335351884ba6c612e94f327719a6b60ca` |
| `src/domains/world/atlas/atlas-play-objects.ts` | `a6737dc6f03f1eb7d6e8dcddc22aa981b1ed82803f49bdcadac5635688a65d70` |
| `src/domains/world/atlas/atlas-prefab-core.ts` | `f69d3974e0dd6662d52890c3042f0d8e6c9eec6fe40c7d2ee641fe8bfb37575c` |
| `src/domains/world/atlas/atlas-procedural-lod.ts` | `09bb8980c930a28b66ab5cd3a478abc8e0c8511d384048d771130c6a595adcbf` |
| `src/domains/world/atlas/atlas-procedural-materials.ts` | `ea0e131c6f28fd08e2115cfd92b147a370e53771b4a76b5e5246cdb299c42755` |
| `src/domains/world/atlas/atlas-product-camera.ts` | `6d65226fe7e6594079b61df81ec39a226d5b79788327ef95609dc70f9980d179` |
| `src/domains/world/atlas/atlas-product-geometry-plan.ts` | `d6987cc543786271f8be0e94d02ee03a058cb83f44697ef99218c00737b9629f` |
| `src/domains/world/atlas/atlas-prototype-lod.ts` | `2fb7c706ad2210f7a3f389f22564f60e3f22aa615ec49af49695e388ae582256` |
| `src/domains/world/atlas/atlas-reference-image.ts` | `684a6e2491c184b1c51bd636020fae1573eb851af6f6158e5cc249d8b406c060` |
| `src/domains/world/atlas/atlas-renderer-target.ts` | `f51d6dc7122851ef8b88e1c567984f50f743a1630cf5f36212205fe70c8662ff` |
| `src/domains/world/atlas/atlas-revision-contract.ts` | `d01c356239143862f9aa8f3fd44fca79105e3ed390327c34b9be6ce1902c78d6` |
| `src/domains/world/atlas/atlas-road-splines.ts` | `9675fd707dee72c8444b30a40ee14a857104831b47e254fd8adafb470c3211c9` |
| `src/domains/world/atlas/atlas-satellite-view.ts` | `dfc7915f48f0c7ea057df966e4701558ba4d436ca4ad1391ae42eb1c26b139ce` |
| `src/domains/world/atlas/atlas-scene-scatter.ts` | `2537f415e0fc0dcbabe1d8584e5055d875aaa97a182ed64585d2d9ce457568f2` |
| `src/domains/world/atlas/atlas-selection.ts` | `6c16fb40fe26addea8e33e718a89a019de099c6008c1000dd697d48fa12849a7` |
| `src/domains/world/atlas/atlas-spatial-containment.ts` | `e407e08986792de47105aee71c0583ab4f914c844ad3dbe76e89b89cc2eb8b67` |
| `src/domains/world/atlas/atlas-spatial-edit-prefs.ts` | `7248152b93c7b0c2748b1682bb12fd174ac64b88fda12f0d0cca588c4a21ee1c` |
| `src/domains/world/atlas/atlas-spatial-propagation-geometry.ts` | `94037ade8ef7c0ba126554533ad99b6bbf6c2d7a091fec5b8d6bbd0c27e1ac11` |
| `src/domains/world/atlas/atlas-spatial-propagation-resize.ts` | `3a6562b6d4b4ecd2cd13f6baedb58733a3ea93fef5d1e8e8273eb187c6f21a7b` |
| `src/domains/world/atlas/atlas-spatial-propagation-types.ts` | `30a5ed155b7ceae73c1207cf5448dfa5e543143896d407b667607f0e787b5280` |
| `src/domains/world/atlas/atlas-spatial-propagation.ts` | `d166c3fa296c85720e7175ac63cb9b1c965b7fc9707b8011f93190e8a51d45ee` |
| `src/domains/world/atlas/atlas-spatial-world-bridge.ts` | `82e7f92a0b1c37678d8b411f34379635d04a26294996a364513730c2fb2739b3` |
| `src/domains/world/atlas/atlas-street-props.ts` | `565dfaa0d0f79dcc3d792486320fe16710e3735ac97fea7486a96d862a75b9b6` |
| `src/domains/world/atlas/atlas-terrain-mesh.ts` | `76aa0ae181cc9817561db31f6b5ccea8cac0a22b73fa46e6292b022b53978ba7` |
| `src/domains/world/atlas/atlas-tile-streaming.ts` | `23ce753dfaf7f038273b18ee484c764559bc833747bb2d91ff171fbabf054bcd` |
| `src/domains/world/atlas/atlas-tool-registry.ts` | `be0492bd7d71f1dafa260c6a1a75165f8c587bd1f55d3178f96fbd67ac5988af` |
| `src/domains/world/atlas/atlas-webgl-write-retire.ts` | `baf40e97aaa9c74c873f3919e72b4d9049e8c7781566ed58ce52ccf2f168ce69` |
| `src/domains/world/atlas/atlas-workstation-adaptive.ts` | `2a87a8f4cf36e532f9bbb0faa0085013f4169fedc26622a1bbef800b46f59846` |
| `src/domains/world/atlas/atlas-world-camera.ts` | `594fa168d89b1737f21315b55682e3e6c1155ff82199d8e3c3f857aa00b896a5` |
| `src/domains/world/atlas/atlas-world-focus.ts` | `626d9cffc9027f27bd74fb904d58e6747fe419d5fd396e7cec0543616447c42e` |
| `src/domains/world/atlas/atlas-world-operation-history.ts` | `9fd5eb052fad1dfb786d4b313541d9fb734b94fbf2949ddf468c159f175419b6` |
| `src/domains/world/atlas/atlas-world-scene-plan.ts` | `71090a13e16ce1f772b8005ec5ad2254d528c5480d9d37e9ad6c58967cc52c6b` |
| `src/domains/world/atlas/atlas-world-space.ts` | `e2942ca8e4d46e8dcd9e8e665232a99535d792855570c72c85b08ce3b3ba27ec` |
| `src/domains/world/atlas/atlas-world-terrain-chunks.ts` | `76e0e0124122d7d33d5baa6bfc93b6d1648d4b2b8924e909cc7283cbf79c1f6f` |
| `src/domains/world/atlas/atlas-world-terrain-regions.ts` | `d6e09e61fa5aa20f743e89ab1f8f2bf5b404fa7fb293dd76277222fc55b54cbb` |
| `src/domains/world/atlas/atlas-zone-planner.ts` | `d3957741452563807c28fb32c59d33183016208f9dd5ef9e3e4de5d0596e4347` |
| `src/domains/world/atlas/atlas-zoom-layer-state.ts` | `5ca6e612df637008f3b683e128b9c88ca59a0608956a79ce5d3ea3304ef5a6f1` |
| `src/domains/world/atlas/canvas-polygon.ts` | `a1bf513b449cf21b8e7d449d291c1f7965303072916f0192a214328a90920cea` |
| `src/domains/world/atlas/dornhain-golden-hierarchy.ts` | `80a9d41a65cef12235c4936b21f1ec7540ec28de054c22d4e5e7afd0a3a254f9` |
| `src/domains/world/atlas/dornhain-golden-reset.ts` | `986cf4a9e3bc0b9c62c425bf93e58150132d58e20406d9c8c18b8b2c81ba1a6a` |
| `src/domains/world/atlas/dornhain-unified-starter.ts` | `59ee930bdf3f8598acadc105427c5a084997b55c36bd668e143c3853d7bb48bf` |
| `src/domains/world/atlas/dungeon-forge-workflow.ts` | `c9fdba0da576bc5f5516bb6c637d6efc993c9fab630fa2e42b725836f4ef0317` |
| `src/domains/world/atlas/dungeon-generator.ts` | `6bbed5a42d16ec727e2745b0e1f47dc9d3f1dcc219ee0ccb06f15340307908e1` |
| `src/domains/world/atlas/dungeon-grid.ts` | `56d9698047b1405a3ba4525146a189e8c8d299d0270fd6d678a0dafa5a0a8854` |
| `src/domains/world/atlas/index.ts` | `1c3a60aad4a14edae49f5692687934410864bfad8681610ff288e2e7f0ca70cd` |
| `src/domains/world/atlas/map-edit-ops.ts` | `7cfdf9305034e7d3bb35de28fe67394de18fc026e9c666680cc78e37a0acb66f` |
| `src/domains/world/atlas/map-frame.ts` | `f40cdfd6d6a7f399e04a9c816a55624bee43d82e9b128804469fa49c3dc74e0c` |
| `src/domains/world/atlas/party-map-projection.ts` | `ad1828e1f91c163400c95a425c20129f07ef06b9846dabedca6448103d88c11b` |
| `src/domains/world/atlas/settlement-forge-workflow.ts` | `3523d3571edf87490e9c8816a7882b2c5363ec735c0c965d466a04516ac750b7` |
| `src/domains/world/atlas/settlement-generator.ts` | `8c27352f270ca13d770fc1317d28b08c4dfc6c996bce2fbf351f1daf58a245ee` |
| `src/domains/world/atlas/terra-cona-building-edits.ts` | `28085c53599b9973cfdbc65e373baf8d52b7be1a721e14fbabc992dc1314f20c` |
| `src/domains/world/atlas/unified-canvas-doc.ts` | `f60d095e4c82aac4b0350b5ca70ed8ed747fc846c261f71b90d34a38a36f014f` |
| `src/domains/world/atlas/validate-world-atlas.ts` | `3042c993e644808c908331970dd87367649889dbf9421c5507f88b7b415b009e` |
| `src/domains/world/atlas/webgl-runtime-bridge.ts` | `ea45132faa53b532da4f4f7542932d6dbde5d317fe0d2465c479c2fa4d86e81d` |
| `src/domains/world/atlas/world-atlas.types.ts` | `094fa1a6f46a54063fe396c7d641c6c34d5b8907c3f6e0127a2ae9e6443dcee7` |
| `src/domains/world/atlas/world-rules/ecology-scatter.ts` | `43478a51951574910361d1830b422bb932fa04abb0862d1622ba80fc2cedcff0` |
| `src/domains/world/atlas/world-rules/index.ts` | `350fbb6011fdde34938892849053e7f88390711545b0f4b3dc1a84c78942c879` |
| `src/domains/world/atlas/world-rules/road-features.ts` | `f9f342aaa1224b1d2dbdffb3895c24e46bc3f0a1d720f717c6c55e5783d33120` |
| `src/domains/world/atlas/world-rules/road-network.ts` | `bcad747ce521bec8b9284493b55ede2353a2f993b19d590dad4c04f1fc19affc` |
| `src/domains/world/atlas/world-rules/types.ts` | `776d1b1f4ea4844f4340ae7e855d7b3a294c08187959d3df98de73c1995bad99` |
| `src/domains/world/city-blueprint/auto-layout.ts` | `9a9f41ab38cd303d477b3f8125e0ab29c898429c8112b9a49dadb0796bda0c72` |
| `src/domains/world/city-blueprint/city-placement-rules.ts` | `a751d98b24a8756300d8f148081ad6dd4298af56675934994f7d83d5f6d56bcf` |
| `src/domains/world/city-blueprint/codec.ts` | `11118343d96358f7b0546de54ca5bf5e85cacad993646646ee6838711a0b73ef` |
| `src/domains/world/city-blueprint/index.ts` | `40e4da198f461d653c7d0d88b8564cd7521d81a863ce7e026f5fb33ff661e846` |
| `src/domains/world/city-blueprint/projection.ts` | `29509db0227f574b88b7a2dc09f4567deb6c7d149963779f78206c5c885d77e8` |
| `src/domains/world/city-blueprint/types.ts` | `3e95a874d1df0fbe6079800e8d5bdddb31f689ce98b307c3aa3bb2c5d757a2ac` |
| `src/domains/world/contracts/world.types.ts` | `4b6487f5cdae56080d017a1c6b6b1c2ec0bd7f8fd1691b04702f9a77f965f125` |
| `src/domains/world/hierarchy/create-plan.ts` | `6fefab23a8f62fb9a6ebe716c3f44704fa7ab5466b8d5fe0de904920f5aee38e` |
| `src/domains/world/hierarchy/index.ts` | `05ef0b33d0950512a3ac12eb64497fb3e3321f43d81b4fcf76e909a2ef52efe2` |
| `src/domains/world/hierarchy/legacy-kind-map.ts` | `6a9ff5b58a400f8ba0e06b584823bc530ed430fe2380dce6639950d2e80f8391` |
| `src/domains/world/hierarchy/migration-plan.ts` | `2226b97b89db2c2ca56631f3bae26d94bbd4dc9e8973a3f1cff0a2cd26c599a8` |
| `src/domains/world/hierarchy/mutations.ts` | `15e52f9f6460d4e5ec19d71f3ec42057b1a81e8468bc0d9490f58d7f6f5a6dcc` |
| `src/domains/world/hierarchy/primary-map-links.ts` | `7d01ecbbb2cb467379eed308f37aa0eac0bd223768077b86ee210414a32a2ece` |
| `src/domains/world/hierarchy/world-hierarchy.ts` | `eb78e102eb0701a84c7a9b16e6da2321f4722755246ff30e3b4cac04bbd311ea` |
| `src/domains/world/hierarchy/world-node.types.ts` | `6baf15ffbb844e3483d8d351751aaa9c03c7b0ff17ce7746703154ad7e142e58` |
| `src/domains/world/hierarchy/world-scoped-inventory.ts` | `d4d2116ff392a949e0ef6c7b94cbffbc217b976f9948ba8d15f1a9c8b2e9354d` |
| `src/domains/world/map/atlas-camera.ts` | `e6f12a22831e1abe42cd69ee4040e68689b89924e67b7e63d978972683d84c48` |
| `src/domains/world/map/constants.ts` | `4310089141e333e8d740199f8c4ed212ce65dfdcbc119ef81ce8b3f8b6b1f707` |
| `src/domains/world/map/dornhain-starter-map.ts` | `b4bb022827d2b2fe7f4d0b490e1348b5f9fc1045ba1547b1e734d9130e335b8c` |
| `src/domains/world/map/index.ts` | `7ed8b7504cf841d0c40932c5bccf90c96871e0bb1e69ce1a51815c4615721624` |
| `src/domains/world/map/validate-world-map.ts` | `0209b9dfc4f8113ad8d0f620c482f0c0fd24af5a9d0a49ac19b07c7c439d91ec` |
| `src/domains/world/map/world-map.types.ts` | `3f84174b19f1ea1237560bf26c8874073ace59703dafe46cd14b7b63944dc8d2` |
| `src/domains/world/places/atlas-place-nav.ts` | `c8a53a66f401166edec26e6e43eb561143590998465d3401e218a487b4423142` |
| `src/domains/world/places/atlas-webgl-nav-tree.ts` | `e6f5bcaad2b6873f76bbfe8359677c9ae4ed0d8fe289348b3e5c1c0ebd67b740` |
| `src/domains/world/places/index.ts` | `32f10c6001d7fd81cc5ef6b991d18005469105cf296a4d4eb73ddde1c7633952` |
| `src/domains/world/places/parse-world-place.ts` | `05aab634ce97dd167871331376a1184f8f5ebad15fe970680bfc9feecb8d89de` |
| `src/domains/world/places/settlement-presets.ts` | `b2b5b95f43524fda6c7a76eeb332150202f9750c47db5d7a6518fee98b796199` |
| `src/domains/world/places/world-place.types.ts` | `32081a2c16516c68393e879ebc4e888441ca4e5009b20404158c6b25d09f4ef0` |
| `src/domains/world/setting-presets.ts` | `af31857974932a356b42100f213f8775caa3fc0fae0b322bef034564b3c67612` |
| `src/domains/world/terra-cona/constants.ts` | `fe753234cf29a6f5c388bca5be17d376335f60d93e6dcaf99a8c2ec3d550bc0d` |
| `src/domains/world/terra-cona/hierarchy-plan.ts` | `d7775ff9d2870348ce8e610de7f62ccd3f8e15a76050aa5da9d6e2c0ead9ba72` |
| `src/domains/world/terra-cona/index.ts` | `5d293c53aac9fe53ed3a93a000523142b4b652a88f6a8879f966f7b0ad98d6c9` |
| `src/domains/world/terra-cona/role-placement.ts` | `5d22c5eddfd0d428a7bfc956bc8c706b686424228cb032cb3175ff9f4d33e243` |
| `src/domains/world/terra-cona/terra-cona-asset-metadata.ts` | `c8cd97742ddbb047a6884c905404fd06473082c6b1d369ef126dd21afbf773f4` |
| `src/domains/world/terra-cona/terra-cona-blueprint-asset-mapper.ts` | `298787625e76c010441a06e5881228ffaee1ede43b9dfadc952971345d3ec9dc` |
| `src/domains/world/terra-cona/terra-cona-building-interior.ts` | `3af6dd8715ba5acf82c1ab421039751ed394d70120ec4c1f586c9489502ff33a` |
| `src/domains/world/terra-cona/terra-cona-canonical-world.ts` | `bf014eb518dc851815e68c151f833ab9f37ac6e4fcdc1840c1c8cbb5c9ec06bb` |
| `src/domains/world/terra-cona/terra-cona-cartography-lod.ts` | `6afa30bfc94bdb27a2c6d85ab65c569407925aea9fac93d9ec6c8a785f6c9f23` |
| `src/domains/world/terra-cona/terra-cona-city-blueprint-places-data.ts` | `290abb55b7bf422064a02c70f4ca25e87feb6e78e5c3a98833a5f56c5e48c234` |
| `src/domains/world/terra-cona/terra-cona-city-blueprint-places.ts` | `07ce0557a99ffb88a41ceaf6c5c58aee8080ec734697e45d1d9238a4e532727b` |
| `src/domains/world/terra-cona/terra-cona-heightfield-migration.ts` | `ee0bfcb135c8a3b606d0d9efa3e35c8861798e5fc9bec28e8d940e5c434a0ddf` |
| `src/domains/world/terra-cona/terra-cona-hierarchy-tree.ts` | `fe4919c8932b39007be0044e0c654c3755c8a8f771d42914b440663f00f33042` |
| `src/domains/world/terra-cona/terra-cona-hydrology-data.ts` | `f54be78ae05e63d8e8c2b4662f2687a452c6c655479dafe6fbcec7b47ded3f47` |
| `src/domains/world/terra-cona/terra-cona-hydrology.ts` | `80586d2d9b39457ff945de59c3c1ee5c47e4f4ede909d0f5d9e6598ed625cc90` |
| `src/domains/world/terra-cona/terra-cona-interior-archetypes.ts` | `f77a6c1370029c4c310e43feeb56cab89ec63e7399c3c42a48888b93253ef60b` |
| `src/domains/world/terra-cona/terra-cona-interior-rooms.ts` | `363e691c16d0061ea685d69e2d7095941de68c49c113734af0b69baeb9ed71f0` |
| `src/domains/world/terra-cona/terra-cona-metropolis-profiles.ts` | `9ffc5f08c40f0046220812ee55bdd75fc1a9226954f70c1b30ef2ac2e2863013` |
| `src/domains/world/terra-cona/terra-cona-metropolis-spatial.ts` | `5b22845dd5af525e5423a02ac844e324aad17b67c112dc711d10f3ed896cac84` |
| `src/domains/world/terra-cona/terra-cona-metropolis.ts` | `54761cfae884ae424071499751cb2ef59ce296981c9f3d0fa9388e3eb884976c` |
| `src/domains/world/terra-cona/terra-cona-political-map.ts` | `9e886fbb6448c48092558b8f5a4977da9790d732902fa0f452fd6f7e557c8a8d` |
| `src/domains/world/terra-cona/terra-cona-tiles.ts` | `a38ee5ce20672937d149f2ccf235f6cc8e75d8488852a10330cefb261d566bed` |
| `src/domains/world/terra-cona/terra-cona-v8-relief-data.ts` | `e54cf8d8ff4bd43270478786b6e0b57ea727e8e77398292575de9a5ea7757f6b` |
| `src/domains/world/terra-cona/terra-cona-v8-relief.ts` | `1ed96f4146eef83bb4c3584365ca2ea0272c327a2d34813674b82d57c1ef942c` |
| `src/domains/world/terra-cona/terra-cona-volcano-relief.ts` | `a1a6f589c2e2337adbe8f7ecc3342c216601057fe34431afbed9d99babdd797b` |
| `src/domains/world/terra-cona/terra-cona-world-pois.ts` | `9daba47e41955359d7487d5777ce6f4f4a9397d43bfa20308c2d1692363a6186` |
| `src/domains/world/terra-cona/terra-cona-world-rules.ts` | `cc7d9675d68bcb8482d234f3c9dc929fb8be9f26de2a0a7279468c65a9368406` |
| `src/domains/world/terra-cona/types.ts` | `9dac13e90491d8207ac249d5a073238912b1b3a0f8d67ebb05dab76fc4b8a86a` |
| `src/domains/world/worldModuleRegistry.ts` | `9683d27ea65c7a22456245c0e2e706168285f61e229f6ea181e0fb6a65064cc0` |
| `src/infrastructure/host/host-library-assets-http.ts` | `a0e00943d53279f4679d1257f72bc0f407d6e98e2c9a14edb6fd6d90fa9f954b` |
| `src/infrastructure/host/host-library-http-core.ts` | `f458452461d6472158ea16b2c397196cfd5928eab8566153301e0d137dfce037` |
| `src/infrastructure/host/host-library-http.ts` | `fe3635145f4fe397715516e54d92cc37a35e6e884ea4c844749724b53cfa7bc4` |
| `src/infrastructure/host/host-library-npcs-http.ts` | `f572ebf558947a638d958108113287b87bdc0a3beb8b0864b16fe8a5f64fffb4` |
| `src/infrastructure/host/host-library-presets-avatars-http.ts` | `cce953554c01e253b066d7eeb8ace9e8017f24b8d61ac6ec02b0f8e7623d775f` |
| `src/infrastructure/host/host-world-http.ts` | `e7e70d58920722313d2ff9930780524856055749cacfe3d83588b5278418475a` |
| `src/infrastructure/media/optimizer/engines/audio/index.ts` | `7585190a705085692bff0896e08b4d78f791895b47e24d57deeaaa10bb669d4e` |
| `src/infrastructure/media/optimizer/engines/image/image.worker.ts` | `d34793b4de682556d9306194cfbcd05fdafdf215da25393f955d2669c7499276` |
| `src/infrastructure/media/optimizer/engines/image/index.ts` | `4944001b7e0f7784d487da2e60d06d845aa564e9ddd7516ff50633af1591a322` |
| `src/infrastructure/media/optimizer/engines/image/optimize-image.ts` | `bf73e826651227f704aff5ed584546a087f22f26c68a4c45ba918dfefbe7ce3e` |
| `src/infrastructure/media/optimizer/engines/image/raster-decode.ts` | `8ba5eda07565b10d1fb3d4090d068d12b1415399088c6c6b4a2aadc3fe4d290c` |
| `src/infrastructure/media/optimizer/engines/image/resource-limits.ts` | `1178fc226c85aee4f4989a7bd650d0b9830b37657c7499c1cec174b4aa9af364` |
| `src/infrastructure/media/optimizer/engines/image/types.ts` | `501095579c8bf1cc3af3a93147f4ab9fe1f280909c02e759d3d95c0f7151d45d` |
| `src/infrastructure/media/optimizer/engines/image/webp-budget.ts` | `7e7a1669b42c38b713f35952517260a61ca636cc6f84f29c76b949e3bcc2f70c` |
| `src/infrastructure/media/optimizer/engines/image/webp-worker-client.ts` | `718b74e3146c6723862f0a4639eb5b7905a35f70a8c0e3c6e33d530a4ef80b84` |
| `src/infrastructure/media/optimizer/engines/model3d/index.ts` | `bcc13ca0c9f7bfa1a68e6c893509b21e682fe2c44732945fba85215042ac6d62` |
| `src/infrastructure/media/optimizer/engines/video/index.ts` | `d8c6aaaabb2ad762d4c15f9ef4aa9bc016f5968b2512cfe52f71cb09655dd842` |
| `src/infrastructure/media/optimizer/index.ts` | `c1b162af47239195707de742a8991bea14d85f2238108968613c3bad3d91cf02` |
| `src/infrastructure/media/optimizer/media-optimizer.ts` | `7d58424f12b7855ccb3c0153270628850e03afc15c285b1fc2b47218918255d9` |
| `src/infrastructure/solavis-engine/actors.ts` | `991d008302e1db82a3c76d953493a60d2e60f22cc3d41dd42f0854b9064afeb0` |
| `src/infrastructure/solavis-engine/audio-presets.ts` | `144cfbb811fd6e97c12ab2bb7d7e54080037afadcc0519c3c9e1627cad81cb4f` |
| `src/infrastructure/solavis-engine/audio-types.ts` | `c55347db55103169f9143f4bef75356f86cae113c02cc69c789ae75315fbbb14` |
| `src/infrastructure/solavis-engine/audio.ts` | `75eec45491eac91c4ab55deb7e6b6f4eb2c25a6e0e2914e42f4c177e67961130` |
| `src/infrastructure/solavis-engine/body-hide-mask.ts` | `10273f914efe67a5be72c4d30b6bd26c3cb342e0999731aea894c9f62dae408e` |
| `src/infrastructure/solavis-engine/canvas-mask-compositor.ts` | `5a6460b61ae4f94b41a101f45077a9f9fa0d33a2ef01f0a641ce2178def26bb1` |
| `src/infrastructure/solavis-engine/character-lod.ts` | `adadaf398c16468564993a360a25b9be57636127711d8a5cf81c3d6d1771e178` |
| `src/infrastructure/solavis-engine/cloud-shadows.ts` | `919a10bd4ef32560068791689bfa97794451dc837d96d8132e6f6fbbaa9cf152` |
| `src/infrastructure/solavis-engine/director.ts` | `9b98009252b32aca54db7669ab538493d6476df01abd08ebf1c842d0095f1671` |
| `src/infrastructure/solavis-engine/dynamic-resolution.ts` | `a73782e93ecfcab9d4ebdc0f4c50de136124dc2e8a0d65eb6f5274634a33c721` |
| `src/infrastructure/solavis-engine/engine.ts` | `3f6487fba820e2f62dd09ef867bb6ec3c83565495569d99a949f518006a639e9` |
| `src/infrastructure/solavis-engine/hair-material.ts` | `8e9c2767718783574275b571867509cd50eb7933268c52ac3f1206395fb1582b` |
| `src/infrastructure/solavis-engine/hero-face-transfer.ts` | `8aee257a5a47c9034c379c9d952c90da068662d9eb47efbba2888ff1aa0b8428` |
| `src/infrastructure/solavis-engine/ibl.ts` | `46eea1dace144237097514f14aef5c75159e4cbbb35d10b6cc8ad11c63a9b9d7` |
| `src/infrastructure/solavis-engine/impostor-shaders.ts` | `0a8cab134f281c7f45a2e78baf3cfa1a7f105d07ca0d23a10ea100e2a663d7cd` |
| `src/infrastructure/solavis-engine/impostor.ts` | `8c55cb1671c142c68231f21a52f165bc2cd8d314441c59ae1faf8e940c19cde6` |
| `src/infrastructure/solavis-engine/index.ts` | `ff30438b9295c10e9cc6f661bfd83050a928bd3f00031bae8792f44f74b93216` |
| `src/infrastructure/solavis-engine/moods.ts` | `3c5ce7bce5c26ef0cce8358885651d473c04c3f1b1ee21ef143da6d47fa60621` |
| `src/infrastructure/solavis-engine/outline.ts` | `2e2b671d43bef02b1877e52bf3a947448dd43629f6537251b031fd4739f1a47b` |
| `src/infrastructure/solavis-engine/pbr.ts` | `36b01235edd46b04aaf2bb4fa332c5d9b6c152db5a935ca1cceadf7895fa0fbf` |
| `src/infrastructure/solavis-engine/postfx-grading.ts` | `d665bcc95e10d32ae8bc752ecb29809990ce7c0f1e48499cc5dd4548e8a6aa7f` |
| `src/infrastructure/solavis-engine/postfx.ts` | `4dbaed1aa0046236fd51493b8b58cb0690abb9d3a6eac916b514d8f20c89af41` |
| `src/infrastructure/solavis-engine/quality.ts` | `d119293f5868e87ac38b3192d844bf65e9e906d26af79da63ab4f3c4f9692d0f` |
| `src/infrastructure/solavis-engine/shadows-helpers.ts` | `0530fb293d96ebdf420d5ce215046143ed170e6135d3301d119e5998e78758f6` |
| `src/infrastructure/solavis-engine/shadows.ts` | `13ef415b92fe3d51dbc4eb61d789b0e3eb97470a0fdfdbdb98f91e19b7a4f950` |
| `src/infrastructure/solavis-engine/soft-toon.ts` | `d2bc1b67060727ab16f9b8adc682fcfa269172fe6c0365223f518a863f3d6e9d` |
| `src/infrastructure/solavis-engine/stage.ts` | `f37155eded3c88a26c409a66d833cb29754455f2ac189bc1f2294850b3e65470` |
| `src/infrastructure/solavis-engine/telemetry.ts` | `2c3124831598ad28c56e179226d4af57fb129ff3280d394cb471570fa027d662` |
| `src/infrastructure/solavis-engine/vfx-pool.ts` | `d8ee9d5380a941544c5e6899384aa0dfba346fda68ccd3040014a57f744e6d3d` |
| `src/infrastructure/solavis-engine/world-atmosphere.ts` | `71fbc6d3b2edb114320dff1eb61fe61a7d2e20dc0bcff3e7559d8baa1990a0cb` |
| `src/infrastructure/solavis-engine/world-focus-rug.ts` | `aaf83f646f4781b29d2074f01b1fac7f93f364272cee27c90b3bc9b59851fb48` |
| `src/infrastructure/solavis-engine/world-impostor-forest.ts` | `b23bcf88a7d0152647567da32a42d288ab12bbfed8a628a3a049e7ced5dfdddb` |
| `src/infrastructure/solavis-engine/world-road-spline-preview.ts` | `decfe9cc867ace4fc79e2be4d28c8561b68355246af8c242f905f344dac75fb2` |
| `src/infrastructure/solavis-engine/world-roads.ts` | `1c64ab8ef13d29f272fb89ba0ccbb2ba513fcb3977836e670d472b9cc1317354` |
| `src/infrastructure/solavis-engine/world-terrain-scree.ts` | `686870c2aea01b112e74ad16e8f4fb58d2cf45b87fb89a2b205da19819a858ce` |
| `src/infrastructure/solavis-engine/world-zone-prop-preview.ts` | `7c55aa737647074263c95a859c9c30c894484cff3bad4f12cd41b4017e2a22e2` |
| `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-camera.ts` | `dd6241e785bdbde6276b261fef7c56eaef13500075f413169a8fadd767ae7cc3` |
| `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-harness.ts` | `7cb604c899852fcf48364b031180e8c2c4acae92f779e68cc2416e58686e536a` |
| `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-runtime.ts` | `1a0f7654ff0bda71cb1cf9e76d67e2bc9df790dbb3e970a339e08132d788b05e` |
| `src/infrastructure/world/atlas-r01b-three-poc/r01b-poc-scene.ts` | `508830fa3de167dc96804820d0aae8d2d1f85aa64c3eaa334399a43220f45bac` |
| `src/infrastructure/world/atlas-three/atlas-three-atmosphere.ts` | `6abf158acfc1dd090d1bc996c5558a9a9f40e23a097e19fea72e406b199efbc1` |
| `src/infrastructure/world/atlas-three/atlas-three-camera-ops.ts` | `d6a79bffb3a7e4247cb5669cbb0cbef6485b3767b7152f1ecec812997b969f5b` |
| `src/infrastructure/world/atlas-three/atlas-three-camera.ts` | `eaae542ff69e3f3c298badd04bb1a0765f6f5d647386e8863e889211f63954b7` |
| `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts` | `32f7b5a4e9dcaa78d93b05638510588c7e58bc0746ed7e2bf35a8ff04e0dfd59` |
| `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts` | `ed3ea0b3d0b38ff10b67d5a42c40974c12cf6db62e13595e49ad96501d6f9826` |
| `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts` | `58e8dea6e4ce747ac00409a4f1d1652fee4480ef6ef197bd0c5b497a1a9d8807` |
| `src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshy.ts` | `0522ec5e0b1f832334bba07234d172497f3fed1c782ec4555194345cc0932c83` |
| `src/infrastructure/world/atlas-three/atlas-three-city-ground-palettes.ts` | `044cb45875242f80b7c82444481425aa61ef1d1ff1b932d0026255acba2f8751` |
| `src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts` | `9311bcf0c1a37c4faa2ab1fea81ce44be68ea9dac3680e613b265f0702d0d099` |
| `src/infrastructure/world/atlas-three/atlas-three-csm-clouds.ts` | `ef6d75f1a280982e97864b341ef7f520136660109a8953b6e5897f77899d9269` |
| `src/infrastructure/world/atlas-three/atlas-three-environment-rig.ts` | `cc9d63ae65187b447478e700fdb2b88f75750e396d07bb5240fa303a141b4879` |
| `src/infrastructure/world/atlas-three/atlas-three-gizmo.ts` | `20967e6c7c3d8a17dd5410a9e6ac8186c4e3b48d56aa6e1475103f09a97428c2` |
| `src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts` | `49421598d979f0da98920a6b4f099cb3c07f65a395fcc226bfaf1716778f7bcf` |
| `src/infrastructure/world/atlas-three/atlas-three-ibl.ts` | `d679b38569fc2ca50991a37965fde339029391496f854756530222a105f5e116` |
| `src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts` | `ba8159c0c67dc55cb6943bd6f8849292c4d53254c94822ee13d437aa9eb2799c` |
| `src/infrastructure/world/atlas-three/atlas-three-lighting-sync.ts` | `c0a7f644d6a9b0b7b7b08f3b68fc4ba961fb148d7ad6caacb7d36d74315c623a` |
| `src/infrastructure/world/atlas-three/atlas-three-material-kit.ts` | `a20c30fbbe85723a8dbec43f430c0781f566583f3aad4a409e401abaad8c8d50` |
| `src/infrastructure/world/atlas-three/atlas-three-mist-layer.ts` | `c15949eae9eac7a443f6fd90761329c3e287b7e5b56026ffe308c284d1437e4e` |
| `src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts` | `206cc4fcea33e1ab96f3e7898d3b97c3c7db76189444a86f5e5432d55e4f7543` |
| `src/infrastructure/world/atlas-three/atlas-three-multimap-sync.ts` | `da41b0ed37ead2e099eee784c0de85bd1c9ac673965127a3e1106fba4d0b210b` |
| `src/infrastructure/world/atlas-three/atlas-three-multimap-terrain-source.ts` | `db31933efb93c7d4837660a5aa2292cd848eaef63a5173962fb30bd172674d4c` |
| `src/infrastructure/world/atlas-three/atlas-three-multimap.ts` | `6c142351bcb334250f17bd390aea5344fb217d2d4ff9bb6f7bb32901fdbe49c9` |
| `src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts` | `819c75ba2d6b0b3eb87ae968c88c8625f9ece08db8089af80274e44ed0b5eddf` |
| `src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts` | `3bf19a85f1ac972c2093fc16cfb0e66160fa251de7da5dc18357ed0def678d7e` |
| `src/infrastructure/world/atlas-three/atlas-three-night-lights.ts` | `28b38d3e176f1be8481cad9af67c99e6dc80dd4060475d2b2d56fe35c4315c57` |
| `src/infrastructure/world/atlas-three/atlas-three-octahedral-forest.ts` | `38d8765f3196ffbf3c91e8ea01b26ad1169cde970fa75def5ed00ff3279c751f` |
| `src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts` | `3ba09b6c60037ffda7d039f55d5d0b1994f543905cf7ba236249854ffb60577c` |
| `src/infrastructure/world/atlas-three/atlas-three-picking.ts` | `b92a893073bc412e020b62ddfac106c559f10304ef85829c908b58a5111b0618` |
| `src/infrastructure/world/atlas-three/atlas-three-play-objects.ts` | `63fa834c27d96454b33615cbe30c293852aca5f291131f050ed223ba7d9525ec` |
| `src/infrastructure/world/atlas-three/atlas-three-postfx.ts` | `850ceed1399876d4c499e3926223d340b66827a67cb2cfd0dadd3d05c31d6f77` |
| `src/infrastructure/world/atlas-three/atlas-three-prefabs.ts` | `39ee372ae925bd639074d04a1f668b4e15c9001d8aa8a6c988bbf31a43858f1b` |
| `src/infrastructure/world/atlas-three/atlas-three-reference-image.ts` | `1dd7572092f31656faa561c2c391a03b35350a8a3f44acee317c2044ed7dcc15` |
| `src/infrastructure/world/atlas-three/atlas-three-road-spline-preview.ts` | `7488ddaae4d017f5e42c08765fa6a088b22bf3350d4bb688abb47f3646f7f1bb` |
| `src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts` | `bfe46c56f0be8514fe31c95719885c573c78de53e18654303b75926dcadf5bdc` |
| `src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts` | `00d7902a54607f3abc640543750655f80468a25c08a249f5d8fa72d3e0b3e354` |
| `src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts` | `26f1ad3dc3c349fe558c85aa95c73aae125f7e18b5c5b72531a941e04e36a5bf` |
| `src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts` | `0a5ce9a1e7c0bb7fc65cdd595685362d3c759b2eb927aff41062293861bb3ae9` |
| `src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts` | `02b5aa3d486b742acb79eca9f4b1a5b5f5979ea54d6956194d30904e6abf7797` |
| `src/infrastructure/world/atlas-three/atlas-three-runtime-stats.ts` | `60239709d70ec53d1cd5b6155d768d105c8dd002b44bed46b2008f63c3a66d3b` |
| `src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts` | `8058af8e9ede8c51114e7ef160106b8c39534e854b8d1e0b066c60111c1bffa8` |
| `src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts` | `2106690846d11743dd141b95688de8df5eb3c061ae58311e9b69f7eac0acf345` |
| `src/infrastructure/world/atlas-three/atlas-three-runtime.ts` | `1c29e8462c8bef82de63b1c73acd94ca43bdaf81ed969bd4d1eac7ff27bfbab1` |
| `src/infrastructure/world/atlas-three/atlas-three-scene-props.ts` | `ccef12ec8861bce8d9e040420598db55fa9f79bfa9bff9089add129676dd9254` |
| `src/infrastructure/world/atlas-three/atlas-three-scene-scatter.ts` | `835a0ddd8b1f058bb1ce644b98c5e3439a8db447edda10c746cbf71245d4a1d8` |
| `src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts` | `f8bfa42e968984627fd5150845d9483a240779222c05e8d296ee5e30064b2837` |
| `src/infrastructure/world/atlas-three/atlas-three-scene-terrain.ts` | `635fbe6190c0b2d32b3565f98ecc17d78a8ce4bb2c9fb405f6b2626190c00abc` |
| `src/infrastructure/world/atlas-three/atlas-three-scene.ts` | `1aaed8c8c78e29d3868f2d878ce2d022ca3cca05817de70a75dd1524109cdcff` |
| `src/infrastructure/world/atlas-three/atlas-three-single-scene-builder.ts` | `1835883834ef1f721a7ce473902a023d344fc0ecd353ec281aa38b1b9c291a44` |
| `src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts` | `0f05c98c02e84a47c0660fe2897d8cb49d890e47ac7d16759e6996fcea9deef0` |
| `src/infrastructure/world/atlas-three/atlas-three-terra-cona-meshes.ts` | `be2ae30e710679f6269f113b1550300761d9941d2314e1f2fcd62e2e446ea599` |
| `src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts` | `75aceb1b40ae66b835d3c7ccfb195c17cf74abf578efd19cdc5eef69215304f0` |
| `src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts` | `9d1295a5b17057f1e53b64804abdfb3d9df77376b63865102cb4230aad72d771` |
| `src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts` | `b8aa5ceef15dc70bfa9ccf645a2c8af00c6873f4776e40ace42987aaf1d87a50` |
| `src/infrastructure/world/atlas-three/atlas-three-terra-cona-world-foliage.ts` | `639a781d592aeea638a50a8d957429e27996c96519d850e5df91b191a88037fa` |
| `src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts` | `73dde7da2586dfddc44d6873dc253ee6b6976ae867b74a97c6978a25dac34f80` |
| `src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts` | `0c8b7e5ebc23513277dde303f8614c64f5e75b586ed21b78ff2b7b4f809c8f5d` |
| `src/infrastructure/world/atlas-three/atlas-three-terrain-brush.ts` | `1b17275ef6030ec65c1dc5a12e2c570405c4ce2a8a6eb71d1056d0c3c1a060cb` |
| `src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts` | `ae0c4a3162106e76eb2d6c6044266a24a089acf8c60d94e5617508ece0262a7e` |
| `src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts` | `fd8e7399abff1b6e19ccad4f399ed7fb9739de95b4070b36d1014c5c2f506a29` |
| `src/infrastructure/world/atlas-three/atlas-three-view-curves.ts` | `7a19fc4f985aafeb5c4495c6701be8c2b28956cf388c0709debbb565b3de5007` |
| `src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts` | `37de52f8d7561115a6b804d77ffa4cce99db4d40ff8332e58ac49533fcdbc730` |
| `src/infrastructure/world/atlas-three/atlas-three-world-roads.ts` | `50a90bcaeefe1fa309b88d3037fcb47723b481e12f8ff960f21158d9f29da41a` |
| `src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts` | `79c5b40bd0306242b47c299ade58ffc04088c3269cdabc06b66835411f62800e` |
| `src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts` | `58bb6f240048e07dcd682ef1230fc9875e5f756a58394e1935bf7e0757893c06` |
| `src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts` | `817558ed50bf250146a11ba5189a96b1b0045b78860efaeb4d8af1ec96e7bf51` |
| `src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts` | `52e58c80685311a69267b22b0590bb7993174e69bbe018d1ed1716878e64cecc` |
| `src/infrastructure/world/atlas-three/atlas-three-zone-prop-preview.ts` | `1dd925c90d1ea8e6540a7dd5c118278ad88daf411ccf818220e78d133fd4b359` |
| `src/infrastructure/world/atlas-three/atlas-unified-input.ts` | `ab0b8b75470742020a6bf335045118e981e831fb9a6d0358dec7148e89b63bb9` |
| `src/infrastructure/world/atlas-three/index.ts` | `6507690637811aead5f87d262d6e000333448032f0ee40fa4c7f910568800319` |
| `src/infrastructure/world/atlas-three/pbr-textures.ts` | `7351e77ee88dfd221e6cd8834a2564aa34d0e809962002c5a3489eadda7a60e4` |
| `src/infrastructure/world/city-blueprint/city-blueprint-loader.ts` | `47cb6daa4f62f0c8f84b914cde6174aff69273608ee107e08846b4a0be1b29d3` |
| `src/infrastructure/world/city-blueprint/index.ts` | `59f9c8905eb8f20619b87d17eb410d424a353fe8002bfae9289d1128f64d5efd` |
| `src/infrastructure/world/host-world-adapter.ts` | `8fbaad8d6d4ec9cc42070444441fae94fb20af020cdada2125a705877ea4e1f1` |
| `src/infrastructure/world/host-world-ports.contract.ts` | `9d11c1085646775f6c6eb5bdc29baa7ed40af0245354589bd767d4f80da1d582` |
| `src/infrastructure/world/host-world-read.contract.ts` | `271a052d5f621ddf7f3344eaa55e3a58579c5cf629fe76a4827393d0d1c7a05c` |
| `src/infrastructure/world/world-atlas-service.ts` | `e50efe070e7562fc98a4c211ba5ee903d2bdc38bbadcc8790a18a65f53fcb727` |
| `src/infrastructure/world/world-map-service.ts` | `d99faed233ee5c66d96d08397c0e292113a44e43efb51f4b30b7cc6a21a91103` |
| `src/infrastructure/world/world-place-service.ts` | `5fe2e68dd3949fb193547aa9ee498c15fc0e3f368bf546156a39086e805312bb` |
| `src/infrastructure/world/world-profile-service.ts` | `41fbd739cb65ede084dae5ca4259451a273f02a8abb8d399ed2d3c486bf30d8c` |
| `src/lib/hostAuthBridge.ts` | `83145595ddfda4a835910eda38614cf05fcec6a024bc1d63a67a345cbcb13e0f` |

