/**
 * HomebrewBrowserCards — Visual private pack & read-only Core catalog cards (HB-03).
 * Location: src/app/library/homebrew/HomebrewBrowserCards.tsx
 */
import { Copy, Flask, Sparkle, Trash } from '@phosphor-icons/react';
import type { HomebrewEntry, HomebrewPackRecord } from '../../../domains/homebrew';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';
import {
  HomebrewActionChip,
  HomebrewEntryIconSlot,
  HomebrewOriginChip,
  HomebrewSupportChip,
} from './HomebrewVisualWidgets';
import { getRankRoman } from './homebrewUiHelpers';

export function HomebrewPackCard({
  pack,
  onOpen,
  onDelete,
}: {
  readonly pack: HomebrewPackRecord;
  readonly onOpen: () => void;
  readonly onDelete: () => void;
}) {
  const { t } = useLocale();
  const count = pack.entries.length;
  const originKind = pack.manifest.origin.kind;
  const isCopy = originKind === 'template_copy' || originKind === 'pack_clone';

  return (
    <div
      data-homebrew-pack-card={pack.publicId}
      className="flex min-w-0 flex-col justify-between gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-accent"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md border border-primary/35 bg-primary/10 text-primary">
          {isCopy ? <Copy className="size-5" aria-hidden /> : <Flask className="size-5" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <h4 className="truncate font-bold leading-tight">{pack.name}</h4>
            <span className="shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
              {pack.publicId}
            </span>
          </div>
          {pack.description ? (
            <p className="line-clamp-2 text-sm text-muted-foreground">{pack.description}</p>
          ) : null}
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono">
              {pack.rulesetKey}
            </span>
            <span className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono">
              {count === 1
                ? t('homebrew.browser.entryCountOne')
                : t('homebrew.browser.entryCount', { count })}
            </span>
            <span className="rounded border border-border bg-secondary px-1.5 py-0.5">
              {t('homebrew.status.draft', { version: pack.draftVersion })}
            </span>
            {pack.latestReleaseVersion !== null ? (
              <span className="rounded border border-primary/40 bg-primary/15 px-1.5 py-0.5 text-primary">
                {t('homebrew.status.released', { version: pack.latestReleaseVersion })}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {isCopy ? <Copy className="size-3" aria-hidden /> : <Sparkle className="size-3" aria-hidden />}
              {isCopy ? t('homebrew.origin.template') : t('homebrew.origin.original')}
            </span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          className="min-h-11 flex-1"
          data-homebrew-open-pack={pack.publicId}
          onClick={onOpen}
        >
          {t('homebrew.actions.openEditor')}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="min-h-11 min-w-11"
          aria-label={t('homebrew.actions.deletePack')}
          onClick={onDelete}
        >
          <Trash className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function HomebrewCatalogCard({
  entry,
  disabled,
  onCopy,
}: {
  readonly entry: HomebrewEntry;
  readonly disabled: boolean;
  readonly onCopy: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex min-w-0 flex-col justify-between gap-2.5 rounded-lg border border-border bg-card p-3 transition-colors hover:border-accent">
      <div className="flex min-w-0 items-start gap-2.5">
        <HomebrewEntryIconSlot entry={entry} size="sm" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span className="truncate font-bold leading-tight">{entry.name}</span>
            <span className="shrink-0 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-bold">
              R{getRankRoman(entry.rank)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <HomebrewActionChip actionType={entry.cost.actionType} />
            <HomebrewSupportChip support={entry.support} compact />
            <HomebrewOriginChip entry={entry} />
          </div>
          <p className="truncate font-mono text-[11px] text-muted-foreground">
            {entry.id} · {entry.source}
          </p>
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full"
        disabled={disabled}
        onClick={onCopy}
      >
        <Copy className="mr-2 size-4" aria-hidden />
        {t('homebrew.actions.copyTemplate')}
      </Button>
    </div>
  );
}
