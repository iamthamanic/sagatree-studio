-- LORE-01: World setting metadata + Lorekeeper @-mentions, typed relations/factions (F19)
-- and fine-grained zero-spoiler visibility grants (F27).
--
-- Keeps existing SQLite CHECK constraints on lore_articles.visibility and
-- lore_relationships.visibility intact (no DROP/RECREATE inside BEGIN IMMEDIATE).
-- Fine-grained scopes ('gm_only' | 'selected_players' | 'party') are persisted in
-- reveal_scope + visible_to_user_ids_json while mapping 'gm_only' / 'selected_players'
-- to visibility = 'gm' so legacy readers fail closed.

ALTER TABLE worlds ADD COLUMN setting_genre TEXT NOT NULL DEFAULT 'fantasy';
ALTER TABLE worlds ADD COLUMN currency_label TEXT NOT NULL DEFAULT 'Gold';
ALTER TABLE worlds ADD COLUMN naming_style_tags_json TEXT NOT NULL DEFAULT '[]';

ALTER TABLE world_places ADD COLUMN naming_style_tags_json TEXT NOT NULL DEFAULT '[]';

ALTER TABLE lore_articles ADD COLUMN visible_to_user_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE lore_articles ADD COLUMN reveal_scope TEXT;

ALTER TABLE lore_relationships ADD COLUMN label TEXT NOT NULL DEFAULT '';
ALTER TABLE lore_relationships ADD COLUMN gm_only INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lore_relationships ADD COLUMN visible_to_user_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE lore_relationships ADD COLUMN reveal_scope TEXT;
