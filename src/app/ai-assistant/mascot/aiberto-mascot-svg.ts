/**
 * aiberto-mascot-svg — SVG DOM builder and prop pose updater for Aiberto's mascot.
 */
import type { AibertoGestureId, AibertoMotionMode } from './aiberto-runtime';
import {
  clamp,
  gestureInfo,
  show,
  smooth,
  starPath,
  type Figure,
} from './aiberto-mascot-poses';

const NS = 'http://www.w3.org/2000/svg';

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

export function buildFigure(svg: SVGSVGElement, id: string): Figure {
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
      stroke: 'var(--hat-shadow, #061a47)',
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
      stroke: 'var(--hat-shadow, #061a47)',
      'stroke-width': 1.1,
      'stroke-linejoin': 'round',
    },
    hat,
  );
  el(
    'path',
    {
      d: 'M -32 -3 Q 0 -8 32 -3 Q 42 -1 42 3 Q 42 8 32 8 Q 0 4 -32 8 Q -42 8 -42 3 Q -42 -1 -32 -3 Z',
      fill: 'var(--hat-brim, #073487)',
      stroke: 'var(--hat-shadow, #061a47)',
      'stroke-width': 1.1,
    },
    hat,
  );
  el(
    'path',
    { d: 'M -35 5 Q 0 -.5 35 5 Q 0 3 -35 5 Z', fill: 'var(--hat-shadow, #061a47)' },
    hat,
  );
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
      stroke: 'var(--hat-shadow, #061a47)',
      'stroke-width': 1.5,
    },
    buckle,
  );
  el(
    'rect',
    {
      x: -4.6,
      y: -14.5,
      width: 9.2,
      height: 8,
      rx: 2,
      fill: 'var(--hat, #082f82)',
    },
    buckle,
  );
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
  // Filled block-letter Z's — readable at 56×56 while floating.
  const sleepZeds = (
    [
      // Large near crown
      [
        'M0 0 H12 V2.6 L3.4 9.4 H12 V12 H0 V9.4 L8.6 2.6 H0 Z',
        'var(--magic-light)',
      ],
      // Mid trail
      [
        'M0 0 H9.5 V2.1 L2.7 7.5 H9.5 V9.6 H0 V7.5 L6.8 2.1 H0 Z',
        'var(--magic)',
      ],
      // Small tip of trail
      [
        'M0 0 H7 V1.6 L2 5.6 H7 V7.2 H0 V5.6 L5 1.6 H0 Z',
        'var(--magic-light)',
      ],
    ] as const
  ).map(([d, fill]) =>
    el(
      'path',
      {
        d,
        fill,
        stroke: 'none',
        opacity: '0',
      },
      sleep,
    ),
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
    sleepZeds,
    magic,
    magicStar,
    grip: null,
    lookX: 0,
    lookY: 0,
  };
}

export function propsPose(
  f: Figure,
  mode: AibertoMotionMode,
  activeGesture: AibertoGestureId | null,
  elapsed: number,
  gestureStart: number,
  u: number,
  motion: boolean,
) {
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
  const sleeping = mode === 'sleep';
  show(f.sleep, sleeping, entry);
  if (sleeping) {
    // Cascading Zzz trail — ease rise, soft fade, gentle tilt.
    const zBases: Array<[number, number, number]> = [
      [98, 26, 1.15],
      [110, 14, 0.92],
      [120, 4, 0.72],
    ];
    f.sleepZeds.forEach((zed, i) => {
      const [bx, by, baseScale] = zBases[i]!;
      if (!motion) {
        zed.setAttribute('opacity', (0.7 * entry).toFixed(2));
        zed.setAttribute(
          'transform',
          `translate(${bx} ${by - i * 3}) rotate(${(-8 - i * 6).toFixed(1)}) scale(${baseScale.toFixed(3)})`,
        );
        return;
      }
      const cycle = (phase * 0.22 + i * 0.34) % 1;
      const ease = smooth(cycle);
      const rise = ease * 14;
      const drift = ease * (4 + i * 1.5) + 0.8 * Math.sin(phase * 0.9 + i);
      // Soft envelope: fade in, hold, fade out.
      const fade =
        cycle < 0.12
          ? smooth(cycle / 0.12)
          : cycle > 0.72
            ? 1 - smooth((cycle - 0.72) / 0.28)
            : 1;
      const grow = baseScale * (0.85 + 0.35 * ease);
      const tilt = -6 - i * 7 - 4 * Math.sin(phase * 0.7 + i);
      zed.setAttribute('opacity', (fade * entry * 0.95).toFixed(3));
      zed.setAttribute(
        'transform',
        `translate(${(bx + drift).toFixed(2)} ${(by - rise).toFixed(2)}) rotate(${tilt.toFixed(2)}) scale(${grow.toFixed(3)})`,
      );
    });
  }
  show(f.magic, gest === 'magic', env);
  f.magicStar.setAttribute(
    'transform',
    `translate(${(20 + 90 * active).toFixed(2)} ${(42 - 28 * Math.sin(Math.PI * active)).toFixed(2)}) rotate(${(90 * active).toFixed(2)})`,
  );
}
