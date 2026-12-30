/**
 * ItemLibraryCard — list/grid row for a Library Items definition (#138/#140).
 * Resolves thumbnail2d assetKey when present; otherwise type/icon fallback.
 * Surfaces Setting, Slot/Typ, Interaction, Dyeable, 3D, and Rule-Template chips.
 * Corner ⋮ is always available (copy ID / fork personal / archive when allowed).
 * Location: src/app/library/items/ItemLibraryCard.tsx
 */
import { useCallback, useState } from 'react';
import {
  Archive,
  Copy,
  CopySimple,
  Cube,
  Palette,
} from '@phosphor-icons/react';
import type { ItemDefinition } from '../../../domains/items';
import type { EquipmentSlot } from '../../../domains/character/inventory-v2';
import {
  hasItem3dAssetReference,
  isItemRuleTemplate,
  librarySourceFromOrigin,
  normalizeItemDefinition,
} from '../../../domains/items';
import { InventoryItemThumb } from '../../character';
import { Badge } from '../../../shared/ui/badge';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';
import { useItemThumbnailSrc } from '../../items';
import {
  type ItemLibraryViewMode,
} from './itemLibraryLabels';
import {
  copyPublicIdMenuLabel,
  EntityBrowserCornerMenuPortal,
  EntityBrowserCornerMenuTrigger,
  type EntityBrowserCornerMenuAnchor,
} from '../EntityBrowserCornerMenu';
import { copyLibraryField } from '../copyLibraryField';
import {
  SAGATREE_NATIVE_BADGE_CLASS,
  SAGATREE_NATIVE_BADGE_LABEL,
} from '../libraryNativeBadge';

export interface ItemLibraryCardProps {
  definition: ItemDefinition;
  viewMode: ItemLibraryViewMode;
  onOpen: () => void;
  /** Fork to personal — offered for Core/World/Personal. */
  onDuplicate?: () => void;
  /** Soft-delete — Personal/World only. */
  onArchive?: () => void;
  busy?: boolean;
}

function thumbSlot(definition: ItemDefinition): EquipmentSlot {
  const first = definition.equipSlots?.[0];
  if (first === 'mainHand' || first === 'offHand') return 'mainHand';
  if (first === 'torsoOuter' || first === 'torsoInner' || first === 'head' || first === 'feet') return 'torsoOuter';
  return 'special';
}

function metaLine(definition: ItemDefinition, t: ReturnType<typeof useLocale>['t']): string {
  const normalized = normalizeItemDefinition(definition);
  const contexts = (normalized.contexts ?? [])
    .slice(0, 2)
    .map((ctx) => t(`libraryItems.items.context.${ctx}`))
    .filter(Boolean);
  return contexts.join(' · ');
}

function mechanicsHint(definition: ItemDefinition, t: ReturnType<typeof useLocale>['t']): string | null {
  const bits: string[] = [];
  if (definition.damage) bits.push(definition.damage);
  if (definition.protection != null) {
    bits.push(t('libraryItems.items.card.protection', { value: definition.protection }));
  }
  if (definition.containerCapacity != null) {
    bits.push(t('libraryItems.items.card.capacity', { value: definition.containerCapacity }));
  }
  if (bits.length === 0) return null;
  return bits.join(' · ');
}

