# Acceptance — Lorekeeper / Worldbuilding / Aiberto

Branch: `feat/lorekeeper-worldbuilding-aiberto`

## Scope shipped in this slice

- Isolated worktree/branch from `origin/main`
- Marketplace hub: large button opens `https://sagatree.net` (iframe blocked by CSP)
- Saga Welt tab renamed to **Lorekeeper** with panes Wiki / Beziehungen / Chronik / Canvas / Notizen
- Host module `server/src/modules/lorekeeper` + migration `0038_lorekeeper_foundation.sql`
- Authorized CRUD for categories, entity types, articles, relationships, calendars/ages/events, notes, canvas, quests
- Quest editor uses new host tables (quarantined Edge quests remain inactive)
- Aiberto nav companion face animation (reduced-motion aware)
- Atlas keepalive path untouched except mounting lore/quests alongside parked map

## Atlas isolation

Protected paths must remain unchanged:

- `src/app/world/atlas/**`
- `src/domains/world/atlas/**`
- `src/infrastructure/world/atlas*/**`

## Marketplace

Primary product path: open SagaTree.net in system browser. No Studio commerce dual path.

## Aiberto hatch / LLM

- Ja → connect prompt first; service line only after connect/skip
- Nein → light-silhouette return to egg; sidebar slot empties while hatch open
- Skip Organize → book speech + reading gesture, then leave
- Real LLM provider marks; subscription OAuth stays fail-closed until wired

## Composition Gate

- Proof: `.qa/runs/composition-gate-lorekeeper-worldbuilding-aiberto.md`
- Verdict: CLEAR
- HEAD_SHA: 349015814fec87e2d6438917744eede691fedc91
