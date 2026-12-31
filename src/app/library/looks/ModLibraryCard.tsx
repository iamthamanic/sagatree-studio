/**
 * ModLibraryCard — compact matte card for an installed `.stmod` package (#1550 Phase 1).
 * Location: src/app/library/looks/ModLibraryCard.tsx
 */
import {
  BookOpenText,
  Cube,
  Package,
  Palette,
  Power,
  Trash,
} from '@phosphor-icons/react';
import type { InstalledModRecord, ModKind } from '../../../domains/mods';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';

export interface ModLibraryCardProps {
  mod: InstalledModRecord;
  canMutate: boolean;
  busy?: boolean;
  onToggleEnabled: (modId: string, enabled: boolean) => void;
  onRemove: (mod: InstalledModRecord) => void;
}

function KindIcon({ kind }: { kind: ModKind }) {
  if (kind === 'look') return <Palette className="size-6" aria-hidden="true" />;
  if (kind === 'rules') return <BookOpenText className="size-6" aria-hidden="true" />;
  if (kind === 'assets') return <Cube className="size-6" aria-hidden="true" />;
  return <Package className="size-6" aria-hidden="true" />;
}

export function ModLibraryCard({
  mod,
  canMutate,
  busy = false,
  onToggleEnabled,
  onRemove,
}: ModLibraryCardProps) {
  const { t } = useLocale();
  const kindLabel = t(`libraryItems.mods.kind.${mod.kind}`);
  const sourceLabel = t(`libraryItems.mods.source.${mod.source}`);

  return (
    <article
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-[#C48828] dark:hover:border-[#DBA038]"
      data-mod-library-card={mod.id}
      data-mod-kind={mod.kind}
      data-mod-enabled={mod.enabled ? 'true' : 'false'}
    >
      <div className="flex items-start gap-3">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-foreground">
          <KindIcon kind={mod.kind} />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-base font-medium leading-snug">{mod.name}</h3>
            <Badge
              variant="outline"
              className="shrink-0 font-mono text-[11px] shadow-none"
            >
              v{mod.version}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className="border-primary/50 text-[11px] text-primary shadow-none dark:border-[var(--chart-3)]/50 dark:text-[var(--chart-3)]"
            >
              {kindLabel}
            </Badge>
            <Badge variant="secondary" className="text-[11px] shadow-none">
              {sourceLabel}
            </Badge>
            <Badge
              variant={mod.enabled ? 'default' : 'secondary'}
              className="text-[11px] shadow-none"
            >
              {mod.enabled
                ? t('libraryItems.mods.card.active')
                : t('libraryItems.mods.card.disabled')}
            </Badge>
          </div>
        </div>
      </div>

      {mod.manifest.description ? (
        <p className="line-clamp-2 text-sm text-muted-foreground">{mod.manifest.description}</p>
      ) : null}

      <p className="truncate font-mono text-[11px] text-muted-foreground">
        {mod.author} · {mod.license} · {mod.archiveSha256.slice(0, 12)}
      </p>

      {canMutate ? (
        <div className="mt-auto flex items-center gap-2 pt-1">
          <Button
            type="button"
            variant={mod.enabled ? 'default' : 'outline'}
            disabled={busy}
            aria-pressed={mod.enabled}
            className={cn(
              'h-11 min-h-11 flex-1 gap-1.5 shadow-none',
              mod.enabled
                ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                : 'hover:border-[#C48828] dark:hover:border-[#DBA038]',
            )}
            onClick={() => onToggleEnabled(mod.id, !mod.enabled)}
            data-mod-action="toggle"
          >
            <Power className="size-4" aria-hidden="true" />
            {mod.enabled
              ? t('libraryItems.mods.card.disable')
              : t('libraryItems.mods.card.enable')}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            aria-label={t('libraryItems.mods.card.remove')}
            className="h-11 min-h-11 w-11 shrink-0 p-0 text-destructive shadow-none hover:border-destructive"
            onClick={() => onRemove(mod)}
            data-mod-action="remove"
          >
            <Trash className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </article>
  );
}
