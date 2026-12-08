/**
 * aiberto-mascot-engine — SVG build + singleton rAF loop (ported from aiberto-animated.html).
 * Location: src/app/ai-assistant/mascot/aiberto-mascot-engine.ts
 *
 * Mutates SVG attributes in the paint loop — no React re-renders at 60fps.
 * All mounted figures share one scheduler and the same functional mode.
 */
import {
  applyPaletteToSvg,
  resolveAibertoPalette,
  type AibertoPalette,
} from './aiberto-palette';
import {
  consumeAibertoInteractionPending,
  getAibertoLastInteractionAt,
  getAibertoMotionMode,
  markAibertoUserInteraction,
  subscribeAibertoRuntime,
  type AibertoGestureId,
  type AibertoMotionMode,
} from './aiberto-runtime';
import { readAibertoPrefs, subscribeAibertoPrefs } from '../aiberto-prefs';

const NS = 'http://www.w3.org/2000/svg';

type GestureDef = readonly [AibertoGestureId, string, string, number, 'micro' | 'play' | 'rare'];

export const AIBERTO_GESTURES: readonly GestureDef[] = [
  ['doubleblink', 'Doppelblinzeln', 'Zwei kurze Lidschläge', 0.85, 'micro'],
  ['glance', 'Umsehen', 'Links, rechts, zurück', 1.65, 'micro'],
  ['peek', 'Spähen', 'Seitlicher neugieriger Blick', 1.45, 'micro'],
  ['nod', 'Nicken', 'Eine kleine bestätigende Geste', 0.95, 'micro'],
  ['wink', 'Zwinkern', 'Ein Auge kurz schließen', 0.9, 'micro'],
  ['doze', 'Schläfrig', 'Kurzes Wegdösen und Aufwachen', 2.45, 'micro'],
  ['stretch', 'Strecken', 'Sanft dehnen und entspannen', 1.8, 'play'],
  ['hatplay', 'Hutspiel', 'Krempe wippen lassen', 1.9, 'play'],
  ['stargaze', 'Sternenzauber', 'Sterne leuchten nacheinander', 2.3, 'play'],
  ['reading', 'Lesepause', 'Buch aufschlagen und blättern', 3.3, 'play'],
  ['magic', 'Stern fangen', 'Ein kleiner fliegender Stern', 2.6, 'play'],
  ['startled', 'Überraschung', 'Große Augen und Ausrufezeichen', 1.45, 'play'],
  ['bow', 'Verbeugen', 'Kleiner höflicher Gruß', 1.65, 'play'],
  ['hop', 'Freudensprung', 'Ein kleiner federnder Hüpfer', 1.3, 'play'],
  ['flip', 'Salto', 'Ein seltener Überschlag', 1.15, 'rare'],
] as const;

export const AIBERTO_FUNCTIONAL_STATES: readonly AibertoMotionMode[] = [
  'idle',
  'curious',
  'thinking',
  'working',
  'speaking',
  'success',
  'error',
  'waiting',
  'blocked',
  'sleep',
];

type Pose = {
  rx: number;
  ry: number;
  p: number;
  w: number;
  sk: number;
  rot: number;
  lift: number;
  ex: number;
  ey: number;
  eyeH: number;
  eyeW: number;
  hatAngle: number;
  sceneScale: number;
  sceneX: number;
};

type GesturePose = {
  spin: number;
  scale: number;
  dy: number;
  rot: number;
  hatAngle: number;
  rx: number;
  ry: number;
  ex: number;
  ey: number;
  eyeH: number;
  eyeL: number;
  eyeR: number;
  star: number;
  starPhase: number;
  dx?: number;
};

type PathSeg = [[number, number], [number, number], [number, number], [number, number]];

type OutlineResult = {
  d: string;
  segments: PathSeg[];
  grip: [number, number];
};

type Figure = {
  id: string;
  svg: SVGSVGElement;
  g: SVGGElement;
  body: SVGPathElement;
  bodyLight: SVGPathElement;
  bodyClipShape: SVGPathElement;
  hat: SVGGElement;
  clipRect: SVGRectElement;
  eyes: SVGGElement;
  eye1: SVGRectElement;
  eye2: SVGRectElement;
  stars: SVGPathElement[];
  starEyes: SVGGElement;
  starLeft: SVGPathElement;
  starRight: SVGPathElement;
  brows: SVGGElement;
  glasses: SVGGElement;
  question: SVGGElement;
  surprise: SVGGElement;
  thought: SVGGElement;
  thoughtDots: SVGCircleElement[];
  book: SVGGElement;
  page: SVGPathElement;
  work: SVGGElement;
  hammer: SVGGElement;
  strike: SVGGElement;
  speech: SVGGElement;
  speechBars: SVGRectElement[];
  success: SVGGElement;
  cheers: SVGPathElement[];
  sad: SVGGElement;
  sleep: SVGGElement;
  magic: SVGGElement;
  magicStar: SVGPathElement;
  grip: [number, number] | null;
  lookX: number;
  lookY: number;
};

const base: Pose = {
  rx: 36,
  ry: 32,
  p: 2.4,
  w: 0.008,
  sk: 0,
  rot: 0,
  lift: 0,
  ex: 0,
  ey: 0,
  eyeH: 1,
  eyeW: 1,
  hatAngle: 0,
  sceneScale: 1,
  sceneX: 0,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const rand = (a: number, b: number) => a + (b - a) * Math.random();

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  parent?: SVGElement,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (parent) parent.append(node);
  return node;
}

