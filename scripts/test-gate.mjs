import { execFileSync, spawnSync } from 'node:child_process';
import process from 'node:process';

const root = process.cwd();
const gitOutputMaxBuffer = 32 * 1024 * 1024;

function git(args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: gitOutputMaxBuffer,
  }).trim();
}

function hasRef(ref) {
  try {
    git(['rev-parse', '--verify', '--quiet', ref]);
    return true;
  } catch {
    return false;
  }
}

function resolveDiffBase() {
  const baseRef = process.env.GITHUB_BASE_REF ?? '';
  const currentRef = process.env.GITHUB_REF_NAME ?? '';

  if (baseRef && hasRef(`origin/${baseRef}`)) {
    return git(['merge-base', 'HEAD', `origin/${baseRef}`]);
  }

  if (currentRef === 'main' && hasRef('HEAD^')) return 'HEAD^';
  if (hasRef('origin/main')) return git(['merge-base', 'HEAD', 'origin/main']);
  if (hasRef('main')) return git(['merge-base', 'HEAD', 'main']);
  if (hasRef('HEAD^')) return 'HEAD^';

  return undefined;
}

function changedDenoFunctionFiles() {
  const base = resolveDiffBase();
  if (!base) return [];

  const output = git([
    'diff',
    '--name-only',
    '--diff-filter=ACMR',
    `${base}..HEAD`,
    '--',
    'archive/supabase-legacy/supabase/functions',
  ]);

  return output
    ? output.split('\n').filter((path) => path.endsWith('.ts'))
    : [];
}

function trackedDenoTestFiles() {
  const output = git(['ls-files', 'archive/supabase-legacy/supabase/functions']);
  return output
    ? output.split('\n').filter((path) => path.endsWith('_test.ts'))
    : [];
}

