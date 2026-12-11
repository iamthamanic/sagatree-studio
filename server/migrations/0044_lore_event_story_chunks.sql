-- Storygraph: 15-minute chunk summaries + player/NPC roster for Actual-Play transcripts.
ALTER TABLE lore_events ADD COLUMN story_chunks_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE lore_events ADD COLUMN story_roster_json TEXT NOT NULL DEFAULT '[]';
