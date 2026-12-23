# Composition Gate — werkzeuge-building-inspector

- HEAD_SHA: 2aeafb5826107ef5464948102741d46e87818233
- BASE_SHA: 221185a019184d14b6b2321fff4fe7fdf88ebdb5
- HOP_DIGEST: a4ed621d06e0ce7ef47133c90e68e47545ab918526191f54e271f1d9d8944843
- Date: 2026-12-23
- Verdict: CLEAR
- Acceptance tier: real-host-e2e
- Deferred integration: none

## Event
GM selects any Terra Cona 3D building (capital, secondary town, dungeon/POI, or custom-placed building) to open the embedded inspector inside the right-hand `#atlas-tools-drawer`, edit exterior & interior/dungeon options, drag on the 3D X/Z gizmo, enter the multi-floor + cellar/secret-dungeon interior lazily, reforge persisted interiors with manual-edit protection, or return to the exact city camera and building selection — while players fail closed on unrevealed/unpersisted interiors and receive strictly redacted payloads.

## Hop chain
`terra-cona-building-edits.ts` (pure validation, clamping, `nextTerraConaInteriorSeedOffset`, `fingerprintTerraConaGeometryEdits`) + `terra-cona-building-interior.ts` (pure `previewTerraConaBuildingInteriorMeta`, `buildTerraConaBuildingInteriorDoc`, allowlist-checked themes) → `party-map-projection.ts` (FE & Host byte-identical allowlist stripping all 6 `interior*` fields + leak checks on `terraConaBuilding`/`terraConaBuildingKey`) → `atlas-three-terra-cona.ts` (metadata-only `syncPickMetadata` without mesh rebuild, shared `findInstanceWorldTransform`, `getBuildingCanvasTransform`) → `atlas-three-runtime.ts` (normalized X/Z gizmo geometry, `renderOrder=100`, `this.disposed` guards, gizmo reset on disable/deselect/dispose) → `AtlasThreeWorkstation.tsx` (embedded `TerraConaBuildingCard` + `TerraConaInteriorContextBar` inside `#atlas-tools-drawer`, fixed horizontal drag plane `screenToGround(px, py, planeY)`, `recordHistory=false` during drag, full cancel/lostcapture/Escape/unmount batch cleanup, `activeTool` gizmo gating, `sanitizeTerraConaHitForView`, phone `<640px` taskbar suppression while drawer open) → `WorldAtlasWorkbench.tsx` (fail-closed player view, `persistedTerraConaSeedOffsets`, safe `handleBackToTerraConaCity`, scoped `pendingBuildingRestore`, inflight-guarded `handleReforgePersistedTerraConaBuilding` with immediate VM update & post-await guard) → `TerraConaBuildingInspector.tsx` (embedded drawer UI, disabled persisted `Geheim für Spieler` toggle + helper, slider batch ref cleanup, external-sync drafts, Cyan/Gold/Danger tokens, `>=44px` touch targets).

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | GM sees/edits all exterior & interior options; Players never see GM notes, `interior*` config, secret floors, or unrevealed interiors. | FE & Host `party-map-projection.ts` are byte-identical and strip all 6 `interior*` fields + `gmNote`; `partyPayloadLeaksSecrets` rejects them plus raw `terraConaBuilding`/`terraConaBuildingKey`; `WorldAtlasWorkbench` blocks player entry into unpersisted/unrevealed interiors and clears `virtualBuilding` if Player View turns ON. | pass |
| Invalid/missing | Out-of-range floors/seed offsets, invalid dungeon themes, bogus `interior*` keys, or stale Reforge/cancel states must never corrupt SQLite or leave open Undo batches. | Domain parsers clamp `upperFloors` `0..3`, `seedOffset` `0..999999`, normalize `-0`, and allowlist themes. `nextTerraConaInteriorSeedOffset` cycles `0->1->...->999999->1`. `handleReforgePersistedTerraConaBuilding` enforces inflight lock, CAS `expectedRevision`, and post-await guards. Gizmo drags cancel cleanly on `pointercancel`, `lostpointercapture`, `Escape`, and unmount. | pass |
| Two consumers / crash | Returning from interior, reloading, or switching between `390x844` phone and desktop must keep camera, selection, persisted badge, and drawer bounds consistent without overlapping the taskbar. | `pendingBuildingRestore` is scoped to `{ mapId, buildingId }` with timer cleanup and user-selection sequence guard. E2E `terra-cona-city-interiors.spec.ts` verified zero DB writes on view, lazy SQLite persist on edit, GM/player redaction, return-to-city camera+selection restore inside `#atlas-tools-drawer`, reload `Gespeichert` badge, and unobstructed `390x844` phone drawer. | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| redaction: `interiorSecretForPlayers` fail-open | blocker | `party-map-projection` → `AtlasThreeWorkstation` → `WorldAtlasWorkbench` | Stripping the boolean for players made client-side `blockedForPlayer` always `false`. | done: fail-closed Player View blocks entry to any unpersisted/unrevealed interior, clears `virtualBuilding` on toggle, and disables persisted `Geheim für Spieler` toggle with inline guidance. |
| gizmo: slope parallax & open Undo batch | blocker | `AtlasThreeWorkstation` → `atlas-three-runtime` | Surface raycast jumped across terrain elevation; `handlePointerCancel`/`Escape` omitted `move-terra-cona-building`. | done: constant horizontal plane `screenToGround(px, py, planeY)`, `recordHistory=false` during drag, full cancel/lostcapture/Escape/unmount cleanup, normalized gizmo bars. |
| reforge: seed drift & stale closure | blocker | `WorldAtlasWorkbench` → `TerraConaBuildingInspector` | Reforge ignored returned VM and never updated preview seed offset or inflight guard. | done: immediate `childMapVms` update, `reforgeInflightRef`, post-await guard, `persistedTerraConaSeedOffsets`, shared `nextTerraConaInteriorSeedOffset`. |
| phone: drawer/taskbar overlap | blocker | `AtlasThreeWorkstation` (`390x844`) | Fixed `maxHeight: stageSize.h - 184` collided with `[data-atlas-bottom-taskbar]` by 72px on phone. | done: hide floating bottom taskbar on `<640px` while either drawer is open, raise top chrome to `z-[7]`, expand drawer `maxHeight` to `stageSize.h - 80`. |

## Skip reason
n/a

## Notes
- `npm run test-gate`: PASS
- `stack-migration-prep-check.mjs`: PASS (`contracts=90, RPC=57, Edge=25, Infra=13`)
- `e2e/terra-cona-world-editor.spec.ts`: PASS (12.9s)
- `e2e/terra-cona-city-interiors.spec.ts`: PASS (39.5s)
- Tabu directories (`src/app/session/`, `src/domains/session/`, `server/src/modules/session/`, `src/domains/rules/`): untouched.
