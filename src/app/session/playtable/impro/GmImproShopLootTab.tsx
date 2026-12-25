/**
 * GmImproShopLootTab — Shop/Tavern & Loot sub-panel for GmQuickImproToolbox (TOOL-02).
 * Location: src/app/session/playtable/impro/GmImproShopLootTab.tsx
 */
import { Storefront, TreasureChest } from '@phosphor-icons/react';
import { Badge } from '../../../../shared/ui/badge';
import { Button } from '../../../../shared/ui/button';
import { TabsContent } from '../../../../shared/ui/tabs';
import type {
  DangerTierLootResult,
  LootDangerTier,
  ShopOrTavernResult,
} from '../../../../domains/world/live-tools';
import { useLocale } from '../../../../lib/i18n';

export type GmImproShopLootTabProps = {
  readonly shopMode: 'shop' | 'loot';
  readonly onShopModeChange: (mode: 'shop' | 'loot') => void;
  readonly lootTier: LootDangerTier;
  readonly onLootTierChange: (tier: LootDangerTier) => void;
  readonly shopResult: ShopOrTavernResult;
  readonly lootResult: DangerTierLootResult;
  readonly onGenerate: () => void;
};

export function GmImproShopLootTab({
  shopMode,
  onShopModeChange,
  lootTier,
  onLootTierChange,
  shopResult,
  lootResult,
  onGenerate,
}: GmImproShopLootTabProps) {
  const { t } = useLocale();

  return (
    <TabsContent
      value="shop"
      forceMount
      className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
      data-impro-panel="shop"
    >
      <div className="flex flex-col gap-1.5 @[240px]:flex-row" role="group">
        <Button
          type="button"
          size="sm"
          aria-pressed={shopMode === 'shop'}
          variant={shopMode === 'shop' ? 'default' : 'outline'}
          className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
          onClick={() => onShopModeChange('shop')}
        >
          <Storefront className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          <span className="truncate">{t('common.liveTools.gm.shop.modeShop')}</span>
        </Button>
        <Button
          type="button"
          size="sm"
          aria-pressed={shopMode === 'loot'}
          variant={shopMode === 'loot' ? 'default' : 'outline'}
          className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
          onClick={() => onShopModeChange('loot')}
        >
          <TreasureChest className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          <span className="truncate">{t('common.liveTools.gm.shop.modeLoot')}</span>
        </Button>
      </div>

      {shopMode === 'loot' ? (
        <div className="grid grid-cols-2 gap-1 @[320px]:grid-cols-4" role="group">
          {(['low', 'standard', 'high', 'boss'] as const).map((tier) => (
            <Button
              key={tier}
              type="button"
              size="sm"
              aria-pressed={lootTier === tier}
              variant={lootTier === tier ? 'default' : 'outline'}
              className="min-h-11 px-1.5 text-xs"
              onClick={() => onLootTierChange(tier)}
            >
              <span className="truncate">
                {t(
                  tier === 'low'
                    ? 'common.liveTools.gm.shop.tierLow'
                    : tier === 'standard'
                      ? 'common.liveTools.gm.shop.tierStandard'
                      : tier === 'high'
                        ? 'common.liveTools.gm.shop.tierHigh'
                        : 'common.liveTools.gm.shop.tierBoss',
                )}
              </span>
            </Button>
          ))}
        </div>
      ) : null}

      <div className="rounded-md border border-border bg-background p-2.5 text-xs">
        {shopMode === 'shop' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-foreground">{shopResult.venueName}</p>
              <Badge variant="outline" className="text-xs">
                {shopResult.venueKind}
              </Badge>
            </div>
            <p className="mt-1 text-muted-foreground">{shopResult.atmosphere}</p>
            <ul className="mt-2 space-y-1">
              {shopResult.stock.map((entry, idx) => (
                <li
                  key={`${entry.name}-${idx}`}
                  className="flex items-center justify-between gap-2 border-t border-border/60 pt-1"
                >
                  <span className="min-w-0 truncate text-foreground">
                    {entry.name}
                    {entry.fromWorldCatalog ? (
                      <span className="ml-1 inline-flex rounded bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-foreground">
                        {t('common.liveTools.gm.shop.catalogBadge')}
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 font-mono text-xs font-semibold text-foreground">
                    {entry.price} {entry.currencyLabel}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="font-bold text-foreground">
              {lootResult.currencyAmount} {lootResult.currencyLabel}
            </p>
            <ul className="mt-2 space-y-1">
              {lootResult.items.map((item, idx) => (
                <li
                  key={`${item.name}-${idx}`}
                  className="flex items-center justify-between gap-2 border-t border-border/60 pt-1"
                >
                  <span className="min-w-0 truncate text-foreground">
                    {item.quantity}× {item.name}
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    ~{item.estimatedValue} {item.currencyLabel}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full text-xs"
        onClick={onGenerate}
      >
        {t('common.liveTools.gm.shop.generate')}
      </Button>
    </TabsContent>
  );
}
