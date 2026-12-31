# SagaTree Corporate Identity and UI Theme Guide

## Status

Diese Datei ist die kanonische visuelle Designsystem-Referenz fuer SagaTree. Fuer AI-/Figma-Make-Generierung gilt zusaetzlich `src/guidelines/Guidelines.md`. Die technische Source of Truth sind die Theme-Tokens in `src/styles/globals.css` und die Primitives unter `src/shared/ui/`.

Produktverhalten ist separat verbindlich definiert:
- `docs/concepts/conductor-experience-contract.md` fuer Performance Mode, Live-Steuerung, Responsivitaet, Motion, Command Depth und Mastery.
- `docs/concepts/imagination-first-visualization-contract.md` fuer Scenes, Program/Viewer, 2D/3D, Visual Authority, Progressive Materialization und Imagination Preservation.
- `docs/concepts/adaptive-ui-experience-contract.md` fuer Adaptive UI / Mobile Experience (Phone/Tablet/Desktop-Rekomposition, Touch Targets, Safe Areas, Accessibility, `AU-*` Gates).

Diese Experience-Vertraege sind keine optionalen Designhinweise. Relevante UI-/Visualisierungsfeatures muessen ihre Gates erfuellen oder eine explizite Abweichung dokumentieren.

**Entdopplung:** Visuelle Tokens, Markenrollen und Control-Affordances bleiben in diesem THEME_GUIDE. Messbare Mobile-/Viewport-/Touch-/Safe-Area-/Recomposition-Regeln und `AU-*` Gates stehen nur im Adaptive-UI-Contract — hier nicht widerspruechlich duplizieren.

## Design Read

**SagaTree** ist eine dunkle, werkzeugartige TTRPG-Oberflaeche — kein generisches Gaming-Dashboard. Dunkle, ruhige Surfaces und zwei Markenfarben aus dem Logo; professionell und fokussiert, nicht wie eine Marketing-Landingpage.

## Farbpalette

### Light Mode — Warmes Papier

| Rolle | Farbe | Hex |
|---|---|---|
| Background | Warmes Papier | `#F4F1EA` |
| Card / Popover / Input | White | `#FFFFFF` |
| Sidebar / Secondary / Muted | Warmes Alabaster | `#ECE8DF` |
| Foreground | Ink | `#141618` |
| Muted Foreground | Warm Slate | `#5D6166` |
| Brand Selection / CTA | Petrol | `#0A7385` |
| Primary Foreground | White | `#FFFFFF` |
| Brand Hover / Accent | Gold | `#C48828` |
| Accent Foreground | White | `#FFFFFF` |
| Border | Warm Paper Border | `#DDD8CC` |
| Switch Background | Warm Sand | `#CFC9BA` |
| Danger | Red | `#C43E35` |

### Dark Mode — Tief-Obsidian (Standard-Dark-Mode)

| Rolle | Farbe | Hex |
|---|---|---|
| Background | Tief-Obsidian | `#030508` |
| Sidebar / Muted / Input | Deep Midnight | `#06090F` |
| Card / Popover | Obsidian Card | `#0A0E17` |
| Secondary / Elevated | Elevated Slate | `#101724` |
| Foreground | Ice White | `#E8EEF5` |
| Muted Foreground | Cool Slate | `#7C8CA3` |
| Brand Selection / CTA | Petrol | `#097D92` |
| Primary Foreground | Off-White | `#F8FAFC` |
| Brand Hover / Accent | Gold / Amber | `#DBA038` |
| Accent Foreground | Tief-Obsidian | `#030508` |
| Border / Switch Background | Deep Border | `#182233` |
| Danger | Red | `#D44E4A` |

## Flaechen & Radius

- **Ruhige, matte Flaechen:** Keine 4px-Cyan-Gittertextur (`repeating-linear-gradient`) auf `body` oder `.dark body`.
- **Flache 1px-Hierarchie:** Standard-Cards, Tabs und Buttons nutzen `shadow-none` mit klarem `border-border` statt `shadow-sm` oder halbtransparenten `border-foreground/10`-Rahmen. Schatten nur fuer echte Ebenen-Overlays (Popovers/Dropdowns).
- **Radius-Skala (`--radius: 0.375rem`):** `6px` (`rounded-md`) fuer Controls (Buttons, Inputs, Selects, Textareas, TabsTrigger, Badges), `8px` (`rounded-lg`) fuer Cards, `TabsList`, Dialoge und Select-Dropdowns, `10px` (`rounded-xl`) fuer groessere Container.

