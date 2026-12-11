-- Lorekeeper foundation (#lorekeeper-worldbuilding): wiki, relationships, chronicle,
-- notes, canvas, quests. Owner/saga scoped. Does NOT touch atlas tables.

CREATE TABLE IF NOT EXISTS lore_categories (
  id TEXT NOT NULL PRIMARY KEY,
  world_id TEXT,
  project_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('world', 'saga', 'personal')),
  owner_user_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'book',
  sort_order INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS lore_categories_project_idx ON lore_categories (project_id, archived, sort_order);
CREATE INDEX IF NOT EXISTS lore_categories_world_idx ON lore_categories (world_id, archived, sort_order);
CREATE INDEX IF NOT EXISTS lore_categories_owner_idx ON lore_categories (owner_user_id, scope);

CREATE TABLE IF NOT EXISTS lore_entity_types (
  id TEXT NOT NULL PRIMARY KEY,
  world_id TEXT,
  project_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('world', 'saga', 'personal')),
  owner_user_id TEXT NOT NULL,
  category_id TEXT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'cube',
  fields_json TEXT NOT NULL DEFAULT '[]',
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (category_id) REFERENCES lore_categories(id) ON DELETE SET NULL
) STRICT;

CREATE INDEX IF NOT EXISTS lore_entity_types_category_idx ON lore_entity_types (category_id);
CREATE INDEX IF NOT EXISTS lore_entity_types_project_idx ON lore_entity_types (project_id, archived);

CREATE TABLE IF NOT EXISTS lore_articles (
  id TEXT NOT NULL PRIMARY KEY,
  world_id TEXT,
  project_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('world', 'saga', 'personal')),
  owner_user_id TEXT NOT NULL,
  category_id TEXT,
  entity_type_id TEXT,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body_markdown TEXT NOT NULL DEFAULT '',
  cover_asset_id TEXT,
  properties_json TEXT NOT NULL DEFAULT '{}',
  tags_json TEXT NOT NULL DEFAULT '[]',
  visibility TEXT NOT NULL DEFAULT 'party'
    CHECK (visibility IN ('party', 'gm', 'private', 'public_candidate')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'canon', 'archived')),
  publish_status TEXT NOT NULL DEFAULT 'unpublished'
    CHECK (publish_status IN ('unpublished', 'approved', 'exported')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (category_id) REFERENCES lore_categories(id) ON DELETE SET NULL,
  FOREIGN KEY (entity_type_id) REFERENCES lore_entity_types(id) ON DELETE SET NULL
) STRICT;

CREATE INDEX IF NOT EXISTS lore_articles_project_idx ON lore_articles (project_id, status, updated_at);
CREATE INDEX IF NOT EXISTS lore_articles_world_idx ON lore_articles (world_id, status, updated_at);
CREATE INDEX IF NOT EXISTS lore_articles_owner_idx ON lore_articles (owner_user_id, scope);
CREATE INDEX IF NOT EXISTS lore_articles_category_idx ON lore_articles (category_id);
CREATE INDEX IF NOT EXISTS lore_articles_title_idx ON lore_articles (title);

