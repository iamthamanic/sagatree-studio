/**
 * PlaytableGmWorldFactsCard — Search + Fakten zur Welt + Create Charakter / Create Item actions (MP-U01 / #1360).
 * Location: src/app/session/playtable/PlaytableGmWorldFactsCard.tsx
 */
import * as React from 'react';
import {
  BookOpenText,
  Cube,
  MagnifyingGlass,
  UserPlus,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { useLocale } from '../../../lib/i18n';

type PlaytableGmWorldFactsCardProps = {
  readonly searchQuery: string;
  readonly onSearchQueryChange: (value: string) => void;
  readonly factsContent: React.ReactNode;
};

export function PlaytableGmWorldFactsCard({
  searchQuery,
  onSearchQueryChange,
  factsContent,
}: PlaytableGmWorldFactsCardProps) {
  const { t } = useLocale();
  const [quickActionNotice, setQuickActionNotice] = React.useState<'character' | 'item' | null>(null);

  return (
    <section
      aria-label={t('sagaSession.playtable.worldFacts.title')}
      data-gm-world-facts="v1"
      className="flex min-h-0 flex-col gap-2.5 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-sm"
    >
      <div className="flex items-center gap-2">
        <BookOpenText className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
        <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
          {t('sagaSession.playtable.worldFacts.title')}
        </h3>
      </div>

      {/* Search input */}
      <div className="relative">
        <MagnifyingGlass
          className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          weight="regular"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          placeholder={t('sagaSession.playtable.worldFacts.searchPlaceholder')}
          aria-label={t('sagaSession.playtable.worldFacts.searchAria')}
          className="min-h-11 pl-8 text-xs"
          data-gm-world-facts-search="true"
        />
      </div>

      {/* Quick actions: Create Charakter / Create Item */}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 min-w-[8.5rem] flex-1 gap-1.5 text-xs"
          data-gm-create-character="true"
          aria-pressed={quickActionNotice === 'character'}
          onClick={() =>
            setQuickActionNotice((prev) => (prev === 'character' ? null : 'character'))
          }
        >
          <UserPlus className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          <span>{t('sagaSession.playtable.worldFacts.createCharacter')}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 min-w-[8.5rem] flex-1 gap-1.5 text-xs"
          data-gm-create-item="true"
          aria-pressed={quickActionNotice === 'item'}
          onClick={() => setQuickActionNotice((prev) => (prev === 'item' ? null : 'item'))}
        >
          <Cube className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          <span>{t('sagaSession.playtable.worldFacts.createItem')}</span>
        </Button>
      </div>

      {quickActionNotice ? (
        <div
          role="status"
          className="rounded-lg border border-primary/35 bg-primary/10 px-2.5 py-2 text-xs text-foreground"
          data-gm-quick-action-slot={quickActionNotice}
        >
          {quickActionNotice === 'character'
            ? t('sagaSession.playtable.worldFacts.characterContextNotice')
            : t('sagaSession.playtable.worldFacts.itemContextNotice')}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">{factsContent}</div>
    </section>
  );
}
