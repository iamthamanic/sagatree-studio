-- Allow whiteboard marks (stroke, shapes, arrow) on lore canvas nodes.
-- Existing databases already applied 0038 with the narrower CHECK.

PRAGMA foreign_keys = OFF;

CREATE TABLE lore_canvas_nodes_v2 (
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
);

INSERT INTO lore_canvas_nodes_v2 (
  id, board_id, kind, ref_id, title, body, x, y, width, height, meta_json, created_at, updated_at
)
SELECT id, board_id, kind, ref_id, title, body, x, y, width, height, meta_json, created_at, updated_at
FROM lore_canvas_nodes;

DROP TABLE lore_canvas_nodes;
ALTER TABLE lore_canvas_nodes_v2 RENAME TO lore_canvas_nodes;
CREATE INDEX IF NOT EXISTS lore_canvas_nodes_board_idx ON lore_canvas_nodes (board_id);

PRAGMA foreign_keys = ON;
