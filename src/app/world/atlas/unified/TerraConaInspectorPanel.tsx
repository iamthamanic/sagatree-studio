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
} from '../../../../domains/world/terra-cona';
import { useLocale } from '../../../../lib/i18n';

export type TerraConaInspectorPanelProps = {
  readonly activeLabel: string | null;
};

function localizeGeoType(geoType: string, t: (key: string) => string): string {
  const norm = geoType.trim().toLowerCase();
  if (norm === 'festland') return t('editors.atlas.geoType.mainland');
  if (norm === 'insel') return t('editors.atlas.geoType.island');
  if (norm === 'halbinsel') return t('editors.atlas.geoType.peninsula');
  if (norm.includes('fjord')) return t('editors.atlas.geoType.peninsulaFjord');
  if (norm.includes('tasmanien')) return t('editors.atlas.geoType.islandTasmania');
  return geoType;
}

export function TerraConaInspectorPanel({ activeLabel }: TerraConaInspectorPanelProps) {
  const { t } = useLocale();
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
            {realm.size} · {localizeGeoType(realm.geoType, t)} · {realm.styleNote}
          </p>
          <p>
            <span className="font-semibold">{t('editors.atlas.realm.biome')}: </span>
            {realm.biome}
          </p>
          <p>
            <span className="font-semibold">{t('editors.atlas.realm.peoples')}: </span>
            {realm.peoples}
          </p>
          <p>
            <span className="font-semibold">{t('editors.atlas.realm.architecture')}: </span>
            {realm.architecture}
          </p>
          <p>
            <span className="font-semibold">{t('editors.atlas.realm.secondaryTowns')}: </span>
            {realm.secondaryTowns}
          </p>
          <p>
            <span className="font-semibold">{t('editors.atlas.realm.dungeonsPois')}: </span>
            {realm.dungeonsPois}
          </p>
          <p>
            <span className="font-semibold">{t('editors.atlas.realm.nature')}: </span>
            {realm.nature}
          </p>
          <p>
            <span className="font-semibold">{t('editors.atlas.realm.hook')}: </span>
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
            {t('editors.atlas.realm.summary', {
              realms: String(TERRA_CONA_REALMS.length),
              capitals: String(TERRA_CONA_REALMS.length),
              geo: String(TERRA_CONA_GEOGRAPHY.length),
            })}
          </p>
          <p>{t('editors.atlas.realm.hint')}</p>
        </div>
      )}
    </div>
  );
}
