/**
 * AtlasThreeStreetPropsPanel — 6 placeable street props (lantern, fountain, bench,
 * market_stall, roadside_tree, hedge) with single dry placement & along-road verge
 * placement (#1500 / #1485 Slice 2).
 * Location: src/app/world/atlas/unified/AtlasThreeStreetPropsPanel.tsx
 */
import type { ComponentType } from 'react';
import {
  Armchair,
  Check,
  Drop,
  Lamp,
  Plant,
  Storefront,
  Tree,
  type IconProps,
} from '@phosphor-icons/react';
import {
  ATLAS_STREET_PROP_KINDS,
  type AtlasStreetPropKind,
} from '../../../../domains/world/atlas';
import type { AtlasStreetPropSide, AtlasThreeZonePropsController } from './useAtlasThreeZoneAndProps';

const PROP_META: Readonly<Record<AtlasStreetPropKind, { readonly Icon: ComponentType<IconProps>; readonly key: string }>> = {
  lantern: { Icon: Lamp, key: 'editors.atlas.props.lantern' },
  fountain: { Icon: Drop, key: 'editors.atlas.props.fountain' },
  bench: { Icon: Armchair, key: 'editors.atlas.props.bench' },
  market_stall: { Icon: Storefront, key: 'editors.atlas.props.marketStall' },
  roadside_tree: { Icon: Tree, key: 'editors.atlas.props.roadsideTree' },
  hedge: { Icon: Plant, key: 'editors.atlas.props.hedge' },
};

export function AtlasThreeStreetPropsPanel({
  controller,
  t,
}: {
  readonly controller: AtlasThreeZonePropsController;
  readonly t: (key: string) => string;
}) {
  const sides: readonly AtlasStreetPropSide[] = ['left', 'both', 'right'];
  const sideLabel = (s: AtlasStreetPropSide) =>
    s === 'left'
      ? t('editors.atlas.props.sideLeft')
      : s === 'right'
        ? t('editors.atlas.props.sideRight')
        : t('editors.atlas.props.sideBoth');

  return (
    <div
      data-atlas-prop-panel
      className="space-y-2.5 rounded-lg border border-border bg-background/70 p-2.5"
    >
      <div className="flex items-center gap-1.5">
        <Lamp className="size-4 shrink-0 text-primary" weight="regular" aria-hidden />
        <p className="text-xs font-bold">{t('editors.atlas.props.title')}</p>
      </div>
      <p className="text-[10px] leading-snug text-muted-foreground">{t('editors.atlas.props.hint')}</p>

      <div className="grid grid-cols-2 gap-1.5">
        {ATLAS_STREET_PROP_KINDS.map((kind) => {
          const { Icon, key } = PROP_META[kind];
          const active = controller.propKind === kind;
          return (
            <button
              key={kind}
              type="button"
              data-atlas-prop-kind={kind}
              aria-pressed={active}
              className={`flex min-h-11 min-w-0 items-center gap-1.5 rounded-md border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
              }`}
              onClick={() => controller.setPropKind(kind)}
            >
              <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
              <span className="truncate">{t(key)}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {(['single', 'along_road'] as const).map((mode) => {
          const active = controller.propMode === mode;
          return (
            <button
              key={mode}
              type="button"
              data-atlas-prop-mode={mode}
              aria-pressed={active}
              className={`flex min-h-11 items-center justify-center rounded-md border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
              }`}
              onClick={() => controller.setPropMode(mode)}
            >
              {mode === 'single' ? t('editors.atlas.props.modeSingle') : t('editors.atlas.props.modeAlongRoad')}
            </button>
          );
        })}
      </div>

      {controller.propMode === 'along_road' ? (
        <div className="grid grid-cols-3 gap-1">
          {sides.map((s) => {
            const active = controller.propSide === s;
            return (
              <button
                key={s}
                type="button"
                data-atlas-prop-side={s}
                aria-pressed={active}
                className={`flex min-h-11 items-center justify-center rounded-md border px-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
                }`}
                onClick={() => controller.setPropSide(s)}
              >
                {sideLabel(s)}
              </button>
            );
          })}
        </div>
      ) : null}

      <button
        type="button"
        data-atlas-prop-line-commit
        className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border border-primary bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground"
        onClick={() => controller.commitPropsAlongLatestRoad()}
      >
        <Check className="size-4 shrink-0" weight="bold" aria-hidden />
        <span>{t('editors.atlas.props.applyLatestRoad')}</span>
      </button>

      {controller.propFeedback?.kind === 'props_committed' ? (
        <p data-atlas-prop-feedback className="rounded-md border border-border/70 bg-card/80 px-2 py-1 font-mono text-[11px]">
          {t('editors.atlas.props.statusPlaced')}: {controller.propFeedback.primaryCount}
        </p>
      ) : controller.propFeedback?.kind === 'empty' ? (
        <p data-atlas-prop-feedback className="rounded-md border border-border/70 bg-card/80 px-2 py-1 font-mono text-[11px]">
          {t('editors.atlas.props.statusEmpty')}
        </p>
      ) : null}
    </div>
  );
}