## Verbindliche Farbrollen

### Cyan / Teal

Cyan ist die **Hauptfarbe aus dem Logo** und steht fuer **Auswahl** sowie **wichtigste Aktion**.

Verwendung:
- Primaere CTA (gefuellt)
- aktiver Tab / ausgewaehlte Segmented-Control-Option
- Keyboard-Focus-Ringe
- Links und funktionale Navigation
- Progress und Status

Nicht verwenden fuer:
- Destructive Actions
- Disabled States
- zufaellige Dekoration

### Gold / Amber

Gold ist die **Sekundaerfarbe aus dem Logo** und steht fuer **Hover-Feedback** sowie Premium-Akzente.

Verwendung:
- Hover auf primaeren CTAs und aktiven Tabs
- Hover auf Outline-/Ghost-Actions und inaktiven Tabs
- Level-, Achievement- und Premium-Akzente

Nicht verwenden fuer:
- Standard-Auswahlzustand (dafuer Cyan)
- Destructive Actions
- Disabled States
- reine Focus-Indikation

### Merksatz

**Cyan = ausgewaehlt oder wichtigste Aktion. Gold = Hover und Premium-Akzent.**

Damit folgt die UI dem Logo: Tuerkis/Cyan dominiert, Gold akzentuiert Interaktion.

## Theme-Tokens

Die vorhandenen Basis-Tokens bleiben bestehen:

```css
:root {
  /* Warmes Papier (Light Mode) */
  --background: #F4F1EA;
  --foreground: #141618;
  --card: #FFFFFF;
  --primary: #0A7385;
  --primary-foreground: #FFFFFF;
  --accent: #C48828;
  --accent-foreground: #141618;
  --destructive: #C43E35;
  --destructive-foreground: #FFFFFF;
  --border: #DDD8CC;
  --radius: 0.375rem;
}

.dark {
  /* Tief-Obsidian (Standard Dark Mode) */
  --background: #030508;
  --foreground: #E8EEF5;
  --card: #0A0E17;
  --primary: #097D92;
  --primary-foreground: #F8FAFC;
  --accent: #DBA038;
  --accent-foreground: #030508;
  --destructive: #D44E4A;
  --destructive-foreground: #030508;
  --border: #182233;
}
```

Semantische Verwendung:
- `primary` = Cyan/Teal, Auswahl und primaere CTA
- `accent` = Gold/Amber, Hover-Feedback und Premium-Akzent

Keine neuen Hex-Hardcodes in Feature-Komponenten, wenn ein semantischer Theme-Token existiert.

## Typografie

SagaTree verwendet Darker Grotesque fuer UI und Headings.

```css
font-family: 'Darker Grotesque', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
```

- Headings: 700
- UI-Labels: 500 bis 600
- Body: 400 bis 500
- Keine zusaetzlichen Serif-Fonts in der Produkt-UI

## Iconography

Kanonische visuelle Referenz fuer Produkt-Icons. Implementierungsbeispiele: `docs/ui-styleguide.md`.

### 3-Ebenen-Icon-Regel (Stil C + Phosphor + Spielwelt)

SagaTree trennt Produkt-Icons sauber in drei Ebenen:

