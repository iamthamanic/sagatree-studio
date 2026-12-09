/**
 * AibertoGalaxyEgg — flat 2D galaxy egg in a frame with nest + multi-shard crack.
 * Location: src/app/ai-assistant/mascot/AibertoGalaxyEgg.tsx
 */
import type { CSSProperties } from 'react';
import './aiberto-galaxy-egg.css';

export type AibertoGalaxyEggProps = {
  size?: 'sm' | 'lg';
  /** `nest` = shell gone, nest remains under hatching Aiberto. */
  phase?: 'idle' | 'crack' | 'split' | 'nest' | 'gone';
  className?: string;
  /** Brief glow-in after tutorial reverse-morph. */
  arrive?: boolean;
  /** Sidebar badge frame; hatch modal uses frameless. */
  framed?: boolean;
};

function EggFillDefs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-shell`} x1="28" y1="6" x2="78" y2="94" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#4338ca" />
        <stop offset="35%" stopColor="#1e3a8a" />
        <stop offset="70%" stopColor="#0f766e" />
        <stop offset="100%" stopColor="#134e4a" />
      </linearGradient>
      <radialGradient id={`${id}-glow`} cx="36%" cy="28%" r="58%">
        <stop offset="0%" stopColor="#cffafe" stopOpacity="0.62" />
        <stop offset="50%" stopColor="#67e8f9" stopOpacity="0.14" />
        <stop offset="100%" stopColor="#67e8f9" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}-nest-base`} x1="8" y1="72" x2="92" y2="98" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#451a03" />
        <stop offset="45%" stopColor="#92400e" />
        <stop offset="100%" stopColor="#78350f" />
      </linearGradient>
      <linearGradient id={`${id}-twig`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#b45309" />
        <stop offset="100%" stopColor="#7c2d12" />
      </linearGradient>
    </defs>
  );
}

/** Twiggy bird nest — layered arcs under the egg. */
function NestPaths({ uid }: { uid: string }) {
  const twig = `url(#${uid}-twig)`;
  return (
    <g className="aiberto-galaxy-egg__nest" aria-hidden>
      <ellipse cx="50" cy="91" rx="38" ry="7.5" fill={`url(#${uid}-nest-base)`} opacity="0.95" />
      <ellipse cx="50" cy="89" rx="30" ry="5" fill="#78350f" opacity="0.55" />
      <path
        d="M12 86 C 22 78, 34 82, 42 86 C 48 80, 56 80, 62 86 C 70 80, 80 78, 88 86"
        fill="none"
        stroke={twig}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M14 89 C 26 83, 36 87, 46 90 C 54 84, 64 84, 72 90 C 78 85, 84 84, 86 89"
        fill="none"
        stroke="#a16207"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d="M16 92 C 28 87, 38 90, 50 93 C 62 90, 72 87, 84 92"
        fill="none"
        stroke="#92400e"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.85"
      />
      <path
        d="M20 85 Q 38 93 58 84"
        fill="none"
        stroke="#b45309"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.75"
      />
      <path
        d="M28 84 Q 50 95 74 85"
        fill="none"
        stroke="#78350f"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M34 88 Q 50 80 68 88"
        fill="none"
        stroke="#d97706"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path d="M22 83 L 18 78" stroke="#a16207" strokeWidth="1.1" strokeLinecap="round" opacity="0.7" />
      <path d="M78 83 L 84 77" stroke="#a16207" strokeWidth="1.1" strokeLinecap="round" opacity="0.7" />
      <path d="M40 82 L 37 76" stroke="#92400e" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
      <path d="M62 82 L 66 75" stroke="#92400e" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
    </g>
  );
}

/** Classic egg silhouette — narrower tip, fuller base. */
const SHELL_D =
  'M50 8 C 66 8 80 26 82 50 C 84 74 70 92 50 92 C 30 92 16 74 18 50 C 20 26 34 8 50 8 Z';

/**
 * Crack network (shared by stroke draw + shard seams).
 * Spine zigzags top→bottom; branches fan into the shards that fly apart.
 */
const CRACKS = [
  { key: 'main', d: 'M50 18 L 46 30 L 54 40 L 43 50 L 52 60 L 45 72 L 50 86', cls: 'main' },
  { key: 'a', d: 'M46 30 L 36 34 L 30 42', cls: 'a' },
  { key: 'b', d: 'M54 40 L 64 36 L 72 44', cls: 'b' },
  { key: 'c', d: 'M43 50 L 32 54 L 26 64', cls: 'c' },
  { key: 'd', d: 'M52 60 L 62 58 L 70 66', cls: 'd' },
  { key: 'e', d: 'M45 72 L 36 76 L 30 82', cls: 'e' },
  { key: 'f', d: 'M52 60 L 40 66', cls: 'f' },
  { key: 'g', d: 'M54 40 L 48 46', cls: 'g' },
  { key: 'h', d: 'M46 30 L 52 28', cls: 'h' },
] as const;

/**
 * Shell shards — jagged edges follow the crack network above.
 * CSS vars --sx/--sy/--sr drive the fly-away on split.
 */
