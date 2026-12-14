# NPC label — retire user-facing “NSC”

## Goal

Product UI says **NPC** / **Kreaturen**, never **NSC**, matching `npc-creature` domain IDs and Library copy.

## Acceptance

- [x] Atlas pin/role selects: `NPC` / `NPC / Verbündeter (Gold)` (not NSC)
- [x] Saga workspace catalog: create/label uses NPC
- [x] Prepared-adventure fixture panel copy uses NPC
- [x] No user-facing `NSC` (singular or plural `NSCs`) under `src/**/*.{ts,tsx}`

## Non-goals

- Domain/API rename (already `npc-creature`)
- Terra Cona content pack (#1342)
- Dornhain retirement (#1343)
