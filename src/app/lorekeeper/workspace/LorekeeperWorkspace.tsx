/**
 * LorekeeperWorkspace — Saga Welt → Lorekeeper panes (wiki / relationships / chronicle / canvas).
 * Location: src/app/lorekeeper/workspace/LorekeeperWorkspace.tsx
 */
import { useEffect, useState } from 'react';
import { BookOpen, ChalkboardSimple, CirclesThree, ClockCounterClockwise } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import type { LorekeeperPaneId, LoreCategory, LoreEntityType } from '../../../domains/lorekeeper';
import { LOREKEEPER_PANES } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { LoreWikiPane } from './LoreWikiPane';
import { LoreRelationshipsPane } from './LoreRelationshipsPane';
import { LoreChroniclePane } from './LoreChroniclePane';
import { LoreCanvasPane } from './LoreCanvasPane';
import './lorekeeper-craft.css';

const PANE_META: Record<LorekeeperPaneId, { label: string; icon: typeof BookOpen }> = {
  wiki: { label: 'Wiki', icon: BookOpen },
  relationships: { label: 'Verbindungen', icon: CirclesThree },
  chronicle: { label: 'Chronik', icon: ClockCounterClockwise },
  canvas: { label: 'Whiteboard', icon: ChalkboardSimple },
};

export type LorekeeperWorkspaceProps = {
  sagaPublicId: string;
  pane?: LorekeeperPaneId;
  onPaneChange?: (pane: LorekeeperPaneId) => void;
};

export function LorekeeperWorkspace({
  sagaPublicId,
  pane = 'wiki',
  onPaneChange,
}: LorekeeperWorkspaceProps) {
  const [active, setActive] = useState<LorekeeperPaneId>(pane);
  const [isGm, setIsGm] = useState(false);
  const [categories, setCategories] = useState<LoreCategory[]>([]);
  const [entityTypes, setEntityTypes] = useState<LoreEntityType[]>([]);
  const [relationTypes, setRelationTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActive(pane);
  }, [pane]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const boot = await loreApi.fetchLoreBootstrap(sagaPublicId);
        if (cancelled) return;
        setCategories(boot.categories);
        setEntityTypes(boot.entityTypes);
        setRelationTypes(boot.relationTypes);
        setIsGm(boot.access.isGm);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Lorekeeper konnte nicht geladen werden');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId]);

  const changePane = (next: LorekeeperPaneId) => {
    setActive(next);
    onPaneChange?.(next);
  };

  if (loading) {
    return (
      <div className="p-4 text-sm text-muted-foreground" data-lorekeeper-loading>
        Lorekeeper wird geladen…
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3 p-4" data-lorekeeper-error role="alert">
        <p className="text-sm text-destructive">{error}</p>
        <Button type="button" variant="outline" onClick={() => window.location.reload()}>
          Erneut versuchen
        </Button>
      </div>
    );
  }

  return (
    <div
      className="lore-vault flex min-h-0 flex-col gap-4"
      data-lorekeeper-workspace
      data-au-surface="lorekeeper"
    >
      <Tabs
        value={active}
        onValueChange={(value) => changePane(value as LorekeeperPaneId)}
        className="@container w-full min-w-0"
      >
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 @[40rem]:grid-cols-4">
          {LOREKEEPER_PANES.map((id) => {
            const meta = PANE_META[id];
            const Icon = meta.icon;
            return (
              <TabsTrigger
                key={id}
                value={id}
                className="min-h-11 gap-1.5"
                data-lorekeeper-pane={id}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{meta.label}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {active === 'wiki' ? (
        <LoreWikiPane
          sagaPublicId={sagaPublicId}
          categories={categories}
          entityTypes={entityTypes}
          isGm={isGm}
          onCategoriesChange={setCategories}
          onEntityTypesChange={setEntityTypes}
        />
      ) : null}
      {active === 'relationships' ? (
        <LoreRelationshipsPane sagaPublicId={sagaPublicId} relationTypes={relationTypes} isGm={isGm} />
      ) : null}
      {active === 'chronicle' ? <LoreChroniclePane sagaPublicId={sagaPublicId} isGm={isGm} /> : null}
      {active === 'canvas' ? <LoreCanvasPane sagaPublicId={sagaPublicId} /> : null}
    </div>
  );
}