1. **Ebene 1 — 14 Signature-Icons (`src/shared/ui/icons/SagaTreeIcons.tsx`, exportiert via `src/shared/ui/index.ts`):**
   Monochrome Vektor-Embleme im Stil `C · Geschliffene Embleme` fuer Kernnavigation, Sidebar, Bibliothek und Saga-Tabs.
   - Regeln: `viewBox="0 0 24 24"`, `fill="currentColor"`, `stroke="none"`, `data-saga-icon="true"`, `fillRule="evenodd" clipRule="evenodd"`, `aria-hidden="true"` als Default (sofern kein `aria-label` uebergeben wird).
   - Vererben automatisch die aktiven Theme-Tokens (Petrol / Gold / Muted / Primary-Foreground); aktive Tabs schuetzen `svg[data-saga-icon]` vor ungewolltem `stroke`.

   | Komponente | Motiv (Stil C) | Primaere Slots |
   |---|---|---|
   | `SagaDashboardIcon` | Kahler verzweigter Weltenbaum | Sidebar / Mobile Home, Saga Übersicht |
   | `SagaAtlasIcon` | Solide Weltkugel `A1` mit Kontinenten (kein Drahtgitter) | Bibliothek Welten, Welt-Tab Karte, 3D-Atlas |
   | `SagaCharacterIcon` | Neutrale Unisex-Büste `C7` mit vertikalem Mittelschnitt | Bibliothek Charaktere |
   | `SagaTabletopIcon` | Facettierter W20-Würfel | Spieltisch |
   | `SagaLorekeeperIcon` | Runenbuch mit `R`-Rune & Lesezeichen | Welt-Tab Lorekeeper |
   | `SagaInventoryIcon` | Truhe mit Schlüsselloch-Schließe | Bibliothek Items, Welt-Tab Gegenstände |
   | `SagaLibraryIcon` | 4-Bände-Buchreihe | Sidebar / Mobile Bibliothek |
   | `SagaMarketplaceIcon` | H2 · Gilden-Portal (Torbogen mit Nexus-Stern) | Sidebar / Mobile Marktplatz |
   | `SagaNpcCreatureIcon` | Doppel-`C7`-Unisex-Büste | Bibliothek NPCs & Kreaturen, Welt-Tab NPCs |
   | `SagaChronicleIcon` | Aufgeschlagene Chronik mit Lesezeichen | Bibliothek Sagas, Saga-Tab Welt |
   | `SagaQuestIcon` | Entrollte Pergament-Rolle mit Rauten-`!` | Welt-Tab Quests |
   | `SagaLooksIcon` | Facettierter Kristall-Diamant | Bibliothek Looks |
   | `SagaSettingsIcon` | 8-Zahn-Präzisionszahnrad | Sidebar / Header Einstellungen, Saga Einstellungen |
   | `SagaProfileIcon` | Rundes Medaillon mit ausgeschnittener `C7`-Büste | Mobile Profil / Account |

