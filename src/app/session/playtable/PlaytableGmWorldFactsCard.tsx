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
  const [quickActionNotice, setQuickActionNotice] = React.useState<'character' | 'item' | null>(null);

  return (
    <section
      aria-label="Fakten zur Welt"
      data-gm-world-facts="v1"
      className="flex min-h-0 flex-col gap-2.5 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-sm"
    >
      <div className="flex items-center gap-2">
        <BookOpenText className="h-4 w-4 text-primary" weight="duotone" aria-hidden="true" />
        <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
          Fakten zur Welt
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
          placeholder="Weltfakten & Wissen durchsuchen…"
          aria-label="Fakten zur Welt durchsuchen"
          className="min-h-11 pl-8 text-xs"
          data-gm-world-facts-search="true"
        />
      </div>

      {/* Quick actions: Create Charakter / Create Item */}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 gap-1.5 text-xs"
          data-gm-create-character="true"
          onClick={() =>
            setQuickActionNotice((prev) => (prev === 'character' ? null : 'character'))
          }
        >
          <UserPlus className="h-4 w-4 text-primary" weight="duotone" aria-hidden="true" />
          <span>Create Charakter</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 gap-1.5 text-xs"
          data-gm-create-item="true"
          onClick={() => setQuickActionNotice((prev) => (prev === 'item' ? null : 'item'))}
        >
          <Cube className="h-4 w-4 text-accent" weight="duotone" aria-hidden="true" />
          <span>Create Item</span>
        </Button>
      </div>

      {quickActionNotice ? (
        <div
          className="rounded-lg border border-primary/35 bg-primary/10 px-2.5 py-2 text-xs text-foreground"
          data-gm-quick-action-slot={quickActionNotice}
        >
          {quickActionNotice === 'character'
            ? 'Charakter-Erstellung im Spieltisch-Kontext (MP-U04/Creator-Anbindung).'
            : 'Item-Erstellung im Spieltisch-Kontext (Inventar-/Creator-Anbindung).'}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">{factsContent}</div>
    </section>
  );
}
