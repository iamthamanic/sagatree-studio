/**
 * GmImproEncounterTab — Encounter balance sub-panel with direct Recharts bar chart (TOOL-02).
 * Location: src/app/session/playtable/impro/GmImproEncounterTab.tsx
 */
import { Sword } from '@phosphor-icons/react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '../../../../shared/ui/badge';
import { Input } from '../../../../shared/ui/input';
import { Label } from '../../../../shared/ui/label';
import { TabsContent } from '../../../../shared/ui/tabs';
import type { EncounterBalanceResult } from '../../../../domains/world/live-tools';
import { useLocale } from '../../../../lib/i18n';
import {
  SELECT_CLS,
  TOOLTIP_STYLE,
  TOOLTIP_TEXT_STYLE,
  enemyRoleLabelKey,
} from './impro-helpers';

export type EncounterChartDatum = {
  readonly id: string;
  readonly name: string;
  readonly power: number;
  readonly fill: string;
};

export type GmImproEncounterTabProps = {
  readonly active: boolean;
  readonly partyCount: string;
  readonly onPartyCountChange: (value: string) => void;
  readonly partyLevel: string;
  readonly onPartyLevelChange: (value: string) => void;
  readonly enemyCount: string;
  readonly onEnemyCountChange: (value: string) => void;
  readonly enemyLevel: string;
  readonly onEnemyLevelChange: (value: string) => void;
  readonly enemyRole: 'standard' | 'elite' | 'boss';
  readonly onEnemyRoleChange: (role: 'standard' | 'elite' | 'boss') => void;
  readonly encounterResult: EncounterBalanceResult;
  readonly encounterChartData: readonly EncounterChartDatum[];
};

export function GmImproEncounterTab({
  active,
  partyCount,
  onPartyCountChange,
  partyLevel,
  onPartyLevelChange,
  enemyCount,
  onEnemyCountChange,
  enemyLevel,
  onEnemyLevelChange,
  enemyRole,
  onEnemyRoleChange,
  encounterResult,
  encounterChartData,
}: GmImproEncounterTabProps) {
  const { locale, t } = useLocale();

  return (
    <TabsContent
      value="encounter"
      forceMount
      className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
      data-impro-panel="encounter"
    >
      <div className="grid grid-cols-1 gap-2 @[260px]:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="impro-party-count" className="text-xs">
            {t('common.liveTools.gm.encounter.partyCount')}
          </Label>
          <Input
            id="impro-party-count"
            type="number"
            min={1}
            max={20}
            value={partyCount}
            onChange={(e) => onPartyCountChange(e.target.value)}
            className="min-h-11 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="impro-party-level" className="text-xs">
            {t('common.liveTools.gm.encounter.partyLevel')}
          </Label>
          <Input
            id="impro-party-level"
            type="number"
            min={1}
            max={20}
            value={partyLevel}
            onChange={(e) => onPartyLevelChange(e.target.value)}
            className="min-h-11 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="impro-enemy-count" className="text-xs">
            {t('common.liveTools.gm.encounter.enemyCount')}
          </Label>
          <Input
            id="impro-enemy-count"
            type="number"
            min={1}
            max={40}
            value={enemyCount}
            onChange={(e) => onEnemyCountChange(e.target.value)}
            className="min-h-11 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="impro-enemy-level" className="text-xs">
            {t('common.liveTools.gm.encounter.enemyLevel')}
          </Label>
          <Input
            id="impro-enemy-level"
            type="number"
            min={1}
            max={20}
            value={enemyLevel}
            onChange={(e) => onEnemyLevelChange(e.target.value)}
            className="min-h-11 text-xs"
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="impro-enemy-role" className="text-xs">
          {t('common.liveTools.gm.encounter.enemyRole')}
        </Label>
        <select
          id="impro-enemy-role"
          value={enemyRole}
          onChange={(e) => onEnemyRoleChange(e.target.value as 'standard' | 'elite' | 'boss')}
          className={SELECT_CLS}
        >
          {(['standard', 'elite', 'boss'] as const).map((role) => (
            <option key={role} value={role}>
              {t(enemyRoleLabelKey(role))}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-md border border-border bg-background p-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-bold text-foreground">
            <Sword className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
            {locale === 'en' ? encounterResult.labelEn : encounterResult.labelDe}
          </span>
          <Badge
            variant={encounterResult.difficulty === 'deadly' ? 'destructive' : 'secondary'}
            className="font-mono text-xs"
          >
            {encounterResult.ratio}×
          </Badge>
        </div>
        <div
          className="mt-2 h-24 w-full min-w-0"
          data-impro-encounter-chart
          role="img"
          aria-label={`${t('common.liveTools.gm.encounter.partyBar')}: ${encounterResult.partyPower}, ${t('common.liveTools.gm.encounter.enemyBar')}: ${encounterResult.enemyPower} (${encounterResult.ratio}×)`}
        >
          {active ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={150} minHeight={96}>
              <BarChart
                data={[...encounterChartData]}
                layout="vertical"
                margin={{ top: 4, right: 12, bottom: 4, left: 4 }}
              >
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={60}
                  tick={{ fontSize: 12, fill: 'var(--foreground)' }}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  itemStyle={TOOLTIP_TEXT_STYLE}
                  labelStyle={TOOLTIP_TEXT_STYLE}
                  cursor={{ fill: 'var(--muted)', opacity: 0.35 }}
                />
                <Bar dataKey="power" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                  {encounterChartData.map((entry) => (
                    <Cell key={entry.id} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : null}
        </div>
        <p className="mt-1 text-muted-foreground">
          {locale === 'en' ? encounterResult.recommendationEn : encounterResult.recommendationDe}
        </p>
      </div>
    </TabsContent>
  );
}