2. **Ebene 2 — Utility-Icons ([`@phosphor-icons/react`](https://github.com/phosphor-icons/react), ~187 Icons):**
   Alle allgemeinen Aktionen, Dialoge, Forms und Status-Icons (`Plus`, `X`, `Trash`, `Eye`, `MagnifyingGlass`, `CircleNotch`, …) bleiben `@phosphor-icons/react` (`regular`, 16–20 px) und erben automatisch die Tief-Obsidian- / Warmes-Papier-Tokens.
   - **Nicht zulaessig:** neue `lucide-react`-Abhaengigkeiten oder Namespace-Imports.

3. **Ebene 3 — Spielwelt-Assets (unveraendert + B2-Opt Core-Ability- & Speziesmerkmals-Icons):**
   Spezialisierte RPG-Assets (`ArchetypeIcon`, `EssenceIcon`, `SkillIcon`, `AttributeD20Icon`, `WizardHatIcon`, `public/assets/*/*.svg`) sowie lokale CC-BY-3.0 [game-icons.net](https://game-icons.net/)-Symbole bleiben eigenstaendig.
   - **Core-Ability-Icons (`B2-Opt`, `src/shared/ui/icons/AbilityIcon.tsx` + `ability-icon-paths.json`):** 155/155 Core-Fähigkeiten (`5 fixedCoreAbilities` + `150 abilities`) als 100 % SagaTree-eigene Holzschnitt-/Stencil-Silhouetten (`viewBox="0 0 96 96"`, `fill="currentColor"`, `fillRule="evenodd"`, `gzip(pathD) <= 1.024 B`, Roh-SVG `<= 2.200 B`). Verifiziert: `minGz=537 B`, `medianGz=840 B`, `maxGz=928 B`, `sumGz=123,6 KiB`, `fileGz=104,0 KiB`, `maxRawSvg=2.200 B`. Keine CC-BY-Fremdicons für Core-Fähigkeiten.
   - **Speziesmerkmals- & Sub-Option-Icons (`B2-Opt`, `src/shared/ui/icons/SpeciesTraitIcons.tsx` + `species-trait-icon-paths.json`):** 43/43 eigene Holzschnitt-/Stencil-Silhouetten (`14` Haupt-Speziesmerkmale + `29` Sub-Optionen aus `Sinne`, `Gefahrenarten`, `Umgebungen`, `Sichtformen`, `Extremumwelten`; `viewBox="0 0 96 96"`, `fill="currentColor"`, `fillRule="evenodd"`, `gzip(pathD) <= 1.024 B`, Roh-SVG `<= 2.200 B`). Verifiziert: `minGz=460 B`, `medianGz=808 B`, `maxGz=913 B`, `sumGz=31,8 KiB`, `fileGz=27,7 KiB`, `maxRawSvg=2.196 B`. Render-Komponenten: `SpeciesTraitSvgIcon` (genutzt von `SpeciesTraitIcon`), `SpeciesTraitEmblem` (flaches Badge auf Merkmalskarten, `shadow-none`, Petrol selected / Gold hover), `SpeciesTraitOptionEmblem` (`18×18`/`20×20 px` im Sub-Option-`SelectTrigger` und in jedem `SpeciesTraitOptionItem` außerhalb von `ItemText`). Test-Gate: `scripts/species-trait-icons-b2-opt.self-test.mjs`.
   - **`AbilityEmblem`-Rahmen (`size="md"` 44×44 px / `min-w-11 min-h-11`, `size="sm"` 36×36 px nur innerhalb eines `min-h-11`-Wrappers, `shadow-none`):**
     - **Archetyp** (`fighter`/`thinker`/`healer`/`rebel`/`diplomat` inkl. dt. Schlüssel): abgeschrägtes Achteck-Badge (`clip-path`, 2-Lagen-`p-px`-Rand mit `7px`/`6.41px`-Fase für gleichmäßige 1px-Diagonalen)
     - **Essenz** (`physical`/`mental`/`spiritual`/`technological`/`bound` inkl. dt. Schlüssel): abgerundetes Petrol-Badge (`rounded-[10px]`)
     - **Rang I–III (IV–V):** 1–3 (bzw. 4–5) subtile Pips unten rechts — Gold `#DBA038` (Dark) / `#8A5A0B` (Light, WCAG-AA-Kontrast `>= 3:1` auf Papier), `primary-foreground/90` (weiß) bei `selected`, `muted-foreground/60` bei `locked`
     - **Zustände:** Standard-Glyph Petrol `#0A7385` (Light) / `#5CD0E3` (Dark, `9.9:1` auf `#101724`); Selected = gefülltes Petrol (`#097D92` Dark / `#0A7385` Light) mit `#F8FAFC`/`#FFFFFF`; Hover = Gold (`#DBA038` Dark / `#8A5A0B` Light) — dekorativ `aria-hidden="true"` neben Titel.
   - Reproduzierbare Pipeline: `scripts/icons/vectorize-ability-sheet.mjs` (`ffmpeg` + `resvg`), Test-Gate: `scripts/ability-icons-b2-opt.self-test.mjs`.

### Standardbibliothek (Ebene 2)

- **Utility-Icons (Produkt-UI):** [`@phosphor-icons/react`](https://github.com/phosphor-icons/react) — verpflichtend ausserhalb der 14 Ebene-1-Signature-Icons und Ebene-3-Spielwelt-Assets.
- **Nicht zulaessig:** neue `lucide-react`-Abhaengigkeiten oder gemischte Icon-Familien in Navigation/Chrome.
- Imports explizit und tree-shaking-freundlich (`import { Plus, MagnifyingGlass } from '@phosphor-icons/react'`). Keine Namespace-Imports der gesamten Bibliothek.
- Icons nutzen `currentColor` bzw. vorhandene Theme-Tokens — keine willkuerlichen Hex-Farben.

### Weights und Groessen (Defaults)

| Kontext | Phosphor Weight | Standardgroesse |
|---|---|---|
| Sidebar – inaktiv | `regular` | 20 px |
| Sidebar – aktiv | `regular` (Cyan/`primary` Surface + `currentColor`) | 20 px |
| Hauptnavigation | `regular` | 20 px |
| Buttons und Actions | `regular` | 16–20 px |
| Formulare und Controls | `regular` | 16–20 px |
| Dashboard-Feature-Karten | `regular` | 24–32 px |
| Groessere Feature-Illustrationen | `duotone` | 24–32 px |
| Status und Warnungen | `regular` / `fill` | 16–20 px |

Defaults duerfen bestehende Layouts nicht zerstören; optische Einheitlichkeit vor starrer Pixelzahl.

### Farben und Zustaende

- Standard: Foreground-/Muted-Tokens.
- Aktive Navigation: Cyan/Teal (`primary` / Sidebar-Accent).
- Hover: Gold/Amber gemaess Theme.
- Destructive: Danger-Tokens.
- Disabled: bestehende Disabled-Konventionen.
- Zustaende nie ausschliesslich ueber Farbe; Active zusaetzlich ueber Surface (`bg-primary`).

### Sidebar

- Eingeklappt und ausgeklappt: Ebene-1-Signature-Icons (`Saga*Icon`) fuer Hauptmodule/Einstellungen/Profil und Phosphor (`regular`, 20 px) fuer Chrome-Utility-Actions (`CaretLeft`/`CaretRight`/`SignOut`).
- Active: Petrol Primary-Surface (`bg-primary text-primary-foreground`) — Auswahl ueber Farbe und Surface.
- Hover: Gold/Amber (`hover:bg-accent` / `hover:text-accent`) wie bei `Button` — auch auf dem aktiven Item.
- Icon-only-Buttons brauchen `aria-label` / `title`.
- Decorative Icons: `aria-hidden`.

### Duotone

- Gezielt auf Feature-Karten und groesseren Illustrationen.
- Nicht auf jedem Button, Tab oder Form-Control.

### System- vs. Spielwelt-Icons

- **Signature-Icons (Ebene 1):** 14 Stil-C-Embleme (`SagaTreeIcons.tsx`) fuer Sidebar, Bibliothek, Saga- & Welt-Navigation.
- **Utility-Icons (Ebene 2):** Phosphor fuer Aktionen, Dialoge, Forms, Status und sekundäre Chrome-Controls.
- **Spielwelt-Icons (Ebene 3):** bestehende Custom-SVGs (z. B. Attribute-d20) beibehalten; [game-icons.net](https://game-icons.net/) (CC-BY-3.0) nur lokal und nur wenn ein spezialisiertes RPG-Symbol echten Mehrwert bietet. Attribution inkl. Urheber und Aenderungen. Keine externen Runtime-CDN-Assets.

### Accessibility

- Icon-only Controls: zugaengliche Bezeichnung.
- Decorative Icons vor Screenreadern verbergen.
- Erkennbarkeit bei 16–20 px sicherstellen.
- Loading: `CircleNotch` + `animate-spin` (nicht Farbe allein).

### Individuelle SVGs und Lizenzen

- Hochwertige vorhandene SVGs nicht wahllos durch Phosphor ersetzen.
- Neue Custom-SVGs nur mit klarer Begruendung und Lizenzhinweis im Repo.

## Komponentenregeln

### Buttons

Der `Button`-Default ist die primaere CTA.

- Primary CTA: `bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground`
- Outline: neutraler Rahmen, Gold bei Hover
- Secondary: neutrale gefuellte Surface
- Ghost: neutral, Gold bei Hover
- Link: Cyan
- Destructive: Rot

`variant="accent"` bleibt als Alias fuer die Primary-CTA erhalten. Neue primaere CTAs sollen den Default-Button verwenden.

Regeln:
- Nach Moeglichkeit eine visuell dominante primaere CTA pro Abschnitt.
- Eine sekundaere Aktion darf nicht dieselbe visuelle Dominanz wie die primaere CTA haben.
- Keine lokalen gelben oder blauen Button-Hardcodes.

### Tabs

- Volle gefuellte Petrol-Tabs (keine duennen 2px-Underline-Tabs)
- Active: `bg-primary text-primary-foreground border-primary` (`shadow-none`)
- Inactive: neutral (`text-muted-foreground`)
- Inactive Hover: dezentes Gold (`accent`)
- Focus: Petrol-Ring ueber `ring`
- Aktiver Tab wechselt bei Hover zu Gold (`bg-accent border-accent text-accent-foreground`)

Aktive Tabs muessen auf den ersten Blick als Auswahlzustand erkennbar sein und duerfen nicht nur ueber Textfarbe kommuniziert werden.

### Inputs, Textareas und Selects

- Label steht oberhalb des Controls.
- Controls besitzen auch im Ruhezustand einen sichtbaren 1px-Rahmen.
- Standardhoehe wichtiger Controls mindestens 44px, soweit der konkrete Component-Kontext dies vorsieht.
- Hover verstaerkt Border/Surface subtil.
- Focus verwendet Cyan/Teal.
- Invalid bleibt Rot.
- Disabled bleibt neutral und deutlich reduziert.

### Cards und Panels

- Standard: `bg-card text-card-foreground` mit subtil sichtbarem Border.
- Shadow nur zur echten Hierarchie, nicht als Dekoration.
- Keine Neon-Glows auf Standard-Panels.
- Goldene Borders nur fuer Premium-/Achievement-Zustaende.

### Navigation

- Active Navigation: Cyan-orientiert, sofern es sich um Navigation und nicht um einen Auswahl-Tab handelt.
- Hover: dezentes Gold.
- Tabs sind eine eigene Auswahlkomponente und folgen der Cyan-Active-Regel.

## Interaction Hierarchy

```text
Primaere CTA              -> Cyan (Hover: Gold)
Aktive Auswahl / Tab      -> Cyan (Hover: Gold)
Sekundaere Aktion         -> Neutral / Outline
Sekundaer-Hover           -> Gold
Link / Navigation         -> Cyan
Focus Ring                -> Cyan
Progress / Status         -> Cyan
Achievement / Level       -> Gold
Destructive               -> Rot
Disabled                  -> Neutral
```

## Accessibility

- Textkontrast mindestens WCAG AA.
- UI-Boundaries und Focus-Indikatoren muessen sichtbar bleiben.
- Selected, focus, disabled und invalid duerfen nicht nur durch denselben Farbwechsel unterschieden werden.
- Radix-Keyboard-Navigation und Focus-Management nicht ueberschreiben.
- Touch Targets fuer wichtige Produktaktionen mindestens 44x44px, sofern die Komponente nicht bewusst kompakt ist.

## Responsive Product UI

- Mobile first.
- Mehrspaltige Editor-Layouts unter 768px auf eine Spalte reduzieren.
- Keine horizontal abgeschnittenen Tabs oder Form Controls.
- Labels und Helper-Text bleiben lesbar und springen nicht in Controls hinein.
- Verbindliche Device-Bands, Safe-Area-, Touch-Parity-, Recomposition- und `AU-*` Gate-Regeln: `docs/concepts/adaptive-ui-experience-contract.md` (nicht hier erneut ausformulieren).

## Umsetzung fuer neue Screens

1. Bestehendes Primitive unter `src/shared/ui/` pruefen.
2. Theme-Tokens aus `src/styles/globals.css` verwenden.
3. Allgemeine Designsystem-Regeln im Primitive oder Theme loesen, nicht lokal im Feature.
4. `src/guidelines/Guidelines.md` bei AI-/Figma-Make-Generierung beachten.
5. Neue lokale Hex-Farben nur einfuehren, wenn sie eine neue semantische Rolle haben und im Guide dokumentiert werden.

## Do

- Cyan fuer primaere CTA und aktive Auswahl verwenden.
- Gold fuer Hover-Feedback und Premium-/Achievement-Akzente verwenden.
- Controls mit klarer Affordance bauen.
- Eine ruhige Dark-Product-UI erhalten.
- Light und Dark Mode gemeinsam pruefen.

## Don't

- Cyan und Gold ohne feste Rolle gegeneinander austauschen.
- Aktive Tabs neutral lassen.
- Jede Aktion als gefuellte Primary-CTA darstellen.
- Destructive oder Invalid States mit Brand-Farben ueberschreiben.
- Feature-spezifische Farb-Hardcodes fuer allgemeine Komponentenregeln einfuehren.
- Neue UI-Libraries neben Radix/shadcn einfuehren, nur um Styling zu loesen.

## Quick Reference

```text
CYAN / TEAL
- Primary CTA
- Active tab
- Selected state
- Focus / Links / Navigation / Progress

GOLD / AMBER
- Hover feedback
- Achievement / Level / Premium accents
```
