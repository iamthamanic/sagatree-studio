/**
 * atlas-three-scene-scatter — Multi-tier procedural scatter geometry builder (trees, rocks, flora).
 * Location: src/infrastructure/world/atlas-three/atlas-three-scene-scatter.ts
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtlasThreeSurfaceKey } from './atlas-three-scene-surfaces';
import type { AtlasGeometryLodTier, AtlasScatterKind } from '../../../domains/world/atlas';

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

/** Build shared multi-cluster geometry for instanced suggestive scatter kinds across far/mid/near LOD tiers. */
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

