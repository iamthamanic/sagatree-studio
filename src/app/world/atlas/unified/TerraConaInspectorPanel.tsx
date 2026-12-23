/**
 * TerraConaInspectorPanel — Realm / capital / geography metadata in the Atlas inspector.
 * Location: src/app/world/atlas/unified/TerraConaInspectorPanel.tsx
 *
 * SETUP surface inside the Werkzeuge drawer. Shows structured Terra Cona overview
 * fields when a canonical realm, capital, or geography feature is focused.
 */
import {
  TERRA_CONA_GEOGRAPHY,
  TERRA_CONA_REALMS,
  terraConaGeographyByName,
  terraConaRealmByPlaceLabel,
} from '../../../../domains/world/auenwelt';

export type TerraConaInspectorPanelProps = {
  readonly activeLabel: string | null;
};

export function TerraConaInspectorPanel({ activeLabel }: TerraConaInspectorPanelProps) {
  const realm = activeLabel ? terraConaRealmByPlaceLabel(activeLabel) : null;
  const geography = activeLabel ? terraConaGeographyByName(activeLabel) : null;

  return (
    <div
      className="space-y-2 rounded-lg border border-border/80 bg-background/70 p-2.5"
      data-atlas-terra-cona-inspector
    >
      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        Terra Cona
      </p>
      {realm ? (
        <div className="space-y-1.5 text-xs text-foreground">
          <p className="text-sm font-semibold">
            {realm.name} · {realm.capital}
          </p>
          <p className="text-muted-foreground">
            {realm.size} · {realm.geoType} · {realm.styleNote}
          </p>
          <p>
            <span className="font-semibold">Biom: </span>
            {realm.biome}
          </p>
          <p>
            <span className="font-semibold">Völker: </span>
            {realm.peoples}
          </p>
          <p>
            <span className="font-semibold">Architektur: </span>
            {realm.architecture}
          </p>
          <p>
            <span className="font-semibold">Nebenstädte: </span>
            {realm.secondaryTowns}
          </p>
          <p>
            <span className="font-semibold">Dungeons / POIs: </span>
            {realm.dungeonsPois}
          </p>
          <p>
            <span className="font-semibold">Natur: </span>
            {realm.nature}
          </p>
          <p>
            <span className="font-semibold">Hook: </span>
            {realm.hooks}
          </p>
        </div>
      ) : geography ? (
        <div className="space-y-1.5 text-xs text-foreground">
          <p className="text-sm font-semibold">{geography.name}</p>
          <p className="text-muted-foreground">
            {geography.kind} · {geography.region}
          </p>
          <p>{geography.description}</p>
        </div>
      ) : (
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>
            {TERRA_CONA_REALMS.length} Reiche · {TERRA_CONA_REALMS.length} Hauptstädte ·{' '}
            {TERRA_CONA_GEOGRAPHY.length} kanonische Naturorte
          </p>
          <p>Hauptstadt oder Reich in der Hierarchie wählen, um die Übersicht zu öffnen.</p>
        </div>
      )}
    </div>
  );
}
