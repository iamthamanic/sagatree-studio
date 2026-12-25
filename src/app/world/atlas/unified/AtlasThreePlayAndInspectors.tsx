/**
 * AtlasThreePlayAndInspectors — 3D Token & Fog panels plus Token, Door, and Object
 * inspectors extracted verbatim from AtlasThreeWorkstation.tsx.
 */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  ArrowClockwise,
  Copy,
  Door,
  Trash,
} from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../../shared/ui/select';
import {
  ATLAS_TOKEN_MAX_RADIUS,
  ATLAS_TOKEN_MIN_RADIUS,
  applyMapEdit,
  resolveAtlasPrefabInstanceParams,
  serializeAtlasPrefabInstanceRef,
  type AtlasPrefabDefinition,
  type AtlasPrefabRoofStyle,
  type AtlasTokenKind,
  type UnifiedCanvasDoc,
  type UnifiedCanvasToken,
} from '../../../../domains/world/atlas';
import type { AtlasMapPin } from '../../../../domains/world/atlas';
import { TerraConaInspectorPanel } from './TerraConaInspectorPanel';
import { uid, type AtlasThreeToolId } from './atlasThreeWorkstationTypes';

export type AtlasThreePlayAndInspectorsProps = {
  readonly activeTool: AtlasThreeToolId;
  readonly activeFloorLevel: number | null;
  readonly terraConaEnabled: boolean;
  readonly activePlaceId: string | null | undefined;
  readonly mapPins: readonly AtlasMapPin[];
  readonly terraConaSettlementCapital: string | null | undefined;
  readonly canEdit: boolean;
  readonly isPlayerView: boolean;
  readonly doc: UnifiedCanvasDoc;
  readonly tokenLabel: string;
  readonly setTokenLabel: Dispatch<SetStateAction<string>>;
  readonly tokenKind: AtlasTokenKind;
  readonly setTokenKind: Dispatch<SetStateAction<AtlasTokenKind>>;
  readonly tokenRadius: number;
  readonly setTokenRadius: Dispatch<SetStateAction<number>>;
  readonly tokenRefId: string;
  readonly setTokenRefId: Dispatch<SetStateAction<string>>;
  readonly tokenSecret: boolean;
  readonly setTokenSecret: Dispatch<SetStateAction<boolean>>;
  readonly tokenLabelDraft: string;
  readonly setTokenLabelDraft: Dispatch<SetStateAction<string>>;
  readonly fogRevealRadius: number;
  readonly setFogRevealRadius: Dispatch<SetStateAction<number>>;
  readonly selectedToken: UnifiedCanvasToken | null;
  readonly selectedDoor: NonNullable<UnifiedCanvasDoc['doors']>[number] | null;
  readonly selectedObject: UnifiedCanvasDoc['objects'][number] | null;
  readonly selectedPrefabDef: AtlasPrefabDefinition | null;
  readonly selectedPrefabResolved: ReturnType<typeof resolveAtlasPrefabInstanceParams> | null;
  readonly setSelectedId: Dispatch<SetStateAction<string | null>>;
  readonly onCommitDoc: (next: UnifiedCanvasDoc, recordHistory: boolean) => void;
  readonly onBeginEditBatch?: () => void;
  readonly onCommitEditBatch?: () => void;
  readonly inspectorBatchRef: MutableRefObject<boolean>;
};

