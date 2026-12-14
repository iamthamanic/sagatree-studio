# NPC label — retire user-facing “NSC”

## Goal

Product UI chrome labels say **NPC** / **Kreaturen**, never **NSC**, matching `npc-creature` domain IDs and Library copy (generated rulebook prose under `src/domains/rulebook/generated/**` is out of scope for this UI-copy slice).

## Acceptance

- [x] Atlas pin/role selects: `NPC` / `NPC / Verbündeter (Gold)` (not NSC)
- [x] Saga workspace catalog: create/label uses NPC
- [x] Prepared-adventure fixture panel copy uses NPC
- [x] No user-facing `NSC` (singular or plural `NSCs`) in UI chrome labels under `src/**/*.{ts,tsx}`; generated rulebook output (`src/domains/rulebook/generated/**`) is exempt

## Non-goals

- Domain/API rename (already `npc-creature`)
- Rulebook markdown/corpus rename (`docs/sagatree core rules.md` and `src/domains/rulebook/generated/**`)
- Terra Cona content pack (#1342)
- Dornhain retirement (#1343)
