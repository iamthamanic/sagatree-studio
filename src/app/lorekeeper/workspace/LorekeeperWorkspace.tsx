/**
 * LorekeeperWorkspace — thin Radix Tabs shell for Wiki / Relationships / Chronicle / Canvas / Notes.
 * Location: src/app/lorekeeper/workspace/LorekeeperWorkspace.tsx
 */
import { useEffect, useState } from 'react';
import {
  BookOpen,
  CirclesThree,
  ClockCounterClockwise,
  NotePencil,
  SquaresFour,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import type {
  LorekeeperPaneId,
  LoreCategory,
  LoreEntityType,
  LoreSagaMember,
  LoreWorldSettings,
} from '../../../domains/lorekeeper';
import { LOREKEEPER_PANES } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useLocale } from '../../../lib/i18n';
import { LoreWikiPane } from './LoreWikiPane';
import { LoreRelationshipsPane } from './LoreRelationshipsPane';
import { LoreChroniclePane } from './LoreChroniclePane';
import { LoreCanvasPane } from './LoreCanvasPane';
import { LoreNotesPane } from './LoreNotesPane';
import { LoreWorldSettingsBar } from './LoreWorldSettingsBar';
import './lorekeeper-craft.css';

const PANE_ICON: Record<LorekeeperPaneId, typeof BookOpen> = {
  wiki: BookOpen,
  relationships: CirclesThree,
  chronicle: ClockCounterClockwise,
  canvas: SquaresFour,
  notes: NotePencil,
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
  const { t } = useLocale();
  const [active, setActive] = useState<LorekeeperPaneId>(pane);
  const [isGm, setIsGm] = useState(false);
  const [categories, setCategories] = useState<LoreCategory[]>([]);
  const [entityTypes, setEntityTypes] = useState<LoreEntityType[]>([]);
  const [relationTypes, setRelationTypes] = useState<string[]>([]);
  const [worldSettings, setWorldSettings] = useState<LoreWorldSettings | null>(null);
  const [members, setMembers] = useState<LoreSagaMember[]>([]);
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
        setWorldSettings(boot.worldSettings ?? null);
        setMembers(boot.members ?? []);
        setIsGm(boot.access.isGm);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t('workspace.lore.loadError'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId, t]);

  const changePane = (next: LorekeeperPaneId) => {
    setActive(next);
    onPaneChange?.(next);
  };

  if (loading) {
    return (
      <div className="p-4 text-sm text-muted-foreground" role="status" aria-live="polite" data-lorekeeper-loading>
        {t('workspace.lore.loading')}
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3 p-4" data-lorekeeper-error role="alert">
        <p className="text-sm text-destructive">{error}</p>
        <Button type="button" variant="outline" onClick={() => window.location.reload()}>
          {t('workspace.lore.retry')}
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
        onValueChange={(v) => changePane(v as LorekeeperPaneId)}
        className="@container w-full min-w-0"
      >
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 @[40rem]:grid-cols-5">
          {LOREKEEPER_PANES.map((id) => {
            const Icon = PANE_ICON[id];
            const paneLabel = t(`workspace.lore.panes.${id}`);
            return (
              <TabsTrigger
                key={id}
                value={id}
                className="min-h-11 gap-1.5"
                data-lorekeeper-pane={id}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{paneLabel}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {worldSettings ? (
        <LoreWorldSettingsBar
          sagaPublicId={sagaPublicId}
          worldSettings={worldSettings}
          onChange={setWorldSettings}
        />
      ) : null}

      {active === 'wiki' ? (
        <LoreWikiPane
          sagaPublicId={sagaPublicId}
          categories={categories}
          entityTypes={entityTypes}
          isGm={isGm}
          members={members}
          onCategoriesChange={setCategories}
          onEntityTypesChange={setEntityTypes}
        />
      ) : null}
      {active === 'relationships' ? (
        <LoreRelationshipsPane
          sagaPublicId={sagaPublicId}
          relationTypes={relationTypes}
          isGm={isGm}
        />
      ) : null}
      {active === 'chronicle' ? (
        <LoreChroniclePane sagaPublicId={sagaPublicId} isGm={isGm} />
      ) : null}
      {active === 'canvas' ? <LoreCanvasPane sagaPublicId={sagaPublicId} isGm={isGm} /> : null}
      {active === 'notes' ? <LoreNotesPane sagaPublicId={sagaPublicId} isGm={isGm} /> : null}
    </div>
  );
}
