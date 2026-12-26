/**
 * hardening-s4-ux-and-404.self-test.mjs
 *
 * Regression contract test for Slice 4 (#1411):
 * - SagaMarketplaceIcon uses the approved H2 · Gilden-Portal Style-C glyph
 *   (keystone + arch + columns + 4-point nexus star) and THEME_GUIDE.md agrees.
 * - host-world-http attaches HTTP response status via httpStatusError helper.
 * - useWorldAtlasEditor exports isListScopeSynced and guards prefetchChildMap
 *   (closed-over scope key + list sync + summary membership) and reloadActiveMap.
 * - useWorldAtlasChildSceneMaps gates child map fetches on isListScopeSynced,
 *   clears stale child VMs when unsynced, drops revoked IDs on 401/403/404, and
 *   never retries terminal HTTP 401/403/404 or canonical AuthZ/not-found errors.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(cond, msg) {
  assert.ok(cond, msg);
  passed += 1;
}

// 1. H2 · Gilden-Portal icon & THEME_GUIDE parity
const icons = read('src/shared/ui/icons/SagaTreeIcons.tsx');
check(icons.includes('H2 · Gilden-Portal'), 'SagaTreeIcons documents H2 · Gilden-Portal');
check(icons.includes("createSagaIcon(\n  'SagaMarketplaceIcon'"), 'SagaMarketplaceIcon keeps createSagaIcon wrapper');
check(icons.includes('fillRule="evenodd"'), 'createSagaIcon uses evenodd negative-space rule');
check(icons.includes('viewBox="0 0 24 24"'), 'createSagaIcon keeps 24x24 viewBox');
check(icons.includes('fill="currentColor"'), 'createSagaIcon uses currentColor');
check(icons.includes('M12 12.1Q12.7 14.5 14.6 15.2'), 'SagaMarketplaceIcon includes central 4-point nexus star');
check(!icons.includes('Basar-/Marktzelt'), 'Old Basar-/Marktzelt comment removed');

const themeGuide = read('src/THEME_GUIDE.md');
check(themeGuide.includes('H2 · Gilden-Portal'), 'THEME_GUIDE.md synced to H2 · Gilden-Portal');
check(!themeGuide.includes('Skulpturales Basar-/Marktzelt'), 'THEME_GUIDE.md drops old Basar-/Marktzelt entry');

// 2. host-world-http HTTP status attachment
const hostWorldHttp = read('src/infrastructure/host/host-world-http.ts');
check(hostWorldHttp.includes('function httpStatusError('), 'host-world-http defines httpStatusError helper');
check((hostWorldHttp.match(/httpStatusError\(/g) ?? []).length >= 2, 'hostGetJson and hostMutateJson attach response.status');

// 3. useWorldAtlasEditor isListScopeSynced + prefetchChildMap + reloadActiveMap guards
const editor = (read('src/app/world/atlas/useWorldAtlasEditor.ts') + '\n' + read('src/app/world/atlas/worldAtlasLoadHelpers.ts') + '\n' + read('src/app/world/atlas/worldAtlasPersistHelpers.ts') + '\n' + read('src/app/world/atlas/worldAtlasResetAndLocate.ts') + '\n' + read('src/app/world/atlas/useWorldAtlasSpatialContainment.ts') + '\n' + read('src/app/world/atlas/useWorldAtlasHierarchyNav.ts'));
check(editor.includes('isListScopeSynced: listScopeKey === cacheScopeKey'), 'useWorldAtlasEditor exports isListScopeSynced');
check(editor.includes('reqScopeKey !== cacheScopeKeyRef.current ||'), 'prefetchChildMap/reloadActiveMap guard closed-over scope key');
check(/!(?:deps\.)?summariesRef\.current\.some\(\(s\) => s\.id === id\)/.test(editor), 'prefetchChildMap verifies summary membership');
check(editor.includes('listScopeKeyRef.current !== reqScopeKey'), 'Guards stale list scope');

// 4. WorldAtlasWorkbench passes isListScopeSynced
const workbench = (read('src/app/world/atlas/WorldAtlasWorkbench.tsx') + '\n' + read('src/app/world/atlas/WorldAtlasMapsRail.tsx') + '\n' + read('src/app/world/atlas/WorldAtlasWorkbenchSidebars.tsx') + '\n' + read('src/app/world/atlas/useWorldAtlasWorkbenchWebglNav.ts') + '\n' + read('src/app/world/atlas/useWorldAtlasWorkbenchScene.ts'));
check(workbench.includes('isListScopeSynced: editor.isListScopeSynced'), 'WorldAtlasWorkbench passes isListScopeSynced');

// 5. useWorldAtlasChildSceneMaps gating, revoked VM eviction & non-retryable 401/403/404
const childMaps = read('src/app/world/atlas/useWorldAtlasChildSceneMaps.ts');
check(childMaps.includes('if (!isListScopeSynced || !childSummaryKey || !worldRootSummaryId || !isHostLibraryEnabled())'), 'useWorldAtlasChildSceneMaps gates on isListScopeSynced');
check(childMaps.includes('summariesRef.current.filter'), 'useWorldAtlasChildSceneMaps reads summariesRef.current');
check(childMaps.includes('function isNonRetryableAtlasError(reason: unknown): boolean'), 'Defines isNonRetryableAtlasError helper');
check(childMaps.includes('status === 401 || status === 403 || status === 404'), 'Treats numeric HTTP 401/403/404 directly as non-retryable');
check(childMaps.includes('!revokedIds.has(vm.id)'), 'Evicts revoked child VMs on non-retryable rejection');
check(childMaps.includes('hadRetryableRejection && childLoadRetryCountRef.current < 3'), 'Only retries transient rejections');

console.log(`PASS: hardening-s4-ux-and-404.self-test (${passed}/${passed} checks)`);