CREATE TABLE IF NOT EXISTS lore_links (
  id TEXT NOT NULL PRIMARY KEY,
  project_id TEXT,
  world_id TEXT,
  source_article_id TEXT NOT NULL,
  target_kind TEXT NOT NULL
    CHECK (target_kind IN (
      'lore_article', 'character', 'npc', 'creature', 'item', 'quest',
      'session', 'event', 'note', 'external'
    )),
  target_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (source_article_id) REFERENCES lore_articles(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX IF NOT EXISTS lore_links_source_idx ON lore_links (source_article_id);
CREATE INDEX IF NOT EXISTS lore_links_target_idx ON lore_links (target_kind, target_id);

CREATE TABLE IF NOT EXISTS lore_relationships (
  id TEXT NOT NULL PRIMARY KEY,
  world_id TEXT,
  project_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('world', 'saga', 'personal')),
  owner_user_id TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  symmetric INTEGER NOT NULL DEFAULT 0 CHECK (symmetric IN (0, 1)),
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'party'
    CHECK (visibility IN ('party', 'gm', 'private')),
  valid_from_json TEXT,
  valid_to_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS lore_relationships_source_idx
  ON lore_relationships (source_kind, source_id);
CREATE INDEX IF NOT EXISTS lore_relationships_target_idx
  ON lore_relationships (target_kind, target_id);
CREATE INDEX IF NOT EXISTS lore_relationships_project_idx
  ON lore_relationships (project_id, relation_type);

CREATE TABLE IF NOT EXISTS lore_calendars (
  id TEXT NOT NULL PRIMARY KEY,
  world_id TEXT,
  project_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('world', 'saga', 'personal')),
  owner_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  epoch_label TEXT NOT NULL DEFAULT '',
  months_json TEXT NOT NULL DEFAULT '[]',
  weekdays_json TEXT NOT NULL DEFAULT '[]',
  leap_rules_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS lore_ages (
  id TEXT NOT NULL PRIMARY KEY,
  calendar_id TEXT NOT NULL,
  world_id TEXT,
  project_id TEXT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  start_sort_key TEXT NOT NULL,
  end_sort_key TEXT,
  color_token TEXT NOT NULL DEFAULT 'primary',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (calendar_id) REFERENCES lore_calendars(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX IF NOT EXISTS lore_ages_calendar_idx ON lore_ages (calendar_id, start_sort_key);

CREATE TABLE IF NOT EXISTS lore_events (
  id TEXT NOT NULL PRIMARY KEY,
  world_id TEXT,
  project_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('world', 'saga', 'personal')),
  owner_user_id TEXT NOT NULL,
  calendar_id TEXT,
  age_id TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL DEFAULT 'history',
  start_sort_key TEXT NOT NULL,
  end_sort_key TEXT,
  start_display TEXT NOT NULL DEFAULT '',
  end_display TEXT,
  fuzzy INTEGER NOT NULL DEFAULT 0 CHECK (fuzzy IN (0, 1)),
  participants_json TEXT NOT NULL DEFAULT '[]',
  tags_json TEXT NOT NULL DEFAULT '[]',
  visibility TEXT NOT NULL DEFAULT 'party'
    CHECK (visibility IN ('party', 'gm', 'private')),
  source_session_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (calendar_id) REFERENCES lore_calendars(id) ON DELETE SET NULL,
  FOREIGN KEY (age_id) REFERENCES lore_ages(id) ON DELETE SET NULL
) STRICT;

CREATE INDEX IF NOT EXISTS lore_events_project_idx ON lore_events (project_id, start_sort_key);
CREATE INDEX IF NOT EXISTS lore_events_session_idx ON lore_events (source_session_id);

CREATE TABLE IF NOT EXISTS lore_notes (
  id TEXT NOT NULL PRIMARY KEY,
  world_id TEXT,
  project_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('world', 'saga', 'personal')),
  owner_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  visibility TEXT NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('party', 'gm', 'private')),
  links_json TEXT NOT NULL DEFAULT '[]',
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS lore_notes_owner_idx ON lore_notes (owner_user_id, archived, updated_at);
CREATE INDEX IF NOT EXISTS lore_notes_project_idx ON lore_notes (project_id, archived, updated_at);

CREATE TABLE IF NOT EXISTS lore_canvas_boards (
  id TEXT NOT NULL PRIMARY KEY,
  world_id TEXT,
  project_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('world', 'saga', 'personal')),
  owner_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('party', 'gm', 'private')),
  viewport_json TEXT NOT NULL DEFAULT '{"x":0,"y":0,"zoom":1}',
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS lore_canvas_nodes (
  id TEXT NOT NULL PRIMARY KEY,
  board_id TEXT NOT NULL,
  kind TEXT NOT NULL
    CHECK (kind IN (
      'text', 'note', 'lore_article', 'character', 'npc', 'quest',
      'event', 'image', 'link', 'group',
      'stroke', 'rect', 'ellipse', 'polygon', 'arrow'
    )),
  ref_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  x REAL NOT NULL DEFAULT 0,
  y REAL NOT NULL DEFAULT 0,
  width REAL NOT NULL DEFAULT 220,
  height REAL NOT NULL DEFAULT 120,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (board_id) REFERENCES lore_canvas_boards(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX IF NOT EXISTS lore_canvas_nodes_board_idx ON lore_canvas_nodes (board_id);

CREATE TABLE IF NOT EXISTS lore_canvas_edges (
  id TEXT NOT NULL PRIMARY KEY,
  board_id TEXT NOT NULL,
  from_node_id TEXT NOT NULL,
  to_node_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (board_id) REFERENCES lore_canvas_boards(id) ON DELETE CASCADE,
  FOREIGN KEY (from_node_id) REFERENCES lore_canvas_nodes(id) ON DELETE CASCADE,
  FOREIGN KEY (to_node_id) REFERENCES lore_canvas_nodes(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX IF NOT EXISTS lore_canvas_edges_board_idx ON lore_canvas_edges (board_id);

CREATE TABLE IF NOT EXISTS lore_quests (
  id TEXT NOT NULL PRIMARY KEY,
  project_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  quest_type TEXT NOT NULL DEFAULT 'side'
    CHECK (quest_type IN ('main', 'side', 'personal')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'available', 'active', 'completed', 'failed', 'cancelled', 'archived')),
  giver_kind TEXT,
  giver_id TEXT,
  prerequisites_json TEXT NOT NULL DEFAULT '[]',
  objectives_json TEXT NOT NULL DEFAULT '[]',
  rewards_description TEXT NOT NULL DEFAULT '',
  gm_notes TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'gm'
    CHECK (visibility IN ('party', 'gm', 'private')),
  links_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS lore_quests_project_idx ON lore_quests (project_id, status, updated_at);

CREATE TABLE IF NOT EXISTS lore_saved_views (
  id TEXT NOT NULL PRIMARY KEY,
  project_id TEXT,
  owner_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  view_kind TEXT NOT NULL DEFAULT 'table'
    CHECK (view_kind IN ('categories', 'list', 'table', 'cards')),
  filters_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS lore_saved_views_owner_idx ON lore_saved_views (owner_user_id, project_id);
