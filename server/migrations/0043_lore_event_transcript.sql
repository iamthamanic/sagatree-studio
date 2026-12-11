-- Lore chronicle story events: full session transcript (editable Storygraph).
ALTER TABLE lore_events ADD COLUMN transcript_markdown TEXT NOT NULL DEFAULT '';
