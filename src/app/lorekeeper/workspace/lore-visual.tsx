/**
 * lore-visual — Scriptony-matched category icons + craft primitives.
 * Location: src/app/lorekeeper/workspace/lore-visual.tsx
 */
import type { ComponentType, ReactNode } from 'react';
import { useLocale } from '../../../lib/i18n';
import {
  BookOpen,
  Buildings,
  ChatCircleDots,
  Church,
  CirclesThree,
  ClockCounterClockwise,
  Coins,
  Eye,
  EyeSlash,
  FileText,
  Flag,
  Folder,
  GlobeHemisphereWest,
  Handshake,
  Leaf,
  Lightning,
  LockSimple,
  MapPin,
  Mountains,
  PaintBrush,
  Path,
  Scales,
  Scroll,
  Sparkle,
  Sword,
  Translate,
  Tree,
  UsersThree,
  type IconProps,
} from '@phosphor-icons/react';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { cn } from '../../../shared/ui/utils';

type Icon = ComponentType<IconProps>;

/** Host seed icon keys + Scriptony WorldbuildingPage slugs → Phosphor. */
const CATEGORY_ICONS: Record<string, Icon> = {
  // seed icon keys
  globe: Mountains,
  scales: Scales,
  users: UsersThree,
  palette: PaintBrush,
  clock: ClockCounterClockwise,
  sparkle: Sparkle,
  coins: Coins,
  church: Church,
  chat: ChatCircleDots,
  leaf: Leaf,
  // slugs / names
  geography: Mountains,
  geographie: Mountains,
  places: MapPin,
  orte: MapPin,
  politics: Buildings,
  politik: Buildings,
  landmark: Buildings,
  society: UsersThree,
  gesellschaft: UsersThree,
  people: UsersThree,
  personen: UsersThree,
  culture: PaintBrush,
  kultur: PaintBrush,
  history: ClockCounterClockwise,
  geschichte: ClockCounterClockwise,
  technology: Lightning,
  techmagic: Lightning,
  technologie: Lightning,
  technologiemagie: Lightning,
  magie: Lightning,
  economy: Coins,
  wirtschaft: Coins,
  religion: Church,
  religionmythologie: Church,
  mythologie: BookOpen,
  languages: Translate,
  sprachen: Translate,
  florafauna: Tree,
  flora: Tree,
  fauna: Tree,
  factions: Flag,
  fraktionen: Flag,
  items: Sword,
  gegenstande: Sword,
  lore: BookOpen,
};

function normalizeIconKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-zäöü0-9]/g, '')
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss');
}

export function categoryIcon(
  slugOrNameOrIcon: string | null | undefined,
  ...fallbacks: Array<string | null | undefined>
): Icon {
  for (const raw of [slugOrNameOrIcon, ...fallbacks]) {
    if (!raw) continue;
    const key = normalizeIconKey(raw);
    if (CATEGORY_ICONS[key]) return CATEGORY_ICONS[key];
  }
  return Folder;
}

export function articleStatusMeta(status: string): {
  className: string;
  Icon: Icon;
} {
  switch (status) {
    case 'published':
      return {
        className: 'border-primary/40 bg-primary/10 text-cyan-800 dark:text-cyan-300',
        Icon: Sparkle,
      };
    case 'archived':
      return {
        className: 'border-border bg-muted text-muted-foreground',
        Icon: Scroll,
      };
    default:
      return {
        className: 'border-amber-600/35 bg-amber-500/10 text-amber-800 dark:text-amber-300',
        Icon: FileText,
      };
  }
}

const RELATION_LABELS: Record<string, string> = {
  ally: 'Verbündet',
  rival: 'Rivale',
  member_of: 'Mitglied von',
  located_in: 'Liegt in',
  owns: 'Besitzt',
  secret_link: 'Geheime Verbindung',
  parent_of: 'Elternteil von',
  child_of: 'Kind von',
  sibling_of: 'Geschwister von',
  spouse_of: 'Partner:in von',
  friend_of: 'Freund:in von',
  enemy_of: 'Feind von',
  ally_of: 'Verbündet mit',
  leads: 'führt',
  reports_to: 'meldet an',
  belongs_to: 'gehört zu',
  created_by: 'erschaffen von',
  owned_by: 'besessen von',
  involved_in: 'beteiligt an',
  supports: 'unterstützt',
  opposes: 'widerspricht',
  mentions: 'erwähnt',
};

export function relationLabel(type: string, labels?: Readonly<Record<string, string>>): string {
  return labels?.[type] ?? RELATION_LABELS[type] ?? type.replace(/_/g, ' ');
}

