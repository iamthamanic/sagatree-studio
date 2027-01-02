/**
 * AibertoSetupBarAndMentions — Context-aware SETUP shortcut bar (hidden in PERFORMANCE live sessions)
 * and server-filtered @-autocomplete dropdown for AibertoChatPanel (TOOL-02).
 * Location: src/app/ai-assistant/AibertoSetupBarAndMentions.tsx
 */
import {
  Compass,
  Calculator,
  BookOpen,
  ShieldCheck,
  Storefront,
  Sword,
  TreasureChest,
  UserPlus,
} from '@phosphor-icons/react';
import { Button } from '../../shared/ui/button';
import { useLocale } from '../../lib/i18n';
import type { LoreMentionCandidate } from '../../domains/lorekeeper';
import type {
  AibertoSetupShortcutDef,
  AibertoSetupShortcutId,
} from './aiberto-setup-context';

function ShortcutIcon({ id }: { readonly id: AibertoSetupShortcutId }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (id) {
    case 'gm-npc':
      return <UserPlus className={cls} weight="regular" aria-hidden="true" />;
    case 'gm-shop':
      return <Storefront className={cls} weight="regular" aria-hidden="true" />;
    case 'gm-loot':
      return <TreasureChest className={cls} weight="regular" aria-hidden="true" />;
    case 'gm-travel':
      return <Compass className={cls} weight="regular" aria-hidden="true" />;
    case 'gm-encounter':
      return <Sword className={cls} weight="regular" aria-hidden="true" />;
    case 'char-probe':
      return <Calculator className={cls} weight="regular" aria-hidden="true" />;
    case 'char-build':
      return <ShieldCheck className={cls} weight="regular" aria-hidden="true" />;
    case 'char-rule':
      return <BookOpen className={cls} weight="regular" aria-hidden="true" />;
  }
}

export type AibertoSetupShortcutsBarProps = {
  readonly isLiveSession: boolean;
  readonly shortcuts: readonly AibertoSetupShortcutDef[];
  readonly disabled?: boolean;
  readonly liveCharacterLabel?: string | null;
  readonly onSelectShortcut: (shortcut: AibertoSetupShortcutDef) => void;
};

export function AibertoSetupShortcutsBar({
  isLiveSession,
  shortcuts,
  disabled = false,
  liveCharacterLabel = null,
  onSelectShortcut,
}: AibertoSetupShortcutsBarProps) {
  const { t } = useLocale();
  // Hard product invariant: NEVER show SETUP shortcuts during an active live session (PERFORMANCE).
  if (isLiveSession || shortcuts.length === 0) return null;

  return (
    <div
      className="flex w-full min-w-0 flex-wrap items-center gap-1.5 px-1"
      role="group"
      aria-label={t('aiberto.setupShortcuts.label')}
      data-aiberto-setup-shortcuts="tool-02"
    >
      {shortcuts.map((shortcut) => (
        <Button
          key={shortcut.id}
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          className="min-h-11 gap-1.5 px-2.5 text-xs"
          data-aiberto-setup-shortcut={shortcut.id}
          onClick={() => onSelectShortcut(shortcut)}
        >
          <ShortcutIcon id={shortcut.id} />
          <span>{t(shortcut.labelKey)}</span>
        </Button>
      ))}
      {liveCharacterLabel ? (
        <span
          className="inline-flex min-h-8 items-center rounded-md border border-primary/40 bg-primary/10 px-2 text-[11px] font-semibold text-cyan-800 dark:text-cyan-300"
          data-aiberto-live-character-badge
        >
          {t('aiberto.setupShortcuts.liveHero', { label: liveCharacterLabel })}
        </span>
      ) : null}
    </div>
  );
}

export type AibertoMentionMenuProps = {
  readonly open: boolean;
  readonly loading: boolean;
  readonly candidates: readonly LoreMentionCandidate[];
  readonly activeIndex: number;
  readonly listboxId?: string;
  readonly optionIdPrefix?: string;
  readonly onPick: (candidate: LoreMentionCandidate) => void;
};

function mentionKindLabelKey(
  kind: LoreMentionCandidate['kind'],
):
  | 'aiberto.mentions.kinds.lore_article'
  | 'aiberto.mentions.kinds.world_place'
  | 'aiberto.mentions.kinds.lore_quest' {
  switch (kind) {
    case 'world_place':
      return 'aiberto.mentions.kinds.world_place';
    case 'lore_quest':
      return 'aiberto.mentions.kinds.lore_quest';
    case 'lore_article':
    default:
      return 'aiberto.mentions.kinds.lore_article';
  }
}

export function AibertoMentionMenu({
  open,
  loading,
  candidates,
  activeIndex,
  listboxId,
  optionIdPrefix = 'aiberto-mention-opt',
  onPick,
}: AibertoMentionMenuProps) {
  const { t } = useLocale();
  if (!open) return null;

  return (
    <div
      id={listboxId}
      role="listbox"
      aria-label={t('aiberto.mentions.listLabel')}
      data-aiberto-mention-menu="tool-02"
      className="max-h-52 w-full min-w-0 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-none"
    >
      {loading ? (
        <p className="px-3 py-2 text-xs text-muted-foreground" role="status" aria-live="polite">
          {t('aiberto.mentions.loading')}
        </p>
      ) : candidates.length === 0 ? (
        <p className="px-3 py-2 text-xs text-muted-foreground" role="status" aria-live="polite">
          {t('aiberto.mentions.empty')}
        </p>
      ) : (
        candidates.map((item, idx) => {
          const active = idx === activeIndex;
          return (
            <button
              key={`${item.kind}:${item.id}`}
              id={`${optionIdPrefix}-${idx}`}
              type="button"
              role="option"
              aria-selected={active}
              data-aiberto-mention-option={item.label}
              onMouseDown={(event) => {
                // Keep textarea focus intact while picking a mention candidate.
                event.preventDefault();
                event.currentTarget.dataset.pickedByMouseDown = '1';
                onPick(item);
              }}
              onClick={(event) => {
                if (event.currentTarget.dataset.pickedByMouseDown === '1') {
                  delete event.currentTarget.dataset.pickedByMouseDown;
                  return;
                }
                onPick(item);
              }}
              className={`group flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-xs transition-colors ${
                active
                  ? 'bg-primary text-primary-foreground'
                  : 'text-foreground hover:bg-accent hover:text-accent-foreground'
              }`}
            >
              <span className="truncate font-semibold">{item.label}</span>
              <span
                className={`shrink-0 text-xs uppercase ${
                  active
                    ? 'text-primary-foreground'
                    : 'text-muted-foreground group-hover:text-accent-foreground'
                }`}
              >
                {t(mentionKindLabelKey(item.kind))}
              </span>
            </button>
          );
        })
      )}
    </div>
  );
}