export function ItemLibraryCard({
  definition,
  viewMode,
  onOpen,
  onDuplicate,
  onArchive,
  busy = false,
}: ItemLibraryCardProps) {
  const { t } = useLocale();
  const normalized = normalizeItemDefinition(definition);
  const source = librarySourceFromOrigin(normalized.origin);
  const isRuleTemplate = isItemRuleTemplate(normalized);
  const isNativeCatalog = source === 'core' || source === 'standard';
  const sourceLabel = isRuleTemplate
    ? t('libraryItems.items.source.core')
    : isNativeCatalog
      ? SAGATREE_NATIVE_BADGE_LABEL
      : t(`libraryItems.items.source.${source}`);
  const mechanics = mechanicsHint(normalized, t);
  const isGrid = viewMode === 'grid';
  const assetSrc = useItemThumbnailSrc(normalized.assetKey);
  const publicId = normalized.publicId;
  const menuKey = publicId || normalized.id;
  const [menuAnchor, setMenuAnchor] = useState<EntityBrowserCornerMenuAnchor | null>(null);

  const kindLabel = normalized.kindKey
    ? t(`libraryItems.items.kind.${normalized.kindKey}`)
    : normalized.type;
  const slotLabel = normalized.wearableSlot
    ? t(`libraryItems.items.slot.${normalized.wearableSlot}`)
    : null;
  const interactionLabel = normalized.interactionKind
    ? t(`libraryItems.items.interaction.${normalized.interactionKind}`)
    : null;
  const settingLabels = (normalized.settingTags ?? [])
    .map((tag) => t(`libraryItems.items.setting.${tag}`))
    .filter(Boolean);
  const dyeable = normalized.dyeProfile?.dyeable === true;
  const dyeHex = normalized.dyeProfile?.defaultHex;
  const is3d = hasItem3dAssetReference(normalized);
  const contextLine = metaLine(normalized, t);

  const toggleMenu = useCallback(
    (rect: DOMRect, triggerEl: HTMLElement) => {
      setMenuAnchor((prev) =>
        prev?.menuKey === menuKey && prev.triggerEl === triggerEl
          ? null
          : { menuKey, top: rect.bottom + 4, left: rect.right - 224, triggerEl },
      );
    },
    [menuKey],
  );

  return (
    <div
      className={cn(
        'group relative w-full min-h-11 rounded-lg border border-border bg-card text-left transition-colors',
        'hover:border-[#DBA038] hover:bg-muted/40',
        isGrid ? 'flex flex-col gap-2 p-3' : 'flex items-center gap-3 p-2.5 sm:p-3',
      )}
      data-item-library-card={normalized.id}
      data-item-source={source}
      data-item-rule-template={isRuleTemplate ? 'true' : 'false'}
    >
      <div
        className="absolute right-2 top-2 z-10"
        data-entity-browser-corner-action
      >
        <EntityBrowserCornerMenuTrigger
          compact
          busy={busy}
          label={t('libraryItems.common.actionsFor', { name: normalized.name })}
          menuKey={menuKey}
          open={menuAnchor?.menuKey === menuKey}
          onToggle={toggleMenu}
          dataAttr="library-item-menu"
        />
      </div>

      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'flex min-w-0 flex-1 gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary',
          isGrid && 'flex-col gap-2',
        )}
        aria-label={`${normalized.name}, ${sourceLabel}`}
      >
        <div
          className={cn(
            'shrink-0 overflow-hidden rounded-md border border-border/70 bg-muted/50',
            isGrid ? 'aspect-square w-full' : 'size-12 sm:size-14',
          )}
        >
          <InventoryItemThumb
            slot={thumbSlot(normalized)}
            definition={normalized}
            assetSrc={assetSrc}
            alt={t('libraryItems.items.card.thumbAlt', { name: normalized.name })}
            className="size-full"
          />
        </div>

        <div className={cn('min-w-0 flex-1 pr-10', isGrid ? 'space-y-1.5' : 'space-y-1')}>
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-sm font-medium leading-snug sm:text-base">
              {normalized.name}
            </h3>
            <Badge
              variant="outline"
              className={cn(
                'shrink-0 text-[10px] shadow-none sm:text-xs',
                isRuleTemplate
                  ? 'border-[#C48828]/70 text-[#7A510C] dark:border-[#DBA038]/60 dark:text-[#DBA038]'
                  : isNativeCatalog && SAGATREE_NATIVE_BADGE_CLASS,
              )}
            >
              {sourceLabel}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {settingLabels.map((setting) => (
              <Badge
                key={setting}
                variant="secondary"
                className="px-1.5 py-0 text-[10px] font-medium shadow-none sm:text-[11px]"
              >
                {setting}
              </Badge>
            ))}
            <Badge
              variant="outline"
              className="px-1.5 py-0 text-[10px] font-normal shadow-none sm:text-[11px]"
            >
              {slotLabel ? `${kindLabel} · ${slotLabel}` : kindLabel}
            </Badge>
            {interactionLabel ? (
              <Badge
                variant="outline"
                className="border-primary/40 px-1.5 py-0 text-[10px] font-normal text-primary shadow-none dark:border-[var(--chart-3)]/40 dark:text-[var(--chart-3)] sm:text-[11px]"
                data-item-interaction-chip={normalized.interactionKind}
              >
                {interactionLabel}
              </Badge>
            ) : null}
            {dyeable ? (
              <Badge
                variant="outline"
                className="gap-1 px-1.5 py-0 text-[10px] font-normal shadow-none sm:text-[11px]"
                data-item-dyeable-chip
              >
                {dyeHex ? (
                  <span
                    className="inline-block size-2.5 rounded-full border border-border"
                    style={{ backgroundColor: dyeHex }}
                    aria-hidden="true"
                  />
                ) : (
                  <Palette className="size-3" aria-hidden="true" />
                )}
                {t('libraryItems.items.card.dyeable')}
              </Badge>
            ) : null}
            {is3d ? (
              <Badge
                variant="outline"
                className="gap-1 border-primary/50 px-1.5 py-0 font-mono text-[10px] font-medium text-primary shadow-none dark:border-[var(--chart-3)]/50 dark:text-[var(--chart-3)] sm:text-[11px]"
                data-item-3d-chip
              >
                <Cube className="size-3" aria-hidden="true" />
                {t('libraryItems.items.card.badge3d')}
              </Badge>
            ) : null}
          </div>

          {contextLine || mechanics ? (
            <p className="truncate text-[11px] text-muted-foreground sm:text-xs">
              {[contextLine, mechanics].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </div>
      </button>

      {menuAnchor ? (
        <EntityBrowserCornerMenuPortal
          anchor={menuAnchor}
          busy={busy}
          dataAttr="library-item-menu"
          contentDataAttr="library-item-menu-content"
          onClose={() => setMenuAnchor(null)}
          items={[
            {
              id: 'copy-id',
              label: copyPublicIdMenuLabel(t('libraryItems.items.idLabel'), publicId),
              icon: <Copy className="size-4 shrink-0" aria-hidden="true" />,
              disabled: !publicId,
              onSelect: () => void copyLibraryField(t('libraryItems.items.idLabel'), publicId ?? '', t),
            },
            ...(onDuplicate
              ? [
                  {
                    id: 'duplicate',
                    label: t('libraryItems.items.card.duplicate'),
                    icon: <CopySimple className="size-4 shrink-0" aria-hidden="true" />,
                    onSelect: onDuplicate,
                  },
                ]
              : []),
            ...(onArchive
              ? [
                  {
                    id: 'archive',
                    label: t('libraryItems.items.card.archive'),
                    icon: <Archive className="size-4 shrink-0" aria-hidden="true" />,
                    destructive: true,
                    separatorBefore: true,
                    onSelect: onArchive,
                  },
                ]
              : []),
          ]}
        />
      ) : null}
    </div>
  );
}