export function RelationTypeIcon({ type, size = 16 }: { type: string; size?: number }) {
  const t = type.toLowerCase();
  if (t.includes('secret')) return <LockSimple size={size} weight="regular" aria-hidden />;
  if (t === 'ally') return <Handshake size={size} weight="regular" aria-hidden />;
  if (t.includes('ally') || t.includes('friend'))
    return <UsersThree size={size} weight="regular" aria-hidden />;
  if (t.includes('enemy') || t.includes('rival') || t.includes('oppose'))
    return <Sword size={size} weight="regular" aria-hidden />;
  if (t.includes('located') || t.includes('place') || t.includes('belong'))
    return <MapPin size={size} weight="regular" aria-hidden />;
  if (t.includes('member') || t.includes('faction') || t.includes('lead'))
    return <Flag size={size} weight="regular" aria-hidden />;
  if (t.includes('parent') || t.includes('child') || t.includes('sibling') || t.includes('spouse'))
    return <Path size={size} weight="regular" aria-hidden />;
  if (t.includes('own') || t.includes('creat')) return <Coins size={size} weight="regular" aria-hidden />;
  if (t.includes('mention') || t.includes('support'))
    return <CirclesThree size={size} weight="regular" aria-hidden />;
  return <CirclesThree size={size} weight="regular" aria-hidden />;
}

export function VisibilityChip({
  visibility,
  gmOnly,
  labels,
}: {
  visibility: string;
  gmOnly?: boolean;
  labels?: {
    gmOnly: string;
    selectedPlayers: string;
    private: string;
    party: string;
  };
}) {
  if (gmOnly || visibility === 'gm' || visibility === 'gm_only') {
    return (
      <Badge
        variant="outline"
        className="gap-1 border-amber-600/40 bg-amber-500/10 font-medium text-amber-800 dark:border-amber-400/40 dark:text-amber-300"
        data-lore-visibility="gm_only"
      >
        <EyeSlash size={12} weight="regular" aria-hidden />
        {labels?.gmOnly ?? 'Nur GM'}
      </Badge>
    );
  }
  if (visibility === 'selected_players') {
    return (
      <Badge
        variant="outline"
        className="gap-1 border-primary/40 bg-primary/10 font-medium text-cyan-800 dark:text-cyan-300"
        data-lore-visibility="selected_players"
      >
        <UsersThree size={12} weight="regular" aria-hidden />
        {labels?.selectedPlayers ?? 'Ausgewählte Spieler'}
      </Badge>
    );
  }
  if (visibility === 'private') {
    return (
      <Badge
        variant="outline"
        className="gap-1 border-border bg-muted font-medium text-muted-foreground"
        data-lore-visibility="private"
      >
        <LockSimple size={12} weight="regular" aria-hidden />
        {labels?.private ?? 'Privat'}
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="gap-1 border-border/70 bg-background/60 font-medium text-muted-foreground"
      data-lore-visibility="party"
    >
      <Eye size={12} weight="regular" aria-hidden />
      {labels?.party ?? 'Gruppe'}
    </Badge>
  );
}

export function ChronicleLayerIcon({ layer }: { layer: 'history' | 'story' }) {
  if (layer === 'story') return <Path size={18} weight="regular" aria-hidden />;
  return <GlobeHemisphereWest size={18} weight="regular" aria-hidden />;
}

export function StatusChip({ status }: { status: string }) {
  const { t } = useLocale();
  const meta = articleStatusMeta(status);
  const Icon = meta.Icon;
  const label = status === 'published'
    ? t('editors.lore.status.published')
    : status === 'archived'
      ? t('editors.lore.status.archived')
      : t('editors.lore.status.draft');
  return (
    <Badge variant="outline" className={cn('gap-1 font-medium', meta.className)}>
      <Icon size={12} weight="regular" aria-hidden />
      {label}
    </Badge>
  );
}

export function IconWell({
  icon: IconComp,
  tone = 'primary',
  size = 18,
}: {
  icon: Icon;
  tone?: 'primary' | 'gold' | 'muted';
  size?: number;
}) {
  return (
    <span className="lore-icon-well" data-tone={tone === 'primary' ? undefined : tone}>
      <IconComp size={size} weight="regular" aria-hidden />
    </span>
  );
}

export function VaultEmpty({
  icon: IconComp,
  title,
  hint,
  actionLabel,
  onAction,
}: {
  icon: Icon;
  title: string;
  hint: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="lore-empty" data-lore-empty>
      <IconWell icon={IconComp} size={22} />
      <p className="text-base font-semibold tracking-tight text-foreground">{title}</p>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{hint}</p>
      {actionLabel && onAction ? (
        <Button type="button" className="mt-2 min-h-11" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function PanelHead({
  icon: IconComp,
  title,
  meta,
  tone = 'primary',
}: {
  icon: Icon;
  title: string;
  meta?: ReactNode;
  tone?: 'primary' | 'gold' | 'muted';
}) {
  return (
    <div className="lore-panel-head">
      <IconWell icon={IconComp} tone={tone} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground">{title}</p>
        {meta ? <div className="text-xs text-muted-foreground">{meta}</div> : null}
      </div>
    </div>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span>{children}</span>;
}

export { BookOpen, FileText, Folder, GlobeHemisphereWest, Path, Scroll, Mountains, Lightning, Coins, Translate, Tree, PaintBrush, Buildings };