const SHARDS: { d: string; sx: number; sy: number; sr: number }[] = [
  {
    // tip
    d: 'M50 8 C 62 8 74 18 79 34 L 64 36 L 54 40 L 52 28 L 46 30 L 36 34 L 26 28 C 32 14 40 8 50 8 Z',
    sx: -2,
    sy: -48,
    sr: -14,
  },
  {
    // NW chip
    d: 'M26 28 L 36 34 L 30 42 L 22 48 C 19 40 20 32 26 28 Z',
    sx: -42,
    sy: -26,
    sr: -48,
  },
  {
    // NE chip
    d: 'M79 34 L 82 44 L 74 48 L 72 44 L 64 36 Z',
    sx: 44,
    sy: -28,
    sr: 42,
  },
  {
    // West mid
    d: 'M22 48 L 30 42 L 46 30 L 54 40 L 48 46 L 43 50 L 32 54 L 26 64 L 18 58 C 17 52 18 50 22 48 Z',
    sx: -52,
    sy: 2,
    sr: -40,
  },
  {
    // East mid
    d: 'M54 40 L 64 36 L 72 44 L 74 48 L 78 58 L 70 66 L 62 58 L 52 60 L 48 46 L 54 40 Z',
    sx: 54,
    sy: 4,
    sr: 38,
  },
  {
    // SW
    d: 'M26 64 L 32 54 L 43 50 L 52 60 L 40 66 L 45 72 L 36 76 L 28 80 C 20 74 18 68 26 64 Z',
    sx: -46,
    sy: 38,
    sr: -32,
  },
  {
    // SE
    d: 'M52 60 L 62 58 L 70 66 L 66 74 L 58 80 L 50 86 L 45 72 L 40 66 Z',
    sx: 48,
    sy: 36,
    sr: 30,
  },
  {
    // bottom-left cup
    d: 'M28 80 L 36 76 L 45 72 L 50 86 L 50 92 C 36 92 24 84 20 72 L 28 80 Z',
    sx: -30,
    sy: 52,
    sr: -16,
  },
  {
    // bottom-right cup
    d: 'M50 86 L 58 80 L 66 74 L 74 78 C 72 88 62 92 50 92 Z',
    sx: 32,
    sy: 54,
    sr: 18,
  },
];

export function AibertoGalaxyEgg({
  size = 'sm',
  phase = 'idle',
  className = '',
  arrive = false,
  framed = true,
}: AibertoGalaxyEggProps) {
  if (phase === 'gone') return null;
  const uid = size === 'lg' ? 'egg-lg' : 'egg-sm';

  return (
    <span
      className={`aiberto-galaxy-egg ${arrive ? 'aiberto-galaxy-egg--arrive' : ''} ${className}`.trim()}
      data-size={size}
      data-phase={phase}
      data-framed={framed ? 'true' : 'false'}
      aria-hidden
    >
      <span className="aiberto-galaxy-egg__frame">
        <span className="aiberto-galaxy-egg__stage">
          <svg className="aiberto-galaxy-egg__svg" viewBox="0 0 100 100" role="presentation">
            <EggFillDefs id={uid} />
            <NestPaths uid={uid} />

            {phase === 'split' || phase === 'nest' ? (
              phase === 'split' ? (
                <g className="aiberto-galaxy-egg__shards">
                  {SHARDS.map((shard, i) => (
                    <path
                      key={i}
                      className="aiberto-galaxy-egg__shard"
                      d={shard.d}
                      fill={`url(#${uid}-shell)`}
                      stroke="#22d3ee"
                      strokeWidth="0.9"
                      style={
                        {
                          '--sx': `${shard.sx}px`,
                          '--sy': `${shard.sy}px`,
                          '--sr': `${shard.sr}deg`,
                          '--si': String(i),
                        } as CSSProperties
                      }
                    />
                  ))}
                </g>
              ) : null
            ) : (
              <g className="aiberto-galaxy-egg__shell-group aiberto-galaxy-egg__shell-idle">
                <path d={SHELL_D} fill={`url(#${uid}-shell)`} stroke="#0891b2" strokeWidth="1.3" />
                <ellipse cx="48" cy="46" rx="24" ry="32" fill={`url(#${uid}-glow)`} />
                <circle className="aiberto-galaxy-egg__spark" cx="36" cy="30" r="1.35" />
                <circle className="aiberto-galaxy-egg__spark" cx="58" cy="26" r="1.05" />
                <circle className="aiberto-galaxy-egg__spark" cx="66" cy="48" r="1.25" />
                <circle className="aiberto-galaxy-egg__spark" cx="38" cy="58" r="0.95" />
                <g className="aiberto-galaxy-egg__cracks">
                  {CRACKS.map((crack) => (
                    <path
                      key={crack.key}
                      className={`aiberto-galaxy-egg__crack aiberto-galaxy-egg__crack--${crack.cls}`}
                      d={crack.d}
                    />
                  ))}
                </g>
              </g>
            )}
          </svg>
        </span>
      </span>
    </span>
  );
}
