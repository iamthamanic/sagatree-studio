/**
 * UnifiedAtlasInspector2d — Right-hand tools, selection, material, brush, and stamp
 * inspector panel extracted from UnifiedAtlasEditor.tsx.
 */
import type { ReactNode } from 'react';
import { Button } from '../../../../shared/ui/button';
import {
  applyMapEdit,
  clampAtlasBrushUi,
  emptyUnifiedCanvasDoc,
  featureKindForId,
  translateSelected,
  type UnifiedCanvasDoc,
  type UnifiedCanvasMaterial,
  type UnifiedCanvasStampType,
} from '../../../../domains/world/atlas';
import {
  MATERIAL_COLORS,
  STAMP_CATALOG,
  demoSeedObjects,
} from './eldoria-scene';
import {
  AtlasDefinePlacePanel,
  type AtlasDefinePlaceRequest,
} from './AtlasDefinePlacePanel';

export function UnifiedAtlasInspector2d(props: {
  readonly tool: string;
  readonly onToolChange: (next: string) => void;
  readonly canEdit: boolean;
  readonly selectedId: string | null;
  readonly selectedIds: readonly string[];
  readonly onClearSelectedId: () => void;
  readonly locateSession: { readonly childTitle: string } | null;
  readonly onCancelLocate?: () => void;
  readonly areaHint: string | null;
  readonly showDefinePlace: boolean;
  readonly placeBusy: boolean;
  readonly placeError: string | null;
  readonly placePin: { readonly x: number; readonly y: number } | null;
  readonly pinArmed: boolean;
  readonly marqueeArmed: boolean;
  readonly onArmPin: () => void;
  readonly onArmMarquee: () => void;
  readonly onClearPin: () => void;
  readonly onDefinePlace: (req: AtlasDefinePlaceRequest) => Promise<void>;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly workingDoc: UnifiedCanvasDoc;
  readonly canEditFeatureKind: (
    doc: UnifiedCanvasDoc,
    kind: 'object' | 'door' | 'wall' | 'room' | 'stroke',
  ) => boolean;
  readonly commit: (next: UnifiedCanvasDoc, push?: boolean) => void;
  readonly floorSwitcherPanel: ReactNode;
  readonly settlementForgePanel: ReactNode;
  readonly dungeonForgePanel: ReactNode;
  readonly material: UnifiedCanvasMaterial;
  readonly onMaterialChange: (next: UnifiedCanvasMaterial) => void;
  readonly brushSize: number;
  readonly onBrushSizeChange: (next: number) => void;
  readonly stamp: UnifiedCanvasStampType;
  readonly onStampChange: (next: UnifiedCanvasStampType) => void;
  readonly objectSize: number;
  readonly onObjectSizeChange: (next: number) => void;
}) {
  const { tool, canEdit, selectedId, selectedIds, workingDoc, canEditFeatureKind, commit } = props;

  return (
    <aside className="min-h-0 space-y-3 overflow-auto rounded-lg border border-border p-3" data-unified-chrome>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Kartenwerkzeuge
      </p>
      <h2 className="font-heading text-xl font-bold">
        {tool === 'stamp'
          ? 'Objekte'
          : tool === 'area'
            ? 'Fläche zeichnen'
            : tool === 'height'
              ? 'Höhenpinsel'
              : tool === 'brush' || tool === 'road'
                ? 'Welt gestalten'
                : tool === 'room' || tool === 'wall' || tool === 'door'
                  ? 'Raum / Wand / Tür'
                  : selectedId
                    ? 'Auswahl'
                    : 'Weltkarte'}
      </h2>
      <p className="text-sm text-muted-foreground">
        {props.locateSession
          ? `Ziehe den Ausschnitt für „${props.locateSession.childTitle}“ auf dieser Elternkarte. Escape bricht ab.`
          : tool === 'area'
            ? 'Klick setzt Küstenpunkte. Doppelklick oder Enter schließt die Fläche. Escape bricht ab.'
            : tool === 'height'
              ? 'Ziehen hebt Gelände. Shift = absenken, Alt = glätten, Ctrl/Cmd = einebnen. Radierer löscht das Höhenfeld.'
              : tool === 'door'
                ? 'Klick auf eine Wand setzt eine Türöffnung. Kein WorldNode wird erzeugt.'
                : tool === 'room' || tool === 'wall'
                  ? 'Raum ziehen oder Wand-Endpunkte setzen (snappen). Geometrie ≠ WorldNode.'
                  : 'Mausrad = zoomen. Land/Wasser mit Pinsel oder Fläche; Orte per Pin oder Rahmen anlegen.'}
      </p>
      {props.locateSession ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-2 py-1.5 text-xs text-foreground"
          data-atlas-locate-session
          role="status"
        >
          <span className="min-w-0 flex-1">
            Verorten: Rechteck ziehen für „{props.locateSession.childTitle}“.
          </span>
          {props.onCancelLocate ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-atlas-locate-cancel
              onClick={props.onCancelLocate}
            >
              Abbrechen
            </Button>
          ) : null}
        </div>
      ) : null}
      {props.areaHint ? (
        <p className="text-xs text-primary" data-atlas-area-hint role="status">
          {props.areaHint}
        </p>
      ) : null}
      {props.showDefinePlace ? (
        <AtlasDefinePlacePanel
          busy={props.placeBusy}
          error={props.placeError}
          pin={props.placePin}
          pinArmed={props.pinArmed}
          marqueeActive={props.marqueeArmed}
          onArmPin={props.onArmPin}
          onArmMarquee={props.onArmMarquee}
          onClearPin={props.onClearPin}
          onCreate={props.onDefinePlace}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={!canEdit || !props.canUndo}
          onClick={props.onUndo}
          data-atlas-undo
        >
          ↶ Undo
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={!canEdit || !props.canRedo}
          onClick={props.onRedo}
          data-atlas-redo
        >
          ↷ Redo
        </Button>
        {selectedId && canEdit ? (
          <Button
            type="button"
            variant="destructive"
            className="min-h-11"
            onClick={() => {
              const kind = featureKindForId(workingDoc, selectedId);
              if (!kind || !canEditFeatureKind(workingDoc, kind)) return;
              const isRoom = kind === 'room';
              const isStroke = kind === 'stroke';
              const isWall = kind === 'wall';
              const isDoor = kind === 'door';
              commit(
                applyMapEdit(workingDoc, {
                  op: isRoom
                    ? 'remove_room'
                    : isStroke
                      ? 'remove_stroke'
                      : isWall
                        ? 'remove_wall'
                        : isDoor
                          ? 'remove_door'
                          : 'remove_object',
                  id: selectedId,
                }),
                true,
              );
              props.onClearSelectedId();
            }}
          >
            Löschen
          </Button>
        ) : null}
        {selectedId &&
        canEdit &&
        canEditFeatureKind(workingDoc, 'room') &&
        workingDoc.rooms.some((r) => r.id === selectedId && r.id !== 'w.ocean') ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              if (!canEditFeatureKind(workingDoc, 'room')) return;
              commit(
                applyMapEdit(workingDoc, { op: 'rotate_room', id: selectedId, angleRad: Math.PI / 2 }),
                true,
              );
            }}
          >
            Raum drehen 90°
          </Button>
        ) : null}
        {selectedId &&
        canEdit &&
        canEditFeatureKind(workingDoc, 'object') &&
        workingDoc.objects.some((o) => o.id === selectedId) ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              if (!canEditFeatureKind(workingDoc, 'object')) return;
              const obj = workingDoc.objects.find((o) => o.id === selectedId);
              if (!obj) return;
              commit(
                applyMapEdit(workingDoc, {
                  op: 'transform_object',
                  id: selectedId,
                  patch: { angle: ((obj.angle ?? 0) + 90) % 360 },
                }),
                true,
              );
            }}
          >
            Footprint drehen 90°
          </Button>
        ) : null}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Raum-/Wand-/Tür-Geometrie ist Kartenzeichnung — kein automatischer WorldNode.
      </p>
      <div
        className="rounded-md border border-border p-2 text-xs"
        data-atlas-selection-inspector
        role="status"
      >
        <p className="font-semibold">Auswahl</p>
        <p className="text-muted-foreground">
          {selectedIds.length === 0
            ? 'Nichts ausgewählt. Shift+Klick addiert; Rahmen zieht Mehrfachauswahl.'
            : `${selectedIds.length} Objekt(e) · Shift+Klick toggelt.`}
        </p>
        {selectedIds.length > 1 && canEdit ? (
          <Button
            type="button"
            variant="outline"
            className="mt-2 min-h-11 w-full"
            onClick={() => commit(translateSelected(workingDoc, selectedIds, 1, 0), true)}
          >
            Gruppe +1 X
          </Button>
        ) : null}
      </div>
      {props.floorSwitcherPanel}
      {props.settlementForgePanel}
      {props.dungeonForgePanel}
      <p className="text-xs font-semibold">Textur</p>
      <div className="grid grid-cols-3 gap-1">
        {(Object.keys(MATERIAL_COLORS) as UnifiedCanvasMaterial[]).map((id) => (
          <button
            key={id}
            type="button"
            disabled={!canEdit}
            className={`flex min-h-11 flex-col items-center rounded-md border px-1 text-[10px] ${
              props.material === id ? 'border-primary bg-primary/15' : 'border-border'
            }`}
            onClick={() => {
              props.onMaterialChange(id);
              if (tool !== 'area' && tool !== 'room' && tool !== 'road') props.onToolChange('brush');
            }}
          >
            <span
              className="mb-1 block h-5 w-8 rounded border border-border"
              style={{ background: MATERIAL_COLORS[id] }}
            />
            {id}
          </button>
        ))}
      </div>
      <label className="block text-xs font-semibold">
        Pinselgröße {props.brushSize}
        <input
          type="range"
          className="mt-1 w-full accent-primary"
          min={8}
          max={120}
          value={props.brushSize}
          disabled={!canEdit}
          onChange={(e) => props.onBrushSizeChange(clampAtlasBrushUi(Number(e.target.value)))}
        />
      </label>
      <p className="text-xs font-semibold">Stempel</p>
      <div className="grid grid-cols-3 gap-1">
        {STAMP_CATALOG.map((s) => (
          <button
            key={s.id}
            type="button"
            disabled={!canEdit}
            className={`flex min-h-[3.5rem] flex-col items-center justify-center rounded-md border text-[10px] ${
              props.stamp === s.id ? 'border-primary bg-primary/15' : 'border-border'
            }`}
            onClick={() => {
              props.onStampChange(s.id);
              props.onToolChange('stamp');
            }}
          >
            <span className="text-lg">{s.icon}</span>
            {s.label}
          </button>
        ))}
      </div>
      <label className="block text-xs font-semibold">
        Objektgröße {Math.round(props.objectSize * 100)}%
        <input
          type="range"
          className="mt-1 w-full accent-primary"
          min={40}
          max={210}
          step={10}
          value={Math.round(props.objectSize * 100)}
          disabled={!canEdit}
          onChange={(e) => props.onObjectSizeChange(Number(e.target.value) / 100)}
        />
      </label>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">Striche</span>
        <strong>{workingDoc.strokes.length}</strong>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">Objekte</span>
        <strong>{workingDoc.objects.length}</strong>
      </div>
      {canEdit ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full"
          onClick={() => {
            if (!window.confirm('Eigene Zeichnungen, Räume und Wände löschen?')) return;
            commit(
              {
                ...emptyUnifiedCanvasDoc(true),
                objects: demoSeedObjects(),
                layers: workingDoc.layers,
              },
              true,
            );
          }}
        >
          Edits löschen
        </Button>
      ) : null}
    </aside>
  );
}