function runDeno(args, label) {
  const result = spawnSync('deno', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: 'inherit',
  });

  if (result.error) {
    console.error(`${label} could not start: ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(`${label} failed.`);
    process.exit(result.status ?? 1);
  }
}

function checkChangedDenoFunctions() {
  // CUT-21 (#1156): Deno Edge runtime eradicated from the active stack.
  // Historical sources live under archive/supabase-legacy/ and are not executed.
  console.log('Deno Edge Function check skipped (CUT-21: no Deno product runtime).');
}


function checkPlayerTestSessionSecurity() {
  console.log('Player-test session security (#296): checking RPCs, no hosted join, lifecycle domain...');
  execFileSync(process.execPath, ['scripts/player-test-session-security-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPlayerTestRealtimeRuntime() {
  console.log('Player-test realtime runtime (#297): checking revision, events, snapshot+subscribe...');
  execFileSync(process.execPath, ['scripts/player-test-realtime-runtime-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPlayerTestPlayerPanel() {
  console.log('Player-test player panel V1 (#298): checking panel domain, wiring, no CharacterEditor...');
  execFileSync(process.execPath, ['scripts/player-test-player-panel-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPlayerTestSharedRolls() {
  console.log('Player-test shared rolls (#299): checking rules kernel probe + authoritative roll RPC...');
  execFileSync(process.execPath, ['scripts/player-test-shared-rolls-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPlayerTestSharedScenePresentation() {
  console.log('Player-test shared scene presentation (#301): checking presentation contract + GM publish path...');
  execFileSync(process.execPath, ['scripts/player-test-shared-scene-presentation-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPlayerTestPreparedAdventureFixture() {
  console.log('Player-test prepared adventure fixture (#302): checking fixture + SessionJoin + world_profile_id...');
  execFileSync(process.execPath, ['scripts/player-test-prepared-adventure-fixture-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPlayerTestCombatEncounter() {
  console.log('Player-test combat encounter V1 (#300): checking encounter contract + authoritative combat RPC...');
  execFileSync(process.execPath, ['scripts/player-test-combat-encounter-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPlayerTestMultiuserE2eSecurity() {
  console.log('Player-test multi-user E2E + security (#303): Phase 8 checklist + failure classification...');
  execFileSync(process.execPath, ['scripts/player-test-multiuser-e2e-security-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPlayerTestInstrumentationRunbook() {
  console.log('Player-test instrumentation & runbook (#304): Phase 9–10 evidence pack + metrics contract...');
  execFileSync(process.execPath, ['scripts/player-test-instrumentation-runbook-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkProjectMembershipSecurity() {
  console.log('Project membership security contract: checking RLS and client write paths...');
  execFileSync(process.execPath, ['scripts/project-membership-security-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLocalAuthEmailSagatree() {
  console.log('Local auth emails (@sagatree.local): seeds + rename migration vs app shortcuts...');
  execFileSync(process.execPath, ['scripts/local-auth-email-sagatree-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLocalAdminAuthPolicy() {
  console.log('Local Admin JWT policy: adopt while wanted / discard after logout...');
  execFileSync(process.execPath, ['scripts/local-admin-auth-policy.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkDesktopReleaseAssets() {
  console.log('Desktop release assets / download landing self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/desktop-release-assets.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkDonaluP0AuthGate() {
  console.log('Donalu P0 auth gate: world/atlas JWT assert (no anon RLS)...');
  execFileSync(process.execPath, ['scripts/donalu-p0-auth-gate-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkDonaluWorldPlaces() {
  console.log('Donalu world places: domain + migration + UX + dungeon guard...');
  execFileSync(process.execPath, ['scripts/donalu-world-places-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderEvidence() {
  console.log('Atlas worldbuilder evidence lock (#713): inventory + restore + goldens...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-evidence-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderDomain() {
  console.log('Atlas worldbuilder domain (#714): WorldNodeKind hierarchy + legacy map...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-domain-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderTransaction() {
  console.log('Atlas worldbuilder transaction (#715): create-with-maps plan + migration...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-transaction-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderMutations() {
  console.log('Atlas worldbuilder mutations (#716): rename/reparent/duplicate/archive...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-mutations-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderPlayerProjection() {
  console.log('Atlas worldbuilder player projection (#717): saga-aware maps + storage...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-player-projection-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderStructureBind() {
  console.log('Atlas worldbuilder structure bind (#718): primary-map Weltstruktur...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-structure-bind-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderCreateDialog() {
  console.log('Atlas worldbuilder create dialog (#719): + preview + createNodeWithMaps...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-create-dialog-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderToolRegistry() {
  console.log('Atlas worldbuilder tool registry (#720): contextual AtlasTool allow-list...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-tool-registry-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderSharedEditor() {
  console.log('Atlas worldbuilder shared editor (#721): controlled WebGL store...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-shared-editor-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderCanonical2d3d() {
  console.log('Atlas worldbuilder canonical 2D↔3D (#749): bidirectional bridge...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-canonical-2d3d-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderGeometry() {
  console.log('Atlas worldbuilder geometry (#722): independent frames + LOD anchors...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-geometry-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderMigration() {
  console.log('Atlas worldbuilder migration (#723): dry-run + gate...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-migration-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderRealDonaluInventory() {
  console.log('Atlas worldbuilder real Donalu inventory (#753): world-scoped dry-run...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-real-donalu-inventory-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderQa() {
  console.log('Atlas worldbuilder QA (#724): epic closer evidence matrix...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-qa-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderWebglDbTree() {
  console.log('Atlas worldbuilder WebGL DB tree (#747): product nav from WorldNodes...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-webgl-db-tree-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderWebglTreeActions() {
  console.log('Atlas worldbuilder WebGL tree actions (#748): product nav → RPC mutations...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-webgl-tree-actions-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderEditorDurability() {
  console.log('Atlas worldbuilder editor durability (#751): persist status + CAS conflict...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-editor-durability-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderDonaluBackfill() {
  console.log('Atlas worldbuilder Donalu backfill (#754): staging apply + rollback evidence...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-donalu-backfill-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderWebglToolRegistry() {
  console.log('Atlas worldbuilder WebGL tool registry (#750): registry chrome + commit gates...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-webgl-tool-registry-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasWorldbuilderGroundedDrilldown() {
  console.log('Atlas worldbuilder grounded drilldown (#752): anchors + unlocated empty...');
  execFileSync(process.execPath, ['scripts/atlas-worldbuilder-grounded-drilldown-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAtlasFollowupRealProductE2e() {
  console.log('Atlas follow-up real product E2E (#755): epic #746 closer gate...');
  execFileSync(process.execPath, ['scripts/atlas-followup-real-product-e2e-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMig602CiQualityGates() {
  console.log('MIG-602 (#847): CI quality-gate wiring self-test...');
  execFileSync(process.execPath, ['--test', 'scripts/mig-602-ci-quality-gates.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkStackMigrationPrep() {
  console.log('Stack migration prep drafts: inventory/issue graph integrity...');
  execFileSync(process.execPath, ['scripts/stack-migration-prep-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMig010HostSkeleton() {
  console.log('MIG-010 host skeleton (#789): readiness / data-dir / shutdown self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-010-host-skeleton.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig011SqliteSchema() {
  console.log('MIG-011 SQLite schema (#790): migration journal / FK integrity self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-011-sqlite-schema.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig013PolicyService() {
  console.log('MIG-013 Policy Service (#792): deny-by-default matrix self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-013-policy-service.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig012WorldReadPort() {
  console.log('MIG-012 world read port (#791): policy-guarded SQLite adapter self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-012-world-read-port.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkGate01DrizzleHostPersistence() {
  console.log('GATE-01 follow-up (#1043): Drizzle host persistence runtime + parity self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/gate-01-drizzle-host-persistence.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig014BetterAuthHost() {
  console.log('MIG-014 Better Auth host accounts (#793): cookie profile + HTTP/WS self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-014-better-auth-host.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig015SoloLocalIdentity() {
  console.log('MIG-015 solo local identity (#794): persist + forged deny + account-link...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-015-solo-local-identity.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkEccMergeGateUnit() {
  console.log('ECC merge gate: P1/P2 finding detector self-test...');
  execFileSync(process.execPath, ['scripts/kodus-merge-gate.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  execFileSync(process.execPath, ['scripts/ecc-merge-gate-check.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMig020HttpTransport() {
  console.log('MIG-020 HTTP transport (#795): Hono command/query + 401/403/409/422...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-020-http-transport.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig022SessionRuntime() {
  console.log('MIG-022 SessionRuntimeState (#797): atomic revision/event/idempotency...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-022-session-runtime.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkCompositionGateSelfTest() {
  console.log('Composition Gate: squash/push freshness regression...');
  execFileSync(process.execPath, ['scripts/composition-gate.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMig023SessionInvites() {
  console.log('MIG-023 session invites (#798): join codes without privilege escalation...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-023-session-invites.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig024RoleProjections() {
  console.log('MIG-024 role projections (#799): GM/player/spectator secret filter...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-024-role-projections.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-021-realtime-rooms.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig500LocalAssets() {
  console.log('MIG-500 local assets (#841): policy-gated publish/read + traversal self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-500-local-assets.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig501ResumableUploads() {
  console.log('MIG-501 resumable uploads (#842): tus-style resume / deny / capability...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-501-resumable-uploads.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcSagaAuthoring() {
  console.log('RPC-SAGA-AUTHORING (#871): create/copy/editor/save/publish owner + revision...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-saga-authoring.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcSagaVersionRead() {
  console.log('RPC-SAGA-VERSION-READ (#872): native slug + version ACL + GM projection...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-saga-version-read.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcSagaProvision() {
  console.log('RPC-SAGA-PROVISION (#873): create/duplicate/ensure + user-published policy...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-saga-provision.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAuenweltProvision() {
  console.log('Auenwelt Phase B: owner-scoped provision + crosswalk idempotency...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/auenwelt-provision.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkTerraConaCanonicalWorld() {
  console.log('Terra Cona canonical world: 23 realms, 15 geography features, 54 GLB assets...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/terra-cona-canonical-world.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/terra-cona-cartography-lod.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/terra-cona-3d-overhaul.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['--test', 'scripts/terra-cona-city-interiors.self-test.mjs'],
    { cwd: root, stdio: 'inherit' },
  );
  execFileSync(
    process.execPath,
    ['--test', 'scripts/terra-cona-world-editor.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/terra-cona-s2-maps-hierarchy.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/terra-cona-s3-metropolises.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/terra-cona-s4-thumbnails-ux.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/terra-cona-s5-ui-pbr.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/atlas-world-rules.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/solavis-07-world-core.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/atlas-1498-s1-csm-clouds-idle.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/atlas-1498-s2-dirty-bake-coast-water.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/atlas-1498-s3-impostors-grass-overlays.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/atlas-sculpt-mountains-contours.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/terra-cona-s6-zero-boxes.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/terra-cona-s7-semantic-pois.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/terra-cona-s9-audit-bugfixes.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/terra-cona-s10-pbr-ground-geometry.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcSessionRuntime() {
  console.log('RPC-SESSION-RUNTIME (#867): apply/snapshot/presence facades...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-session-runtime.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcWorldMap() {
  console.log('RPC-WORLD-MAP (#861): get/save + player pin filter...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-world-map.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcAtlasMaps() {
  console.log('RPC-ATLAS-MAPS (#862): atlas map projection + cross-saga DENY...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-atlas-maps.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcWorldPlaces() {
  console.log('RPC-WORLD-PLACES (#863): places/links + cross-saga DENY...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-world-places.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcWorldCreate() {
  console.log('RPC-WORLD-CREATE (#864): create/rename node + idempotency...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-world-create.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcWorldRestructure() {
  console.log('RPC-WORLD-RESTRUCTURE (#865): reparent/duplicate node...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-world-restructure.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcWorldDestructive() {
  console.log('RPC-WORLD-DESTRUCTIVE (#866): preview/archive/delete + shared-map preserve...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-world-destructive.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcProjectMembership() {
  console.log('RPC-PROJECT-MEMBERSHIP (#874): join_project_by_code + set_my_project_character...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-project-membership.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcSagaGovernance() {
  console.log('RPC-SAGA-GOVERNANCE (#875): permissions / bundles / bindings...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-saga-governance.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcSessionLifecycle() {
  console.log('RPC-SESSION-LIFECYCLE (#868): create play/project session + set status...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-session-lifecycle.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcNpcInstances() {
  console.log('RPC-NPC-INSTANCES (#877): spawn/assign/runtime/remove/clear...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-npc-instances.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcMarketplaceCount() {
  console.log('RPC-MARKETPLACE-COUNT (#878): increment downloads host successor...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-marketplace-count.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcSessionAccess() {
  console.log('RPC-SESSION-ACCESS (#869): join/leave/invite...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-session-access.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcSessionRecap() {
  console.log('RPC-SESSION-RECAP (#870): get/save summary projection...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-session-recap.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkRpcSagaProjections() {
  console.log('RPC-SAGA-PROJECTIONS (#876): overview / lore / promote...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/rpc-saga-projections.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig402AiProviderCredentials() {
  console.log('MIG-402 (#818): AI provider credentials + ollama settings...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-402-ai-provider-credentials.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('LLM model-list probe (Ollama / OpenAI-compatible)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/llm-model-list.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('CREDENTIALS_ENCRYPTION_KEY solo bootstrap (B-10 / SC-06)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/credentials-encryption-key.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig403BestiaryQuarantine() {
  console.log('MIG-403 (#819): bestiary stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-403-bestiary-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig406CharactersQuarantine() {
  console.log('MIG-406 (#822): characters stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-406-characters-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig407DmToolsQuarantine() {
  console.log('MIG-407 (#823): dm-tools stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-407-dm-tools-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig408ExportQuarantine() {
  console.log('MIG-408 (#824): export stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-408-export-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig411ItemsQuarantine() {
  console.log('MIG-411 (#827): items stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-411-items-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig412LookReferenceAnalysis() {
  console.log('MIG-412 (#828): look-reference-analysis isolated-contract...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-412-look-reference-analysis.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig413LorekeeperQuarantine() {
  console.log('MIG-413 (#829): lorekeeper stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-413-lorekeeper-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig415MarketplaceQuarantine() {
  console.log('MIG-415 (#831): marketplace stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-415-marketplace-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig416MediaQuarantine() {
  console.log('MIG-416 (#832): media edge stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-416-media-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig417NpcsQuarantine() {
  console.log('MIG-417 (#833): npcs edge stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-417-npcs-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig418QuestsQuarantine() {
  console.log('MIG-418 (#834): quests edge stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-418-quests-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig419RulesetsQuarantine() {
  console.log('MIG-419 (#835): rulesets edge stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-419-rulesets-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig420SessionMediaToken() {
  console.log('MIG-420 (#836): session-media-token host isolated-contract fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-420-session-media-token.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig421SessionRecap() {
  console.log('MIG-421 (#837): session-recap host isolated-contract fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-421-session-recap.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig422SessionsQuarantine() {
  console.log('MIG-422 (#838): sessions edge stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-422-sessions-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig423SpellbookQuarantine() {
  console.log('MIG-423 (#839): spellbook edge stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-423-spellbook-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig424WorldQuarantine() {
  console.log('MIG-424 (#840): world edge stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-424-world-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig401AiGmQuarantine() {
  console.log('MIG-401 (#817): ai-gm edge stays unmounted + quarantine fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-401-ai-gm-quarantine.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig404CharacterAvatarMeshy() {
  console.log('MIG-404 (#820): character-avatar-meshy host isolated-contract fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-404-character-avatar-meshy.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig405CharacterLore() {
  console.log('MIG-405 (#821): character-lore host isolated-contract fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-405-character-lore.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig409ItemModel3d() {
  console.log('MIG-409 (#825): item-model3d host isolated-contract fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-409-item-model3d.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig414EdgeMain() {
  console.log('MIG-414 (#830): edge main dispatcher host isolated-contract fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-414-edge-main.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig410ItemThumbnail() {
  console.log('MIG-410 (#826): item-thumbnail host isolated-contract fixtures...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-410-item-thumbnail.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig502ExportImportBundles() {
  console.log('MIG-502 export/import bundles (#843): checksum / traversal / restore drill...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-502-export-import-bundles.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig700DornhainCutoverDrill() {
  console.log('MIG-700 Dornhain cutover drill (#849): freeze/import/rollback + hard catalog...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-700-dornhain-cutover-drill.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkGate05TauriSidecarPoc() {
  console.log('GATE-05 Tauri+sidecar PoC (#788): start/stop/port/data-dir + MIG-703-only deps...');
  execFileSync(process.execPath, ['scripts/stack-migration-pocs/gate-05/check.mjs', '--check'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMig701ParityWindow() {
  console.log('MIG-701 parity window (#850): dual-run read compare + rollback archive...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-701-parity-window.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig702ShutdownReadiness() {
  console.log('MIG-702 shutdown readiness (#851): preds + matrix + restore + Freigabe...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-702-shutdown-readiness.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig703TauriIntegration() {
  console.log('MIG-703 Tauri integration (#852): unlock + lifecycle + bridge + rollback...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-703-tauri-integration.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('Desktop Tauri 2 product Alpha (#788): shell + real server/ sidecar + updater contracts...');
  execFileSync(process.execPath, ['scripts/desktop-product-tauri.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMig306MediaAdapter() {
  console.log('MIG-306 media adapter (#805): host policy ports + client optimizer stubs...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-306-media-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig301AiAdapter() {
  console.log('MIG-301 AI adapter (#800): host HTTP + client dual-path...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-301-ai-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig309Rulesets() {
  console.log('MIG-309 rulesets (#808): catalog load/save + ownership deny...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-309-rulesets.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig313WorldAdapter() {
  console.log('MIG-313 world adapter (#812): host repository ports + no cutover...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-313-world-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig302CharacterAdapter() {
  console.log('MIG-302 character adapter (#801): sheet host ports + dual-path seam...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-302-character-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig303InventoryAdapter() {
  console.log('MIG-303 inventory adapter (#802): inventory host ports + dual-path seam...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-303-inventory-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig304LookAdapter() {
  console.log('MIG-304 look adapter (#803): LookProfile host ports + dual-path seam...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-304-look-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig305MarketplaceAdapter() {
  console.log('MIG-305 marketplace adapter (#804): catalog host ports + dual-path seam...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-305-marketplace-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: mig-305-marketplace-adapter.self-test');
}

function checkMig307NpcAdapter() {
  console.log('MIG-307 npc-creature adapter (#806): host ports + dual-path seam...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-307-npc-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig308ProjectAdapter() {
  console.log('MIG-308 project adapter (#807): host ports + dual-path seam...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-308-project-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig310SagaAdapter() {
  console.log('MIG-310 saga adapter (#809): host ports + dual-path seam...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-310-saga-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: mig-310-saga-adapter.self-test');
}

function checkMig311SessionAdapter() {
  console.log('MIG-311 session adapter (#810): host ports + dual-path seam...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-311-session-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: mig-311-session-adapter.self-test');
}

function checkFeHost02SessionHttp() {
  console.log('FE-HOST-02 session product HTTP (#1094)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-02-session-http.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-02-session-http.self-test');
  console.log('MP-A01 (#1352): runtime snapshot role filter + negative canary self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-a01-runtime-snapshot-role-filter.self-test.mjs'],
    { stdio: 'inherit', cwd: root },
  );
  console.log('OK: mp-a01-runtime-snapshot-role-filter.self-test');
  console.log('MP-A02 (#1355): role-filtered runtime SSE stream self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-a02-runtime-sse-stream.self-test.mjs'],
    { stdio: 'inherit', cwd: root },
  );
  console.log('OK: mp-a02-runtime-sse-stream.self-test');
  console.log('MP-R01 (#1354): shared RulesetPackage kernel + registry self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-r01-ruleset-kernel.self-test.mjs'],
    { stdio: 'inherit', cwd: root },
  );
  console.log('OK: mp-r01-ruleset-kernel.self-test');
  console.log('MP-R02 (#1356): SagaTree Core RulesetPackage + decoupled session contracts self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-r02-sagatree-core-ruleset.self-test.mjs'],
    { stdio: 'inherit', cwd: root },
  );
  console.log('OK: mp-r02-sagatree-core-ruleset.self-test');
  console.log('MP-R05 (#1357): session ruleset binding migration + lobby + 422 join self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-r05-session-ruleset-binding.self-test.mjs'],
    { stdio: 'inherit', cwd: root },
  );
  console.log('OK: mp-r05-session-ruleset-binding.self-test');
  console.log('MP-R03 (#1358): server-authoritative rolls + rollFeed + secret projection self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-r03-server-rolls-and-feed.self-test.mjs'],
    { stdio: 'inherit', cwd: root },
  );
  console.log('OK: mp-r03-server-rolls-and-feed.self-test');
  console.log('MP-R04 (#1359): server-authoritative combat + HP stage + hidden enemy redaction self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-r04-server-combat-resolution.self-test.mjs'],
    { stdio: 'inherit', cwd: root },
  );
  console.log('OK: mp-r04-server-combat-resolution.self-test');
  console.log('MP-D01 (#1366): SRD 5.2.1 CC-BY-4.0 licensing, attribution & provenance self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-d01-srd-52-licensing.self-test.mjs'],
    { stdio: 'inherit', cwd: root },
  );
  console.log('OK: mp-d01-srd-52-licensing.self-test');
  console.log('MP-D02 (#1367): D&D 5e (SRD 5.2.1) kernel rules package self-test...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-d02-dnd5e-srd52-kernel-rules.self-test.mjs'],
    { stdio: 'inherit', cwd: root },
  );
  console.log('OK: mp-d02-dnd5e-srd52-kernel-rules.self-test');
}

function checkFeHost03WorldHttp() {
  console.log('FE-HOST-03 world atlas/map/places product HTTP (#1095)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-03-world-http.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-03-world-http.self-test');
}

function checkFeHost04ProjectHttp() {
  console.log('FE-HOST-04 project/saga product HTTP (#1096)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-04-project-http.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-04-project-http.self-test');
}

function checkFeHost05InventoryNpcHttp() {
  console.log('FE-HOST-05 inventory/NPC catalog product HTTP (#1097)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-05-inventory-npc-http.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-05-inventory-npc-http.self-test');
}

function checkFeHost06AssetsHttp() {
  console.log('FE-HOST-06 assets/portraits product HTTP (#1098)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-06-assets-http.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-06-assets-http.self-test');
}

function checkFeHost07ProductAuth() {
  console.log('FE-HOST-07 product Better Auth path (#1099)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-07-product-auth.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-07-product-auth.self-test');
}

function checkFeHost08CatalogHttp() {
  console.log('FE-HOST-08 marketplace/rulesets/user-profile catalog HTTP (#1100)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-08-catalog-http.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-08-catalog-http.self-test');
}

function checkFeHost09HostFirst() {
  console.log('FE-HOST-09 host-first default + residual DENY (#1101)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-09-host-first.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-09-host-first.self-test');
}

function checkCut20LegacyClientBan() {
  console.log('CUT-20 legacy Supabase client ban (#1155)...');
  execFileSync(process.execPath, ['scripts/cut-20-legacy-client-ban.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('OK: cut-20-legacy-client-ban.self-test');
  execFileSync(process.execPath, ['scripts/cut-21-eradicate-supabase.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('OK: cut-21-eradicate-supabase.self-test');
  console.log('CUT-22 host runtime contracts (#1157)...');
  execFileSync(process.execPath, ['scripts/cut-22-host-runtime-contracts.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('OK: cut-22-host-runtime-contracts.self-test');
  console.log('CUT-23 final host-only parity (#1158)...');
  execFileSync(process.execPath, ['scripts/cut-23-final-parity.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('OK: cut-23-final-parity.self-test');
}

function checkFeHost12ProjectWrites() {
  console.log('FE-HOST-12 project create/update/delete + session look HTTP (#1117)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-12-project-writes.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-12-project-writes.self-test');
}

function checkFeHost13SagaDefinition() {
  console.log('FE-HOST-13 saga-definition product HTTP (#1118)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-13-saga-definition.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-13-saga-definition.self-test');
}

function checkFeHost14AiResiduals() {
  console.log('FE-HOST-14 AI/Meshy residual host successors (#1119)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/fe-host-14-ai-residuals.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: fe-host-14-ai-residuals.self-test');
}

function checkCutoverParityInventory() {
  console.log('CUT-01 cutover parity inventory matrix (#1136)...');
  execFileSync(process.execPath, ['scripts/cutover-parity-inventory-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('OK: cutover-parity-inventory-check');
}

function checkCut02NpcController() {
  console.log('CUT-02 NPC controller assignment host HTTP (#1137)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-02-npc-controller.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-02-npc-controller.self-test');
}

function checkCut02bNpcDefinition() {
  console.log('CUT-02b NPC definition duplicate/restore/catalog/promote (#1159)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-02b-npc-definition.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-02b-npc-definition.self-test');
}

function checkCut03NpcInstance() {
  console.log('CUT-03 NPC session-instance lifecycle host HTTP (#1138)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-03-npc-instance.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-03-npc-instance.self-test');
}

function checkCut04SessionDelete() {
  console.log('CUT-04 GM session deletion host HTTP (#1139)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-04-session-delete.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-04-session-delete.self-test');
}

function checkCut04bSessionLobbyReady() {
  console.log('CUT-04b session lobby ready host realtime (#1162)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-04b-session-lobby-ready.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-04b-session-lobby-ready.self-test');
}

function checkCut05OutcomePromotion() {
  console.log('CUT-05 session outcome promote host HTTP (#1140)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-05-outcome-promotion.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-05-outcome-promotion.self-test');
}

function checkCut06ItemDefinition() {
  console.log('CUT-06 item catalog update/archive/restore/fork (#1141)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-06-item-definition.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-06-item-definition.self-test');
}

function checkCut06bItemCatalogReads() {
  console.log('CUT-06b item catalog character/world reads (#1160)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-06b-item-catalog-reads.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-06b-item-catalog-reads.self-test');
}

function checkCut07LookVersions() {
  console.log('CUT-07 look profile append/list versions (#1142)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-07-look-versions.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-07-look-versions.self-test');
}

function checkCut08CharacterPresets() {
  console.log('CUT-08 character preset CRUD/versions (#1143)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-08-presets.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-08-presets.self-test');
}

function checkCut09CharacterArcs() {
  console.log('CUT-09 character adventure arcs (#1144)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-09-character-arcs.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-09-character-arcs.self-test');
}

function checkCut10WorldPublicId() {
  console.log('CUT-10 world profile public-id lookup (#1145)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-10-world-public-id.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-10-world-public-id.self-test');
}

function checkCut10bWorldAtlasAssets() {
  console.log('CUT-10b world map/atlas assets (#1161)...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-10b-world-atlas-assets.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-10b-world-atlas-assets.self-test');
}

function checkCut11AvatarArtifacts() {
  console.log('CUT-11 avatar artifacts (#1146): host CRUD / authz...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-11-avatar-artifacts.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-11-avatar-artifacts.self-test');
}

function checkCut12AvatarTransfer() {
  console.log('CUT-12 avatar transfer (#1147): host import/export assets...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-12-avatar-transfer.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-12-avatar-transfer.self-test');
}

function checkCut13CharacterLore() {
  console.log('CUT-13 character-lore (#1148): host generate-background...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-13-character-lore.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-13-character-lore.self-test');
}

function checkCut14SessionRecapGenerate() {
  console.log('CUT-14 session-recap (#1149): host generate draft...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-14-recap-generate.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-14-recap-generate.self-test');
}

function checkCut15LookReference() {
  console.log('CUT-15 look-reference-analysis (#1150): host vision analyze...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-15-look-reference.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-15-look-reference.self-test');
}

function checkCut16ItemThumbnail() {
  console.log('CUT-16 item-thumbnail (#1151): host upload/generate/status...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-16-item-thumbnail.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-16-item-thumbnail.self-test');
}

function checkCut17ItemModel3d() {
  console.log('CUT-17 item-model3d (#1152): host upload/generate/status...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-17-item-model3d.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-17-item-model3d.self-test');
}

function checkCut18MeshyAvatar() {
  console.log('CUT-18 meshy-avatar (#1153): host config/start/poll/retry...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-18-meshy-avatar.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-18-meshy-avatar.self-test');
}

function checkCut19SessionMediaToken() {
  console.log('CUT-19 session-media-token (#1154): host LiveKit issue...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cut-19-session-media-token.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('OK: cut-19-session-media-token.self-test');
}

function checkMig312UserProfileAdapter() {
  console.log('MIG-312 user-profile adapter (#811): user_profiles + user-avatars dual-path...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-312-user-profile-adapter.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig503PgSqliteDryRun() {
  console.log('MIG-503 PG→SQLite dry-run (#844): fixture transfer / checksum / abort-retry...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-503-pg-sqlite-dry-run.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkSagaStateColumnPrivileges() {
  console.log('Saga state column privileges (#569): checking REVOKE + safe selects...');
  execFileSync(process.execPath, ['scripts/saga-state-column-privileges-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagatreeCoreWorkflowsContract() {
  console.log('SagaTree core workflows (#606): checking live evidence contract...');
  execFileSync(process.execPath, ['scripts/sagatree-core-workflows-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMig601HostCompose() {
  console.log('MIG-601 host Compose profiles (#846): readiness / capability / runbook...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-601-host-compose.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig603HostBackup() {
  console.log('MIG-603 host backup/restore drills (#848): VACUUM INTO + rollback report...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-603-host-backup.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMig600HostAuthzParity() {
  console.log('MIG-600 host negative authz parity (#845): role matrix + canary + coverage...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mig-600-host-authz-parity.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkNegativeAuthzSuite() {
  console.log('Negative authz suite (#607): JWT gate + deny evidence contract...');
  execFileSync(process.execPath, ['scripts/negative-authz-suite-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAiGmAuthRateLimit() {
  console.log('AI GM + auth rate limits (#670): persistent RPC + Kong/GoTrue...');
  execFileSync(process.execPath, ['scripts/ai-gm-auth-rate-limit-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNoCommittedAnonJwt() {
  console.log('No committed anon JWTs (#672): src must use env only...');
  execFileSync(process.execPath, ['scripts/no-committed-anon-jwt-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaOverviewRpc() {
  console.log('Saga overview RPC (#570): checking migration, domain VM, hook, audience safety...');
  execFileSync(process.execPath, ['scripts/saga-overview-rpc-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaOverviewHubUi() {
  console.log('Saga overview hub UI (#571): checking 4 sections + Library primary CTA...');
  execFileSync(process.execPath, ['scripts/saga-overview-hub-ui-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaPermissionGrants() {
  console.log('Saga permission grants (#617): catalog, bundles, reveal, Lore, Settings Rechte...');
  execFileSync(process.execPath, ['scripts/saga-permission-grants-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkDornhainFullCatalogSeed() {
  console.log('Dornhain full catalog seed (#618): bindings reveal mix + Welt UI...');
  execFileSync(process.execPath, ['scripts/dornhain-full-catalog-seed-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkDornhainPregenFullSheets() {
  console.log('Dornhain pregen full sheets: race/archetype/essence seed + editor hydrate...');
  execFileSync(process.execPath, ['scripts/dornhain-pregen-full-sheets-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSessionRecapPersistHandover() {
  console.log('Session recap persist + handover (#572): table, hydrate, domain, hook...');
  execFileSync(process.execPath, ['scripts/session-recap-persist-handover-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSessionRecapAiSummary() {
  console.log('Session recap AI summary (#573): edge, rate limit, prompt redaction, hook...');
  execFileSync(process.execPath, ['scripts/session-recap-ai-summary-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaDefinitionsVersions() {
  console.log('Saga definitions + versions (#574): tables, Dornhain seed, client redaction...');
  execFileSync(process.execPath, ['scripts/saga-definitions-versions-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaEditorV1() {
  console.log('Saga editor v1 (#575): draft RPCs, hook, route, AU markers...');
  execFileSync(process.execPath, ['scripts/saga-editor-v1-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaEditorV2() {
  console.log('Saga editor v2 (#579): threats, deadlines, rules, factions...');
  execFileSync(process.execPath, ['scripts/saga-editor-v2-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkWorldMapScriptonyPort() {
  console.log('World map Scriptony port (#580): registry, 6 UI, RPCs, soft-cap...');
  execFileSync(process.execPath, ['scripts/world-map-scriptony-port-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkWorldMapPartyPosition() {
  console.log('World map party position (#581): overview partyLocationRef, GM panel, marker...');
  execFileSync(process.execPath, ['scripts/world-map-party-position-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkWorldAtlasEditor() {
  console.log('World atlas editor (#702): dual nav, unified workbench, migration...');
  execFileSync(process.execPath, ['scripts/world-atlas-editor-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Unified atlas dungeon generator (Dungeon Forge MIT extract)...');
  execFileSync(process.execPath, ['scripts/unified-atlas-dungeon-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-F01 dungeon forge algorithm parity (#1224)...');
  execFileSync(process.execPath, ['scripts/atl2-f01-dungeon-parity.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-F02 dungeon grid / corridors / doors (#1225)...');
  execFileSync(process.execPath, ['scripts/atl2-f02-dungeon-grid.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-F03 dungeon forge preview/commit/reforge (#1226)...');
  execFileSync(process.execPath, ['scripts/atl2-f03-dungeon-forge-workflow.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-F04 dungeon 3D themes/instancing/lighting (#1227)...');
  execFileSync(process.execPath, ['scripts/atl2-f04-dungeon-look.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-F05 Gate F dungeon generate/edit/2D-3D parity (#1228)...');
  execFileSync(process.execPath, ['scripts/atl2-f05-gate-f.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Atlas settlement presets: Großstadt/Stadt/Dorf seedKeys...');
  execFileSync(process.execPath, ['scripts/atlas-settlement-presets.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('UA-SETTLE-GEN: Vlonvhel settlement exterior (layout→parcels→buildings)...');
  execFileSync(process.execPath, ['scripts/atlas-settlement-generator.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('#1315 Multi-floor building interiors, stairs, windows & redaction...');
  execFileSync(process.execPath, ['scripts/atlas-building-interior.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('#1309/#1298 Three.js authoring parity, multi-LOD procedural meshes & slope anchoring...');
  execFileSync(process.execPath, ['scripts/atlas-three-authoring-lod.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('#1310/#1311 Biome masks, flatten plateau, path slope conform & seamless chunk remeshing...');
  execFileSync(process.execPath, ['scripts/atlas-terrain-biome-sculpt.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('#1312 Parametric prefab core, Three.js generator & party secret redaction...');
  execFileSync(process.execPath, ['scripts/atlas-prefab-core.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('#1316 3D play objects, token interaction & Fog-of-War redaction...');
  execFileSync(process.execPath, ['scripts/atlas-play-objects-fog.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Atlas place nav LOD anchors...');
  execFileSync(process.execPath, ['scripts/atlas-place-nav.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Atlas coast polygons + Fläche tool (Step 2)...');
  execFileSync(process.execPath, ['scripts/atlas-coast-polygons.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Atlas hierarchy locate tool (Steps 3+4)...');
  execFileSync(process.execPath, ['scripts/atlas-hierarchy-locate.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Atlas Golden hierarchy maps (Steps 5+6)...');
  execFileSync(process.execPath, ['scripts/atlas-golden-hierarchy.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-B01 canonical feature catalog...');
  execFileSync(process.execPath, ['scripts/atl2-b01-canonical-features.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-B02 V1/V2 map document adapter...');
  execFileSync(process.execPath, ['scripts/atl2-b02-map-doc-adapter.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-B03 atomic atlas map CAS revisions...');
  execFileSync(process.execPath, ['scripts/atl2-b03-atomic-revisions.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-B04 webglRuntimeV3 geometry write-retire...');
  execFileSync(process.execPath, ['scripts/atl2-b04-webgl-write-retire.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-B05 Gate B Phase B acceptance...');
  execFileSync(process.execPath, ['scripts/atl2-b05-gate-b.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-C01 2D area/path/terrain tools...');
  execFileSync(process.execPath, ['scripts/atl2-c01-2d-tools.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-C02 room/wall/door/building footprints...');
  execFileSync(process.execPath, ['scripts/atl2-c02-room-wall-door.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-C03 multi-select / layers / locks...');
  execFileSync(process.execPath, ['scripts/atl2-c03-layers-multiselect.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-C04 undo/redo batches + autosave contracts...');
  execFileSync(process.execPath, ['scripts/atl2-c04-undo-autosave.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-C05 adaptive workstation / AU content width...');
  execFileSync(process.execPath, ['scripts/atl2-c05-adaptive-workstation.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-D01 renderer comparison + 3D target decision...');
  execFileSync(process.execPath, ['scripts/atl2-d01-renderer-decision.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-D02 canonical features as productive WebGL geometry...');
  execFileSync(process.execPath, ['scripts/atl2-d02-canonical-3d-geometry.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-D03 product camera modes (ortho/diorama/perspective)...');
  execFileSync(process.execPath, ['scripts/atl2-d03-product-camera-modes.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-D04 editable heightfield chunk + brushes...');
  execFileSync(process.execPath, ['scripts/atl2-d04-heightfield.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-D05 terrain mesh / coasts / water / LOD...');
  execFileSync(process.execPath, ['scripts/atl2-d05-terrain-mesh.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-E01 primary maps + WorldNode links (six levels)...');
  execFileSync(process.execPath, ['scripts/atl2-e01-primary-map-links.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-E02 ParentSpatialAnchor locate / calibration...');
  execFileSync(process.execPath, ['scripts/atl2-e02-parent-spatial-anchor.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-R01 renderer hybrid GO/NO-GO decision...');
  execFileSync(process.execPath, ['scripts/atl2-r01-renderer-decision.self-test.mjs'], {
      cwd: root,
      stdio: 'inherit',
    });
  console.log('ATL2-H01 non-destructive atlas cleanup (one renderer / writer, quarantine) (#1234)...');
  execFileSync(process.execPath, ['scripts/atl2-h01-cleanup.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-E03 hierarchy zoom / breadcrumb / back-nav...');
  execFileSync(process.execPath, ['scripts/atl2-e03-hierarchy-nav.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-E04 hierarchy LOD / lazy child loads / transitions...');
  execFileSync(process.execPath, ['scripts/atl2-e04-hierarchy-lod.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-G01 GM/Player/Owner atlas scopes & secrets...');
  execFileSync(process.execPath, ['scripts/atl2-g01-scopes.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-G02 atlas perf budgets / context-loss teardown (#1230)...');
  execFileSync(process.execPath, ['scripts/atl2-g02-perf-budgets.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('ATL2-G03 adaptive atlas UX / gestures / surface states (#1231)...');
  execFileSync(process.execPath, ['scripts/atl2-g03-adaptive-ux.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('3D product map Undo/Redo survives runtime rebuilds (G05 finding, #1233)...');
  execFileSync(process.execPath, ['scripts/atlas-3d-undo-history.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Atlas prototype LOD layers (HTML v3 port)...');
  execFileSync(process.execPath, ['scripts/atlas-prototype-lod.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Atlas map pins + span tool sizes (2D/3D parity)...');
  execFileSync(process.execPath, ['scripts/atlas-map-pins.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Atlas prototype 3D exact embed...');
  execFileSync(process.execPath, ['scripts/atlas-prototype-3d-embed.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaPromoteToWorld() {
  console.log('Saga promote to world/saga (#582): RPCs, ledger, recap UI...');
  execFileSync(process.execPath, ['scripts/saga-promote-to-world-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaTreeBrandPhaseA() {
  console.log('SagaTree brand Phase A (#589): title, shell, package, smoke...');
  execFileSync(process.execPath, ['scripts/sagatree-brand-phase-a-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaTreeBrandPhaseB() {
  console.log('SagaTree brand Phase B: SagaTree Core visible ruleset label...');
  execFileSync(process.execPath, ['scripts/sagatree-brand-phase-b-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaSimulationKernel() {
  console.log('Saga simulation kernel (#576): advanceTime, v1→v2, determinism...');
  execFileSync(process.execPath, ['scripts/saga-simulation-kernel-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaSimulationLiveOps() {
  console.log('Saga simulation live ops (#577): batch patch, hook, GM panel...');
  execFileSync(process.execPath, ['scripts/saga-simulation-live-ops-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaBetweenSessionsBote() {
  console.log('Saga between-sessions + Bote (#578): Prepare, Bote, open deadlines...');
  execFileSync(process.execPath, ['scripts/saga-between-sessions-bote-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCharacterEditorRegressions() {
  console.log('Character editor regression contract: checking persistence, avatar replay, and legacy project status...');
  execFileSync(process.execPath, ['scripts/character-editor-regression-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCharacterPresetsRegressions() {
  console.log('Character presets regression contract: checking create chooser, settings Preset tab, and RLS migration...');
  execFileSync(process.execPath, ['scripts/character-presets-regression-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkInventoryV2Domain() {
  console.log('Inventory v2 domain contract (#106): checking slots, stacks, containers, equipment, and quick access...');
  execFileSync(process.execPath, ['scripts/inventory-v2-domain-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkInventoryCatalog() {
  console.log('Inventory v2 catalog contract (#107): checking world-profile resolution, scope isolation, archive semantics, and RLS...');
  execFileSync(process.execPath, ['scripts/inventory-catalog-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkInventoryCoreCatalog() {
  console.log('Inventory v2 Core catalog contract: checking 36 stable definitions, schema, and type coverage...');
  execFileSync(process.execPath, ['scripts/inventory-core-catalog-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkInventoryLegacyMigration() {
  console.log('Inventory v2 legacy migration contract (#109): checking lossless ItemDto[] → v2 migration...');
  execFileSync(process.execPath, ['scripts/inventory-legacy-migration-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkInventoryDesktopUi() {
  console.log('Inventory v2 desktop UI contract (#110): checking grid, catalog wiring, and CharacterEditor inventory_v2...');
  execFileSync(process.execPath, ['scripts/inventory-desktop-ui-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkInventoryWorldCatalogUi() {
  console.log('Inventory v2 World catalog authoring UI (#112): checking World editor section, form mode, and scope badges...');
  execFileSync(process.execPath, ['scripts/inventory-world-catalog-ui-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkInventoryEquipmentUi() {
  console.log('Inventory v2 equipment UI contract (#111): checking Ausrüstung and containers...');
  execFileSync(process.execPath, ['scripts/inventory-equipment-ui-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkInventoryMobileUi() {
  console.log('Inventory v2 mobile UX contract (#113): checking Inventar|Ausrüstung segment, grid, and touch targets...');
  execFileSync(process.execPath, ['scripts/inventory-mobile-ui-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAdaptiveSharedUiPrimitives() {
  console.log('Adaptive shared UI primitives (#482): bands, 8 patterns, AU markers...');
  execFileSync(process.execPath, ['scripts/adaptive-shared-ui-primitives-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMobileUiQualityGate() {
  console.log('Mobile UI quality gate (#483): Playwright matrix + adaptive helpers...');
  execFileSync(process.execPath, ['scripts/mobile-ui-quality-gate-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkGoldenMobileJourneys() {
  console.log('Golden Mobile Journeys (#484): AU surfaces, journey IDs, #378 npm entry...');
  execFileSync(process.execPath, ['scripts/golden-mobile-journeys-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveSessionGoldenE2eGate() {
  console.log('Live Session Golden E2E Gate (#378): multi-role scenarios + security + Dornhain/#484 hooks...');
  execFileSync(process.execPath, ['scripts/live-session-golden-e2e-gate-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkInventoryE2eIntegration() {
  console.log('Inventory v2 E2E integration (#114): child gates, architecture, docs sync, catalog size, inventory_v2 save...');
  execFileSync(process.execPath, ['scripts/inventory-e2e-integration-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemRoutingFoundation() {
  console.log('Item Epic routing foundation (#133): History paths, placeholders, no parallel currentView...');
  execFileSync(process.execPath, ['scripts/item-routing-foundation-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaRoutingPublicIdFoundation() {
  console.log('Saga routing + Public ID foundation (#276): IDs, deep links, live role rules...');
  execFileSync(process.execPath, ['scripts/saga-routing-public-id-foundation-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLookProfileDomain() {
  console.log('LookProfile domain (#339): contracts, resolution, capabilities...');
  execFileSync(process.execPath, ['scripts/look-profile-domain-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerContracts() {
  console.log('Media optimizer contracts (#625): kinds, profiles, budgets, result invariants...');
  execFileSync(process.execPath, ['scripts/media-optimizer-contracts-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerFacadeStubs() {
  console.log('Media optimizer facade stubs (#628): kind dispatch, unsupported stubs, codec-free...');
  execFileSync(process.execPath, ['scripts/media-optimizer-facade-stubs-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerImageEngine() {
  console.log('Media optimizer image engine (#630): WebP budget ladder, policy, jsquash dep...');
  execFileSync(process.execPath, ['scripts/media-optimizer-image-engine-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerLazyWorker() {
  console.log('Media optimizer lazy worker (#632): worker URL, abort, resource limits, chunk...');
  execFileSync(process.execPath, ['scripts/media-optimizer-lazy-worker-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerPreviewIntake() {
  console.log('Media optimizer preview intake (#634): Object URL, race, abort, AU status labels...');
  execFileSync(process.execPath, ['scripts/media-optimizer-preview-intake-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerCharacterPortrait() {
  console.log('Media optimizer character portrait (#636): intake + canvas + service prepare...');
  execFileSync(process.execPath, ['scripts/media-optimizer-character-portrait-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerUserAvatar() {
  console.log('Media optimizer user avatar (#682): intake + profile + lobby batch...');
  execFileSync(process.execPath, ['scripts/media-optimizer-user-avatar-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerWorldPin() {
  console.log('Media optimizer world pin (#637): map-pin intake + storage path...');
  execFileSync(process.execPath, ['scripts/media-optimizer-world-pin-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerLookReference() {
  console.log('Media optimizer look reference (#639): optimize before Base64 + 12 MiB aggregate...');
  execFileSync(process.execPath, ['scripts/media-optimizer-look-reference-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerItemWebpContract() {
  console.log('Media optimizer item WebP contract (#641): domain/edge/bucket/DB/Meshy...');
  execFileSync(process.execPath, ['scripts/media-optimizer-item-webp-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerItemIntake() {
  console.log('Media optimizer item intake (#643): optimize before thumbnail Edge upload...');
  execFileSync(process.execPath, ['scripts/media-optimizer-item-intake-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}




function checkMediaOptimizerServerProof() {
  console.log('Media optimizer server proof (#645): Deno WASM/CPU/RAM feasibility...');
  execFileSync(process.execPath, ['scripts/media-optimizer-server-proof-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerProviderOutput() {
  console.log('Media optimizer provider output (#647): Meshy optimize before Storage...');
  execFileSync(process.execPath, ['scripts/media-optimizer-provider-output-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMediaOptimizerGoldenQa() {
  console.log('Media optimizer golden QA (#649): fixtures, surfaces, lazy WASM...');
  execFileSync(process.execPath, ['scripts/media-optimizer-golden-qa-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLookProfilePersistence() {
  console.log('LookProfile persistence (#340): migration/RLS, draft validation, append-only versions...');
  execFileSync(process.execPath, ['scripts/look-profile-persistence-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLookLibrary() {
  console.log('Look Library browser (#343): Bibliothek › Mods UI + routes + filter domain...');
  execFileSync(process.execPath, ['scripts/look-library-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkModsStmodContract() {
  console.log('Mods .stmod contract (#1550 Phase 1): manifest, path-traversal, extension fail-closed, HTTP...');
  execFileSync(process.execPath, ['scripts/mods-stmod-contract.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLookWorldCapabilityStubs() {
  console.log('Look world capability stubs (#346): reserved domains metadata + docs...');
  execFileSync(process.execPath, ['scripts/look-world-capability-stubs-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAdvancedLookContract() {
  console.log('Advanced Look Adaption contract (#355): modes + guides + negotiation...');
  execFileSync(process.execPath, ['scripts/advanced-look-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAdvancedLookAdaptionUx() {
  console.log('Advanced Look Adaption UX (#356): capability status in Look Editor...');
  execFileSync(process.execPath, ['scripts/advanced-look-adaption-ux-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCharacterStartingTemplatesDesignV1() {
  console.log('Character starting templates design V1 (#465): ten Level-1 build contracts...');
  execFileSync(process.execPath, ['scripts/character-starting-templates-design-v1-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCharacterStartingTemplatesV1() {
  console.log('Character starting templates V1 catalog (#463): domain builds + validators...');
  execFileSync(process.execPath, ['scripts/character-starting-templates-v1-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkReleaseReadinessContract() {
  console.log('GRP-01 (#1606): canonical SagaRole, migration 0047 & Host ≠ GM matrix...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/grp-01-saga-roles-and-host-gm.self-test.mjs'],
    { cwd: root, stdio: 'inherit' },
  );
  console.log('Release readiness contract: IDs, dependencies, flows, milestones...');
  execFileSync(process.execPath, ['scripts/release-readiness.mjs', '--validate-only'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveSessionRoleCapabilityContract() {
  console.log('Live Session role/capability contract (#362): access, visibility, director...');
  execFileSync(process.execPath, ['scripts/live-session-role-capability-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveSessionMediaPlane() {
  console.log('Live Session media plane (#363): domain policy, token edge, degrade...');
  execFileSync(process.execPath, ['scripts/live-session-media-plane-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('LiveAct session transport (#364): network frame + remote consumer + data plane...');
  execFileSync(process.execPath, ['scripts/liveact-session-transport-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Live Program Output (#365): presentation state + display runtime...');
  execFileSync(process.execPath, ['scripts/live-program-output-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Live Scene Runtime V2 (#366): reference container + V1 normalize...');
  execFileSync(process.execPath, ['scripts/live-scene-runtime-v2-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Session Knowledge / Reveals (#367): audience projections + reveal command...');
  execFileSync(process.execPath, ['scripts/session-knowledge-reveals-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Session entry role routing (#477): canonical Saga→Session live entry...');
  execFileSync(process.execPath, ['scripts/session-entry-role-routing-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Player join character assignment (#478): picker + membership resolve...');
  execFileSync(process.execPath, ['scripts/player-join-character-assignment-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Player Live Screen V2 (#368): Program stage + private rail...');
  execFileSync(process.execPath, ['scripts/player-live-screen-v2-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Gamemaster Live Screen V2 (#369): Control Room composition...');
  execFileSync(process.execPath, ['scripts/gamemaster-live-screen-v2-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Viewer Live Screen (#370): read-only Program + public context...');
  execFileSync(process.execPath, ['scripts/viewer-live-screen-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Generic GM Actions (#371): catalog + palette...');
  execFileSync(process.execPath, ['scripts/generic-gm-actions-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Live Inventory Lifecycle (#372): Inventory V2 session ops...');
  execFileSync(process.execPath, ['scripts/live-inventory-lifecycle-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Session Death Lifecycle (#373): downed / stabilize / dead...');
  execFileSync(process.execPath, ['scripts/session-death-lifecycle-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Adventure Runtime World State (#374): typed playthrough...');
  execFileSync(process.execPath, ['scripts/adventure-runtime-world-state-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Director Runtime Cues (#375): automatic mode + override...');
  execFileSync(process.execPath, ['scripts/director-runtime-cues-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Director Control Room (#376): Preview/Program UI...');
  execFileSync(process.execPath, ['scripts/director-control-room-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Golden Adventure Dornhain (#377): package instantiate...');
  execFileSync(process.execPath, ['scripts/golden-adventure-dornhain-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLookRuntimeAdapter() {
  console.log('Look runtime adapter (#342): provider-neutral apply/restore, host-mtoon, ToonLab stub...');
  execFileSync(process.execPath, ['scripts/look-runtime-adapter-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLookEditorWorkspace() {
  console.log('Look editor workspace (#344): canonical 3-column editor, inspectors, draft round-trip...');
  execFileSync(process.execPath, ['scripts/look-editor-workspace-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLookPreviewStage() {
  console.log('Look preview stage (#345): modes, cameras, fixtures, LookRuntime compare...');
  execFileSync(process.execPath, ['scripts/look-preview-stage-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaDefaultLook() {
  console.log('Saga default Look (#348): project fields, GM settings UI, resolution fallback...');
  execFileSync(process.execPath, ['scripts/saga-default-look-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCharacterLookPreview() {
  console.log('Character Look preview (#347): selector, origin labels, AvatarSurfaceViewer bridge...');
  execFileSync(process.execPath, ['scripts/character-look-preview-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSessionLookOverride() {
  console.log('Session Look override (#349): session column, GM inherit/override UI, world resolve...');
  execFileSync(process.execPath, ['scripts/session-look-override-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkWorldLookPreview() {
  console.log('World Look preview (#350): Saga world panel, temp preview, apply/reset, return context...');
  execFileSync(process.execPath, ['scripts/world-look-preview-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPlayerCharacterLookOverride() {
  console.log('Player character Look override (#351): write gate + resolution ignore when forbidden...');
  execFileSync(process.execPath, ['scripts/player-character-look-override-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkBasicLookReferenceAnalysis() {
  console.log('Basic Look reference analysis (#352): provider-neutral contract + edge path...');
  execFileSync(process.execPath, ['scripts/basic-look-reference-analysis-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkBasicLookAdaptionUx() {
  console.log('Basic Look Adaption UX (#353): create chooser, references, reanalyze...');
  execFileSync(process.execPath, ['scripts/basic-look-adaption-ux-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCanonicalSagaWorkspace() {
  console.log('Canonical Saga workspace (#489): list/create/join terminology...');
  execFileSync(process.execPath, ['scripts/canonical-saga-workspace-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSessionInviteShareEntry() {
  console.log('Session invite share entry (#490): create/resolve/copy journey...');
  execFileSync(process.execPath, ['scripts/session-invite-share-entry-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSessionLobbyPreflight() {
  console.log('Session lobby preflight (#491): lobby route + media opt-in + enter...');
  execFileSync(process.execPath, ['scripts/session-lobby-preflight-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSessionLobbyMediaPreview() {
  console.log('Session lobby media preview (#678): Meet-style cam/mic/LiveAct...');
  execFileSync(process.execPath, ['scripts/session-lobby-media-preview-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSessionPrepareRecap() {
  console.log('Session prepare/recap (#492): lifecycle screens + status resolution...');
  execFileSync(process.execPath, ['scripts/session-prepare-recap-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkProductionUxIntegrity() {
  console.log('Production UX integrity (#493): dead controls / demo / deferred CTAs...');
  execFileSync(process.execPath, ['scripts/production-ux-integrity-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkBackgroundFrameworkRegressions() {
  console.log('Background framework regression contract: checking universal catalog and legacy IDs...');
  execFileSync(process.execPath, ['scripts/background-framework-regression-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarRuntimeRegressions() {
  console.log('Avatar runtime regression contract: checking VRM/GLB runtime, URL safety, portrait canvas, and dependencies...');
  execFileSync(process.execPath, ['scripts/avatar-runtime-regression-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSolavisEngineV1() {
  console.log('Solavis Engine v1 (#1461): checking shared WebGL/IBL/PostFX/PBR ownership and quality tiers...');
  execFileSync(process.execPath, ['scripts/solavis-01-engine.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSolavisAudioV2() {
  console.log('Solavis Audio (#1462): checking 4-layer budget, HRTF/occlusion, presets, ducking, and dispose...');
  execFileSync(process.execPath, ['scripts/solavis-02-audio.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSolavisStageDirector() {
  console.log('Solavis Stage & Live-Director (#1464): checking moods, auto-cut throttle, reveals, focus budget, and IV-07...');
  execFileSync(process.execPath, ['scripts/solavis-03-stage-director.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSolavisActorsLodVfx() {
  console.log('Solavis Actors, Character-LOD & VFX (#1465): checking gaze, lip-sync, IK, 3-tier LOD, and VFX pool...');
  execFileSync(process.execPath, ['scripts/solavis-04-actors-lod-vfx.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSolavisHairMsaaLod() {
  console.log('Solavis MSAA PostFX, Hair Material & Camera LOD (SOLAVIS-05): checking MSAA fallback, shader factory, LOD & telemetry...');
  execFileSync(process.execPath, ['scripts/solavis-05-hair-shading-msaa-lod.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSolavisSoftToonOutline() {
  console.log('Solavis Soft-Toon & Silhouette Outline (SOLAVIS-06): checking skin/garment toon, skinned/morph outline & hair sync...');
  execFileSync(process.execPath, ['scripts/solavis-06-soft-toon-outline.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSolavisGraphicsBuildingBlocks() {
  console.log('Solavis Graphics Building Blocks (SOLAVIS-07): checking CSM, grading/FXAA/half-res GTAO, dynamic res, cloud shadows & impostors...');
  execFileSync(process.execPath, ['scripts/solavis-07-graphics-building-blocks.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSolavisClothPhysics() {
  console.log('Solavis Hybrid Cloth Physics (CC-12 Slice 1, #1588): checking XPBD handle-cage, 55-bone capsules, Backstop & 16k-vert benchmark...');
  execFileSync(process.execPath, ['scripts/solavis-cloth-physics.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkStabilizationHighBlockers() {
  console.log('Stabilization High-Blockers & Solavis Governance: checking F-01/F-02/F-04/F-06/F-07/F-08 and boundaries...');
  execFileSync(process.execPath, ['scripts/stabilization-high-blockers.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarTraitLifecycle() {
  console.log('Avatar trait lifecycle (#13): pure core contracts + dispose/stale-load guards...');
  execFileSync(process.execPath, ['scripts/avatar-trait-lifecycle-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarModularTraits() {
  console.log('Avatar modular traits (#4): base/overlay resolve + card picker + allowlist...');
  execFileSync(process.execPath, ['scripts/avatar-modular-traits-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarCustomImport() {
  console.log('Avatar custom VRM/GLB import (#5): validation + owner storage + UI states...');
  execFileSync(process.execPath, ['scripts/avatar-custom-import-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarRigNormalization() {
  console.log('Avatar rig normalization (#6): humanoid contract + aliases + analyzer...');
  execFileSync(process.execPath, ['scripts/avatar-rig-normalization-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarMorphContract() {
  console.log('Avatar morph contract (#212): SagaTreeAvatarMorphV1 bounds + migration...');
  execFileSync(process.execPath, ['scripts/avatar-morph-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarBaseBodies() {
  console.log('Avatar base bodies (#213): morphable humanoid manifest + species presets...');
  execFileSync(process.execPath, ['scripts/avatar-base-bodies-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarMtoonProfile() {
  console.log('Avatar MToon profile (#214): SagaTreeMToonProfileV1 + style applier...');
  execFileSync(process.execPath, ['scripts/avatar-mtoon-profile-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarBodyFaceEditor() {
  console.log('Avatar body/face editor (#215): morph UI + live apply...');
  execFileSync(process.execPath, ['scripts/avatar-body-face-editor-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarFitRange() {
  console.log('Avatar fit range (#216): AvatarFitRangeV1 compatibility...');
  execFileSync(process.execPath, ['scripts/avatar-fit-range-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarSaveExport() {
  console.log('Avatar save export (#7): materialized GLB on Character Save...');
  execFileSync(process.execPath, ['scripts/avatar-save-export-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarAnimationRetarget() {
  console.log('Avatar animation retarget (#8): Idle/Walk/Combat/Emote via humanoid rig...');
  execFileSync(process.execPath, ['scripts/avatar-animation-retarget-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarFacialExpressions() {
  console.log('Avatar facial expressions (#11): blink/emotion/viseme VRM API...');
  execFileSync(process.execPath, ['scripts/avatar-facial-expressions-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarFaceTracking() {
  console.log('Avatar face tracking (#12): local MediaPipe head/eyes/expressions...');
  execFileSync(process.execPath, ['scripts/avatar-face-tracking-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActCore() {
  console.log('LiveAct core (#329): provider-neutral contract + engine...');
  execFileSync(process.execPath, ['scripts/liveact-core-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActViewportUi() {
  console.log('LiveAct viewport UI (#330): permanent gear + camera PiP...');
  execFileSync(process.execPath, ['scripts/liveact-viewport-ui-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceDiagnostics() {
  console.log('LiveAct face diagnostics (#331): overlay + neutral calibration...');
  execFileSync(process.execPath, ['scripts/liveact-face-diagnostics-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActDiagnosticsV2() {
  console.log('LiveAct diagnostics V2 (#397): RAW→APPLIED stage trace...');
  execFileSync(process.execPath, ['scripts/liveact-diagnostics-v2-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceAnchorsV1() {
  console.log('LiveAct face anchors V1 (#399): SagaTreeFaceAnchorsV1 mesh bindings...');
  execFileSync(process.execPath, ['scripts/liveact-face-anchors-v1-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceMappingAuthoring() {
  console.log('LiveAct face mapping authoring (#419): sidecar cache-bust + provenance...');
  execFileSync(process.execPath, ['scripts/liveact-face-mapping-authoring-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkFaceAnchorAgentReview() {
  console.log('Face anchor agent review v1: 5/5 visual + evidence + deterministic gates...');
  execFileSync(process.execPath, ['scripts/face-anchor-agent-review-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceMappingManual() {
  console.log('LiveAct face mapping manual (#420): Face Setup 21 markers + raycast...');
  execFileSync(process.execPath, ['scripts/liveact-face-mapping-manual-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceMappingAuto() {
  console.log('LiveAct face mapping auto (#421): IMAGE MediaPipe + shared raycast...');
  execFileSync(process.execPath, ['scripts/liveact-face-mapping-auto-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceMappingAutoCaptureVisibility() {
  console.log('LiveAct face mapping auto capture visibility (#421 P2): hide equipment for MediaPipe...');
  execFileSync(process.execPath, ['scripts/liveact-face-mapping-auto-capture-visibility-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceMappingGtMarkCopy() {
  console.log('LiveAct face mapping GT mark vs clipboard (#421 P3)...');
  execFileSync(process.execPath, ['scripts/liveact-face-mapping-gt-mark-copy-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceAnchorsCharacterPersist() {
  console.log('LiveAct face anchors character persist: avatar.face_anchors + override...');
  execFileSync(process.execPath, ['scripts/liveact-face-anchors-character-persist-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActExpandDriveBind() {
  console.log('LiveAct expand drive bind: Setup modal XOR card bindOutput...');
  execFileSync(process.execPath, ['scripts/liveact-expand-drive-bind-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActReferenceVrmGoldenAvatar() {
  console.log('LiveAct Golden Reference VRM (ARKit52) diagnostic path...');
  execFileSync(process.execPath, ['scripts/liveact-reference-vrm-golden-avatar-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaHumanCanonicalV1() {
  console.log('Saga Human Canonical V1 PoC: sources, build report, sidecars, runtime isolation...');
  execFileSync(process.execPath, ['scripts/saga-human-canonical-v1-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFidelity() {
  console.log('LiveAct fidelity: calibration once + range gains, idle ownership, teeth binds...');
  execFileSync(process.execPath, ['scripts/liveact-fidelity-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceMappingVisualGuides() {
  console.log(
    'LiveAct face mapping visual guides: binding labels + smooth guides + pulse/detail...',
  );
  execFileSync(process.execPath, ['scripts/liveact-face-mapping-visual-guides-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceAnchorAnatomy() {
  console.log('LiveAct face anchor anatomy QA: SagaTreeFaceAnchorAnatomyQaV1...');
  execFileSync(process.execPath, ['scripts/liveact-face-anchor-anatomy-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActCameraOverlayMetrics() {
  console.log('LiveAct camera overlay metrics (#398): object-cover + HUD...');
  execFileSync(process.execPath, ['scripts/liveact-camera-overlay-metrics-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActCharacterFaceOverlay() {
  console.log('LiveAct character face overlay (#400): deformed mesh anchors...');
  execFileSync(process.execPath, ['scripts/liveact-character-face-overlay-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActAvatarOutput() {
  console.log('LiveAct avatar output (#332): VRM/GLB atomic frame apply...');
  execFileSync(process.execPath, ['scripts/liveact-avatar-output-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActCapabilityOwnership() {
  console.log('LiveAct capability ownership (#381): Input vs Avatar compose...');
  execFileSync(process.execPath, ['scripts/liveact-capability-ownership-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceAssetContract() {
  console.log('LiveAct face asset contract (#382): core-v1 / full-v1 / gazeMode...');
  execFileSync(process.execPath, ['scripts/liveact-face-asset-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceAssetValidator() {
  console.log('LiveAct face asset validator (#383): Khronos + SagaTree gate...');
  execFileSync(process.execPath, ['scripts/liveact-face-asset-validator-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceSemanticValidator() {
  console.log('LiveAct semantic face morph validator (#401): region/side/combination QA...');
  execFileSync(process.execPath, ['scripts/liveact-face-semantic-validator-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceFunctionalValidator() {
  console.log('LiveAct face functional validator (#422): reviewed GT morph function QA...');
  execFileSync(process.execPath, ['scripts/liveact-face-functional-validator-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceFunctionalMorphAuthor() {
  console.log('LiveAct face functional morph author (#423): GT-aware jawOpen rewrite...');
  execFileSync(process.execPath, ['scripts/liveact-face-functional-morph-author-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceAuthoringQtmesh() {
  console.log('LiveAct face authoring qtmesh adapter (#384): fake CLI + report gates...');
  execFileSync(process.execPath, ['scripts/liveact-face-authoring-qtmesh-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActRetargetProfile() {
  console.log('LiveAct retarget profile (#385): gain/deadZone domain + engine wiring...');
  execFileSync(process.execPath, ['scripts/liveact-retarget-profile-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFacialFidelityV2() {
  console.log('LiveAct facial fidelity V2 (#403): exclusive gaze + channel table...');
  execFileSync(process.execPath, ['scripts/liveact-facial-fidelity-v2-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarVrmPack() {
  console.log('Avatar VRM pack (#404): deterministic VRM 1.0 packaging...');
  execFileSync(process.execPath, ['scripts/avatar-vrm-pack-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceFidelityE2E() {
  console.log('LiveAct face fidelity E2E (#406): aggregate VRM runtime gate...');
  execFileSync(process.execPath, ['scripts/liveact-face-fidelity-e2e-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceSetupE2E() {
  console.log('LiveAct face setup E2E (#424): Face Setup + RAW→APPLIED + identity retarget...');
  execFileSync(process.execPath, ['scripts/liveact-face-setup-e2e-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActPerfectFidelityBenchmark() {
  console.log(
    'LiveAct Perfect Fidelity benchmark (#444): contract + capture + motion/speech metrics...',
  );
  execFileSync(process.execPath, ['scripts/liveact-perfect-fidelity-benchmark-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActDenseFaceFeatures() {
  console.log(
    'LiveAct dense face features (#445): semantic geometry + face-local normalize + regions...',
  );
  execFileSync(process.execPath, ['scripts/liveact-dense-face-features-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActIrisGazeSolver() {
  console.log(
    'LiveAct iris gaze solver (#446): head-local per-eye iris + A/B vs blendshape...',
  );
  execFileSync(process.execPath, ['scripts/liveact-iris-gaze-solver-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActHybridMouthFaceSolver() {
  console.log(
    'LiveAct hybrid mouth/face solver (#447): semantic+dense fusion + A/B vs V1...',
  );
  execFileSync(process.execPath, ['scripts/liveact-hybrid-mouth-face-solver-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActAdaptiveTemporalSolver() {
  console.log(
    'LiveAct adaptive temporal solver (#448): dt-based per-group policies + A/B vs V1 EMA...',
  );
  execFileSync(process.execPath, ['scripts/liveact-adaptive-temporal-solver-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log(
    'LiveAct personal calibration V2 (#449): 20–40s local profile + A/B vs V1 generic...',
  );
  execFileSync(process.execPath, ['scripts/liveact-personal-calibration-v2-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log(
    'SagaTree Performance Face V2 (#450): Premium contract + compose with Caps V1...',
  );
  execFileSync(process.execPath, ['scripts/sagatree-performance-face-v2-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log(
    'LiveAct Perfect Fidelity V2 E2E (#451): dual-avatar Premium gate + contour...',
  );
  execFileSync(process.execPath, ['scripts/liveact-perfect-fidelity-v2-e2e-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFacePipelineDocs() {
  console.log('LiveAct face pipeline docs (#386): AUTHORING v1.1 + FACE-AUTHORING...');
  execFileSync(process.execPath, ['scripts/liveact-face-pipeline-doc-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActFaceHumanRepro() {
  console.log('LiveAct face human repro (#387): m5+f5 core-v1 public assets...');
  execFileSync(process.execPath, ['scripts/liveact-face-human-repro-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActRigDebug() {
  console.log('LiveAct rig debug (#333): SkeletonHelper + capability inspector...');
  execFileSync(process.execPath, ['scripts/liveact-rig-debug-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActSurfaceMigration() {
  console.log('LiveAct surface migration (#334): editor/player/session shared engine...');
  execFileSync(process.execPath, ['scripts/liveact-surface-migration-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkLiveActHardening() {
  console.log('LiveAct hardening (#335): backpressure, privacy, races, E2E contract...');
  execFileSync(process.execPath, ['scripts/liveact-hardening-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2CompositionContract() {
  console.log('Avatar V2 composition contract (#249): orthogonal axes + legacy mapping...');
  execFileSync(process.execPath, ['scripts/avatar-v2-composition-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2ModularGlbContract() {
  console.log('Avatar V2 modular GLB contract (#250): extras.sagatree roles/slots...');
  execFileSync(process.execPath, ['scripts/avatar-v2-modular-glb-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2ArtifactPipeline() {
  console.log('Avatar V2 artifact pipeline (#251): source-neutral materialization...');
  execFileSync(process.execPath, ['scripts/avatar-v2-artifact-pipeline-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2StructureAnalyzer() {
  console.log('Avatar V2 structure analyzer (#252): anatomy/modularity evidence...');
  execFileSync(process.execPath, ['scripts/avatar-v2-structure-analyzer-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2BodyProfile() {
  console.log('Avatar V2 body profile (#253): standard/compact/heavy compatibility...');
  execFileSync(process.execPath, ['scripts/avatar-v2-body-profile-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2AssetAuthoring() {
  console.log('Avatar V2 asset authoring (#254): provider-neutral publish workflow...');
  execFileSync(process.execPath, ['scripts/avatar-v2-asset-authoring-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2CanonicalBodyFamilies() {
  console.log('Avatar V2 canonical body families (#255): standard/compact/heavy...');
  execFileSync(process.execPath, ['scripts/avatar-v2-canonical-body-families-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2SpeciesTemplatePack() {
  console.log('Avatar V2 species template pack (#256): seven species on families...');
  execFileSync(process.execPath, ['scripts/avatar-v2-species-template-pack-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2StarterWardrobe() {
  console.log('Avatar V2 starter wardrobe (#257): 6 wearables × 3 family fits...');
  execFileSync(process.execPath, ['scripts/avatar-v2-starter-wardrobe-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2SkinnedWearableRuntime() {
  console.log('Avatar V2 skinned wearable runtime (#258): family fit + rebind + masks...');
  execFileSync(process.execPath, ['scripts/avatar-v2-skinned-wearable-runtime-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2CapabilityEditor() {
  console.log('Avatar V2 capability editor (#259): surfaces from capabilities not source...');
  execFileSync(process.execPath, ['scripts/avatar-v2-capability-editor-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2TemplateCreatorFlow() {
  console.log('Avatar V2 template creator flow (#260): Vorlage anpassen vertical slice...');
  execFileSync(process.execPath, ['scripts/avatar-v2-template-creator-flow-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSpeciesTemplateGenderModelPreview() {
  console.log('Species template gender model preview: Mensch m/w GLB wiring...');
  execFileSync(process.execPath, ['scripts/species-template-gender-model-preview-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2ImportOriginalFlow() {
  console.log('Avatar V2 import original flow (#261): Analyse + Original behalten...');
  execFileSync(process.execPath, ['scripts/avatar-v2-import-original-flow-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarSpikePromote() {
  console.log('Avatar spike/benchmark promote (#323): production filenames...');
  execFileSync(process.execPath, ['scripts/avatar-spike-promote-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2IdentityTransfer() {
  console.log('Avatar V2 identity transfer (#262/#323): default + degraded conversion plan...');
  execFileSync(process.execPath, ['scripts/avatar-v2-identity-transfer-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2BodyConversionFlow() {
  console.log('Avatar V2 body conversion flow (#263): Standard/Compact/Heavy transfer...');
  execFileSync(process.execPath, ['scripts/avatar-v2-body-conversion-flow-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2CustomCreatureContract() {
  console.log('Avatar V2 custom creature rig/capability contract (#264)...');
  execFileSync(process.execPath, ['scripts/avatar-v2-custom-creature-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2CustomRigDecision() {
  console.log('Avatar V2 custom rig decision (#265/#323): Meshy/SkinTokens/Import defaults...');
  execFileSync(process.execPath, ['scripts/avatar-v2-custom-rig-decision-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2CustomCreatureFlow() {
  console.log('Avatar V2 custom creature original vertical slice (#266)...');
  execFileSync(process.execPath, ['scripts/avatar-v2-custom-creature-flow-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2GenerateUx() {
  console.log('Avatar V2 generate UX Editierbar vs Freie Form (#267)...');
  execFileSync(process.execPath, ['scripts/avatar-v2-generate-ux-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2GenerateDecomposition() {
  console.log('Avatar V2 modular generate decomposition (#268/#323)...');
  execFileSync(
    process.execPath,
    ['scripts/avatar-v2-generate-decomposition-check.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAvatarV2ModularGenerateFlow() {
  console.log('Avatar V2 modular generate Editierbar vertical slice (#269)...');
  execFileSync(process.execPath, ['scripts/avatar-v2-modular-generate-flow-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarV2FinalAcceptance() {
  console.log('Avatar V2 final acceptance golden matrix (#270)...');
  execFileSync(process.execPath, ['scripts/avatar-v2-final-acceptance-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarContentPack() {
  console.log('Avatar content pack (#217): Fantasy/Sci-Fi curated assets...');
  execFileSync(process.execPath, ['scripts/avatar-content-pack-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarMeshyGeneration() {
  console.log('Avatar Meshy generation (#10): prompt job + SSRF + pending #6...');
  execFileSync(process.execPath, ['scripts/avatar-meshy-generation-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Avatar 3D generation (provider-agnostic): presets + Meshy adapter...');
  execFileSync(process.execPath, ['scripts/avatar-3d-generation-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarSourceSelector() {
  console.log('Avatar source selector (#14): sagatree|import|meshy + legacy...');
  execFileSync(process.execPath, ['scripts/avatar-source-selector-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSharedAvatarSurfaces() {
  console.log('Shared avatar surfaces (#9): portrait/compact/full + bounds...');
  execFileSync(process.execPath, ['scripts/shared-avatar-surfaces-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarEquipmentVisualContract() {
  console.log('Avatar equipment visual contract (#158): binding + projection...');
  execFileSync(process.execPath, ['scripts/avatar-equipment-visual-contract-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarRigidEquipmentRuntime() {
  console.log('Avatar rigid equipment runtime (#159): attach plan + cache...');
  execFileSync(process.execPath, ['scripts/avatar-rigid-equipment-runtime-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemAvatarFitWorkbench() {
  console.log('Item avatar fit workbench (#160): defaults + Ausrichtung section...');
  execFileSync(process.execPath, ['scripts/item-avatar-fit-workbench-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarRiggingProviders() {
  console.log('Avatar rigging providers (#161): Meshy + SkinTokens mocks...');
  execFileSync(process.execPath, ['scripts/avatar-rigging-providers-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarSkinnedWearables() {
  console.log('Avatar skinned wearables (#162): plan + capability gate...');
  execFileSync(process.execPath, ['scripts/avatar-skinned-wearables-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarItemsFinalAcceptance() {
  console.log('Avatar items final acceptance (#163): equip/rig/wearable matrix...');
  execFileSync(process.execPath, ['scripts/avatar-items-final-acceptance-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarCreatorFinalAcceptance() {
  console.log('Avatar creator final visual/UX acceptance (#218): combo + golden matrix...');
  execFileSync(process.execPath, ['scripts/avatar-creator-final-acceptance-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAvatarAssetCatalogRegressions() {
  console.log('Avatar asset catalog regression contract: checking race mappings, provenance, licenses, and pinned fallbacks...');
  execFileSync(process.execPath, ['scripts/avatar-asset-catalog-regression-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkWorldProfilesValidation() {
  console.log('World profiles validation (#30): deterministic §4.7/§16 audit...');
  execFileSync(process.execPath, ['scripts/validate-world-profiles-modules.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAllCoreSkillsValidation() {
  console.log('All core skills validation (#28): deterministic §5 skill catalog & boundaries...');
  execFileSync(process.execPath, ['scripts/validate-all-core-skills.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNoncombatProjectsSocialValidation() {
  console.log('Noncombat/projects/social validation (#27): deterministic §2.8/§14 E1 scenarios...');
  execFileSync(process.execPath, ['scripts/validate-noncombat-projects-social.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkConditionsResistancesValidation() {
  console.log('Conditions/resistances validation (#33): deterministic §9/§6.5 C3 scenarios...');
  execFileSync(process.execPath, ['scripts/validate-conditions-resistances.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkTravelChaseVehiclesValidation() {
  console.log('Travel/chase/vehicles validation (#29): deterministic §10.4/§14.2/§14.10 E2 scenarios...');
  execFileSync(process.execPath, ['scripts/validate-travel-chase-vehicles.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCharacterEditorRulesUxValidation() {
  console.log('Character editor rules UX validation (#21): B1 structural + E2E contract...');
  execFileSync(process.execPath, ['scripts/validate-character-editor-rules-ux.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkGearResourcesLoadValidation() {
  console.log('Gear/resources/load validation (#32): tools, traits, Traglast, affordability...');
  execFileSync(process.execPath, ['scripts/validate-gear-resources-load.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkDriveMomentumValidation() {
  console.log('Drive/momentum validation (#26): deterministic §2.10–2.12/§16.3 audit...');
  execFileSync(process.execPath, ['scripts/validate-drive-momentum.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAnalogEndToEndPlaytestValidation() {
  console.log('Analog E2E playtest validation (#31): deterministic Phase G1 paper-play ledger...');
  execFileSync(process.execPath, ['scripts/validate-analog-end-to-end-playtest.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoAib01RulebookIndex() {
  // AIB-01/#1124 — keep far from Atlas world-atlas test-gate hunks (e.g. PR #1283).
  console.log('Aiberto AIB-01 rulebook index (#1124): deterministic index + search + EB pilot...');
  execFileSync(process.execPath, ['scripts/aiberto-aib-01-rulebook-index.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoAib02CompanionUi() {
  // AIB-02/#1125 — keep adjacent to AIB-01; avoid Atlas test-gate hunks (PR #1283).
  console.log('Aiberto AIB-02 companion UI (#1125): shell dock/sheet + rulebook browser...');
  execFileSync(process.execPath, ['scripts/aiberto-aib-02-companion-ui.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoAib03PhaseAQa() {
  // AIB-03/#1126 — Phase-A QA; keep with AIB-01/02; avoid Atlas #1283 hunks.
  console.log('Aiberto AIB-03 Phase-A QA (#1126): e2e journeys + NFR-001 search latency...');
  execFileSync(process.execPath, ['scripts/aiberto-aib-03-phase-a-qa.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoAib04AskHost() {
  // AIB-04/#1127 — host aiberto-ask; keep adjacent to AIB-01, away from Atlas #1283 / AIB-02 Layout.
  console.log('Aiberto AIB-04 ask host (#1127): text port + evidence/citations + quota...');
  execFileSync(process.execPath, ['scripts/aiberto-aib-04-ask-host.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoAib05ChatUi() {
  // AIB-05/#1128 — chat UI; keep adjacent to AIB-04. Avoid AIB-03 Phase-A e2e/playwright hunks (PR #1287).
  console.log('Aiberto AIB-05 chat UI (#1128): capability tab + safe markdown + stream client...');
  execFileSync(process.execPath, ['scripts/aiberto-aib-05-chat-ui.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoAib06ToolsRead() {
  // AIB-06/#1129 — Read/Nav tools; append after AIB-05 cluster (away from Atlas #1283 mid-file hunks).
  console.log('Aiberto AIB-06 tools read (#1129): registry + Owned ports + navigate allowlist...');
  execFileSync(process.execPath, ['scripts/aiberto-aib-06-tools-read.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoAib07WritePilot() {
  console.log('Aiberto AIB-07 write pilot (#1130): proposals + confirm + audit + SCN-014/015/016...');
  execFileSync(process.execPath, ['scripts/aiberto-aib-07-write-pilot.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoT2ScholarWebgpu() {
  console.log('Aiberto AIB-T2: hardware probe, lazy Scholar WebGPU worker & Hybrid-RAG...');
  execFileSync(process.execPath, ['scripts/aiberto-t2-scholar-webgpu.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoT3SageOrchestrator() {
  console.log('Aiberto AIB-T3: central orchestrator, dynamic ui.render_widget & Smart-Fallback...');
  execFileSync(process.execPath, ['scripts/aiberto-t3-sage-orchestrator.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoT1TiersNovice() {
  console.log('Aiberto AIB-T1: 3-tier contract, offline novice engine & Recharts widgets...');
  execFileSync(process.execPath, ['scripts/aiberto-t1-tiers-novice.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoNovice20() {
  console.log('Aiberto Novice 2.0 (#1566): 28 visual guides x 5 FAQs, 5-source hybrid search & live context...');
  execFileSync(process.execPath, ['scripts/aiberto-novice-2-0.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoUxColorpickerHatch() {
  console.log('Aiberto PR 1: compact tier header, In-DOM colorpicker & 3-step hatch wizard...');
  execFileSync(process.execPath, ['scripts/aiberto-ux-colorpicker-hatch.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoNovicePhrases() {
  console.log('Aiberto PR 2: bilingual offline Novice phrase bank (450 phrases, 12-turn anti-repeat)...');
  execFileSync(process.execPath, ['scripts/aiberto-novice-phrases.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkI18n01CoreFoundation() {
  console.log('I18N-01 core foundation: locale detection, interpolation, de/en key parity...');
  execFileSync(process.execPath, ['scripts/i18n-01-core-foundation.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkI18n02ParityDrift() {
  console.log('I18N-02 parity & drift check: 6 namespaces, 100% DE/EN key & placeholder parity...');
  execFileSync(process.execPath, ['scripts/i18n-02-parity-drift-check.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkI18nParityAndAudit() {
  console.log('I18N full-app parity & hardcoded German UI audit...');
  execFileSync(process.execPath, ['scripts/i18n-parity-and-audit-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoAib08McpFacade() {
  console.log('Aiberto AIB-08 MCP facade (#1131 / T-009): Bearer tokens + scope + revocation + proposal-only...');
  execFileSync(process.execPath, ['scripts/aiberto-aib-08-mcp-facade.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAibertoMcpAtlasTools() {
  console.log('Aiberto MCP Atlas Tool-Pack: 3 read + 4 proposal/confirm write + party redaction + CAS...');
  execFileSync(process.execPath, ['scripts/aiberto-mcp-atlas-tools.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkPowersEssencesValidation() {
  console.log('Powers/essences validation (#25): deterministic §12 power model audit...');
  execFileSync(process.execPath, ['scripts/validate-powers-essences-ranks.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCharacterCreationValidation() {
  console.log('Character creation validation (#20): deterministic §17/§13 build audit...');
  execFileSync(process.execPath, ['scripts/validate-character-creation-progression.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkEnemyEncounterBossValidation() {
  console.log('Enemy/encounter/boss validation (#24): seeded C4 encounter simulation...');
  execFileSync(process.execPath, ['scripts/validate-enemy-encounter-boss-balance.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkDamageHealingDyingValidation() {
  console.log('Damage/healing/dying validation (#23): exact damage & dying curves...');
  execFileSync(process.execPath, ['scripts/validate-damage-healing-dying.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCombatActionEconomyValidation() {
  console.log('Combat action economy validation (#22): deterministic C1 scenario play-through...');
  execFileSync(process.execPath, ['scripts/validate-combat-action-economy.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCoreProbabilityValidation() {
  console.log('Core probability validation (#19): exact A1 matrix over the core probe...');
  execFileSync(process.execPath, ['scripts/validate-core-probability.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function scanAddedLinesForSecrets() {
  const base = resolveDiffBase();
  if (!base) {
    console.log('Secrets diff scan skipped (no diff base available).');
    return;
  }

  const diff = git(['diff', '--unified=0', `${base}..HEAD`, '--', '.']);
  const addedLines = diff
    .split('\n')
    .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
    .map((line) => line.slice(1));

  const secretPatterns = [
    { label: 'private key', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { label: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
    { label: 'GitHub token', pattern: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/ },
    { label: 'OpenAI-style secret', pattern: /\bsk-[A-Za-z0-9_-]{24,}\b/ },
  ];

  const findings = [];
  for (const line of addedLines) {
    for (const rule of secretPatterns) {
      if (rule.pattern.test(line)) findings.push(rule.label);
    }
  }

  if (findings.length > 0) {
    console.error(`Secrets diff scan failed: ${[...new Set(findings)].join(', ')}`);
    process.exit(1);
  }

  console.log('Secrets diff scan passed.');
}

function reportDependencyAudit() {
  // #671 — blocking gate (same bar as verify.yml): fail on high/critical.
  const result = spawnSync('npm', ['audit', '--audit-level=high', '--json'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const raw = result.stdout || result.stderr;
  if (!raw) {
    console.error('Dependency audit unavailable — cannot verify supply-chain gate.');
    process.exit(1);
  }

  try {
    const report = JSON.parse(raw);
    const vulnerabilities = report?.metadata?.vulnerabilities;
    if (!vulnerabilities || typeof vulnerabilities !== 'object') {
      console.error('Dependency audit returned no vulnerability summary.');
      process.exit(1);
    }

    const critical = Number(vulnerabilities.critical ?? 0);
    const high = Number(vulnerabilities.high ?? 0);
    const summary = ['critical', 'high', 'moderate', 'low']
      .map((level) => `${level}=${Number(vulnerabilities[level] ?? 0)}`)
      .join(', ');

    if (critical > 0 || high > 0 || result.status !== 0) {
      console.error(`Dependency audit failed (high+ must be 0): ${summary}.`);
      process.exit(1);
    }

    console.log(`Dependency audit (blocking high+): ${summary}.`);
  } catch {
    console.error('Dependency audit output could not be parsed.');
    process.exit(1);
  }
}

function checkArchitectureBoundaries() {
  console.log('Architecture boundary check (#94): layer and slice import rules...');
  execFileSync(process.execPath, ['scripts/architecture-boundary-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  execFileSync(process.execPath, ['scripts/architecture-boundary-check.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  execFileSync(process.execPath, ['scripts/loc-ratchet.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('SagaTree name ban: legacy product name must not reappear...');
  execFileSync(process.execPath, ['scripts/sagatree-name-ban-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAssetLicenseInventory() {
  console.log('Asset license inventory: tracked media must be classified (no uncleared)...');
  execFileSync(process.execPath, ['scripts/asset-license-inventory-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSecClientTrustMarketplace() {
  console.log('Client-trust marketplace + Edge body whitelist (#675)...');
  execFileSync(process.execPath, ['scripts/sec-client-trust-marketplace-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemDomainTaxonomy() {
  console.log('Item domain taxonomy & provenance (#134): ItemDefinition owner, normalize/validate...');
  execFileSync(process.execPath, ['scripts/item-domain-taxonomy-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkSagaTreeItemRulesKernel() {
  console.log('SagaTree item rules kernel (#135): load/cost/protection/Traglast/tool contracts...');
  execFileSync(process.execPath, ['scripts/sagatree-item-rules-kernel-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkCombatCreateOpportunity() {
  console.log('Combat create opportunity (#194): Gelegenheit schaffen kernel + docs...');
  execFileSync(process.execPath, ['scripts/combat-create-opportunity-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNpcCreaturePowerFramework() {
  console.log('NPC/creature power framework (#195): benchmarks, profiles, roles...');
  execFileSync(process.execPath, ['scripts/npc-creature-power-framework-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNpcCreatureDomainPersistence() {
  console.log('NPC/creature domain persistence (#196): definitions CRUD contracts + RLS wiring...');
  execFileSync(process.execPath, ['scripts/npc-creature-domain-persistence-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNpcCreatureLibraryBrowser() {
  console.log('NPC/creature library browser (#197): tab, EntityBrowser, filters, statblock...');
  execFileSync(process.execPath, ['scripts/npc-creature-library-browser-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNpcCreatureCreatorEditor() {
  console.log('NPC/creature creator editor (#198): quick create, editor, live statblock...');
  execFileSync(process.execPath, ['scripts/npc-creature-creator-editor-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNpcCreatureWorldCatalog() {
  console.log('NPC/creature world catalog (#199): packs + pure resolver + world UI...');
  execFileSync(process.execPath, ['scripts/npc-creature-world-catalog-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNpcCreaturePromotion() {
  console.log('NPC/creature promotion + controller (#200): template/compact/assign wiring...');
  execFileSync(process.execPath, ['scripts/npc-creature-promotion-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNpcCreatureSessionInstances() {
  console.log('NPC/creature session instances (#201): spawn/runtime/snapshot isolation...');
  execFileSync(process.execPath, ['scripts/npc-creature-session-instances-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemDefinitionPersistence() {
  console.log('ItemDefinition persistence lifecycle & security (#136): CRUD/fork/taxonomy roundtrip...');
  execFileSync(process.execPath, ['scripts/item-definition-persistence-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemStandardPacks() {
  console.log('Builtin standard item packs (#137): Fantasy/Sci-Fi/Contemporary 40/40/40 + context packs...');
  execFileSync(process.execPath, ['scripts/item-standard-packs-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemLibraryBrowser() {
  console.log('Item Epic Library Items browser (#138): slice composition, filters, UI contract...');
  execFileSync(process.execPath, ['scripts/item-library-browser-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemWorkbench() {
  console.log('Item Epic Workbench (#139): create/edit/readonly/fork UI + catalog wiring...');
  execFileSync(process.execPath, ['scripts/item-workbench-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemThumbnailAssets() {
  console.log('Item Epic thumbnails + Meshy (#140): upload/generate contract, secrets fail-closed...');
  execFileSync(process.execPath, ['scripts/item-thumbnail-assets-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemIconAssets() {
  console.log('Item static SVG icons: Cursor→PNG→VTracer pipeline contract...');
  execFileSync(process.execPath, ['scripts/item-icon-assets-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkNpcCreatureIconAssets() {
  console.log('NPC/creature static SVG icons: catalog iconKey + public assets...');
  execFileSync(process.execPath, ['scripts/npc-creature-icon-assets-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkAiProviderCredentials() {
  console.log('AI provider credentials (BYOK): vault + Meshy validate + prod user-keys-only...');
  execFileSync(process.execPath, ['scripts/ai-provider-credentials-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemModel3dAssets() {
  console.log('Item Epic 3D + Meshy Image-to-3D (#141): GLB upload/generate contract, secrets fail-closed...');
  execFileSync(process.execPath, ['scripts/item-model3d-assets-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemWorldCatalogModule() {
  console.log('Item Epic world item-catalog module (#142): pack selection + pure resolver...');
  execFileSync(process.execPath, ['scripts/item-world-catalog-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemInventoryWorldCatalogWire() {
  console.log('Item Epic inventory ↔ world catalog wire (#143): add-catalog composition + labels...');
  execFileSync(process.execPath, ['scripts/item-inventory-world-catalog-wire-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkItemEpicAcceptance() {
  console.log('Item Epic final acceptance (#144): child gates, docs sync, no VITE Meshy, e2e...');
  execFileSync(process.execPath, ['scripts/item-epic-acceptance-check.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

console.log('Test Gate: running project checks...');
execFileSync('npm', ['run', 'checks'], {
  cwd: root,
  stdio: 'inherit',
});

checkChangedDenoFunctions();
checkArchitectureBoundaries();
checkSecClientTrustMarketplace();
checkItemDomainTaxonomy();
checkSagaTreeItemRulesKernel();
checkCombatCreateOpportunity();
checkItemDefinitionPersistence();
checkItemStandardPacks();
checkItemLibraryBrowser();
checkItemWorkbench();
checkItemThumbnailAssets();
checkItemIconAssets();
checkNpcCreatureIconAssets();
checkItemModel3dAssets();
checkAiProviderCredentials();
checkItemWorldCatalogModule();
checkItemInventoryWorldCatalogWire();
checkItemEpicAcceptance();
checkItemRoutingFoundation();
checkSagaRoutingPublicIdFoundation();
checkLookProfileDomain();
checkMediaOptimizerContracts();
checkMediaOptimizerFacadeStubs();
checkMediaOptimizerImageEngine();
checkMediaOptimizerLazyWorker();
checkMediaOptimizerPreviewIntake();
checkMediaOptimizerCharacterPortrait();
checkMediaOptimizerUserAvatar();
checkMediaOptimizerWorldPin();
checkMediaOptimizerLookReference();
checkMediaOptimizerItemWebpContract();
checkMediaOptimizerItemIntake();
checkMediaOptimizerServerProof();
checkMediaOptimizerProviderOutput();
checkMediaOptimizerGoldenQa();
checkLookProfilePersistence();
checkLookLibrary();
checkModsStmodContract();
checkLookWorldCapabilityStubs();
checkAdvancedLookContract();
checkAdvancedLookAdaptionUx();
checkLookRuntimeAdapter();
checkLookEditorWorkspace();
checkLookPreviewStage();
checkSagaDefaultLook();
checkCharacterLookPreview();
checkSessionLookOverride();
checkWorldLookPreview();
checkPlayerCharacterLookOverride();
checkBasicLookReferenceAnalysis();
checkBasicLookAdaptionUx();
checkCanonicalSagaWorkspace();
checkSessionInviteShareEntry();
checkSessionLobbyPreflight();
checkSessionLobbyMediaPreview();
checkSessionPrepareRecap();
checkProductionUxIntegrity();
checkCharacterStartingTemplatesDesignV1();
checkCharacterStartingTemplatesV1();
checkReleaseReadinessContract();
checkLiveSessionRoleCapabilityContract();
checkLiveSessionMediaPlane();
checkPlayerTestSessionSecurity();
checkPlayerTestRealtimeRuntime();
checkPlayerTestPlayerPanel();
checkPlayerTestSharedRolls();
checkPlayerTestSharedScenePresentation();
checkPlayerTestPreparedAdventureFixture();
checkPlayerTestCombatEncounter();
checkPlayerTestMultiuserE2eSecurity();
checkPlayerTestInstrumentationRunbook();
checkProjectMembershipSecurity();
checkLocalAuthEmailSagatree();
checkLocalAdminAuthPolicy();
checkDesktopReleaseAssets();
checkDonaluP0AuthGate();
checkDonaluWorldPlaces();
checkAtlasWorldbuilderEvidence();
checkAtlasWorldbuilderDomain();
checkAtlasWorldbuilderTransaction();
checkAtlasWorldbuilderMutations();
checkAtlasWorldbuilderPlayerProjection();
checkAtlasWorldbuilderStructureBind();
checkAtlasWorldbuilderCreateDialog();
checkAtlasWorldbuilderToolRegistry();
checkAtlasWorldbuilderSharedEditor();
checkAtlasWorldbuilderCanonical2d3d();
checkAtlasWorldbuilderGeometry();
checkAtlasWorldbuilderMigration();
checkAtlasWorldbuilderRealDonaluInventory();
checkAtlasWorldbuilderQa();
checkAtlasWorldbuilderWebglDbTree();
checkAtlasWorldbuilderWebglTreeActions();
checkAtlasWorldbuilderEditorDurability();
checkAtlasWorldbuilderDonaluBackfill();
checkAtlasWorldbuilderWebglToolRegistry();
checkAtlasWorldbuilderGroundedDrilldown();
checkAtlasFollowupRealProductE2e();
checkStackMigrationPrep();
checkMig602CiQualityGates();
checkMig010HostSkeleton();
checkMig011SqliteSchema();
checkMig013PolicyService();
checkMig012WorldReadPort();
checkGate01DrizzleHostPersistence();
checkMig014BetterAuthHost();
checkMig015SoloLocalIdentity();
checkEccMergeGateUnit();
checkMig020HttpTransport();
checkMig022SessionRuntime();
checkMig023SessionInvites();
checkMig024RoleProjections();
checkCompositionGateSelfTest();
checkMig500LocalAssets();
checkMig501ResumableUploads();
checkMig306MediaAdapter();
checkMig301AiAdapter();
checkMig302CharacterAdapter();
checkMig303InventoryAdapter();
checkMig304LookAdapter();
checkMig305MarketplaceAdapter();
checkMig307NpcAdapter();
checkMig308ProjectAdapter();
checkMig310SagaAdapter();
checkMig311SessionAdapter();
checkFeHost02SessionHttp();
checkFeHost03WorldHttp();
checkFeHost04ProjectHttp();
checkFeHost05InventoryNpcHttp();
checkFeHost06AssetsHttp();
checkFeHost07ProductAuth();
checkFeHost08CatalogHttp();
checkFeHost09HostFirst();
checkCut20LegacyClientBan();
checkFeHost12ProjectWrites();
checkFeHost13SagaDefinition();
checkFeHost14AiResiduals();
checkCutoverParityInventory();
checkCut02NpcController();
checkCut02bNpcDefinition();
checkCut03NpcInstance();
checkCut04SessionDelete();
checkCut04bSessionLobbyReady();
checkCut05OutcomePromotion();
checkCut06ItemDefinition();
checkCut06bItemCatalogReads();
checkCut07LookVersions();
checkCut08CharacterPresets();
checkCut09CharacterArcs();
checkCut10WorldPublicId();
checkCut10bWorldAtlasAssets();
checkCut11AvatarArtifacts();
checkCut12AvatarTransfer();
checkCut13CharacterLore();
checkCut14SessionRecapGenerate();
checkCut15LookReference();
checkCut16ItemThumbnail();
checkCut17ItemModel3d();
checkCut18MeshyAvatar();
checkCut19SessionMediaToken();
checkMig312UserProfileAdapter();
checkMig309Rulesets();
checkMig313WorldAdapter();
checkRpcSagaAuthoring();
checkRpcSagaVersionRead();
checkRpcSagaProvision();
checkAuenweltProvision();
checkTerraConaCanonicalWorld();
checkRpcSessionRuntime();
checkRpcWorldMap();
checkRpcAtlasMaps();
checkRpcWorldPlaces();
checkRpcWorldCreate();
checkRpcWorldRestructure();
checkRpcWorldDestructive();
checkRpcProjectMembership();
checkRpcSagaGovernance();
checkRpcSessionLifecycle();
checkRpcNpcInstances();
checkRpcMarketplaceCount();
checkRpcSessionAccess();
checkRpcSessionRecap();
checkRpcSagaProjections();
checkMig402AiProviderCredentials();
checkMig403BestiaryQuarantine();
checkMig406CharactersQuarantine();
checkMig407DmToolsQuarantine();
checkMig408ExportQuarantine();
checkMig411ItemsQuarantine();
checkMig412LookReferenceAnalysis();
checkMig413LorekeeperQuarantine();
checkMig415MarketplaceQuarantine();
checkMig416MediaQuarantine();
checkMig417NpcsQuarantine();
checkMig418QuestsQuarantine();
checkMig419RulesetsQuarantine();
checkMig420SessionMediaToken();
checkMig421SessionRecap();
checkMig422SessionsQuarantine();
checkMig423SpellbookQuarantine();
checkMig424WorldQuarantine();
checkMig401AiGmQuarantine();
checkMig404CharacterAvatarMeshy();
checkMig405CharacterLore();
checkMig409ItemModel3d();
checkMig410ItemThumbnail();
checkMig414EdgeMain();
checkMig502ExportImportBundles();
checkMig700DornhainCutoverDrill();
checkGate05TauriSidecarPoc();
checkMig701ParityWindow();
checkMig702ShutdownReadiness();
checkMig703TauriIntegration();
checkMig503PgSqliteDryRun();
checkSagaStateColumnPrivileges();
checkSagatreeCoreWorkflowsContract();
checkMig601HostCompose();
checkMig603HostBackup();
checkMig600HostAuthzParity();
checkNegativeAuthzSuite();
checkAiGmAuthRateLimit();
checkNoCommittedAnonJwt();
checkSagaOverviewRpc();
checkSagaOverviewHubUi();
checkSagaPermissionGrants();
checkDornhainFullCatalogSeed();
checkDornhainPregenFullSheets();
checkSessionRecapPersistHandover();
checkSessionRecapAiSummary();
checkSagaDefinitionsVersions();
checkSagaEditorV1();
checkSagaEditorV2();
checkWorldMapScriptonyPort();
checkWorldMapPartyPosition();
checkWorldAtlasEditor();
checkSagaPromoteToWorld();
checkSagaTreeBrandPhaseA();
checkSagaTreeBrandPhaseB();
checkSagaSimulationKernel();
checkSagaSimulationLiveOps();
checkSagaBetweenSessionsBote();
checkCharacterEditorRegressions();
checkCharacterPresetsRegressions();
checkInventoryV2Domain();
checkInventoryCatalog();
checkInventoryCoreCatalog();
checkInventoryLegacyMigration();
checkInventoryDesktopUi();
checkInventoryWorldCatalogUi();
checkInventoryEquipmentUi();
checkInventoryMobileUi();
checkAdaptiveSharedUiPrimitives();
checkMobileUiQualityGate();
checkGoldenMobileJourneys();
checkLiveSessionGoldenE2eGate();
checkInventoryE2eIntegration();
checkBackgroundFrameworkRegressions();
checkAvatarRuntimeRegressions();
checkSolavisEngineV1();
checkSolavisAudioV2();
checkSolavisStageDirector();
checkSolavisActorsLodVfx();
checkSolavisHairMsaaLod();
checkSolavisSoftToonOutline();
checkSolavisGraphicsBuildingBlocks();
checkSolavisClothPhysics();
checkStabilizationHighBlockers();
checkAvatarTraitLifecycle();
checkAvatarModularTraits();
checkAvatarCustomImport();
checkAvatarRigNormalization();
checkAvatarMorphContract();
checkAvatarBaseBodies();
checkAvatarMtoonProfile();
checkAvatarBodyFaceEditor();
checkAvatarFitRange();
checkAvatarSaveExport();
checkAvatarAnimationRetarget();
checkAvatarFacialExpressions();
checkAvatarFaceTracking();
checkLiveActCore();
checkLiveActViewportUi();
checkLiveActFaceDiagnostics();
checkLiveActDiagnosticsV2();
checkLiveActFaceAnchorsV1();
checkLiveActFaceMappingAuthoring();
checkFaceAnchorAgentReview();
checkLiveActFaceMappingManual();
checkLiveActFaceMappingAuto();
checkLiveActFaceMappingAutoCaptureVisibility();
checkLiveActFaceMappingGtMarkCopy();
checkLiveActFaceAnchorsCharacterPersist();
checkLiveActExpandDriveBind();
checkLiveActReferenceVrmGoldenAvatar();
checkSagaHumanCanonicalV1();
checkLiveActFidelity();
checkLiveActFaceMappingVisualGuides();
checkLiveActFaceAnchorAnatomy();
checkLiveActCameraOverlayMetrics();
checkLiveActCharacterFaceOverlay();
checkLiveActAvatarOutput();
checkLiveActCapabilityOwnership();
checkLiveActFaceAssetContract();
checkLiveActFaceAssetValidator();
checkLiveActFaceSemanticValidator();
checkLiveActFaceFunctionalValidator();
checkLiveActFaceFunctionalMorphAuthor();
checkLiveActFaceAuthoringQtmesh();
checkLiveActRetargetProfile();
checkLiveActFacialFidelityV2();
checkAvatarVrmPack();
checkLiveActFaceFidelityE2E();
checkLiveActFaceSetupE2E();
checkLiveActPerfectFidelityBenchmark();
checkLiveActDenseFaceFeatures();
checkLiveActIrisGazeSolver();
checkLiveActHybridMouthFaceSolver();
checkLiveActAdaptiveTemporalSolver();
checkLiveActFacePipelineDocs();
checkLiveActFaceHumanRepro();
checkLiveActRigDebug();
checkLiveActSurfaceMigration();
checkLiveActHardening();
checkAvatarV2CompositionContract();
checkAvatarV2ModularGlbContract();
checkAvatarV2ArtifactPipeline();
checkAvatarV2StructureAnalyzer();
checkAvatarV2BodyProfile();
checkAvatarV2AssetAuthoring();
checkAvatarV2CanonicalBodyFamilies();
checkAvatarV2SpeciesTemplatePack();
checkAvatarV2StarterWardrobe();
checkAvatarV2SkinnedWearableRuntime();
checkAvatarV2CapabilityEditor();
checkAvatarV2TemplateCreatorFlow();
checkSpeciesTemplateGenderModelPreview();
checkAvatarV2ImportOriginalFlow();
checkAvatarSpikePromote();
checkAvatarV2IdentityTransfer();
checkAvatarV2BodyConversionFlow();
checkAvatarV2CustomCreatureContract();
checkAvatarV2CustomRigDecision();
checkAvatarV2CustomCreatureFlow();
checkAvatarV2GenerateUx();
checkAvatarV2GenerateDecomposition();
checkAvatarV2ModularGenerateFlow();
checkAvatarV2FinalAcceptance();
checkAvatarContentPack();
checkAvatarMeshyGeneration();
checkAvatarSourceSelector();
checkSharedAvatarSurfaces();
checkAvatarEquipmentVisualContract();
checkAvatarRigidEquipmentRuntime();
checkItemAvatarFitWorkbench();
checkAvatarRiggingProviders();
checkAvatarSkinnedWearables();
checkAvatarItemsFinalAcceptance();
checkAvatarCreatorFinalAcceptance();
checkAvatarAssetCatalogRegressions();
checkCoreProbabilityValidation();
checkCombatActionEconomyValidation();
checkDamageHealingDyingValidation();
checkEnemyEncounterBossValidation();
checkNpcCreaturePowerFramework();
checkNpcCreatureDomainPersistence();
checkNpcCreatureLibraryBrowser();
checkNpcCreatureCreatorEditor();
checkNpcCreatureWorldCatalog();
checkNpcCreaturePromotion();
checkNpcCreatureSessionInstances();
checkCharacterCreationValidation();
checkPowersEssencesValidation();
checkDriveMomentumValidation();
checkWorldProfilesValidation();
checkAllCoreSkillsValidation();
checkNoncombatProjectsSocialValidation();
checkConditionsResistancesValidation();
checkTravelChaseVehiclesValidation();
checkCharacterEditorRulesUxValidation();
checkGearResourcesLoadValidation();
checkAnalogEndToEndPlaytestValidation();
checkAibertoAib01RulebookIndex();
checkAibertoAib02CompanionUi();
checkAibertoAib03PhaseAQa();
checkAibertoAib04AskHost();
checkAibertoAib05ChatUi();
checkAibertoAib06ToolsRead();
checkAibertoAib07WritePilot();
checkAibertoAib08McpFacade();
checkAibertoMcpAtlasTools();
checkI18n01CoreFoundation();
checkI18n02ParityDrift();
checkI18nParityAndAudit();
checkAibertoT1TiersNovice();
checkAibertoNovice20();
checkAibertoUxColorpickerHatch();
checkAibertoNovicePhrases();
checkAibertoT2ScholarWebgpu();
checkAibertoT3SageOrchestrator();
function checkSwsSharedWorldSpace() {
  console.log('SWS + SCM (Shared World Space & Spatial Containment Model): transforms, write guards, ownership, calibrated world, scene plan, multi-map/input/3D undo, SCM-01..08...');
  for (const script of [
    'scripts/atlas-world-space.self-test.mjs',
    'scripts/atlas-geometry-ownership.self-test.mjs',
    'scripts/sws-write-guards.self-test.mjs',
    'scripts/atlas-default-world.self-test.mjs',
    'scripts/atlas-world-scene-plan.self-test.mjs',
    'scripts/atlas-world-focus.self-test.mjs',
    'scripts/atlas-camera-anchor.self-test.mjs',
    'scripts/sws-renderer-input-history.self-test.mjs',
    'scripts/scm-invariants.self-test.mjs',
    'scripts/scm-propagation.self-test.mjs',
    'scripts/scm-cascade-prefs.self-test.mjs',
    'scripts/atlas-world-terrain-chunks.self-test.mjs',
    'scripts/atlas-tile-streaming.self-test.mjs',
    'scripts/atl4-q01-worldbuilding-gate.self-test.mjs',
    'scripts/atl3-q01-three-quality-gate.self-test.mjs',
  ]) {
    execFileSync(process.execPath, [script], { cwd: root, stdio: 'inherit' });
  }
  execFileSync(
    process.execPath,
    ['--test', 'scripts/atl4-l01-atmosphere.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['--test', 'scripts/atl4-c01-collab-worldbuilding.self-test.mjs'],
  );
  execFileSync(
    process.execPath,
    ['--test', 'scripts/atl2-p01-reference-map-layer.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(process.execPath, ['--test', 'scripts/atl2-h04-release-acceptance.self-test.mjs'], {
    cwd: root,
    stdio: 'inherit',
  });
}

function checkMpU01PlaytableShell() {
  console.log('MP-U01 (#1360): playtable shell role gating, stage slot, 2x2 OBS, GM desk, zero hex/atlas...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-u01-playtable-shell.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMpU02DiceUi() {
  console.log('MP-U02 (#1361): dice console, rollFeed, group check banner, zero client RNG/hex...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-u02-dice-ui.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMpU03CombatUi() {
  console.log('MP-U03 (#1362): initiative bar, combat action bar, GM start picker, zero client RNG/hex...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-u03-combat-ui.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMpU04CharacterSheet() {
  console.log('MP-U04 (#1363): full character sheet overlay, role projection, zero client RNG/hex...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-u04-character-sheet.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMpU05Board2d() {
  console.log('MP-U05 (#1364): simple 2D board, gmOnly projection, own-token move AuthZ...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mp-u05-board-2d.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMp1479TimerOptimisticBoard() {
  console.log('MP-1479 (#1479): synced turn timer, clock offset, optimistic board moves & glide...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', '--test', 'scripts/mp-1479-timer-optimistic-board.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkCc02CreatorStyle() {
  console.log('CC-02: creator style contract, barycentric math, shader hygiene...');
  execFileSync(
    process.execPath,
    ['scripts/cc-02-creator-style-check.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkLore01LorekeeperUpgrade() {
  console.log('LORE-01: world setting metadata, @-mentions, relations/factions & zero-spoilers...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/lore-01-lorekeeper-upgrade.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkLorekeeperUxOverhaul() {
  console.log('Lorekeeper UX Overhaul: PATCH/DELETE events & canvas, archived guard, zero native selects & LOC caps...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/lorekeeper-ux-overhaul.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkTool01LiveTools() {
  console.log('TOOL-01: world-agnostic zero-AI live-tools domain, host tools & MCP scopes...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/tool-01-live-tools.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkTool02LiveUi() {
  console.log('TOOL-02: PERFORMANCE playtable toolbox & Aiberto SETUP shortcuts...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/tool-02-live-ui-and-setup-shortcuts.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkCc03ModularAssets() {
  console.log('CC-03: 0-credit modular CC0-1.0 hair, beards, outfits, cyberware & hideRegions...');
  execFileSync(
    process.execPath,
    ['scripts/cc-03-modular-assets-check.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkCc04CharacterEffects() {
  console.log('CC-04 (#1429): PostFX bloom bypass, Look adapter postFx, SSS, secondary motion & HDR seams...');
  execFileSync(
    process.execPath,
    ['scripts/cc-04-character-effects-check.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-05a-sculptor-metrics.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-05b-skin-layers-horns.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-05c-3d-hair-eyebrows-outfits.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-06-hair-fix-ui-prototype.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-07-golden-ref-mira-oren.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/character-look-slider-icons.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-07b-anatomy-muscle-sculptor.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-08a-stylized-base-and-hair-cards.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-08b-muscle-visibility-bra-i18n.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-08c-ears-horns-piercings-fitrange.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/sagatree-abilities-v01.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/terra-cona-4-heroes.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-09a-terra-cona-4-hero-looks.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-09b-terra-cona-4-starter-outfits.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-10a-meshy75-mira-oren.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-11-s1-modular-mira-oren.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-11-s2-modular-brenna-selino.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-11-s3-13slot-equipment-posture-bridge.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-10b-meshy75-brenna-selino.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/solavis-character-showcase.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/cc-13-ultra-fit-and-cloth-slice2.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkHardeningS3WebglDispose() {
  console.log('Hardening S3 (#1411): WebGL/media disposal & lazy route split contracts...');
  execFileSync(
    process.execPath,
    ['scripts/hardening-s3-webgl-dispose.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkHardeningS4UxAnd404() {
  console.log('Hardening S4 (#1411): H2 Gilden-Portal icon & Spieleransicht 404-storm contracts...');
  execFileSync(
    process.execPath,
    ['scripts/hardening-s4-ux-and-404.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkCityBlueprintV1() {
  console.log('CityBlueprintV1: 207 compact presets (<8MB), lossless codec, gmOnly redaction, street-snap...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/city-blueprint-v1.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkCityBlueprintAtlas3d() {
  console.log('CityBlueprintV1 Atlas 3D: 207 dry-land places, lazy loader, picking, interiors & dispose...');
  execFileSync(
    process.execPath,
    ['scripts/city-blueprint-atlas-3d.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasBlueprint3dCityCompiler() {
  console.log('Atlas 3D City Compiler: 512x512 carving, islands, bridges, zero boxes, 23 capitals...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/atlas-blueprint-3d-city-compiler.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasSlice2ZeroBoxes() {
  console.log('Atlas Slice 2: zero-box Meshy cities, 54 physical metas & 0 cross-culture leaks...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-slice2-zero-boxes-meshy-cities.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkCityBlueprintUi() {
  console.log('CityBlueprintV1 UI: <500 LOC, SVG Zero-Spoiler, ODbL attribution & street-snap...');
  execFileSync(
    process.execPath,
    ['scripts/city-blueprint-ui.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasSlice3() {
  console.log('Atlas Slice 3: 14 typed multi-floor interiors, 3D terrain brush & drag-and-drop...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-slice3-drag-brush-interiors.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasSlice4() {
  console.log('Atlas Slice 4: modular Building Inspector, Phosphor icons, 207 Blueprint modals & DE/EN i18n...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-slice4-ui-icons-modal-i18n.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasSlice5() {
  console.log('Atlas Slice 5: #1429 High-tier GTAO, storm clouds, local particles, wind flags, HDR seams & 9-sampler PBR...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-slice5-1429-high-realism.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasSlice7() {
  console.log('Atlas Slice 7: Hash-based blueprint variety, organic spline rivers, 3D Fusai volcano & anti-banding...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-slice7-variety-rivers-volcano.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['scripts/terra-cona-map-calibration.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasCityGroundStreetsBlockfront() {
  console.log('Atlas City-Ground S1: Unified city ground, connected streets, plazas & blockfronts...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-city-ground-streets-blockfront.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasRegionalArchitectureKit() {
  console.log('Atlas Meshy-only guard: 0 rk-* Python boxes, AGENTS.md ban, 54 Meshy GLBs, uniform scaling & 23/23 full-lot check...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-regional-architecture-kit.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkHb01To03HomebrewEditor() {
  console.log('HB-01..HB-03: homebrew domain, Core catalog v0.1 (150/450/75), Geisterjäger & host security...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/import-core-ability-catalog.mjs', '--check'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/hb-01-03-homebrew-editor.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/ability-icons-b2-opt.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/species-trait-icons-b2-opt.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasCityPlacementAndVolcano() {
  console.log('Atlas Slice 2 placement & volcano: 0 wet/slope lots, 0 street overlaps, 0 dry bridges, noise-modulated Fusai (-v26)...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-city-placement-and-volcano.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  console.log('Atlas unified world cities, carving, OBB layout, Moraport, touchpad & Third-Person...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-unified-world-cities-ux-thirdperson.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasSplineRoadsSnapPreview() {
  console.log('Atlas spline roads (#1500/#1485 Slice 1): presets, curves/bevel, 90°+T-junction snap, #1516 bridges, demolish restore, Zero-Spoiler, Solavis dispose...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-spline-roads-snap-preview.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasZonePlannerStylesStretchProps() {
  console.log('Atlas zone planner (#1500/#1485 Slice 2): road/polygon zones, GM-edit protection, 12 Meshy style packs, X/Z stretch + clip guard, 6 street props, Zero-Spoiler, Solavis dispose...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-zone-planner-styles-stretch-props.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkAtlasP0TerrainPersistence() {
  console.log('Atlas P0 terrain persistence: setSource/setCatalog non-destructive release, auth-scope override reapply & standalone Terra Cona terrain...');
  execFileSync(
    process.execPath,
    ['scripts/atlas-p0-terrain-persistence.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkSecurityGuardrailsSuite() {
  console.log('Security Guardrails (#1494): static checks, route policy, IDOR/role ignore, persistent auth lockout & validatedUpload...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', '--test', 'server/src/__tests__/security-guardrails.test.ts'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkCommentHygieneDiff() {
  console.log('Comment hygiene diff check (#1547): self-test + advisory warning on newly added lines...');
  execFileSync(
    process.execPath,
    ['--test', 'scripts/comment-hygiene-diff-check.self-test.mjs'],
    { cwd: root, stdio: 'inherit' },
  );
  execFileSync(
    process.execPath,
    ['scripts/comment-hygiene-diff-check.mjs'],
    { cwd: root, stdio: 'inherit' },
  );
}

function checkLanQrJoinAndMobileLite() {
  console.log('LAN QR join & mobile lite (#1552): RFC-1918 filter, GM routes, QR encoder & lite quality profile...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/lan-qr-join-and-mobile-lite.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkMobilePerformanceBudget() {
  console.log('Mobile performance budget (#1552): building current production bundle...');
  execFileSync('npm', ['run', 'build'], {
    cwd: root,
    stdio: 'inherit',
  });
  console.log('Mobile performance budget (#1552): checking preload purity, chunk ceilings & lite defaults...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/mobile-performance-budget-check.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkHostErrorLogsSuite() {
  console.log('Host Error Logs (#1558): request-id, secret redaction, JSONL rotation & read-only CLI...');
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', '--test', 'server/src/__tests__/host-error-logs.test.ts'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkBbbEngineContract() {
  console.log('BBB-Engine Wave 1 (#1569): schemas, validators, 28-piece Euro BOM, 17-building catalog, credits & Blender smoke...');
  execFileSync(
    process.execPath,
    ['scripts/bbb-engine-contract.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

function checkBbbSolavisCompiler() {
  console.log('BBB-Engine Wave 1 (#1569): 8 Euro-pilot GLBs, Dornell pilot buildings & Solavis InstancedMesh compiler...');
  execFileSync(
    process.execPath,
    ['scripts/bbb-solavis-compiler.self-test.mjs'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}

checkMpU01PlaytableShell();
checkMpU02DiceUi();
checkMpU03CombatUi();
checkMpU04CharacterSheet();
checkMpU05Board2d();
checkMp1479TimerOptimisticBoard();
checkCc02CreatorStyle();
checkCc03ModularAssets();
checkHb01To03HomebrewEditor();
checkCc04CharacterEffects();
checkHardeningS3WebglDispose();
checkHardeningS4UxAnd404();
checkSecurityGuardrailsSuite();
checkCommentHygieneDiff();
checkLanQrJoinAndMobileLite();
checkMobilePerformanceBudget();
checkHostErrorLogsSuite();
checkBbbEngineContract();
checkBbbSolavisCompiler();
checkCityBlueprintV1();
checkCityBlueprintAtlas3d();
checkAtlasBlueprint3dCityCompiler();
checkAtlasSlice2ZeroBoxes();
checkAtlasSlice3();
checkAtlasSlice4();
checkAtlasSlice5();
checkAtlasSlice7();
checkAtlasCityGroundStreetsBlockfront();
checkAtlasRegionalArchitectureKit();
checkAtlasCityPlacementAndVolcano();
checkAtlasSplineRoadsSnapPreview();
checkAtlasZonePlannerStylesStretchProps();
checkAtlasP0TerrainPersistence();
checkCityBlueprintUi();
checkLore01LorekeeperUpgrade();
checkLorekeeperUxOverhaul();
checkTool01LiveTools();
checkTool02LiveUi();
checkSwsSharedWorldSpace();
checkAssetLicenseInventory();
scanAddedLinesForSecrets();
reportDependencyAudit();

console.log('Test Gate passed.');
