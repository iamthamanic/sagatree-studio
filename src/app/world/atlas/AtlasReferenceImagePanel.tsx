/**
 * AtlasReferenceImagePanel — GM controls for optional non-canonical reference map image (#1238).
 * Location: src/app/world/atlas/AtlasReferenceImagePanel.tsx
 *
 * Uses shared UI primitives, Phosphor icons, >= 44px touch targets, explicit provenance/license
 * metadata, and clear non-canonical badge (never mutates canonical 2D/3D geometry).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Eye, EyeSlash, ImageSquare, Trash, UploadSimple } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  defaultAtlasReferenceImageLayer,
  isAllowedAtlasReferenceImageSourceKind,
  referenceImageSourceKindLabelDe,
  validateReferenceImageFile,
  type AtlasReferenceImageLayer,
  type AtlasReferenceImageSourceKind,
} from '../../../domains/world/atlas';

export type AtlasReferenceImagePanelProps = {
  readonly layer: AtlasReferenceImageLayer | null | undefined;
  readonly mapId?: string | null;
  readonly canEdit: boolean;
  readonly onUpload: (file: File) => Promise<string>;
  readonly onChange: (next: AtlasReferenceImageLayer | null) => void;
};

const SOURCE_KINDS: readonly AtlasReferenceImageSourceKind[] = [
  'hand_drawn',
  'ai_generated',
  'licensed_asset',
  'other',
];

export function AtlasReferenceImagePanel({
  layer,
  mapId = null,
  canEdit,
  onUpload,
  onChange,
}: AtlasReferenceImagePanelProps) {
  const idPrefix = useId();
  const opacityId = `${idPrefix}-opacity`;
  const scaleId = `${idPrefix}-scale`;
  const rotationId = `${idPrefix}-rotation`;
  const xId = `${idPrefix}-x`;
  const yId = `${idPrefix}-y`;
  const sourceKindId = `${idPrefix}-source-kind`;
  const sourceNoteId = `${idPrefix}-source-note`;
  const licenseNoteId = `${idPrefix}-license-note`;

  const inputRef = useRef<HTMLInputElement | null>(null);
  const uploadSeqRef = useRef(0);
  const mapIdRef = useRef(mapId);
  mapIdRef.current = mapId;
  const layerRef = useRef(layer);
  layerRef.current = layer;
  const mountedRef = useRef(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftX, setDraftX] = useState<string | null>(null);
  const [draftY, setDraftY] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      uploadSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    uploadSeqRef.current += 1;
    setBusy(false);
    setError(null);
    setDraftX(null);
    setDraftY(null);
  }, [mapId]);

  if (!canEdit) return null;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const valid = validateReferenceImageFile(file);
    if (valid.ok === false) {
      setError(valid.reasonDe);
      return;
    }
    const seq = (uploadSeqRef.current += 1);
    const originMapId = mapIdRef.current;
    setBusy(true);
    setError(null);
    try {
      const storagePath = await onUpload(file);
      if (!mountedRef.current || seq !== uploadSeqRef.current || mapIdRef.current !== originMapId) {
        return;
      }
      const latestLayer = layerRef.current;
      const mimeType =
        file.type === 'image/jpeg' || file.type === 'image/webp' ? file.type : 'image/png';
      onChange(
        defaultAtlasReferenceImageLayer({
          storagePath,
          mimeType,
          fileName: file.name,
          sourceKind: latestLayer?.sourceKind ?? 'other',
          sourceNote: latestLayer?.sourceNote ?? '',
          licenseNote: latestLayer?.licenseNote ?? '',
          consentConfirmed: latestLayer?.consentConfirmed ?? false,
        }),
      );
    } catch (err) {
      if (mountedRef.current && seq === uploadSeqRef.current) {
        setError(err instanceof Error ? err.message : 'Referenzbild-Upload fehlgeschlagen.');
      }
    } finally {
      if (mountedRef.current && seq === uploadSeqRef.current) {
        setBusy(false);
      }
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div
      className="space-y-2.5 rounded-lg border border-border bg-background/60 p-2.5"
      data-atlas-reference-image-panel
      role="region"
      aria-label="Referenzbild-Ebene"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
          <ImageSquare className="size-4 shrink-0 text-primary" aria-hidden />
          Referenzbild
        </span>
        <span
          className="rounded border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary"
          data-atlas-reference-authority="reference_non_canonical"
        >
          Nicht-kanonisch
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label="Referenzbild-Datei auswählen"
        onChange={(ev) => {
          void handleFile(ev.target.files?.[0]);
        }}
      />

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          data-atlas-reference-upload
          className="min-h-11 flex-1 gap-1.5 text-xs font-semibold"
          onClick={() => inputRef.current?.click()}
        >
          <UploadSimple className="size-4 shrink-0" aria-hidden />
          {busy ? 'Lade hoch…' : layer ? 'Bild ersetzen' : 'Bild laden (PNG/JPG/WebP)'}
        </Button>
        {layer ? (
          <>
            <Button
              type="button"
              variant={layer.visible ? 'default' : 'outline'}
              size="icon"
              aria-label={layer.visible ? 'Referenzbild ausblenden' : 'Referenzbild einblenden'}
              aria-pressed={layer.visible}
              data-atlas-reference-toggle-visible
              className="min-h-11 min-w-11"
              onClick={() => onChange({ ...layer, visible: !layer.visible })}
            >
              {layer.visible ? (
                <Eye className="size-4" aria-hidden />
              ) : (
                <EyeSlash className="size-4" aria-hidden />
              )}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="icon"
              aria-label="Referenzbild entfernen"
              data-atlas-reference-remove
              className="min-h-11 min-w-11"
              onClick={() => onChange(null)}
            >
              <Trash className="size-4" aria-hidden />
            </Button>
          </>
        ) : null}
      </div>

      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {layer ? (
        <div className="space-y-2 border-t border-border/60 pt-2">
          <p className="truncate font-mono text-[11px] text-muted-foreground" title={layer.fileName}>
            {layer.fileName}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor={opacityId} className="text-[11px]">
                Deckkraft ({Math.round(layer.opacity * 100)}%)
              </Label>
              <input
                id={opacityId}
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(layer.opacity * 100)}
                onChange={(ev) => onChange({ ...layer, opacity: Number(ev.target.value) / 100 })}
                className="min-h-11 w-full accent-primary"
              />
            </div>
            <div>
              <Label htmlFor={scaleId} className="text-[11px]">
                Skalierung ({layer.scale.toFixed(1)}×)
              </Label>
              <input
                id={scaleId}
                type="range"
                min={10}
                max={800}
                step={10}
                value={Math.round(layer.scale * 100)}
                onChange={(ev) => onChange({ ...layer, scale: Number(ev.target.value) / 100 })}
                className="min-h-11 w-full accent-primary"
              />
            </div>
          </div>

          <div>
            <Label htmlFor={rotationId} className="text-[11px]">
              Drehung ({Math.round(layer.rotationDeg)}°)
            </Label>
            <input
              id={rotationId}
              type="range"
              min={-180}
              max={180}
              step={5}
              value={Math.round(layer.rotationDeg)}
              onChange={(ev) => onChange({ ...layer, rotationDeg: Number(ev.target.value) })}
              className="min-h-11 w-full accent-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor={xId} className="text-[11px]">
                X-Position
              </Label>
              <Input
                id={xId}
                type="number"
                value={draftX ?? String(Math.round(layer.x))}
                onChange={(ev) => {
                  const raw = ev.target.value;
                  setDraftX(raw);
                  if (raw.trim() === '') return;
                  const val = Number(raw);
                  if (Number.isFinite(val)) onChange({ ...layer, x: val });
                }}
                onBlur={() => setDraftX(null)}
                className="min-h-11 text-xs"
              />
            </div>
            <div>
              <Label htmlFor={yId} className="text-[11px]">
                Y-Position
              </Label>
              <Input
                id={yId}
                type="number"
                value={draftY ?? String(Math.round(layer.y))}
                onChange={(ev) => {
                  const raw = ev.target.value;
                  setDraftY(raw);
                  if (raw.trim() === '') return;
                  const val = Number(raw);
                  if (Number.isFinite(val)) onChange({ ...layer, y: val });
                }}
                onBlur={() => setDraftY(null)}
                className="min-h-11 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={sourceKindId} className="text-[11px]">
              Quelle / Herkunft
            </Label>
            <select
              id={sourceKindId}
              value={layer.sourceKind}
              onChange={(ev) => {
                if (isAllowedAtlasReferenceImageSourceKind(ev.target.value)) {
                  onChange({ ...layer, sourceKind: ev.target.value });
                }
              }}
              className="min-h-11 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
            >
              {SOURCE_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {referenceImageSourceKindLabelDe(kind)}
                </option>
              ))}
            </select>
            <Label htmlFor={sourceNoteId} className="sr-only">
              Quellenangabe oder Prompt-Hinweis
            </Label>
            <Input
              id={sourceNoteId}
              placeholder="Quellenangabe / Prompt-Hinweis"
              maxLength={160}
              value={layer.sourceNote}
              onChange={(ev) => onChange({ ...layer, sourceNote: ev.target.value })}
              className="min-h-11 text-xs"
            />
            <Label htmlFor={licenseNoteId} className="sr-only">
              Lizenz- oder Nutzungsrecht-Hinweis
            </Label>
            <Input
              id={licenseNoteId}
              placeholder="Lizenz- / Nutzungsrecht-Hinweis"
              maxLength={240}
              value={layer.licenseNote}
              onChange={(ev) => onChange({ ...layer, licenseNote: ev.target.value })}
              className="min-h-11 text-xs"
            />
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={layer.consentConfirmed}
              onChange={(ev) => onChange({ ...layer, consentConfirmed: ev.target.checked })}
              className="size-4 accent-primary"
            />
            Nutzungsrechte / Einwilligung bestätigt
          </label>

          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={layer.playerVisible}
              data-atlas-reference-player-visible
              onChange={(ev) => onChange({ ...layer, playerVisible: ev.target.checked })}
              className="size-4 accent-primary"
            />
            Für Spieler freigeben (sonst nur GM)
          </label>
        </div>
      ) : null}
    </div>
  );
}