function starPath(x: number, y: number, r: number, inner = 0.42, points = 5): string {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const rr = i % 2 ? r * inner : r;
    d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * rr).toFixed(2)} ${(y + Math.sin(a) * rr).toFixed(2)} `;
  }
  return `${d}Z`;
}

function outline(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  _power: number,
  _wave: number,
  skew: number,
  _phase: number,
  armL = 0,
  armR = 0,
  compact = 0,
  reach = 0,
): OutlineResult {
  const sx = rx / 36;
  const sy = ry / 34;
  const map = ([x, y]: [number, number]): [number, number] => [
    +(cx + x * sx + (skew * y) / 34).toFixed(2),
    +(cy + y * sy).toFixed(2),
  ];
  let p: [number, number] = [0, -34];
  const segments: PathSeg[] = [];
  let d = `M${map(p).join(' ')}`;
  function C(a: [number, number], b: [number, number], c: [number, number]) {
    const seg = [p, a, b, c].map(map) as PathSeg;
    segments.push(seg);
    d += ` C${seg.slice(1).map((q) => q.join(' ')).join(' ')}`;
    p = c;
  }
  const hem = 43 - 4 * compact;
  const tip = 42 - 10 * reach;
  const outer = 47 - 12 * reach;
  const bend = 40 - 8 * reach;
  C([15, -34], [25, -28], [27, -16]);
  C([29, -7], [27, 0], [29, 5]);
  C([32, 10 - armR * 0.55], [bend, 9 - armR], [tip, 15 - armR]);
  C([outer, 24 - armR], [34, 26 - armR * 0.45], [29, 21]);
  C([30, 31], [33, hem - 5], [25, hem - 3]);
  C([19, hem + 1], [14, hem - 2], [12, hem - 5]);
  C([8, hem + 2], [-1, hem + 5], [-8, hem]);
  C([-10, hem - 2], [-12, hem - 4], [-14, hem - 5]);
  C([-22, hem + 1], [-32, hem - 3], [-30, hem - 13]);
  C([-29, 32], [-30, 25], [-29, 21]);
  C([-34, 26 - armL * 0.45], [-outer, 24 - armL], [-tip, 15 - armL]);
  C([-bend, 9 - armL], [-32, 10 - armL * 0.55], [-29, 5]);
  C([-27, 0], [-29, -7], [-27, -16]);
  C([-25, -28], [-15, -34], [0, -34]);
  return { d: `${d} Z`, segments, grip: map([tip - 2, 18 - armR]) };
}

function fitHat(path: OutlineResult, angle: number, rx: number) {
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sy = 0.94;
  const local = path.segments.map((seg) =>
    seg.map(([x, y]) => [cos * x + sin * y, -sin * x + cos * y] as [number, number]),
  );
  const upper = Math.min(...local.flat().map((p) => p[1]));
  const cut = upper + 10;
  let left = Infinity;
  let right = -Infinity;
  for (const seg of local) {
    const ys = seg.map((p) => p[1]);
    if (cut < Math.min(...ys) || cut > Math.max(...ys)) continue;
    for (let i = 0; i < seg.length; i++) {
      for (let j = i + 1; j < seg.length; j++) {
        const a = seg[i]!;
        const b = seg[j]!;
        if (Math.abs(a[1] - cut) < 1e-8) {
          left = Math.min(left, a[0]);
          right = Math.max(right, a[0]);
        }
        if (Math.abs(b[1] - cut) < 1e-8) {
          left = Math.min(left, b[0]);
          right = Math.max(right, b[0]);
        }
        if ((a[1] < cut && b[1] > cut) || (a[1] > cut && b[1] < cut)) {
          const x = a[0] + ((b[0] - a[0]) * (cut - a[1])) / (b[1] - a[1]);
          left = Math.min(left, x);
          right = Math.max(right, x);
        }
      }
    }
  }
  if (!Number.isFinite(left) || !Number.isFinite(right)) {
    left = cos * 64 + sin * 75 - rx;
    right = left + 2 * rx;
  }
  const x = (left + right) / 2;
  const y = cut - 3 * sy;
  const sx = Math.max((rx / 36) * 0.92, (right - left + 6) / 62);
  return {
    transform: `translate(${cos * x - sin * y} ${sin * x + cos * y}) rotate(${angle}) scale(${sx} ${sy})`,
  };
}

function gestureInfo(id: string | null): GestureDef | undefined {
  return AIBERTO_GESTURES.find((x) => x[0] === id);
}

function emptyGesturePose(): GesturePose {
  return {
    spin: 0,
    scale: 1,
    dy: 0,
    rot: 0,
    hatAngle: 0,
    rx: 0,
    ry: 0,
    ex: 0,
    ey: 0,
    eyeH: 1,
    eyeL: 1,
    eyeR: 1,
    star: 0,
    starPhase: 0,
  };
}

function gesturePose(id: string, progress: number): GesturePose {
  const p = clamp(progress, 0, 1);
  const b = Math.sin(Math.PI * p);
  const v = emptyGesturePose();
  const pulse = (center: number, width: number) => {
    const a = clamp(1 - Math.abs(p - center) / width, 0, 1);
    return smooth(a);
  };
  if (id === 'flip') {
    const spin = smooth(clamp((p - 0.14) / 0.72, 0, 1));
    v.spin = 360 * spin;
    v.scale = 1 - 0.28 * b * b;
    v.dy = -4 * b * b;
    v.rx = 1.2 * Math.sin(2 * Math.PI * p) * b;
    v.ry = -v.rx;
    v.eyeH = 1 - 0.72 * Math.sin(Math.PI * spin) ** 2;
  }
  if (id === 'hatplay') {
    const wave = Math.sin(2 * Math.PI * p) * b;
    v.hatAngle = 9 * wave;
    v.rot = -2.3 * wave;
    v.ey = -3.2 * b;
    v.rx = 0.9 * b;
    v.ry = -0.5 * b;
    v.eyeH = 1 - 0.38 * Math.sin(2 * Math.PI * p) ** 4;
  }
  if (id === 'glance') {
    v.ex = 5.1 * Math.sin(2 * Math.PI * p) * b;
    v.ey = -1.4 * b;
    v.rot = 1.7 * Math.sin(2 * Math.PI * p) * b;
  }
  if (id === 'bow') {
    v.rot = 8 * b * b;
    v.hatAngle = -2.5 * b * b;
    v.rx = 1.8 * b * b;
    v.ry = -1.6 * b * b;
    v.dy = 1.8 * b * b;
    v.eyeH = 1 - 0.85 * b * b;
  }
  if (id === 'doubleblink') {
    v.eyeH = 1 - 0.94 * Math.max(pulse(0.28, 0.15), pulse(0.68, 0.15));
  }
  if (id === 'peek') {
    v.ex = 5.4 * b * b;
    v.ey = -1.7 * b;
    v.rot = 4.2 * b * b;
    v.eyeL = 1 + 0.09 * b;
    v.eyeR = 1 - 0.19 * b;
  }
  if (id === 'nod') {
    const n = pulse(0.52, 0.39);
    v.dy = 2.2 * n;
    v.ry = -1.5 * n;
    v.rx = 0.9 * n;
    v.eyeH = 1 - 0.45 * n;
    v.hatAngle = 2 * n;
  }
  if (id === 'wink') {
    v.eyeL = 1 - 0.95 * pulse(0.5, 0.32);
    v.eyeR = 1 + 0.07 * b;
    v.rot = -1.4 * b;
  }
  if (id === 'doze') {
    const d = pulse(0.43, 0.45);
    v.eyeH = 1 - 0.94 * d;
    v.rot = 2.8 * d;
    v.dy = 1.2 * d;
    v.rx = 0.7 * d;
    v.ry = -1.3 * d;
  }
  if (id === 'stretch') {
    const a = pulse(0.38, 0.36);
    const z = pulse(0.76, 0.22);
    v.rx = -2.8 * a + 1.6 * z;
    v.ry = 3.1 * a - 1.7 * z;
    v.dy = -1.8 * a + 0.7 * z;
    v.eyeH = 1 - 0.48 * a;
  }
  if (id === 'stargaze') {
    v.star = b * b;
    v.starPhase = p;
    v.ey = -3 * b;
    v.rot = -1.2 * b;
    v.eyeH = 1 - 0.13 * b;
  }
  if (id === 'reading') {
    v.ey = 3 * b;
    v.eyeH = 1 - 0.3 * b;
    v.rot = -1.5 * b;
  }
  if (id === 'magic') {
    v.ex = 5 * Math.sin(Math.PI * p) * b;
    v.ey = -4 * b;
    v.rot = 4 * b;
    v.eyeH = 1 + 0.15 * b;
    v.star = b;
    v.starPhase = p;
  }
  if (id === 'startled') {
    v.ry = 3.6 * pulse(0.22, 0.28);
    v.rx = -2.1 * pulse(0.22, 0.28);
    v.dy = -2.3 * b;
    v.eyeH = 1 + 0.26 * b;
    v.rot = -2 * b;
  }
  if (id === 'hop') {
    const prep = pulse(0.14, 0.14);
    const up = pulse(0.48, 0.32);
    const land = pulse(0.82, 0.16);
    v.dy = -6.1 * up + 1.5 * prep + 1.1 * land;
    v.rx = 2.2 * (prep + land) - 1.4 * up;
    v.ry = -2.4 * (prep + land) + 1.2 * up;
    v.eyeH = 1 - 0.56 * (prep + land);
    v.scale = 1 - 0.035 * up;
  }
  return v;
}

function buildFigure(svg: SVGSVGElement, id: string): Figure {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const defs = el('defs', {}, svg);
  const clipId = `aiberto-brim-clip-${id}`;
  const clip = el('clipPath', { id: clipId, clipPathUnits: 'userSpaceOnUse' }, defs);
  const clipRect = el('rect', { x: -512, y: 3, width: 1024, height: 1024 }, clip);
  const g = el('g', {}, svg);
  const head = el('g', { 'clip-path': `url(#${clipId})` }, g);
  const body = el(
    'path',
    {
      fill: 'var(--ghost-shadow)',
      stroke: '#071633',
      'stroke-width': 1.4,
      'stroke-linejoin': 'round',
      'data-ghost-body': '',
    },
    head,
  );
  const bodyClipId = `aiberto-body-clip-${id}`;
  const bodyClip = el('clipPath', { id: bodyClipId, clipPathUnits: 'userSpaceOnUse' }, defs);
  const bodyClipShape = el('path', {}, bodyClip);
  const shade = el('g', { 'clip-path': `url(#${bodyClipId})` }, head);
  const bodyLight = el('path', { fill: 'var(--ghost)', transform: 'translate(-1.6 -3.2)' }, shade);
  const eyes = el('g', {}, head);
  const eye1 = el('rect', { x: -18, y: -8, width: 10, height: 16, rx: 5, fill: 'var(--face)' }, eyes);
  const eye2 = el('rect', { x: 8, y: -8, width: 10, height: 16, rx: 5, fill: 'var(--face)' }, eyes);
  const starEyes = el('g', { display: 'none' }, eyes);
  const starLeft = el('path', { d: starPath(0, 0, 11, 0.48), fill: 'var(--face)' }, starEyes);
  const starRight = el('path', { d: starPath(0, 0, 11, 0.48), fill: 'var(--face)' }, starEyes);
  const brows = el(
    'g',
    {
      display: 'none',
      fill: 'none',
      stroke: '#0f172a',
      'stroke-width': 2.8,
      'stroke-linecap': 'round',
    },
    eyes,
  );
  el('path', { d: 'M -17 -11 Q -11 -12 -5 -16 M 5 -16 Q 11 -12 17 -11' }, brows);
  const glasses = el(
    'g',
    {
      display: 'none',
      fill: 'none',
      stroke: '#071633',
      'stroke-width': 3.3,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    eyes,
  );
  el('rect', { x: -21, y: -17, width: 20, height: 34, rx: 8 }, glasses);
  el('rect', { x: 1, y: -17, width: 20, height: 34, rx: 8 }, glasses);
  el('path', { d: 'M -1 -4 Q 0 -7 1 -4 M -25 -6 L -21 -6 M 21 -6 L 25 -6' }, glasses);

  const hat = el('g', { 'data-hat': '' }, g);
  const crown =
    'M -29 1 C -26 -8 -20 -20 -9 -32 C 0 -43 13 -46 23 -43 C 31 -41 37 -34 37 -29 Q 37 -23 32 -27 Q 27 -32 23 -31 C 21 -23 24 -8 29 1 Z';
  el(
    'path',
    {
      d: crown,
      fill: 'var(--hat, #082f82)',
      stroke: '#061a47',
      'stroke-width': 1.4,
      'stroke-linejoin': 'round',
    },
    hat,
  );
  const starClipId = `aiberto-star-clip-${id}`;
  const starClip = el('clipPath', { id: starClipId, clipPathUnits: 'userSpaceOnUse' }, defs);
  el('path', { d: crown }, starClip);
  const starGroup = el('g', { 'clip-path': `url(#${starClipId})` }, hat);
  const stars = (
    [
      [12, -31, 7.2, 'var(--magic)'],
      [23, -37, 2.7, 'var(--magic)'],
      [-13, -19, 3.8, 'var(--magic-light)'],
      [1, -34, 1.8, 'var(--magic)'],
      [18, -19, 2.3, 'var(--magic)'],
    ] as const
  ).map(([x, y, r, fill]) =>
    el(
      'path',
      {
        d: starPath(x, y, r, 0.48, 5),
        fill,
        'stroke-linejoin': 'round',
        stroke: fill,
        'stroke-width': 0.55,
      },
      starGroup,
    ),
  );
  el(
    'path',
    {
      d: 'M -25 -13 Q 0 -17 25 -13 L 29 0 Q 0 -4 -29 0 Z',
      fill: 'var(--band)',
      stroke: '#061a47',
      'stroke-width': 1.1,
      'stroke-linejoin': 'round',
    },
    hat,
  );
  el(
    'path',
    {
      d: 'M -32 -3 Q 0 -8 32 -3 Q 42 -1 42 3 Q 42 8 32 8 Q 0 4 -32 8 Q -42 8 -42 3 Q -42 -1 -32 -3 Z',
      fill: '#073487',
      stroke: '#061a47',
      'stroke-width': 1.1,
    },
    hat,
  );
  el('path', { d: 'M -35 5 Q 0 -.5 35 5 Q 0 3 -35 5 Z', fill: '#061a47' }, hat);
  const buckle = el('g', { transform: 'rotate(-3 0 -11)' }, hat);
  el(
    'rect',
    {
      x: -8,
      y: -18,
      width: 16,
      height: 15,
      rx: 4,
      fill: 'var(--buckle)',
      stroke: '#061a47',
      'stroke-width': 1.5,
    },
    buckle,
  );
  el('rect', { x: -4.6, y: -14.5, width: 9.2, height: 8, rx: 2, fill: '#082f82' }, buckle);
  el(
    'path',
    { d: 'M -3 -10.5 H 1', stroke: 'var(--buckle)', 'stroke-width': 1.7, 'stroke-linecap': 'round' },
    buckle,
  );

  const props = el('g', { 'pointer-events': 'none' }, g);
  const prop = (name: string) => el('g', { display: 'none', 'data-prop': name }, props);
  const question = prop('question');
  el(
    'path',
    {
      d: 'M 98 18 C 98 10 112 8 116 15 C 120 22 107 25 107 31',
      fill: 'none',
      stroke: 'var(--magic)',
      'stroke-width': 5.4,
      'stroke-linecap': 'round',
    },
    question,
  );
  el('circle', { cx: 107, cy: 38, r: 3.1, fill: 'var(--magic)' }, question);
  const surprise = prop('surprise');
  el(
    'path',
    {
      d: 'M 108 12 L 108 26 M 98 15 L 95 11 M 118 16 L 121 12',
      fill: 'none',
      stroke: 'var(--magic-light)',
      'stroke-width': 3.3,
      'stroke-linecap': 'round',
    },
    surprise,
  );
  el('circle', { cx: 108, cy: 32, r: 2.4, fill: 'var(--magic-light)' }, surprise);
  const thought = prop('thought');
  el(
    'path',
    {
      d: 'M 91 23 C 86 20 88 12 95 11 C 96 3 107 2 111 8 C 120 4 127 12 123 18 C 130 25 122 32 114 30 C 106 36 96 32 91 23 Z',
      fill: 'var(--magic-light)',
      stroke: '#071633',
      'stroke-width': 2.8,
    },
    thought,
  );
  el('circle', { cx: 92, cy: 33, r: 3.1, fill: 'var(--magic)' }, thought);
  el('circle', { cx: 86, cy: 39, r: 1.75, fill: 'var(--magic)' }, thought);
  const thoughtDots = [98, 107, 116].map((x) =>
    el('circle', { cx: x, cy: 20, r: 2.5, fill: '#071633' }, thought),
  );
  const book = prop('book');
  el(
    'path',
    {
      d: 'M 40 90 Q 52 87 64 95 Q 76 87 88 90 L 88 111 Q 76 108 64 116 Q 52 108 40 111 Z',
      fill: '#06476b',
    },
    book,
  );
  el(
    'path',
    {
      d: 'M 42 88 Q 53 86 64 94 Q 75 86 86 88 L 86 107 Q 76 105 64 112 Q 52 105 42 107 Z',
      fill: 'var(--magic-light)',
      stroke: 'var(--magic-dark)',
      'stroke-width': 1.5,
      'stroke-linejoin': 'round',
    },
    book,
  );
  el(
    'path',
    {
      d: 'M 64 94 L 64 112 M 47 94 Q 54 94 59 98 M 47 99 Q 54 99 59 103 M 69 98 Q 74 94 81 94 M 69 103 Q 74 99 81 99',
      fill: 'none',
      stroke: '#0e7490',
      'stroke-width': 1.4,
      'stroke-linecap': 'round',
    },
    book,
  );
  const page = el(
    'path',
    {
      d: 'M 64 94 Q 75 83 85 87 L 85 107 Q 74 103 64 112 Z',
      fill: 'var(--magic-light)',
      stroke: '#0e7490',
      'stroke-width': 1,
      opacity: 0,
    },
    book,
  );
  el(
    'rect',
    {
      x: 36,
      y: 96,
      width: 9,
      height: 12,
      rx: 4.5,
      fill: 'var(--ghost)',
      stroke: 'var(--magic-dark)',
      'stroke-width': 1.5,
    },
    book,
  );
  el(
    'rect',
    {
      x: 83,
      y: 96,
      width: 9,
      height: 12,
      rx: 4.5,
      fill: 'var(--ghost)',
      stroke: 'var(--magic-dark)',
      'stroke-width': 1.5,
    },
    book,
  );
  const work = prop('hammer');
  el(
    'path',
    {
      d: 'M 90 103 H 123 L 117 109 H 111 V 115 H 118 V 119 H 95 V 115 H 101 V 109 H 95 Z',
      fill: 'var(--magic-dark)',
      stroke: 'var(--magic)',
      'stroke-width': 1.5,
      'stroke-linejoin': 'round',
    },
    work,
  );
  const hammer = el('g', {}, work);
  el(
    'rect',
    {
      x: 101,
      y: 77,
      width: 5,
      height: 26,
      rx: 2,
      fill: 'var(--magic-light)',
      stroke: 'var(--magic-dark)',
      'stroke-width': 1,
    },
    hammer,
  );
  el(
    'rect',
    {
      x: 91,
      y: 70,
      width: 25,
      height: 12,
      rx: 3,
      fill: 'var(--magic-dark)',
      stroke: 'var(--magic)',
      'stroke-width': 1.7,
    },
    hammer,
  );
  el(
    'ellipse',
    {
      cx: 103,
      cy: 96,
      rx: 3.8,
      ry: 4.1,
      fill: 'var(--ghost)',
      stroke: '#071633',
      'stroke-width': 0.7,
    },
    hammer,
  );
  const strike = el(
    'g',
    { opacity: 0, stroke: 'var(--magic-light)', 'stroke-width': 2.2, 'stroke-linecap': 'round' },
    work,
  );
  el('path', { d: 'M 115 97 L 119 90 M 119 100 L 125 97 M 110 96 L 109 90', fill: 'none' }, strike);
  const speech = prop('speech');
  el(
    'path',
    {
      d: 'M 99 46 H 117 Q 124 46 124 53 V 65 Q 124 71 117 71 H 108 L 99 77 L 101 70 Q 94 68 94 61 V 53 Q 94 46 99 46 Z',
      fill: 'var(--magic-dark)',
      stroke: 'var(--magic)',
      'stroke-width': 1.6,
      'stroke-linejoin': 'round',
    },
    speech,
  );
  const speechBars = [102, 109, 116].map((x) =>
    el('rect', { x: x - 2.2, y: 55, width: 4.4, height: 8, rx: 2.2, fill: 'var(--magic-light)' }, speech),
  );
  const success = prop('success');
  const cheers = (
    [
      [-17, 0],
      [0, -13],
      [17, 0],
    ] as const
  ).map((_, i) =>
    el(
      'path',
      {
        d: starPath(i === 0 ? 18 : i === 1 ? 101 : 114, i === 0 ? 63 : i === 1 ? 9 : 88, i === 1 ? 5 : 6, 0.32, 4),
        fill: i === 1 ? 'var(--magic-light)' : 'var(--magic)',
      },
      success,
    ),
  );
  const sad = prop('sad');
  el(
    'path',
    {
      d: 'M 110 40 C 109 47 103 50 103 55 C 103 60 113 61 114 55 C 115 50 111 46 110 40 Z',
      fill: 'var(--magic)',
    },
    sad,
  );
  el(
    'path',
    {
      d: 'M 15 42 V 57 M 21 45 V 61',
      stroke: 'var(--magic)',
      'stroke-width': 3.4,
      'stroke-linecap': 'round',
    },
    sad,
  );
  const sleep = prop('sleep');
  el(
    'path',
    {
      d: 'M 103 20 H 113 L 103 31 H 113 M 116 8 H 123 L 116 16 H 123',
      fill: 'none',
      stroke: 'var(--magic)',
      'stroke-width': 2.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    sleep,
  );
  const magic = prop('magic');
  const magicStar = el('path', { d: starPath(0, 0, 7, 0.28, 4), fill: 'var(--magic-light)' }, magic);

  return {
    id,
    svg,
    g,
    body,
    bodyLight,
    bodyClipShape,
    hat,
    clipRect,
    eyes,
    eye1,
    eye2,
    stars,
    starEyes,
    starLeft,
    starRight,
    brows,
    glasses,
    question,
    surprise,
    thought,
    thoughtDots,
    book,
    page,
    work,
    hammer,
    strike,
    speech,
    speechBars,
    success,
    cheers,
    sad,
    sleep,
    magic,
    magicStar,
    grip: null,
    lookX: 0,
    lookY: 0,
  };
}

const show = (n: SVGElement, visible: boolean, opacity = 1) => {
  n.setAttribute('display', visible ? 'inline' : 'none');
  n.setAttribute('opacity', String(clamp(opacity, 0, 1)));
};

// Engine singleton state
const figures = new Map<string, Figure>();
let current: Pose = { ...base };
let mode: AibertoMotionMode = 'idle';
let modeStart = 0;
let elapsed = 0;
let last = 0;
let lastDraw = 0;
let activeGesture: AibertoGestureId | null = null;
let gestureStart = 0;
let nextIdleAt = 10;
let nextPlayAt = 36;
let lastBigAt = -140;
let recentGestures: string[] = [];
let nextBlink = 4.2;
let blinkStart = -10;
let mouse: { x: number; y: number } | null = null;
let rafId = 0;
let started = false;
let reducedMedia: MediaQueryList | null = null;
let unsubPrefs: (() => void) | null = null;
let unsubRuntime: (() => void) | null = null;
let palette: AibertoPalette = resolveAibertoPalette('cyan', '#06B6D4');
let playful = true;
let follow = true;
let forceReduce = false;

function scheduleIdle() {
  nextIdleAt = elapsed + rand(8, 15);
}
function schedulePlay() {
  nextPlayAt = elapsed + rand(34, 58);
}
function resetIdleSchedule() {
  scheduleIdle();
  nextPlayAt = elapsed + rand(28, 48);
}

function prefersReduced(): boolean {
  return forceReduce || Boolean(reducedMedia?.matches);
}

function syncPrefs() {
  const prefs = readAibertoPrefs();
  playful = prefs.playfulGestures;
  follow = prefs.mouseFollow;
  forceReduce = prefs.reduceMotion;
  palette = resolveAibertoPalette(prefs.colorVariant, prefs.customHex, {
    bandHex: prefs.bandHex,
    starHex: prefs.starHex,
    eyeHex: prefs.eyeHex,
  });
  for (const figure of figures.values()) applyPaletteToSvg(figure.svg, palette);
  if (!playful) activeGesture = null;
  if (prefersReduced()) activeGesture = null;
}

function syncModeFromRuntime() {
  const next = getAibertoMotionMode();
  if (next === mode) return;
  activeGesture = null;
  mode = next;
  modeStart = elapsed;
  if (mode === 'idle') resetIdleSchedule();
}

function finishGesture() {
  const group = gestureInfo(activeGesture)?.[4];
  activeGesture = null;
  scheduleIdle();
  if (group === 'play' || group === 'rare') schedulePlay();
}

function startGesture(id: AibertoGestureId) {
  if (prefersReduced() || !gestureInfo(id)) return;
  activeGesture = id;
  gestureStart = elapsed;
  recentGestures = [...recentGestures, id].slice(-2);
  if (id === 'flip') lastBigAt = elapsed;
}

/** Dev / settings preview of a one-shot gesture while idle. */
export function previewAibertoGesture(id: AibertoGestureId): void {
  if (mode !== 'idle' && mode !== 'curious') return;
  startGesture(id);
}

function maybeIdleGesture() {
  if (!playful || mode !== 'idle' || activeGesture || document.hidden || prefersReduced()) return;
  const quietFor = elapsed - getAibertoLastInteractionAt();
  const active = document.activeElement as HTMLElement | null;
  const editing =
    active != null &&
    (['INPUT', 'TEXTAREA'].includes(active.tagName) || Boolean(active.isContentEditable));
  if (editing || quietFor < 3) return;
  let choices: AibertoGestureId[] = [];
  if (elapsed >= nextPlayAt && quietFor >= 10) {
    choices = ['stretch', 'hatplay', 'stargaze', 'reading', 'magic', 'bow', 'hop', 'startled'];
    if (elapsed - lastBigAt >= 140 && elapsed >= 120) choices.push('flip');
  } else if (elapsed >= nextIdleAt) {
    choices = ['doubleblink', 'glance', 'peek', 'nod', 'wink'];
    if (quietFor >= 60) choices.push('doze');
  } else return;
  const fresh = choices.filter((x) => !recentGestures.includes(x));
  if (fresh.length) choices = fresh;
  startGesture(choices[Math.floor(Math.random() * choices.length)]!);
}

function target(t: number, u: number): Pose {
  const v: Pose = { ...base };
  v.lift = 0.18 * Math.sin(t * 0.65);
  if (t >= nextBlink) {
    blinkStart = t;
    nextBlink = t + rand(4.5, 9.5);
  }
  const blink = t - blinkStart;
  v.eyeH = blink >= 0 && blink < 0.22 ? 1 - 0.91 * Math.sin((Math.PI * blink) / 0.22) ** 2 : 1;
  const onset = smooth(u / 0.32);
  const settle = 1 - smooth((u - 0.35) / 0.8);
  if (mode === 'working') {
    v.sceneScale = 0.88;
    v.sceneX = -3;
  } else if (['thinking', 'curious', 'speaking', 'blocked'].includes(mode)) {
    v.sceneScale = 0.92;
    v.sceneX = -2;
  }
  if (mode === 'curious') {
    v.rot = (8 * settle + 3) * onset;
    v.sk = 2.2 * settle;
    v.eyeH *= 1 + 0.18 * onset;
    v.eyeW = 1 + 0.1 * onset;
    v.ex = 2.8 * onset;
    v.ey = -1.8 * onset;
    v.ry += 2 * settle;
  }
  if (mode === 'thinking') {
    v.ex = 3.5 * onset;
    v.ey = -4.5 * onset;
    v.rx -= 0.6;
    v.ry += 1;
    v.rot = -3;
    v.eyeH *= 0.9;
  }
  if (mode === 'working') {
    const phase = (u % 0.78) / 0.78;
    const impact = Math.exp(-(((phase - 0.4) / 0.062) ** 2));
    v.lift = 0.15 + 1.8 * impact;
    v.eyeH *= 0.88 - 0.28 * impact;
    v.ey = 1;
    v.rot = -2 - 3.1 * impact;
    v.rx += 1.2 * impact;
    v.ry -= 1.3 * impact;
  }
  if (mode === 'speaking') {
    const a = Math.max(0, Math.sin(u * 6.7)) ** 3;
    v.lift = 1.6 * a;
    v.eyeH *= 0.96 + 0.07 * a;
    v.ry += 0.7 * a;
    v.rot = 1.7 * a;
  }
  if (mode === 'success') {
    const anticipation = Math.sin(Math.PI * clamp(u / 0.16, 0, 1));
    v.eyeH = 1 - 0.6 * anticipation;
    v.eyeW = 1 + 0.1 * anticipation;
    v.ey = -1;
  }
  if (mode === 'error') {
    v.rot = -7 * onset;
    v.lift = -2.2 * onset;
    v.rx += 3.8 * onset;
    v.ry -= 4.2 * onset;
    v.eyeH *= 0.48;
    v.eyeW = 1.15;
    v.ey = 5;
    v.hatAngle = -3 * onset;
  }
  if (mode === 'waiting') {
    v.eyeH *= 0.78;
    v.ey = 2;
    v.rot = 1.2;
  }
  if (mode === 'blocked') {
    v.eyeH *= 1.14;
    v.eyeW = 1.07;
    v.rot = -7;
    v.ex = 3;
    v.ey = -2;
  }
  if (mode === 'sleep') {
    v.rx += 2.6;
    v.ry -= 4.2;
    v.eyeH = 0.12;
    v.eyeW = 1.15;
    v.lift = -0.8 + 0.22 * Math.sin(t * 0.7);
    v.rot = 1.5;
  }
  return v;
}

function propsPose(f: Figure, _t: number, u: number, motion: boolean) {
  const entry = motion ? smooth(u / 0.25) : 1;
  const phase = motion ? u : 0;
  const active = activeGesture
    ? clamp((elapsed - gestureStart) / (gestureInfo(activeGesture)?.[3] ?? 1), 0, 1)
    : 0;
  const gest = activeGesture;
  const env = motion ? Math.sin(Math.PI * active) : 0;
  const curious = mode === 'curious';
  const thinking = mode === 'thinking';
  const working = mode === 'working';
  const speaking = mode === 'speaking';
  const success = mode === 'success';
  const error = mode === 'error';
  const starFace = success && (!motion || u >= 0.16);
  const q = Math.max(0, u - 0.16);
  const pop = motion
    ? Math.max(0.05, 1 - Math.exp(-q * 13) * (Math.cos(q * 23) - 0.65 * Math.sin(q * 23)))
    : 1;
  const separation = motion ? 14 + 2.5 * Math.exp(-q * 6) * Math.sin(q * 18) : 14;
  show(f.eye1, !starFace);
  show(f.eye2, !starFace);
  show(f.starEyes, starFace, 1);
  f.starLeft.setAttribute('transform', `translate(${-separation} 0) scale(${pop.toFixed(3)})`);
  f.starRight.setAttribute('transform', `translate(${separation} 0) scale(${pop.toFixed(3)})`);
  show(f.brows, error, entry);
  show(f.glasses, curious, entry);
  show(f.question, curious || mode === 'blocked', entry);
  f.question.setAttribute(
    'transform',
    `translate(0 ${motion ? (-1.6 * Math.sin(phase * 2) * Math.exp(-phase * 0.7)).toFixed(2) : 0})`,
  );
  show(f.surprise, gest === 'startled', env);
  show(f.thought, thinking, entry);
  f.thoughtDots.forEach((dot, i) =>
    dot.setAttribute(
      'opacity',
      motion ? (0.4 + 0.6 * Math.max(0, Math.sin(phase * 2.7 - i * 0.8))).toFixed(2) : '1',
    ),
  );
  const reading = gest === 'reading';
  show(f.book, reading, env);
  const bookOpen = motion ? smooth(active / 0.17) : 1;
  const bookLift = 10 * (1 - bookOpen);
  f.book.setAttribute(
    'transform',
    `translate(0 ${bookLift.toFixed(2)}) translate(64 103) rotate(${(-8 * (1 - bookOpen)).toFixed(2)}) scale(${(0.12 + 0.88 * bookOpen).toFixed(3)} ${(0.7 + 0.3 * bookOpen).toFixed(3)}) translate(-64 -103)`,
  );
  const turn = motion
    ? reading
      ? Math.max(0, 1 - Math.abs(active - 0.55) / 0.18)
      : Math.max(0, 1 - Math.abs((phase % 4.8) - 1.65) / 0.38)
    : 0;
  f.page.setAttribute('opacity', (turn * 0.95).toFixed(2));
  f.page.setAttribute(
    'transform',
    `translate(64 0) scale(${(1 - 2 * turn).toFixed(2)} 1) translate(-64 0)`,
  );
  show(f.work, working, entry);
  const hp = (phase % 0.78) / 0.78;
  const swing = motion
    ? hp < 0.22
      ? -12 - 20 * smooth(hp / 0.22)
      : hp < 0.4
        ? -32 + 139 * smooth((hp - 0.22) / 0.18)
        : hp < 0.49
          ? 107 - 22 * smooth((hp - 0.4) / 0.09)
          : 85 - 97 * smooth((hp - 0.49) / 0.51)
    : -12;
  f.hammer.setAttribute(
    'transform',
    `translate(${((f.grip?.[0] ?? 103) - 103).toFixed(2)} ${((f.grip?.[1] ?? 96) - 96).toFixed(2)}) rotate(${swing.toFixed(2)} 103 96)`,
  );
  f.strike.setAttribute(
    'opacity',
    motion ? Math.exp(-(((hp - 0.4) / 0.056) ** 2)).toFixed(3) : '0',
  );
  show(f.speech, speaking, entry);
  f.speechBars.forEach((bar, i) => {
    const h = motion ? 3.5 + 10.5 * Math.max(0, Math.sin(phase * 8 - i * 0.8)) ** 2 : 7 + i * 2;
    bar.setAttribute('y', (59 - h / 2).toFixed(2));
    bar.setAttribute('height', h.toFixed(2));
  });
  show(
    f.success,
    starFace,
    motion ? smooth((u - 0.16) / 0.16) * (1 - smooth((u - 1.1) / 0.6)) : 1,
  );
  f.cheers.forEach((star, i) =>
    star.setAttribute(
      'opacity',
      motion ? (0.65 + 0.35 * Math.sin(phase * 5 + i * 0.9) ** 2).toFixed(2) : '1',
    ),
  );
  show(f.sad, error, entry);
  show(f.sleep, mode === 'sleep', entry);
  show(f.magic, gest === 'magic', env);
  f.magicStar.setAttribute(
    'transform',
    `translate(${(20 + 90 * active).toFixed(2)} ${(42 - 28 * Math.sin(Math.PI * active)).toFixed(2)}) rotate(${(90 * active).toFixed(2)})`,
  );
}

function paint(now: number) {
  rafId = requestAnimationFrame(paint);
  if (now - lastDraw < 1000 / 60 - 1) return;
  lastDraw = now;
  const dt = last ? Math.min((now - last) / 1000, 0.08) : 0;
  last = now;
  const motion = !prefersReduced() && !document.hidden;
  if (document.hidden) return;
  syncModeFromRuntime();
  if (motion) {
    elapsed += dt;
    consumeAibertoInteractionPending(elapsed);
    if (activeGesture) {
      const duration = gestureInfo(activeGesture)?.[3] ?? 1;
      if (elapsed - gestureStart >= duration) finishGesture();
    }
    maybeIdleGesture();
  }
  const t = elapsed;
  const u = elapsed - modeStart;
  const v = target(t, u);
  let g: GesturePose;
  if (motion && activeGesture) {
    g = gesturePose(
      activeGesture,
      (elapsed - gestureStart) / (gestureInfo(activeGesture)?.[3] ?? 1),
    );
  } else if (motion && mode === 'success' && u >= 0.21 && u <= 1.26) {
    g = gesturePose('hop', (u - 0.21) / 1.05);
  } else {
    g = emptyGesturePose();
  }
  if (prefersReduced()) {
    activeGesture = null;
    v.lift = 0;
    v.rot = 0;
    v.sk = 0;
    v.hatAngle = 0;
    v.eyeH = mode === 'sleep' ? 0.12 : 1;
    v.rx = base.rx;
    v.ry = base.ry;
    v.w = base.w;
  }
  const blend = prefersReduced() ? 1 : 1 - Math.exp(-dt * 19);
  for (const k of Object.keys(current) as (keyof Pose)[]) {
    current[k] = lerp(current[k], v[k], blend);
  }
  const c = current;
  g.scale *= c.sceneScale;
  g.dx = c.sceneX;
  const centerX = 64;
  const centerY = 75;
  const gp = activeGesture
    ? clamp((elapsed - gestureStart) / (gestureInfo(activeGesture)?.[3] ?? 1), 0, 1)
    : 0;
  const armPulse = activeGesture ? Math.sin(Math.PI * gp) : 0;
  const rise = mode === 'success' ? smooth(u / 0.16) * (1 - smooth((u - 0.85) / 0.55)) : 0;
  const reach =
    activeGesture === 'reading' ? smooth(gp / 0.15) * (1 - smooth((gp - 0.85) / 0.15)) : 0;
  const armL =
    (mode === 'curious' ? 3 * smooth(u / 0.3) : 0) +
    (mode === 'success' ? 8 * rise : 0) +
    (activeGesture === 'hatplay' ? 10 * armPulse : 0) +
    (activeGesture === 'magic' ? 8 * armPulse : 0) +
    (activeGesture === 'hop' ? 6 * armPulse : 0) +
    (activeGesture === 'bow' ? 2 * armPulse : 0) -
    9 * reach;
  const armR =
    (mode === 'working'
      ? 8 - 11 * Math.exp(-(((((u % 0.78) / 0.78 - 0.4) / 0.16) ** 2)))
      : 0) +
    (mode === 'success' ? 8 * rise : 0) +
    (activeGesture === 'hatplay' ? 6 * armPulse : 0) -
    9 * reach;
  const compact =
    activeGesture === 'flip' ? smooth(gp / 0.15) * (1 - smooth((gp - 0.85) / 0.15)) : 0;
  const path = outline(
    centerX,
    centerY,
    c.rx + g.rx,
    c.ry + g.ry,
    c.p,
    c.w,
    c.sk,
    0,
    armL,
    armR,
    compact,
    reach,
  );
  const fitted = fitHat(path, c.hatAngle + g.hatAngle + 10, c.rx + g.rx);
  for (const f of figures.values()) {
    f.grip = path.grip;
    f.body.setAttribute('d', path.d);
    f.bodyLight.setAttribute('d', path.d);
    f.bodyClipShape.setAttribute('d', path.d);
    f.g.setAttribute(
      'transform',
      `translate(${g.dx || 0} ${(g.dy - c.lift).toFixed(2)}) translate(64 64) rotate(${g.spin.toFixed(2)}) scale(${g.scale.toFixed(4)}) translate(-64 -64) rotate(${(c.rot + g.rot).toFixed(2)} 64 75)`,
    );
    f.hat.setAttribute('transform', fitted.transform);
    f.clipRect.setAttribute('transform', fitted.transform);
    let x = c.ex + g.ex;
    let y = c.ey + g.ey;
    let lx = 0;
    let ly = 0;
    if (
      mouse &&
      follow &&
      !activeGesture &&
      (mode === 'idle' || mode === 'curious') &&
      !prefersReduced()
    ) {
      const b = f.svg.getBoundingClientRect();
      const dx = mouse.x - (b.left + b.width * 0.5);
      const dy = mouse.y - (b.top + b.height * 0.59);
      const radius = Math.max(140, b.width * 1.7);
      const distance = Math.hypot(dx, dy);
      const influence = 1 - smooth(clamp((distance - radius * 0.38) / (radius * 0.62), 0, 1));
      lx = clamp((dx / Math.max(65, b.width * 0.75)) * 4, -3.4, 3.4) * influence;
      ly = clamp((dy / Math.max(65, b.width * 0.75)) * 3, -2.5, 2.5) * influence;
    }
    f.lookX = lerp(f.lookX, lx, blend);
    f.lookY = lerp(f.lookY, ly, blend);
    x += f.lookX;
    y += f.lookY;
    f.eyes.setAttribute(
      'transform',
      `translate(${(centerX + x + c.sk * 0.12).toFixed(2)} ${(centerY + y - 5).toFixed(2)})`,
    );
    const ew = 10.4 * c.eyeW;
    for (const [i, e] of [f.eye1, f.eye2].entries()) {
      const eh = Math.max(2.5, 14 * c.eyeH * g.eyeH * (i === 0 ? g.eyeL : g.eyeR));
      e.setAttribute('x', ((i === 0 ? -13 : 13) - ew / 2).toFixed(2));
      e.setAttribute('y', (-eh / 2).toFixed(2));
      e.setAttribute('width', ew.toFixed(2));
      e.setAttribute('height', eh.toFixed(2));
      e.setAttribute('rx', Math.min(ew / 2, eh / 2).toFixed(2));
      e.setAttribute(
        'transform',
        mode === 'error' ? `rotate(${i === 0 ? -27 : 27} ${i === 0 ? -13 : 13} 0)` : '',
      );
    }
    propsPose(f, t, u, motion);
    for (const [i, star] of f.stars.entries()) {
      const glow =
        g.star *
        Math.pow(Math.max(0, Math.sin(Math.PI * clamp((g.starPhase - i * 0.105) / 0.43, 0, 1))), 2);
      star.setAttribute('opacity', (1 - 0.12 * g.star + 0.12 * glow).toFixed(3));
      star.setAttribute(
        'fill',
        glow > 0.28 ? 'var(--magic-light)' : i === 2 || i === 3 ? 'var(--magic-light)' : 'var(--magic)',
      );
    }
  }
}

function onPointerMove(e: PointerEvent) {
  mouse = { x: e.clientX, y: e.clientY };
}
function onPointerLeave() {
  mouse = null;
}
function onInteract() {
  markAibertoUserInteraction(elapsed);
}

function ensureStarted() {
  if (started) return;
  started = true;
  syncPrefs();
  reducedMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMedia.addEventListener('change', syncPrefs);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave);
  document.addEventListener('pointerdown', onInteract, { passive: true });
  unsubPrefs = subscribeAibertoPrefs(syncPrefs);
  unsubRuntime = subscribeAibertoRuntime(syncModeFromRuntime);
  rafId = requestAnimationFrame(paint);
}

function maybeStop() {
  if (figures.size > 0) return;
  if (!started) return;
  started = false;
  cancelAnimationFrame(rafId);
  rafId = 0;
  window.removeEventListener('pointermove', onPointerMove);
  document.removeEventListener('pointerleave', onPointerLeave);
  document.removeEventListener('pointerdown', onInteract);
  reducedMedia?.removeEventListener('change', syncPrefs);
  unsubPrefs?.();
  unsubRuntime?.();
  unsubPrefs = null;
  unsubRuntime = null;
  reducedMedia = null;
}

export function registerAibertoMascot(svg: SVGSVGElement, id: string): () => void {
  ensureStarted();
  const figure = buildFigure(svg, id);
  applyPaletteToSvg(svg, palette);
  figures.set(id, figure);
  return () => {
    figures.delete(id);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    maybeStop();
  };
}

export function getActiveAibertoPalette(): AibertoPalette {
  return palette;
}
