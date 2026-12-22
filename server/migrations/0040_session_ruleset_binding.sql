-- MP-R05 (#1357): Bind play_sessions to a ruleset + seed official ruleset catalog rows.
-- Module ownership: rulesets → rulesets; play_sessions → session.

INSERT INTO rulesets (
  id,
  creator_user_id,
  name,
  description,
  version,
  attributes_config_json,
  skills_config_json,
  classes_config_json,
  races_config_json,
  combat_rules_json,
  dice_rules_json,
  level_progression_json,
  is_official,
  is_public,
  is_marketplace_item,
  downloads_count,
  rating,
  created_at,
  updated_at
) VALUES
  (
    'sagatree-core',
    NULL,
    'SagaTree Core',
    'Offizielles SagaTree-Core-Regelwerk (Standard-Paket).',
    '1.0.0',
    '{"primary":["strength","dexterity","endurance","mind","perception","charisma"],"derived":["hp","defense","initiative","movement","momentum"]}',
    '[]',
    '[]',
    '[]',
    '{}',
    '{"core":"1d20"}',
    '{}',
    1,
    1,
    0,
    0,
    NULL,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  ),
  (
    'dnd-5.5e',
    NULL,
    'D&D 5e (SRD 5.2)',
    'Offizielles D&D 5e Regelwerk auf Basis von SRD 5.2.',
    '5.2',
    '{"primary":["STR","DEX","CON","INT","WIS","CHA"],"derived":["HP","AC","Initiative","Speed"]}',
    '[]',
    '[]',
    '[]',
    '{}',
    '{"core":"1d20"}',
    '{}',
    1,
    1,
    0,
    0,
    NULL,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  )
ON CONFLICT(id) DO UPDATE SET
  creator_user_id = NULL,
  name = excluded.name,
  description = excluded.description,
  version = excluded.version,
  attributes_config_json = excluded.attributes_config_json,
  skills_config_json = excluded.skills_config_json,
  classes_config_json = excluded.classes_config_json,
  races_config_json = excluded.races_config_json,
  combat_rules_json = excluded.combat_rules_json,
  dice_rules_json = excluded.dice_rules_json,
  level_progression_json = excluded.level_progression_json,
  is_official = 1,
  is_public = 1,
  is_marketplace_item = 0,
  updated_at = excluded.updated_at;

ALTER TABLE play_sessions ADD COLUMN ruleset_key TEXT NOT NULL DEFAULT 'sagatree-core';

UPDATE play_sessions
SET ruleset_key = 'sagatree-core'
WHERE ruleset_key IS NULL OR TRIM(ruleset_key) = '';

CREATE INDEX IF NOT EXISTS play_sessions_ruleset_key_idx
  ON play_sessions (ruleset_key);
