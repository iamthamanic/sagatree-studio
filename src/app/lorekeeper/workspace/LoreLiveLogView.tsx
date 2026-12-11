/**
 * LoreLiveLogView — Actual-Play Live-Log lines with player + character faces, dice, GM-as-NPC.
 * Location: src/app/lorekeeper/workspace/LoreLiveLogView.tsx
 */
import type {
  LoreLiveLogEntry,
  LoreStoryRosterEntry,
} from '../../../domains/lorekeeper';
import { resolveSagaBindingImageSrc } from '../../../domains/saga/bindings/resolve-binding-image';
import { SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS } from '../../../domains/character/use-cases/sagatree-native-pregen-portraits';

type Props = {
  entries: readonly LoreLiveLogEntry[];
  roster: readonly LoreStoryRosterEntry[];
};

const PLAYER_PORTRAIT_BY_CHARACTER: Record<string, string> = {
  'brenna steelsong': SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS['pregen.warrior'],
  'kael softstep': SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS['pregen.scout'],
  'seris vale': SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS['pregen.diplomat'],
  'orrin ashveil': SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS['pregen.mystic'],
};

const NPC_PORTRAIT_BY_NAME: Record<string, string | null> = {
  'wirtin mara': resolveSagaBindingImageSrc('npc', 'npc.innkeeper'),
  mara: resolveSagaBindingImageSrc('npc', 'npc.innkeeper'),
  'stadtwache torm': resolveSagaBindingImageSrc('npc', 'npc.guard'),
  torm: resolveSagaBindingImageSrc('npc', 'npc.guard'),
  'bandit rusk': resolveSagaBindingImageSrc('npc', 'npc.bandit-a'),
  rusk: resolveSagaBindingImageSrc('npc', 'npc.bandit-a'),
  'banditin vexa': resolveSagaBindingImageSrc('npc', 'npc.bandit-b'),
  vexa: resolveSagaBindingImageSrc('npc', 'npc.bandit-b'),
  'dornhain timber wolf': '/assets/npc-creatures/builtin-creature-animal-dire-wolf.svg',
  'timber wolf': '/assets/npc-creatures/builtin-creature-animal-dire-wolf.svg',
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function hueFor(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}

function Face({
  src,
  label,
  tone,
}: {
  src: string | null | undefined;
  label: string;
  tone: 'player' | 'character';
}) {
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className={`lore-live-face lore-live-face--${tone}`}
        loading="lazy"
      />
    );
  }
  const hue = hueFor(label || '?');
  return (
    <span
      className={`lore-live-face lore-live-face--${tone} lore-live-face--fallback`}
      style={{ background: `hsl(${hue} 42% 28%)` }}
      aria-hidden
    >
      {initials(label || '?')}
    </span>
  );
}

function resolveFaces(
  entry: LoreLiveLogEntry,
  roster: readonly LoreStoryRosterEntry[],
): { playerSrc: string | null; characterSrc: string | null; playerLabel: string; characterLabel: string } {
  const playerLabel =
    entry.playerName ||
    (entry.kind === 'narration' || entry.kind === 'npc' || entry.spokenBy === 'gm' ? 'Ben' : '?');
  const characterLabel =
    entry.characterName ||
    (entry.kind === 'narration' ? 'GM' : entry.kind === 'npc' ? 'NPC' : playerLabel);

  const byPlayer = roster.find(
    (r) => r.playerName.toLowerCase() === playerLabel.toLowerCase() && r.role !== 'npc',
  );
  const byCharacter = roster.find(
    (r) => r.characterName.toLowerCase() === characterLabel.toLowerCase(),
  );

  let playerSrc = byPlayer?.playerAvatarUrl || byCharacter?.playerAvatarUrl || null;
  if (entry.spokenBy === 'gm' || entry.kind === 'narration' || entry.kind === 'npc') {
    const gm = roster.find((r) => r.role === 'gm');
    playerSrc = gm?.playerAvatarUrl || playerSrc;
  }

  let characterSrc =
    byCharacter?.characterPortraitUrl ||
    PLAYER_PORTRAIT_BY_CHARACTER[characterLabel.toLowerCase()] ||
    NPC_PORTRAIT_BY_NAME[characterLabel.toLowerCase()] ||
    null;

  if (entry.kind === 'narration' && !characterSrc) {
    characterSrc = null; // GM-only face pair: player avatar + GM glyph via fallback
  }

  return { playerSrc, characterSrc, playerLabel, characterLabel };
}

function diceLabel(entry: LoreLiveLogEntry): string | null {
  const d = entry.dice;
  if (!d) return null;
  const bits = [d.label];
  if (typeof d.roll === 'number') {
    const mod =
      typeof d.modifier === 'number'
        ? d.modifier >= 0
          ? `+${d.modifier}`
          : String(d.modifier)
        : '';
    bits.push(`Wurf ${d.roll}${mod}`);
  }
  if (typeof d.total === 'number') bits.push(`= ${d.total}`);
  if (typeof d.target === 'number') bits.push(`gegen ${d.target}`);
  if (d.result === 'success') bits.push('Treffer');
  if (d.result === 'fail') bits.push('Fehlschlag');
  if (d.result === 'crit') bits.push('Krit');
  if (d.result === 'fumble') bits.push('Patzer');
  return bits.join(' · ');
}

function kindLabel(entry: LoreLiveLogEntry): string {
  if (entry.kind === 'npc') return `GM als ${entry.characterName || 'NPC'}`;
  if (entry.kind === 'narration') return 'GM';
  if (entry.kind === 'dice') return 'Wurf';
  if (entry.kind === 'action') return 'Aktion';
  if (entry.kind === 'table') return 'Tisch';
  if (entry.characterName && entry.playerName) {
    return `${entry.playerName} · ${entry.characterName}`;
  }
  return entry.playerName || entry.characterName || 'Stimme';
}

export function LoreLiveLogView({ entries, roster }: Props) {
  return (
    <ol className="lore-live-log" aria-label="Session Live-Log">
      {entries.map((entry, index) => {
        const faces = resolveFaces(entry, roster);
        const dice = diceLabel(entry);
        return (
          <li
            key={`${entry.t}-${entry.kind}-${index}`}
            className={`lore-live-line lore-live-line--${entry.kind}`}
          >
            <div className="lore-live-faces" aria-hidden>
              <Face src={faces.playerSrc} label={faces.playerLabel} tone="player" />
              <Face src={faces.characterSrc} label={faces.characterLabel} tone="character" />
            </div>
            <div className="lore-live-body">
              <div className="lore-live-meta">
                <time className="lore-live-time">{entry.t}</time>
                <span className="lore-live-who">{kindLabel(entry)}</span>
                {entry.kind === 'npc' ? (
                  <span className="lore-live-tag">gesprochen vom GM</span>
                ) : null}
              </div>
              {entry.action ? (
                <p className="lore-live-action">Aktion: {entry.action}</p>
              ) : null}
              {dice ? <p className="lore-live-dice">{dice}</p> : null}
              <p className="lore-live-text">{entry.text}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
