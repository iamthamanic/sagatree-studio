/**
 * One-shot fixture rewrite: Terra Cona v8 map, star-calibrated capitals, canonical labels.
 * Location: scripts/terra-cona-apply-canonical-fixtures.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url);
const world = jiti(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));

const hierarchyPath = join(root, '.qa/fixtures/auenwelt-v1/terra-cona-hierarchy.json');
const metaPath = join(root, '.qa/fixtures/auenwelt-v1/terra-cona-meta.json');
const hierarchy = JSON.parse(readFileSync(hierarchyPath, 'utf8'));
const meta = JSON.parse(readFileSync(metaPath, 'utf8'));

const byCapital = new Map(world.TERRA_CONA_REALMS.map((r) => [r.capital, r]));
const byRealm = new Map(world.TERRA_CONA_REALMS.map((r) => [r.name, r]));

for (const place of hierarchy.places) {
  const realm = byRealm.get(place.name);
  if (realm && place.kind === 'country') {
    place.anchor = { x: realm.capitalX, y: realm.capitalY };
    place.description = `${realm.name} — ${realm.biome}`;
  }
  const capitalRealm = byCapital.get(place.name);
  if (capitalRealm && place.azgaar?.capital) {
    // Capital settlement maps stay centered on their state map (state-local 500,500).
    place.anchor = { x: 500, y: 500 };
    place.description = `${capitalRealm.capital} — Hauptstadt von ${capitalRealm.name}. ${capitalRealm.architecture}`;
  }
}

for (const map of hierarchy.maps) {
  const capitalRealm = byCapital.get(map.title);
  if (capitalRealm && String(map.sourceId).startsWith('map:burg:') && Number(String(map.sourceId).slice(9)) <= 23) {
    map.parentAnchor = {
      ...map.parentAnchor,
      centerX: 500,
      centerY: 500,
    };
  }
  const realm = byRealm.get(map.title);
  if (realm && String(map.sourceId).startsWith('map:state:')) {
    map.parentAnchor = {
      ...map.parentAnchor,
      centerX: realm.capitalX,
      centerY: realm.capitalY,
    };
  }
}

hierarchy.hierarchyRevision = 12;
writeFileSync(hierarchyPath, `${JSON.stringify(hierarchy)}\n`);

meta.basemapPublicUrl = world.TERRA_CONA_BASEMAP_URL;
meta.basemapTileLayer = null;
meta.atlasLabels = world.buildTerraConaCanonicalAtlasLabels();
meta.canvasRevision = 12;
meta.hierarchyRevision = 12;
meta.width = 1280;
meta.height = 720;
writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`);

console.log('terra-cona fixtures updated: revision 12, 23 capitals, canonical labels');
