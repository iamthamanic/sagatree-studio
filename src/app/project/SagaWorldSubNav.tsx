/**
 * SagaWorldSubNav — Welt content subtabs (Karte / NPCs / items / quests / lore).
 * Location: src/app/project/SagaWorldSubNav.tsx
 */
import type { ComponentType } from 'react';
import {
  pathSectionForWorldSub,
  resolveSagaWorldSub,
  type SagaWorldSubId,
} from '../../domains/project/contracts/saga-workspace-nav';
import {
  SagaAtlasIcon,
  SagaInventoryIcon,
  SagaLorekeeperIcon,
  SagaNpcCreatureIcon,
  SagaQuestIcon,
  type SagaIconProps,
} from '../../shared/ui';
import { Tabs, TabsList, TabsTrigger } from '../../shared/ui/tabs';
import { useLocale } from '../../lib/i18n';
import type { SagaSectionId } from '../shell';
import { pathForSagaSection } from '../shell';

const WORLD_TABS: readonly {
  id: SagaWorldSubId;
  labelKey:
    | 'sagaSession.project.worldNav.map'
    | 'sagaSession.project.worldNav.npcCreatures'
    | 'sagaSession.project.worldNav.items'
    | 'sagaSession.project.worldNav.quests'
    | 'sagaSession.project.worldNav.lore';
  icon: ComponentType<SagaIconProps>;
}[] = [
  { id: 'map', labelKey: 'sagaSession.project.worldNav.map', icon: SagaAtlasIcon },
  { id: 'npc-creatures', labelKey: 'sagaSession.project.worldNav.npcCreatures', icon: SagaNpcCreatureIcon },
  { id: 'items', labelKey: 'sagaSession.project.worldNav.items', icon: SagaInventoryIcon },
  { id: 'quests', labelKey: 'sagaSession.project.worldNav.quests', icon: SagaQuestIcon },
  { id: 'lore', labelKey: 'sagaSession.project.worldNav.lore', icon: SagaLorekeeperIcon },
];

export type SagaWorldSubNavProps = {
  sagaPublicId: string;
  active: SagaSectionId;
  onNavigate: (view: string) => void;
};

export function SagaWorldSubNav({
  sagaPublicId,
  active,
  onNavigate,
}: SagaWorldSubNavProps) {
  const { t } = useLocale();
  const sub = resolveSagaWorldSub(active) ?? 'map';

  return (
    <Tabs
      value={sub}
      onValueChange={(value) => {
        const next = value as SagaWorldSubId;
        onNavigate(pathForSagaSection(sagaPublicId, pathSectionForWorldSub(next)));
      }}
      className="@container w-full min-w-0"
      data-saga-world-subnav
    >
      <TabsList className="grid h-auto w-full max-w-full min-w-0 grid-cols-2 gap-1 @[36rem]:grid-cols-3 @[48rem]:grid-cols-5">
        {WORLD_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              className="min-h-11 min-w-0 max-w-full gap-1.5 px-2 text-xs sm:text-sm"
              data-saga-world-sub={tab.id}
              onClick={() => {
                onNavigate(pathForSagaSection(sagaPublicId, pathSectionForWorldSub(tab.id)));
              }}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{t(tab.labelKey)}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
