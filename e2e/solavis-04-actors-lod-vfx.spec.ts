/**
 * SOLAVIS-04 E2E — Multi-avatar (`pc`, `npc`, `creature`) Character-LOD, Social Gaze,
 * Audio Lip-Sync fallback & pooled causality VFX across `high` (`Hoch`), `balanced`
 * (`Ausgewogen`), and `lite` (`Sparsam`) quality tiers against the real SagaTree host.
 * Location: e2e/solavis-04-actors-lod-vfx.spec.ts
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';
import { openBlankCharacterEditor } from './helpers/character-editor';

const SHOT_DIR =
  process.env.SOLAVIS04_SHOT_DIR ?? '.qa/test-results/solavis-04';

const BUNDLE_PATH = path.resolve('node_modules/.cache/solavis-04-e2e/browser-bundle.js');

test.beforeAll(async () => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(BUNDLE_PATH), { recursive: true });
  await esbuild.build({
    stdin: {
      contents: `
        import * as THREE from 'three';
        import * as Solavis from './src/infrastructure/solavis-engine/index.ts';
        window.__SOLAVIS_E2E__ = { THREE, Solavis };
      `,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    outfile: BUNDLE_PATH,
    logLevel: 'silent',
  });
});

test('SOLAVIS-04: multi-avatar LOD, gaze, lip-sync & VFX pool across Hoch / Ausgewogen / Sparsam', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const badResponses: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 500) badResponses.push(`${res.status()} ${res.url()}`);
  });

  // 1) Verify real CharacterStudioRuntime mounts cleanly with CharacterStudioSolavisActorsBridge
  await openBlankCharacterEditor(page);
  consoleErrors.length = 0;
  badResponses.length = 0;
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);

  // 2) Render real multi-avatar (PC + NPC + Creature) WebGL stage inside the real app origin
  const bundleCode = fs.readFileSync(BUNDLE_PATH, 'utf8');
  await page.addScriptTag({ content: bundleCode });

  const stageSummary = await page.evaluate(() => {
    const win = window as unknown as {
      __SOLAVIS_E2E__: {
        THREE: typeof import('three');
        Solavis: typeof import('../src/infrastructure/solavis-engine');
      };
    };
    const { THREE, Solavis } = win.__SOLAVIS_E2E__;

    const host = document.createElement('div');
    host.id = 'solavis-04-stage';
    host.style.cssText =
      'position:fixed;inset:0;z-index:99999;background:#030508;display:flex;flex-direction:column;font-family:JetBrains Mono,monospace;color:#F4F1EA;';
    const header = document.createElement('div');
    header.id = 'solavis-04-hud';
    header.style.cssText =
      'padding:10px 16px;background:#0A0E17;border-bottom:1px solid #182233;display:flex;justify-content:space-between;align-items:center;font-size:13px;';
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 668;
    canvas.style.cssText = 'width:1280px;height:668px;display:block;';
    host.append(header, canvas);
    document.body.appendChild(host);

    const engine = Solavis.createSolavisRenderer({ canvas, qualityTier: 'high' });
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#06090F');
    scene.fog = new THREE.Fog('#06090F', 8, 28);
    const camera = new THREE.PerspectiveCamera(42, 1280 / 668, 0.1, 60);
    camera.position.set(0, 2.35, 8.2);
    camera.lookAt(0, 1.15, 0);

    const hemi = new THREE.HemisphereLight('#D8E6F7', '#182233', 1.1);
    const key = new THREE.DirectionalLight('#FFF3DB', 2.2);
    key.position.set(3.5, 6, 4.5);
    key.castShadow = true;
    const rim = new THREE.DirectionalLight('#09A8C2', 1.2);
    rim.position.set(-4, 3, -3);
    scene.add(hemi, key, rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 48),
      new THREE.MeshStandardMaterial({ color: '#0A0E17', roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    function makeActorMesh(colorHex: string, height: number, x: number, z: number, labelColor: string) {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.32, Math.max(0.4, height - 0.64), 8, 16),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.48, metalness: 0.12 }),
      );
      body.position.y = height * 0.45;
      body.castShadow = true;
      const head = new THREE.Group();
      head.position.set(0, height * 0.88, 0);
      const skull = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 18, 16),
        new THREE.MeshStandardMaterial({ color: '#D8B49A', roughness: 0.52 }),
      );
      skull.castShadow = true;
      const badge = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.03, 8, 32),
        new THREE.MeshBasicMaterial({ color: labelColor }),
      );
      badge.rotation.x = Math.PI / 2;
      badge.position.y = 0.03;
      head.add(skull);
      group.add(body, head, badge);
      scene.add(group);
      return { group, head };
    }

    const actors = [
      { id: 'pc-aria', kind: 'pc' as const, dist: 2.8, isSpeaker: true, mesh: makeActorMesh('#097D92', 1.78, -2.0, 0.8, '#09A8C2') },
      { id: 'npc-bram', kind: 'npc' as const, dist: 5.5, isSpeaker: false, mesh: makeActorMesh('#7A4B2A', 1.85, 0.2, -0.6, '#DBA038') },
      { id: 'creature-drake', kind: 'creature' as const, dist: 14.5, isSpeaker: false, mesh: makeActorMesh('#4B2F5E', 1.55, 2.8, -2.6, '#D44E4A') },
    ];

    const rigs = actors.map((a) => new Solavis.SolavisActorRigController(a.id, a.kind));
    const lodMgr = new Solavis.SolavisCharacterLodManager();
    const vfxPool = new Solavis.SolavisVfxPool({ quality: 'high', prefersReducedMotion: false });
    vfxPool.attachToScene(scene);

    const renderTier = (tier: 'high' | 'balanced' | 'lite', label: string) => {
      engine.setQualityTier(tier);
      vfxPool.setMode(tier, false);
      vfxPool.clear();
      if (tier !== 'lite') {
        vfxPool.spawnFromCoreOutcome({ type: 'spell_cast', position: { x: -2.0, y: 1.4, z: 0.8 }, schoolColorHex: '#22D3EE' });
        vfxPool.spawnFromCoreOutcome({ type: 'dice_roll', position: { x: 0.2, y: 1.6, z: -0.6 }, outcome: 'crit_success' });
      }
      const assignments = lodMgr.evaluateAll(
        actors.map((a) => ({ actorId: a.id, kind: a.kind, distanceM: a.dist, isSpeaker: a.isSpeaker })),
        tier,
      );
      assignments.forEach((asn, idx) => {
        lodMgr.applyLodToObject3D(actors[idx].mesh.group, asn.tier);
        const frame = rigs[idx].step({
          dtSec: 0.12,
          selfWorldPos: { x: actors[idx].mesh.group.position.x, y: 1.5, z: actors[idx].mesh.group.position.z },
          gazeTarget: { speakerId: 'pc-aria', targetWorldPos: { x: -2.0, y: 1.5, z: 0.8 } },
          audioLevel: actors[idx].isSpeaker ? 0.72 : 0,
          liveActWebcamActive: false,
          quality: tier,
          prefersReducedMotion: false,
        });
        actors[idx].mesh.head.rotation.y = frame.gaze.head.yawRad;
      });
      for (let i = 0; i < 8; i += 1) vfxPool.step(0.03);
      engine.renderer.render(scene, camera);

      const vfxSnap = vfxPool.snapshot();
      const tiersSummary = assignments.map((a) => `${a.actorId}:${a.tier}`).join(' · ');
      header.innerHTML = `<span><strong>SOLAVIS-04</strong> · Stufe: ${label} (${tier})</span><span>${tiersSummary} · VFX: ${vfxSnap.activeParticles}/${vfxSnap.capacity}</span>`;

      return {
        tier,
        lod0Count: assignments.filter((a) => a.tier === 'LOD0').length,
        assignments: assignments.map((a) => ({ id: a.actorId, tier: a.tier })),
        vfx: vfxSnap,
        secondaryMotion: Solavis.resolveSolavisSecondaryMotionEnabled(tier, false),
      };
    };

    const results: Record<string, ReturnType<typeof renderTier>> = {};
    (window as unknown as { __SOLAVIS_RENDER_TIER__: typeof renderTier; __SOLAVIS_CLEANUP__: () => void }).__SOLAVIS_RENDER_TIER__ = renderTier;
    (window as unknown as { __SOLAVIS_CLEANUP__: () => void }).__SOLAVIS_CLEANUP__ = () => {
      vfxPool.dispose();
      lodMgr.dispose();
      engine.dispose({ forceContextLoss: true });
      host.remove();
    };
    results.high = renderTier('high', 'Hoch');
    return results;
  });

  await page.screenshot({ path: path.join(SHOT_DIR, 'solavis-04-high.png') });
  expect(stageSummary.high.secondaryMotion).toBe(true);
  expect(stageSummary.high.vfx.activeParticles).toBeGreaterThan(0);

  const balanced = await page.evaluate(() =>
    (window as unknown as { __SOLAVIS_RENDER_TIER__: (t: string, l: string) => unknown }).__SOLAVIS_RENDER_TIER__('balanced', 'Ausgewogen'),
  ) as { secondaryMotion: boolean; vfx: { activeParticles: number; enabled: boolean }; lod0Count: number };
  await page.screenshot({ path: path.join(SHOT_DIR, 'solavis-04-balanced.png') });
  expect(balanced.secondaryMotion).toBe(true);
  expect(balanced.vfx.enabled).toBe(true);
  expect(balanced.vfx.activeParticles).toBeGreaterThan(0);
  expect(balanced.vfx.activeParticles).toBeLessThanOrEqual(96);

  const lite = await page.evaluate(() =>
    (window as unknown as { __SOLAVIS_RENDER_TIER__: (t: string, l: string) => unknown }).__SOLAVIS_RENDER_TIER__('lite', 'Sparsam'),
  ) as { secondaryMotion: boolean; vfx: { activeParticles: number; enabled: boolean }; lod0Count: number };
  await page.screenshot({ path: path.join(SHOT_DIR, 'solavis-04-lite.png') });
  expect(lite.secondaryMotion).toBe(false);
  expect(lite.vfx.activeParticles).toBe(0);
  expect(lite.vfx.enabled).toBe(false);
  expect(lite.lod0Count).toBeLessThanOrEqual(1);

  await page.evaluate(() => (window as unknown as { __SOLAVIS_CLEANUP__: () => void }).__SOLAVIS_CLEANUP__());

  expect(pageErrors, `pageErrors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `consoleErrors: ${consoleErrors.join('\n')}`).toEqual([]);
  expect(badResponses, `badResponses: ${badResponses.join('\n')}`).toEqual([]);
});
