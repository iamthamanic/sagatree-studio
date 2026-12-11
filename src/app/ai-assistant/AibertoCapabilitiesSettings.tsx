/**
 * AibertoCapabilitiesSettings — visualize + toggle Aiberto tool registry & nav routes.
 * Location: src/app/ai-assistant/AibertoCapabilitiesSettings.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Books,
  Compass,
  Cube,
  GlobeHemisphereWest,
  MapTrifold,
  Notebook,
  Plugs,
  Sparkle,
  UserCircle,
  UsersThree,
} from '@phosphor-icons/react';
import { Badge } from '../../shared/ui/badge';
import { Button } from '../../shared/ui/button';
import { Switch } from '../../shared/ui/switch';
import {
  AIBERTO_CAPABILITY_GROUPS,
  AIBERTO_NAV_ROUTE_EXAMPLES,
  type AibertoCapabilityGroupId,
  type AibertoCatalogToolId,
  type AibertoNavRouteGroupId,
} from './aiberto-tool-catalog';
import {
  patchAibertoPrefs,
  readAibertoPrefs,
  subscribeAibertoPrefs,
  type AibertoPrefs,
} from './aiberto-prefs';

const GROUP_ICON: Record<AibertoCapabilityGroupId, typeof Sparkle> = {
  rulebook: Books,
  characters: UserCircle,
  items: Cube,
  npcs: UsersThree,
  looks: Sparkle,
  worlds: GlobeHemisphereWest,
  adventures: MapTrifold,
  lore: Notebook,
  navigation: Compass,
  mcp: Plugs,
};

function groupToolIds(groupId: AibertoCapabilityGroupId): AibertoCatalogToolId[] {
  const g = AIBERTO_CAPABILITY_GROUPS.find((x) => x.id === groupId);
  return g ? g.tools.map((t) => t.id) : [];
}

export function AibertoCapabilitiesSettings() {
  const [prefs, setPrefs] = useState<AibertoPrefs>(() => readAibertoPrefs());

  useEffect(() => subscribeAibertoPrefs(() => setPrefs(readAibertoPrefs())), []);

  const disabledTools = useMemo(() => new Set(prefs.disabledToolIds), [prefs.disabledToolIds]);
  const disabledNav = useMemo(
    () => new Set(prefs.disabledNavRouteGroups),
    [prefs.disabledNavRouteGroups],
  );

  const enabledCount = useMemo(() => {
    let total = 0;
    let on = 0;
    for (const g of AIBERTO_CAPABILITY_GROUPS) {
      for (const t of g.tools) {
        total += 1;
        if (!disabledTools.has(t.id)) on += 1;
      }
    }
    return { on, total };
  }, [disabledTools]);

  const setToolEnabled = (toolId: AibertoCatalogToolId, enabled: boolean) => {
    const next = new Set(prefs.disabledToolIds);
    if (enabled) next.delete(toolId);
    else next.add(toolId);
    patchAibertoPrefs({ disabledToolIds: [...next] });
  };

  const setGroupEnabled = (groupId: AibertoCapabilityGroupId, enabled: boolean) => {
    const ids = groupToolIds(groupId);
    if (ids.length === 0) return;
    const next = new Set(prefs.disabledToolIds);
    for (const id of ids) {
      if (enabled) next.delete(id);
      else next.add(id);
    }
    patchAibertoPrefs({ disabledToolIds: [...next] });
  };

  const setNavGroupEnabled = (groupId: AibertoNavRouteGroupId, enabled: boolean) => {
    const next = new Set(prefs.disabledNavRouteGroups);
    if (enabled) next.delete(groupId);
    else next.add(groupId);
    patchAibertoPrefs({ disabledNavRouteGroups: [...next] });
  };

  const enableAll = () =>
    patchAibertoPrefs({ disabledToolIds: [], disabledNavRouteGroups: [] });

  const disableAllTools = () => {
    const all: AibertoCatalogToolId[] = [];
    for (const g of AIBERTO_CAPABILITY_GROUPS) {
      for (const t of g.tools) all.push(t.id);
    }
    patchAibertoPrefs({ disabledToolIds: all });
  };

  return (
    <div className="space-y-5" data-aiberto-capabilities-settings>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">Fähigkeiten & Registry</p>
          <p className="text-xs text-muted-foreground">
            Alles, was Aiberto in der App bedienen und lesen kann — standardmäßig an. Ausgeschaltete
            Tools fehlen im Harness und werden vom Host abgelehnt.
          </p>
          <p className="text-xs text-cyan-600 dark:text-cyan-400">
            Aktiv: {enabledCount.on} / {enabledCount.total} Tools
            {disabledNav.size > 0 ? ` · ${disabledNav.size} Routen-Gruppen aus` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-11" onClick={enableAll}>
            Alles an
          </Button>
          <Button type="button" variant="ghost" className="h-11" onClick={disableAllTools}>
            Tools aus
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        {AIBERTO_CAPABILITY_GROUPS.map((group) => {
          const Icon = GROUP_ICON[group.id];
          const toolIds = group.tools.map((t) => t.id);
          const enabledInGroup = toolIds.filter((id) => !disabledTools.has(id)).length;
          const groupOn = toolIds.length > 0 && enabledInGroup === toolIds.length;
          const groupMixed = toolIds.length > 0 && enabledInGroup > 0 && !groupOn;

          return (
            <section
              key={group.id}
              className="overflow-hidden rounded-2xl border border-border/80 bg-card/60 shadow-sm"
              data-aiberto-capability-group={group.id}
            >
              <div className="flex items-start justify-between gap-3 border-b border-border/60 px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <Icon size={18} weight="regular" aria-hidden />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-foreground">{group.labelDe}</h3>
                      {group.external ? (
                        <Badge variant="outline" className="text-[10px]">
                          Extern
                        </Badge>
                      ) : null}
                      {groupMixed ? (
                        <Badge variant="outline" className="text-[10px] text-amber-600">
                          Teilweise
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">{group.descriptionDe}</p>
                  </div>
                </div>
                {toolIds.length > 0 ? (
                  <Switch
                    checked={groupOn}
                    onCheckedChange={(on) => setGroupEnabled(group.id, on)}
                    aria-label={`${group.labelDe} Gruppe umschalten`}
                  />
                ) : null}
              </div>

              {group.external ? (
                <div className="px-4 py-3 text-xs text-muted-foreground">
                  MCP läuft außerhalb des Hosts (Cursor / Claude Desktop o. Ä.). Host-Tools oben
                  steuern die In-App-Bedienung.
                </div>
              ) : (
                <ul className="divide-y divide-border/50">
                  {group.tools.map((tool) => {
                    const on = !disabledTools.has(tool.id);
                    return (
                      <li
                        key={tool.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm text-foreground">{tool.labelDe}</p>
                          <p className="truncate font-mono text-[10px] text-muted-foreground">
                            {tool.id}
                          </p>
                          <p className="text-xs text-muted-foreground">{tool.descriptionDe}</p>
                        </div>
                        <Switch
                          checked={on}
                          onCheckedChange={(v) => setToolEnabled(tool.id, v)}
                          aria-label={`${tool.labelDe} umschalten`}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}

              {group.id === 'navigation' ? (
                <div className="border-t border-border/60 bg-muted/20 px-4 py-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Allowlist-Routen
                  </p>
                  <ul className="space-y-2">
                    {AIBERTO_NAV_ROUTE_EXAMPLES.map((route) => {
                      const on = !disabledNav.has(route.groupId);
                      return (
                        <li
                          key={route.groupId}
                          className="flex items-start justify-between gap-3 rounded-xl border border-border/50 bg-background/50 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm text-foreground">{route.labelDe}</p>
                            <p className="font-mono text-[10px] text-cyan-600 dark:text-cyan-400">
                              {route.example}
                            </p>
                            <p className="text-xs text-muted-foreground">{route.descriptionDe}</p>
                          </div>
                          <Switch
                            checked={on}
                            disabled={disabledTools.has('app.navigate')}
                            onCheckedChange={(v) => setNavGroupEnabled(route.groupId, v)}
                            aria-label={`Route ${route.labelDe} umschalten`}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}
