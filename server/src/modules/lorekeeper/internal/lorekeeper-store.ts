/**
 * Lorekeeper SQLite store — wiki, relationships, chronicle, notes, canvas, quests.
 * Location: server/src/modules/lorekeeper/internal/lorekeeper-store.ts
 */
import type { HostDatabase } from '../../../persistence/open-database.ts';
import { createLorekeeperArticlesStore } from './lorekeeper-articles-store.ts';
import { createLorekeeperChronicleStore } from './lorekeeper-chronicle-store.ts';
import { createLorekeeperQuestsProposalsStore } from './lorekeeper-quests-proposals-store.ts';
import { createLorekeeperRelationshipsStore } from './lorekeeper-relationships-store.ts';
import { createLorekeeperTaxonomyStore } from './lorekeeper-taxonomy-store.ts';

export type { LoreAccess, LoreExternalMentionCandidate } from './lorekeeper-store-shared.ts';

export function createLorekeeperStore(db: HostDatabase) {
  const taxonomy = createLorekeeperTaxonomyStore(db);
  const articles = createLorekeeperArticlesStore(db);
  const relationships = createLorekeeperRelationshipsStore(db);
  const chronicle = createLorekeeperChronicleStore(db);
  const questsProposals = createLorekeeperQuestsProposalsStore(db, {
    articles,
    relationships,
    chronicle,
  });

  return {
    ...taxonomy,
    ...articles,
    ...relationships,
    ...chronicle,
    ...questsProposals,
  };
}

export type LorekeeperStore = ReturnType<typeof createLorekeeperStore>;
