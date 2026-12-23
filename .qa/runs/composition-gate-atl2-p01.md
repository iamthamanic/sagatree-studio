# Composition Gate — atl2-p01-reference-map-layer

- Feature slug: atl2-p01-reference-map-layer
- HEAD_SHA: f69450da02ea5ae820bc46fcd9310bb51a87c163
- BASE_SHA: 1ac07163fd02878160890f752ea1190609965191
- HOP_DIGEST: cc9482594c37c42b4295203080abffc2f56b390aa5157f87ae1ce439f96baa73
- Date: 2026-12-23
- Verdict: CLEAR
- Acceptance tier: product-journey
- Deferred integration: Cross-owner player read of `GET /api/v1/assets/:assetId` for `playerVisible: true` reference images stays behind the existing owner-only `asset.read` policy contract (`[R3-H2]`); widening `policy-service.ts` is explicitly deferred to a dedicated asset-sharing policy ticket so existing owner isolation stays untouched.

## Event
A GM uploads an optional PNG, JPEG, or WebP reference/AI concept map image (max 10 MB) on a world atlas map, configures its transform, provenance/license metadata, and optional `playerVisible` flag (`false` by default) without mutating canonical 2D/3D map geometry or synthetic satellite views.

## Hop chain
`AtlasReferenceImagePanel` validates file MIME/size via pure domain `validateReferenceImageFile` and guards async uploads with `uploadSeqRef`/`mapIdRef`/`mountedRef` → `WorldAtlasWorkbench` calls `worldAtlasService.uploadReferenceImageFile` → `host-world-http.ts` (`publishHostWorldAsset` with `purpose: 'reference-image'`) → `POST /api/v1/worlds/:worldId/assets` authorizes `world.edit` via Policy Service, checks `Content-Length`, sniffs exact magic bytes (full 8-byte PNG, JPEG, WebP), requires strict declared MIME match, and publishes into owner-scoped `AssetPorts` → `WorldAtlasWorkbench` stores normalized `referenceImage` (`authority: 'reference_non_canonical'`) on `UnifiedCanvasDoc` via `useWorldAtlasEditor` without touching canonical objects/rooms/walls/strokes → `parseUnifiedCanvasDoc` / `serializeUnifiedCanvasDoc` validate and clamp values and drop invalid payloads → FE & Host mirrored `party-map-projection.ts` strip `referenceImage` unless `playerVisible === true` and allowlist only non-sensitive display fields (dropping `sourceNote`, `licenseNote`, `consentConfirmed`, and unknown keys) → 2D `UnifiedAtlasEditor` draws the underlay AFTER opaque terrain/basemap fillRects and BEFORE vector features (gated off in 3D mode), while `AtlasThreeReferenceImageLayer` renders a non-pickable (`raycast = () => undefined`) plane hidden in `ortho-topdown` satellite mode with `failedUrl` retry guard, single reused `TextureLoader`, context-loss handling, and full GPU disposal.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Multiple owners/GMs upload reference images into separate worlds; players never see GM-only `referenceImage` or GM provenance prompts even when a map is explicitly shared. | Uploads enforce `world.edit` per `worldId`; `playerVisible` defaults to `false`; both FE and Host `party-map-projection.ts` strip unshared layers and allowlist shared fields (dropping `sourceNote`, `licenseNote`, `consentConfirmed`, extras); `partyPayloadLeaksSecrets` rejects any violation. | pass |
| Invalid/missing | SVG uploads, spoofed declared MIME with PNG bytes, oversized payloads (> 10 MB), invalid schemes (`http://`, `HTTP://`, `ftp://`, `//`, `/etc/passwd`, `javascript:`, `data:`), wrong authority, and legacy docs missing `referenceImage` must fail safely without corrupting map geometry. | Host returns `400` (`invalid-content-type` / `content-type-mismatch`) or `413` (`bytes-too-large`) with full 8-byte PNG sniff and `Content-Length` pre-check; domain parser/serializer drop corrupted `referenceImage` while preserving canonical `objects`; `AtlasThreeReferenceImageLayer` records `failedUrl` to avoid infinite retry storms. | pass |
| Two consumers / crash | Editing transform during texture load, switching maps mid-upload, losing WebGL context, or running Undo/Redo on canonical geometry must not clobber or leak state across views or leave dangling GPU resources. | `AtlasThreeReferenceImageLayer` caches `latestLayer`, clears old meshes on URL change, ignores loads while `contextLost`, and disposes geometry/material/texture cleanly; `AtlasReferenceImagePanel` invalidates stale async uploads on unmount/map change; `UnifiedAtlasEditor` preserves `referenceImage` across canonical `undo`/`redo` and gates 2D `Image` fetches off when in 3D mode. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| retry-storm / stale-tex | high | `AtlasThreeReferenceImageLayer` → `TextureLoader` | 403/404/transient URL errors re-triggered `TextureLoader` every frame | done: `failedUrl` cache + single reused `TextureLoader` + `clearMesh()` on URL change + `latestLayer` + `onReady` `renderDirty` callback |
| 2d-underlay-hidden | high | `UnifiedAtlasEditor` 2D draw order | `drawImage` ran before opaque terrain/basemap `fillRect`, hiding the underlay | done: moved `drawImage` after opaque terrain/basemap/heightfield and before vector rooms/strokes/walls/objects/tokens; gated 2D fetch on `surfaceMode !== '3d'` |
| mime-spoof-svg | high | `server/src/api/world-atlas-routes.ts` | `MAP_PIN_MIME.has(parsed.contentType)` skipped mismatch check when declared MIME was `image/svg+xml` | done: removed allowlist bypass, enforced full 8-byte PNG signature and `Content-Length` pre-check |
| party-allowlist | medium | FE/Host `party-map-projection.ts` | `playerVisible: true` forwarded raw `sourceNote`/`licenseNote`/`consentConfirmed`/extras | done: mirrored byte-identical allowlist sanitizer + safe path/MIME/key checks in `partyPayloadLeaksSecrets` |
| undo-clobber | medium | `UnifiedAtlasEditor` `undo`/`redo` | Geometry Undo/Redo could revert or drop non-canonical `referenceImage` edits | done: preserved active `docRef.current.referenceImage` across canonical `undo`/`redo` |
| owner-asset-read | high (deferred) | `GET /api/v1/assets/:assetId` | Pre-existing owner-only `asset.read` policy intentionally does not grant cross-owner reads | deferred: documented above as follow-up policy ticket; existing owner isolation preserved |
