/**
 * CreateWorldNodeDialog — contextual + create with ancestor preview (#719).
 * Location: src/app/world/places/CreateWorldNodeDialog.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocale } from '../../../lib/i18n';
import {
  CircleNotch
} from '@phosphor-icons/react';
import {
  BUILDING_SUBTYPES,
  COUNTRY_SUBTYPES,
  PLACE_SUBTYPES,
  ROOM_SUBTYPES,
  WORLD_NODE_KINDS,
  labelDeForKind,
  planWorldNodeCreate,
  type WorldNodeKind,
  type WorldNodeSubtype,
} from '../../../domains/world/hierarchy';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { worldPlaceService } from '../../../infrastructure/world/world-place-service';

const SUBTYPE_LABEL_KEYS: Readonly<
  Record<
    string,
    | 'worldTools.places.subtypes.kingdom'
    | 'worldTools.places.subtypes.republic'
    | 'worldTools.places.subtypes.empire'
    | 'worldTools.places.subtypes.city'
    | 'worldTools.places.subtypes.village'
    | 'worldTools.places.subtypes.wilderness'
    | 'worldTools.places.subtypes.forest'
    | 'worldTools.places.subtypes.mountain'
    | 'worldTools.places.subtypes.house'
    | 'worldTools.places.subtypes.fortress'
    | 'worldTools.places.subtypes.cave'
    | 'worldTools.places.subtypes.dungeon'
    | 'worldTools.places.subtypes.ruin'
    | 'worldTools.places.subtypes.chamber'
    | 'worldTools.places.subtypes.hall'
    | 'worldTools.places.subtypes.corridor'
  >
> = {
  kingdom: 'worldTools.places.subtypes.kingdom',
  republic: 'worldTools.places.subtypes.republic',
  empire: 'worldTools.places.subtypes.empire',
  city: 'worldTools.places.subtypes.city',
  village: 'worldTools.places.subtypes.village',
  wilderness: 'worldTools.places.subtypes.wilderness',
  forest: 'worldTools.places.subtypes.forest',
  mountain: 'worldTools.places.subtypes.mountain',
  house: 'worldTools.places.subtypes.house',
  fortress: 'worldTools.places.subtypes.fortress',
  cave: 'worldTools.places.subtypes.cave',
  dungeon: 'worldTools.places.subtypes.dungeon',
  ruin: 'worldTools.places.subtypes.ruin',
  chamber: 'worldTools.places.subtypes.chamber',
  hall: 'worldTools.places.subtypes.hall',
  corridor: 'worldTools.places.subtypes.corridor',
};

function subtypesFor(kind: WorldNodeKind): readonly string[] {
  if (kind === 'country') return COUNTRY_SUBTYPES;
  if (kind === 'place') return PLACE_SUBTYPES;
  if (kind === 'building') return BUILDING_SUBTYPES;
  if (kind === 'room') return ROOM_SUBTYPES;
  return [];
}

export type CreateWorldNodeDialogProps = {
  readonly worldProfileId: string;
  readonly canEdit: boolean;
  /** Tip place id when creating under a selected parent; null = from world root. */
  readonly parentPlaceId?: string | null;
  readonly parentKind?: WorldNodeKind | null;
  /** Suggested child kind for contextual + (defaults to continent). */
  readonly defaultChildKind?: WorldNodeKind;
  /** When set, Typ select is locked to this kind (WebGL category +). */
  readonly fixedChildKind?: WorldNodeKind | null;
  readonly onCreated?: (result: {
    readonly targetPlaceId: string;
    readonly targetMapId: string | null;
  }) => void;
  readonly onClose?: () => void;
};

