/**
 * aiberto-mascot-poses — Pure types, geometry, and gesture pose math for Aiberto's SVG mascot.
 */
import type { AibertoGestureId, AibertoMotionMode } from './aiberto-runtime';

export type GestureDef = readonly [
  AibertoGestureId,
  string,
  string,
  number,
  'micro' | 'play' | 'rare',
];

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
  ['scratch', 'Hinterkratzen', 'Gemütlich hinterm Ohr kratzen', 2.25, 'play'],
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

export type Pose = {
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

export type GesturePose = {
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
  /** Extra silhouette arm lift (outline armL / armR). */
  armL: number;
  armR: number;
  dx?: number;
};

export type PathSeg = [[number, number], [number, number], [number, number], [number, number]];

export type OutlineResult = {
  d: string;
  segments: PathSeg[];
  grip: [number, number];
};

export type Figure = {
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
  sleepZeds: SVGPathElement[];
  magic: SVGGElement;
  magicStar: SVGPathElement;
  grip: [number, number] | null;
  lookX: number;
  lookY: number;
};

export const base: Pose = {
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

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
export const rand = (a: number, b: number) => a + (b - a) * Math.random();

export function starPath(x: number, y: number, r: number, inner = 0.42, points = 5): string {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const rr = i % 2 ? r * inner : r;
    d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * rr).toFixed(2)} ${(y + Math.sin(a) * rr).toFixed(2)} `;
  }
  return `${d}Z`;
}

export function outline(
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

export function fitHat(path: OutlineResult, angle: number, rx: number) {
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

export function gestureInfo(id: string | null): GestureDef | undefined {
  return AIBERTO_GESTURES.find((x) => x[0] === id);
}

export function emptyGesturePose(): GesturePose {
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
    armL: 0,
    armR: 0,
  };
}

export function gesturePose(id: string, progress: number): GesturePose {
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
    // Freudensprung — readable crouch → pop → soft land at 56×56.
    const prep = pulse(0.14, 0.14);
    const up = pulse(0.48, 0.34);
    const land = pulse(0.84, 0.16);
    v.dy = -10.5 * up + 2.4 * prep + 1.6 * land;
    v.rx = 3.2 * (prep + land) - 2.2 * up;
    v.ry = -3.2 * (prep + land) + 1.8 * up;
    v.eyeH = 1 - 0.62 * (prep + land) + 0.12 * up;
    v.rot = -3 * up + 1.5 * land;
    v.scale = 1 - 0.06 * prep + 0.05 * up - 0.03 * land;
    v.hatAngle = 4 * up - 2 * land;
  }
  if (id === 'scratch') {
    // Hinterkratzen — reach up behind the ear, itch in short bursts, settle soft.
    // squash/stretch + asymmetric arm so it reads at 56×56 and xl.
    const reachUp = smooth(clamp((p - 0.04) / 0.18, 0, 1)) * (1 - smooth((p - 0.82) / 0.16));
    const itchWindow = smooth(clamp((p - 0.2) / 0.1, 0, 1)) * (1 - smooth((p - 0.74) / 0.1));
    // ~5 crisp scratches with a soft envelope (not a mechanical buzz).
    const itch =
      Math.sin(p * Math.PI * 11.2) * itchWindow * (0.55 + 0.45 * Math.sin(p * Math.PI * 2.2));
    const settle = pulse(0.9, 0.12);
    const content = itchWindow * 0.85 + reachUp * 0.25;

    v.armR = 5.5 * reachUp + 17.5 * reachUp + 3.4 * itch;
    v.armL = -1.2 * reachUp + 0.8 * settle;
    v.rot = 5.2 * reachUp + 1.6 * itch - 1.2 * settle;
    v.hatAngle = -3.8 * reachUp - 2.4 * itch + 1.5 * settle;
    v.rx = 1.4 * reachUp + 0.9 * Math.abs(itch);
    v.ry = -1.8 * reachUp - 0.7 * Math.abs(itch);
    v.dy = 0.8 * reachUp + 0.55 * Math.abs(itch);
    v.ex = 2.6 * reachUp + 1.1 * itch;
    v.ey = 1.4 * content;
    // Content squint while itching, soft blink on settle.
    v.eyeH = 1 - 0.42 * content - 0.5 * settle;
    v.eyeL = 1 - 0.08 * content;
    v.eyeR = 1 - 0.18 * content;
    v.scale = 1 - 0.02 * reachUp + 0.015 * Math.abs(itch);
  }
  return v;
}

export const show = (n: SVGElement, visible: boolean, opacity = 1) => {
  n.setAttribute('display', visible ? 'inline' : 'none');
  n.setAttribute('opacity', String(clamp(opacity, 0, 1)));
};
