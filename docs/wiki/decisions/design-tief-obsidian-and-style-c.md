---
title: Design Tokens (Tief-Obsidian / Warmes Papier) & 14 Style-C Icons
updated: 2026-12-25
status: active
sources:
  - src/THEME_GUIDE.md
  - src/styles/globals.css
  - src/shared/ui/icons/SagaTreeIcons.tsx
  - PR #1414, #1418, #1431
---

# Design Tokens & 14 Style-C Icons

> Canonical visual specification: [`src/THEME_GUIDE.md`](../../../src/THEME_GUIDE.md). Technical tokens: [`src/styles/globals.css`](../../../src/styles/globals.css).

## Theme Tokens (PR `#1414`, WCAG AA contrast polish `#1431`)

| Role | Dark — `Tief-Obsidian` (default) | Light — `Warmes Papier` |
| --- | --- | --- |
| Background | `#030508` | `#F4F1EA` |
| Sidebar / Muted / Input | `#06090F` | `#ECE8DF` |
| Card / Popover | `#0A0E17` | `#FFFFFF` (`Input` also `#FFFFFF`) |
| Secondary / Elevated | `#101724` | `#ECE8DF` |
| Border | `#182233` | `#DDD8CC` |
| Foreground | `#E8EEF5` | `#141618` |
| Muted Foreground | `#7C8CA3` | `#5D6166` |
| Petrol Primary / Selection | `#097D92` (fg `#F8FAFC`) | `#0A7385` (fg `#FFFFFF`) |
| Gold Hover / Accent | `#DBA038` (fg `#030508`) | `#C48828` (fg `#141618` / `#FFFFFF` in theme guide) |
| Danger | `#D44E4A` | `#C43E35` |

### Key Visual Decisions
- **Petrol = selected / primary CTA**; **Gold = hover / accent**.
- Active tabs use **filled Petrol** surfaces — no 2px underline tabs.
- Calm, **matte flat surfaces**: no 4px cyan grid texture on `body`, no `shadow-sm` on standard cards/tabs/buttons (`shadow-none` + 1px `border-border`).
- Typography: `Darker Grotesque` (UI/headings 700, labels 500–600, body 400–500) + `JetBrains Mono` (code/data); zero serif fonts.

## 3-Layer Icon System (PR `#1418`)

1. **Layer 1 — 14 Style-C Signature Icons** (`src/shared/ui/icons/SagaTreeIcons.tsx`, re-exported via `src/shared/ui/index.ts`):
   - Contract: `viewBox="0 0 24 24"`, `fill="currentColor"`, `stroke="none"`, `data-saga-icon="true"`, `fillRule="evenodd" clipRule="evenodd"`, `aria-hidden="true"` default.
   - Exports: `SagaDashboardIcon`, `SagaAtlasIcon`, `SagaCharacterIcon`, `SagaTabletopIcon`, `SagaLorekeeperIcon`, `SagaInventoryIcon`, `SagaLibraryIcon`, `SagaMarketplaceIcon` (**`H2 · Gilden-Portal`** — rounded stone archway with keystone, two stout columns, and central 4-point nexus star; replaced legacy Basar-/Marktzelt in Hardening S4 / `#1411`), `SagaNpcCreatureIcon`, `SagaChronicleIcon`, `SagaQuestIcon`, `SagaLooksIcon`, `SagaSettingsIcon`, `SagaProfileIcon`.
2. **Layer 2 — Utility Icons:** `@phosphor-icons/react` (explicit named imports, `regular`, 16–20px). **Never add `lucide-react`**.
3. **Layer 3 — RPG / Play-World Assets:** Custom SVGs (`ArchetypeIcon`, `EssenceIcon`, `SpeciesTraitIcon`, `SkillIcon`, `AttributeD20Icon`, `WizardHatIcon`, `public/assets/*/*.svg`) and CC-BY-3.0 game-icons.net assets stay separate.