export function CreateWorldNodeDialog({
  worldProfileId,
  canEdit,
  parentPlaceId = null,
  parentKind = null,
  defaultChildKind = 'continent',
  fixedChildKind = null,
  onCreated,
  onClose,
}: CreateWorldNodeDialogProps) {
  const { t } = useLocale();
  const [kind, setKind] = useState<WorldNodeKind>(fixedChildKind ?? defaultChildKind);
  const [subtype, setSubtype] = useState<string>('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (fixedChildKind) setKind(fixedChildKind);
  }, [fixedChildKind]);

  const plan = useMemo(
    () =>
      planWorldNodeCreate({
        childKind: kind,
        childName: name.trim() || '…',
        subtype: (subtype || null) as WorldNodeSubtype | null,
        existingTipKind: parentKind,
      }),
    [kind, name, subtype, parentKind],
  );

  const subtypeOptions = subtypesFor(kind);

  const submit = async () => {
    if (!canEdit) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t('worldTools.places.create.nameRequired'));
      return;
    }
    if (plan.ok === false) {
      setError(t('worldTools.places.create.invalidHierarchy', { reason: plan.reason }));
      return;
    }
    setBusy(true);
    setError(null);
    const idempotencyKey =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `wb-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      const result = await worldPlaceService.createNodeWithMaps({
        worldProfileId,
        kind,
        name: trimmed,
        idempotencyKey,
        subtype: (subtype || null) as WorldNodeSubtype | null,
        parentPlaceId,
      });
      const targetPlaceId = String(result.targetPlaceId ?? '');
      const targetMapId =
        result.targetMapId == null ? null : String(result.targetMapId);
      if (!targetPlaceId) throw new Error(t('worldTools.places.create.missingTargetNode'));
      onCreated?.({ targetPlaceId, targetMapId });
      setName('');
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('worldTools.places.create.failed'));
    } finally {
      setBusy(false);
    }
  };

  if (!canEdit) return null;

  return (
    <div
      className="space-y-3 rounded-md border border-border bg-card/50 p-3"
      data-create-world-node-dialog
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('worldTools.places.create.title')}
        </p>
        {onClose ? (
          <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
            {t('common.actions.close')}
          </Button>
        ) : null}
      </div>

      <div className="space-y-1">
        <Label htmlFor="wb-create-kind">{t('worldTools.places.create.kindLabel')}</Label>
        <select
          id="wb-create-kind"
          className="min-h-11 w-full rounded-md border border-border bg-background px-2 text-sm"
          value={kind}
          disabled={busy || Boolean(fixedChildKind)}
          onChange={(e) => {
            const next = e.target.value as WorldNodeKind;
            setKind(next);
            setSubtype('');
          }}
        >
          {WORLD_NODE_KINDS.map((k) => (
            <option key={k} value={k}>
              {labelDeForKind(k).singular}
            </option>
          ))}
        </select>
      </div>

      {subtypeOptions.length > 0 ? (
        <div className="space-y-1">
          <Label htmlFor="wb-create-subtype">{t('worldTools.places.create.subtypeLabel')}</Label>
          <select
            id="wb-create-subtype"
            className="min-h-11 w-full rounded-md border border-border bg-background px-2 text-sm"
            value={subtype}
            disabled={busy}
            onChange={(e) => setSubtype(e.target.value)}
          >
            <option value="">{t('worldTools.places.create.subtypeOptional')}</option>
            {subtypeOptions.map((s) => {
              const labelKey = SUBTYPE_LABEL_KEYS[s];
              return (
                <option key={s} value={s}>
                  {labelKey ? t(labelKey) : s}
                </option>
              );
            })}
          </select>
        </div>
      ) : null}

      <div className="space-y-1">
        <Label htmlFor="wb-create-name">{t('worldTools.common.nameRequiredLabel')}</Label>
        <Input
          id="wb-create-name"
          className="min-h-11"
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
          placeholder={labelDeForKind(kind).singular}
        />
      </div>

      {plan.ok && plan.previewLinesDe.length > 0 ? (
        <p
          className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-2 text-xs text-foreground"
          data-create-world-node-preview
        >
          {plan.previewLinesDe.join(' ')}
        </p>
      ) : null}

      {plan.ok === false && name.trim() ? (
        <p className="text-xs text-destructive" role="alert">
          {t('worldTools.places.create.invalidHierarchyInline', { reason: plan.reason })}
        </p>
      ) : null}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <Button
        type="button"
        className="min-h-11 w-full"
        disabled={busy || !name.trim() || plan.ok === false}
        onClick={() => void submit()}
      >
        {busy ? (
          <>
            <CircleNotch className="mr-2 size-4 animate-spin" aria-hidden />
            {t('workspace.saga.creating')}
          </>
        ) : (
          t('worldTools.places.create.submit')
        )}
      </Button>
    </div>
  );
}
