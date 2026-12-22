# Composition Gate — mp-r02-sagatree-core (#1356)

- HEAD_SHA: 01d5b807496ea7554045e9bf2b48d33bfcc1e727
- BASE_SHA: 430228b744a42573e916a3d8d0b81155b8ac4f05
- HOP_DIGEST: sagatree-core-ruleset-package-v1
- Date: 2026-12-20
- Verdict: CLEAR

## Event

SagaTree Core wird als erstes `RulesetPackage` gekapselt (Probe-, Skill-, Combat-Slot- und Initiative-API). `shared-rolls.ts` und `combat-encounter.ts` beziehen Würfel-/Kampflogik über das Paket statt direkt aus dem Kernel. Keine Schemaänderung, keine neue Persistenz, kein Produktions-Cutover; Verhalten für bestehende Sitzungen bleibt identisch (SagaTree Core ist Default).

## Hop chain

1. Producer: `src/domains/rules/kernel/sagatree-core.ts` (`RulesetPackage`-Implementierung, Typen in `types.ts`, Export in `index.ts`)
2. Authorize: unverändert — Rollen-/GM-Prüfungen in Session-Contracts bleiben vor der Regelauflösung; das Paket trifft keine Autorisierungsentscheidungen
3. Persist: unverändert — Roll- und Encounter-Ergebnisse werden in denselben Formen wie vorher geschrieben (keine neuen Felder)
4. Consumer: `shared-rolls.ts`, `combat-encounter.ts`, Host-Image (`deployment/Dockerfile.host` kopiert das Rules-Kernel-Verzeichnis), Self-Test `scripts/mp-r02-sagatree-core-ruleset.self-test.mjs`

## Simulations

### N-actors
GM und mehrere Spieler würfeln Proben/Initiative in derselben Sitzung: Ergebnisse deterministisch bei gleichem RNG-Seed, identisch zur Vor-Refactor-Logik (Self-Test-Paritätsfixtures).

### Invalid/missing
Unbekannter Skill/Attribut, fehlende Combat-Slots oder ungültige Werte → gleiche Fehler/Defaults wie vorher; kein Paket gefunden → Fail-Closed (`RulesetNotFoundError`).

### Two consumers / crash
`shared-rolls` und `combat-encounter` nutzen dieselbe Paketinstanz ohne geteilten Mutable State; Fehler in der Regelauflösung brechen nur den einzelnen Befehl ab, Persistenz bleibt unverändert.

## Flags

- Acceptance tier: isolated-contract
- Deferred integration: Sitzungsbindung an Regelwerk in #1357 (MP-R05)