export function AtlasThreePlayAndInspectors(props: AtlasThreePlayAndInspectorsProps) {
  const {
    activeTool, activeFloorLevel, terraConaEnabled, activePlaceId, mapPins, terraConaSettlementCapital,
    canEdit, isPlayerView, doc, tokenLabel, setTokenLabel, tokenKind, setTokenKind,
    tokenRadius, setTokenRadius, tokenRefId, setTokenRefId, tokenSecret, setTokenSecret,
    tokenLabelDraft, setTokenLabelDraft, fogRevealRadius, setFogRevealRadius,
    selectedToken, selectedDoor, selectedObject, selectedPrefabDef, selectedPrefabResolved,
    setSelectedId, onCommitDoc, onBeginEditBatch, onCommitEditBatch, inspectorBatchRef,
  } = props;
  return (
    <>
              {activeTool === 'token' && canEdit && !isPlayerView ? (
                <div
                  className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5"
                  data-atlas-token-panel
                >
                  <p className="text-xs font-semibold">3D-Token platzieren</p>
                  <label className="block text-[11px]">
                    Name:
                    <input
                      type="text"
                      data-atlas-token-label-input
                      aria-label="Token-Name"
                      maxLength={80}
                      className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                      value={tokenLabel}
                      onChange={(e) => setTokenLabel(e.target.value)}
                    />
                  </label>
                  <div className="block text-[11px]">
                    <span>Typ:</span>
                    <Select
                      value={tokenKind}
                      onValueChange={(v) => setTokenKind(v as AtlasTokenKind)}
                    >
                      <SelectTrigger
                        data-atlas-token-kind-select
                        aria-label="Token-Typ"
                        className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pc" className="min-h-11 text-xs">
                          Spielercharakter (Cyan)
                        </SelectItem>
                        <SelectItem value="npc" className="min-h-11 text-xs">
                          NPC / Verbündeter (Gold)
                        </SelectItem>
                        <SelectItem value="creature" className="min-h-11 text-xs">
                          Kreatur / Gegner (Rot)
                        </SelectItem>
                        <SelectItem value="marker" className="min-h-11 text-xs">
                          Hinweis / Marker (Silber)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="block text-[11px]">
                    Radius: <strong>{tokenRadius}</strong>
                    <input
                      type="range"
                      data-atlas-token-radius-input
                      aria-label="Token-Radius"
                      className="mt-1 min-h-11 w-full accent-primary"
                      min={ATLAS_TOKEN_MIN_RADIUS}
                      max={ATLAS_TOKEN_MAX_RADIUS}
                      step={2}
                      value={tokenRadius}
                      onChange={(e) => setTokenRadius(Number(e.target.value))}
                    />
                  </label>
                  <label className="block text-[11px]">
                    Charakter-/Encounter-Ref (optional):
                    <input
                      type="text"
                      data-atlas-token-ref-input
                      aria-label="Token-Referenz"
                      maxLength={128}
                      placeholder="z.B. CH-00012"
                      className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 font-mono text-xs text-foreground"
                      value={tokenRefId}
                      onChange={(e) => setTokenRefId(e.target.value)}
                    />
                  </label>
                  <label className="flex min-h-11 items-center gap-2 rounded border border-border/70 bg-background/60 px-2.5 text-xs">
                    <input
                      type="checkbox"
                      data-atlas-token-secret-checkbox
                      checked={tokenSecret}
                      onChange={(e) => setTokenSecret(e.target.checked)}
                    />
                    <span>Nur für GM sichtbar (Geheim)</span>
                  </label>
                  <p className="text-[10px] text-muted-foreground">
                    Klick auf die 3D-Szene platziert den Token (mit Raster-Snap).
                  </p>
                </div>
              ) : null}

              {/* Contextual Tool Options: Authoritative Fog-of-War (#1316) */}
              {activeTool === 'fog' && canEdit && !isPlayerView ? (
                <div
                  className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5"
                  data-atlas-fog-panel
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold">Nebel des Krieges (Fog-of-War)</p>
                    <span
                      className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary"
                      data-atlas-fog-count
                    >
                      {doc.fogOfWar?.revealedZones.length ?? 0} Zonen
                    </span>
                  </div>
                  <button
                    type="button"
                    data-atlas-fog-toggle
                    aria-pressed={doc.fogOfWar?.enabled === true}
                    className={`min-h-11 w-full rounded-lg border px-3 text-xs font-semibold transition-colors ${doc.fogOfWar?.enabled
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background hover:border-accent hover:text-accent'
                      }`}
                    onClick={() =>
                      onCommitDoc(
                        applyMapEdit(doc, {
                          op: 'set_fog_of_war',
                          enabled: !(doc.fogOfWar?.enabled === true),
                          defaultHidden: true,
                        }),
                        true,
                      )
                    }
                  >
                    {doc.fogOfWar?.enabled ? 'Nebel aktiv (unaufgedeckt verborgen)' : 'Nebel aktivieren'}
                  </button>
                  <label className="block text-[11px]">
                    Aufdeck-Radius: <strong>{fogRevealRadius}</strong>
                    <input
                      type="range"
                      data-atlas-fog-radius
                      aria-label="Nebel Aufdeck-Radius"
                      className="mt-1 min-h-11 w-full accent-primary"
                      min={24}
                      max={240}
                      step={4}
                      value={fogRevealRadius}
                      onChange={(e) => setFogRevealRadius(Number(e.target.value))}
                    />
                  </label>
                  <button
                    type="button"
                    data-atlas-fog-clear
                    disabled={(doc.fogOfWar?.revealedZones.length ?? 0) === 0}
                    className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:border-accent disabled:opacity-40"
                    onClick={() =>
                      onCommitDoc(
                        applyMapEdit(doc, {
                          op: 'clear_fog_reveal_zones',
                          ...(activeFloorLevel !== null ? { floorLevel: activeFloorLevel } : {}),
                        }),
                        true,
                      )
                    }
                  >
                    Sichtzonen zurücksetzen
                  </button>
                  <p className="text-[10px] text-muted-foreground">
                    Klick in die 3D-Szene deckt den Bereich für Spieler autoritativ auf.
                  </p>
                </div>
              ) : null}

              {terraConaEnabled ? (
                <TerraConaInspectorPanel
                  activeLabel={
                    (activePlaceId
                      ? mapPins.find((p) => p.id === activePlaceId)?.label
                      : null) ??
                    terraConaSettlementCapital
                  }
                />
              ) : null}

              {/* Selected Token Inspector (#1316) */}
              {selectedToken ? (
                <div
                  className="space-y-2 rounded-lg border border-primary/50 bg-primary/5 p-2.5"
                  data-atlas-token-inspector
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-primary">
                      Token: {selectedToken.label}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {selectedToken.id}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    X {Math.round(selectedToken.x)} · Z {Math.round(selectedToken.y)} · R {selectedToken.radius}
                  </p>
                  {canEdit ? (
                    <>
                      <label className="block text-[11px]">
                        Name:
                        <input
                          type="text"
                          data-atlas-token-inspector-label
                          aria-label="Token-Name bearbeiten"
                          maxLength={80}
                          className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                          value={tokenLabelDraft}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTokenLabelDraft(val);
                            const trimmed = val.trim();
                            if (trimmed.length === 0) return;
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { label: trimmed },
                              }),
                              true,
                            );
                          }}
                          onBlur={() => {
                            if (tokenLabelDraft.trim().length === 0) {
                              setTokenLabelDraft(selectedToken.label);
                            }
                          }}
                        />
                      </label>
                      <label className="block text-[11px]">
                        Referenz-ID:
                        <input
                          type="text"
                          data-atlas-token-inspector-ref
                          aria-label="Token-Referenz bearbeiten"
                          maxLength={128}
                          placeholder="z.B. CH-00012"
                          className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 font-mono text-xs text-foreground"
                          value={selectedToken.refId ?? ''}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { refId: e.target.value.trim() || undefined },
                              }),
                              true,
                            )
                          }
                        />
                      </label>
                      <label className="block text-[11px]">
                        Typ:
                        <select
                          data-atlas-token-inspector-kind
                          aria-label="Token-Typ bearbeiten"
                          className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                          value={selectedToken.kind}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { kind: e.target.value as AtlasTokenKind },
                              }),
                              true,
                            )
                          }
                        >
                          <option value="pc">Spielercharakter</option>
                          <option value="npc">NPC</option>
                          <option value="creature">Kreatur</option>
                          <option value="marker">Marker</option>
                        </select>
                      </label>
                      <label className="block text-[11px]">
                        Blickrichtung: <strong>{Math.round(selectedToken.angle ?? 0)}°</strong>
                        <input
                          type="range"
                          data-atlas-token-inspector-angle
                          aria-label="Token-Blickrichtung bearbeiten"
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={0}
                          max={355}
                          step={5}
                          value={((Math.round(selectedToken.angle ?? 0) % 360) + 360) % 360}
                          onPointerDown={() => {
                            if (!inspectorBatchRef.current) {
                              inspectorBatchRef.current = true;
                              onBeginEditBatch?.();
                            }
                          }}
                          onPointerUp={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onPointerCancel={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onBlur={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { angle: Number(e.target.value) },
                              }),
                              !inspectorBatchRef.current || !onBeginEditBatch,
                            )
                          }
                        />
                      </label>
                      <label className="block text-[11px]">
                        Radius: <strong>{selectedToken.radius}</strong>
                        <input
                          type="range"
                          data-atlas-token-inspector-radius
                          aria-label="Token-Radius bearbeiten"
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={ATLAS_TOKEN_MIN_RADIUS}
                          max={ATLAS_TOKEN_MAX_RADIUS}
                          step={2}
                          value={selectedToken.radius}
                          onPointerDown={() => {
                            if (!inspectorBatchRef.current) {
                              inspectorBatchRef.current = true;
                              onBeginEditBatch?.();
                            }
                          }}
                          onPointerUp={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onPointerCancel={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onBlur={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { radius: Number(e.target.value) },
                              }),
                              !inspectorBatchRef.current || !onBeginEditBatch,
                            )
                          }
                        />
                      </label>
                      <label className="flex min-h-11 items-center gap-2 rounded border border-border/70 bg-background/60 px-2.5 text-xs">
                        <input
                          type="checkbox"
                          data-atlas-token-inspector-secret
                          checked={selectedToken.secret === true}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { secret: e.target.checked },
                              }),
                              true,
                            )
                          }
                        />
                        <span>Nur für GM sichtbar (Geheim)</span>
                      </label>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        data-atlas-token-inspector-delete
                        className="min-h-11 w-full gap-1"
                        onClick={() => {
                          onCommitDoc(
                            applyMapEdit(doc, { op: 'remove_token', id: selectedToken.id }),
                            true,
                          );
                          setSelectedId(null);
                        }}
                      >
                        <Trash className="size-3.5" aria-hidden />
                        Token löschen
                      </Button>
                    </>
                  ) : null}
                </div>
              ) : null}

              {/* Selected Door Inspector (#1316) */}
              {selectedDoor ? (
                <div
                  className="space-y-2 rounded-lg border border-primary/50 bg-primary/5 p-2.5"
                  data-atlas-door-inspector
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-primary">
                      <Door className="size-3.5" aria-hidden />
                      Tür / Durchgang
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {selectedDoor.id}
                    </span>
                  </div>
                  {canEdit ? (
                    <>
                      <div
                        className="grid grid-cols-3 gap-1"
                        role="group"
                        aria-label="Türzustand"
                      >
                        {(
                          [
                            { id: 'closed', label: 'Geschlossen' },
                            { id: 'open', label: 'Offen' },
                            { id: 'locked', label: 'Verschlossen' },
                          ] as const
                        ).map((st) => {
                          const curState = selectedDoor.doorState ?? 'closed';
                          const active = curState === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              data-atlas-door-state={st.id}
                              aria-pressed={active}
                              className={`min-h-11 rounded border px-1.5 text-[11px] font-semibold transition-colors ${active
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-background hover:border-accent hover:text-accent'
                                }`}
                              onClick={() =>
                                onCommitDoc(
                                  applyMapEdit(doc, {
                                    op: 'set_door_state',
                                    id: selectedDoor.id,
                                    doorState: st.id,
                                  }),
                                  true,
                                )
                              }
                            >
                              {st.label}
                            </button>
                          );
                        })}
                      </div>
                      <label className="flex min-h-11 items-center gap-2 rounded border border-border/70 bg-background/60 px-2.5 text-xs">
                        <input
                          type="checkbox"
                          data-atlas-door-secret
                          checked={selectedDoor.secret === true}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'set_door_state',
                                id: selectedDoor.id,
                                secret: e.target.checked,
                              }),
                              true,
                            )
                          }
                        />
                        <span>Geheimtür (nur GM sichtbar)</span>
                      </label>
                    </>
                  ) : null}
                </div>
              ) : null}

              {/* Selected Object / Prefab Instance Inspector (#1313) */}
              {selectedObject ? (
                <div
                  className="space-y-2 rounded-lg border border-primary/50 bg-primary/5 p-2.5"
                  data-atlas-object-inspector
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-primary">
                      {selectedPrefabDef ? selectedPrefabDef.labelDe : `Auswahl: ${selectedObject.type}`}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {selectedObject.prefab
                        ? `${selectedObject.prefab.prefabId}@v${selectedObject.prefab.prefabVersion}`
                        : selectedObject.id}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    X {Math.round(selectedObject.x)} · Z {Math.round(selectedObject.y)} · ID {selectedObject.id}
                  </p>
                  {canEdit ? (
                    <>
                      <label className="block text-[11px]">
                        Drehung:{' '}
                        <strong>
                          {((Math.round(selectedObject.angle ?? 0) % 360) + 360) % 360}°
                        </strong>
                        <input
                          type="range"
                          data-atlas-inspector-angle
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={0}
                          max={355}
                          step={5}
                          value={((Math.round(selectedObject.angle ?? 0) % 360) + 360) % 360}
                          onPointerDown={() => {
                            if (!inspectorBatchRef.current) {
                              inspectorBatchRef.current = true;
                              onBeginEditBatch?.();
                            }
                          }}
                          onPointerUp={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onPointerCancel={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onBlur={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'transform_object',
                                id: selectedObject.id,
                                patch: { angle: Number(e.target.value) },
                              }),
                              !inspectorBatchRef.current || !onBeginEditBatch,
                            )
                          }
                        />
                      </label>
                      <label className="block text-[11px]">
                        Größe: <strong>{Math.round(selectedObject.size * 100)}%</strong>
                        <input
                          type="range"
                          data-atlas-inspector-size
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={20}
                          max={250}
                          step={5}
                          value={Math.round(selectedObject.size * 100)}
                          onPointerDown={() => {
                            if (!inspectorBatchRef.current) {
                              inspectorBatchRef.current = true;
                              onBeginEditBatch?.();
                            }
                          }}
                          onPointerUp={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onPointerCancel={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onBlur={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'transform_object',
                                id: selectedObject.id,
                                patch: { size: Number(e.target.value) / 100 },
                              }),
                              !inspectorBatchRef.current || !onBeginEditBatch,
                            )
                          }
                        />
                      </label>
                      {selectedObject.prefab && selectedPrefabDef ? (
                        <div className="space-y-2 border-t border-primary/25 pt-2">
                          <label className="block text-[11px]">
                            Variante:
                            <select
                              data-atlas-inspector-variant
                              aria-label="Instanz-Variante"
                              className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                              value={selectedObject.prefab.variantId ?? selectedPrefabDef.variants[0]?.id ?? ''}
                              onChange={(e) => {
                                if (!selectedObject.prefab) return;
                                onCommitDoc(
                                  applyMapEdit(doc, {
                                    op: 'transform_object',
                                    id: selectedObject.id,
                                    patch: {
                                      prefab: serializeAtlasPrefabInstanceRef({
                                        ...selectedObject.prefab,
                                        variantId: e.target.value,
                                      }),
                                    },
                                  }),
                                  true,
                                );
                              }}
                            >
                              {selectedPrefabDef.variants.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.labelDe}
                                </option>
                              ))}
                            </select>
                          </label>
                          <div className="flex items-end gap-1.5">
                            <label className="min-w-0 flex-1 text-[11px]">
                              Seed:
                              <input
                                type="number"
                                data-atlas-inspector-seed
                                aria-label="Instanz-Seed"
                                className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 font-mono text-xs text-foreground"
                                value={selectedObject.prefab.seed}
                                onChange={(e) => {
                                  if (e.target.value.trim() === '') return;
                                  const nextSeed = Number(e.target.value);
                                  if (!Number.isFinite(nextSeed) || !selectedObject.prefab) return;
                                  onCommitDoc(
                                    applyMapEdit(doc, {
                                      op: 'transform_object',
                                      id: selectedObject.id,
                                      patch: {
                                        prefab: serializeAtlasPrefabInstanceRef({
                                          ...selectedObject.prefab,
                                          seed: Math.round(nextSeed),
                                        }),
                                      },
                                    }),
                                    true,
                                  );
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              data-atlas-inspector-seed-random
                              aria-label="Seed neu würfeln"
                              title="Seed neu würfeln"
                              className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border bg-background hover:border-accent"
                              onClick={() => {
                                if (!selectedObject.prefab) return;
                                const nextSeed =
                                  ((selectedObject.prefab.seed * 1103515245 + 12345) >>> 16) % 90000 + 1000;
                                onCommitDoc(
                                  applyMapEdit(doc, {
                                    op: 'transform_object',
                                    id: selectedObject.id,
                                    patch: {
                                      prefab: serializeAtlasPrefabInstanceRef({
                                        ...selectedObject.prefab,
                                        seed: nextSeed,
                                      }),
                                    },
                                  }),
                                  true,
                                );
                              }}
                            >
                              <ArrowClockwise className="size-4" aria-hidden />
                            </button>
                          </div>
                          {selectedPrefabDef.category === 'gebaeude' ||
                          selectedPrefabDef.previewKind === 'gate' ? (
                            <label className="block text-[11px]">
                              Dachstil-Override:
                              <select
                                data-atlas-inspector-roof-style
                                aria-label="Dachstil-Override"
                                className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                                value={selectedPrefabResolved?.roofStyle ?? selectedPrefabDef.defaultRoofStyle}
                                onChange={(e) => {
                                  if (!selectedObject.prefab) return;
                                  onCommitDoc(
                                    applyMapEdit(doc, {
                                      op: 'transform_object',
                                      id: selectedObject.id,
                                      patch: {
                                        prefab: serializeAtlasPrefabInstanceRef({
                                          ...selectedObject.prefab,
                                          overrides: {
                                            ...selectedObject.prefab.overrides,
                                            roofStyle: e.target.value as AtlasPrefabRoofStyle,
                                          },
                                        }),
                                      },
                                    }),
                                    true,
                                  );
                                }}
                              >
                                <option value="red">Ziegelrot</option>
                                <option value="slate">Schiefergrau</option>
                                <option value="thatch">Reet / Stroh</option>
                              </select>
                            </label>
                          ) : null}
                          <label className="block text-[11px]">
                            Höhenfaktor: <strong>{Math.round((selectedPrefabResolved?.heightScale ?? 1) * 100)}%</strong>
                            <input
                              type="range"
                              data-atlas-inspector-height-scale
                              className="mt-1 min-h-11 w-full accent-primary"
                              min={50}
                              max={200}
                              step={5}
                              value={Math.round((selectedPrefabResolved?.heightScale ?? 1) * 100)}
                              onPointerDown={() => {
                                if (!inspectorBatchRef.current) {
                                  inspectorBatchRef.current = true;
                                  onBeginEditBatch?.();
                                }
                              }}
                              onPointerUp={() => {
                                if (inspectorBatchRef.current) {
                                  inspectorBatchRef.current = false;
                                  onCommitEditBatch?.();
                                }
                              }}
                              onPointerCancel={() => {
                                if (inspectorBatchRef.current) {
                                  inspectorBatchRef.current = false;
                                  onCommitEditBatch?.();
                                }
                              }}
                              onBlur={() => {
                                if (inspectorBatchRef.current) {
                                  inspectorBatchRef.current = false;
                                  onCommitEditBatch?.();
                                }
                              }}
                              onChange={(e) => {
                                if (!selectedObject.prefab) return;
                                onCommitDoc(
                                  applyMapEdit(doc, {
                                    op: 'transform_object',
                                    id: selectedObject.id,
                                    patch: {
                                      prefab: serializeAtlasPrefabInstanceRef({
                                        ...selectedObject.prefab,
                                        overrides: {
                                          ...selectedObject.prefab.overrides,
                                          heightScale: Number(e.target.value) / 100,
                                        },
                                      }),
                                    },
                                  }),
                                  !inspectorBatchRef.current || !onBeginEditBatch,
                                );
                              }}
                            />
                          </label>
                        </div>
                      ) : null}
                      <label className="flex min-h-11 items-center gap-2 rounded border border-border/70 bg-background/60 px-2.5 text-xs">
                        <input
                          type="checkbox"
                          data-atlas-inspector-secret
                          checked={selectedObject.secret === true}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'transform_object',
                                id: selectedObject.id,
                                patch: { secret: e.target.checked },
                              }),
                              true,
                            )
                          }
                        />
                        <span>Nur für GM sichtbar (Geheim)</span>
                      </label>
                      <div className="flex gap-1.5 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11 flex-1 gap-1"
                          onClick={() => {
                            const copyId = uid();
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'add_object',
                                object: {
                                  ...selectedObject,
                                  id: copyId,
                                  x: selectedObject.x + 24,
                                  y: selectedObject.y + 24,
                                },
                              }),
                              true,
                            );
                            setSelectedId(copyId);
                          }}
                        >
                          <Copy className="size-3.5" aria-hidden />
                          Duplizieren
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          className="min-h-11 flex-1 gap-1"
                          onClick={() => {
                            onCommitDoc(
                              applyMapEdit(doc, { op: 'remove_object', id: selectedObject.id }),
                              true,
                            );
                            setSelectedId(null);
                          }}
                        >
                          <Trash className="size-3.5" aria-hidden />
                          Löschen
                        </Button>
                      </div>
                    </>
                  ) : null}
                </div>
              ) : null}
    </>
  );
}
