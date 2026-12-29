# SRD 5.2.1 Attribution & Compliance (CC-BY-4.0)

Status: **Cleared for SRD 5.2.1 use** (MP-D01 / `#1366`).

## Mandatory Attribution Notice

> This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

This exact notice is also exported as `SRD_5_2_ATTRIBUTION_TEXT` from [`src/domains/rules/dnd5e/provenance.ts`](../../src/domains/rules/dnd5e/provenance.ts) and displayed inside the application via **Settings → Profile → Licenses & Attribution** ([`src/app/profile/LicensesAttributionDialog.tsx`](../../src/app/profile/LicensesAttributionDialog.tsx)).

## License Separation

| Layer | License | Canonical Source |
| --- | --- | --- |
| SagaTree platform software (frontend, host backend, rules kernel code, scripts) | **AGPL-3.0-only** | [`LICENSE`](../../LICENSE) |
| SagaTree Core written tabletop ruleset | **Open RPG Creative (ORC) License** | [`docs/sagatree core rules.md`](../sagatree%20core%20rules.md) |
| D&D 5e ruleset data (`src/domains/rules/dnd5e/**`) | **CC-BY-4.0** (SRD 5.2.1 only) | [`https://www.dndbeyond.com/srd`](https://www.dndbeyond.com/srd) |

## Strict Data-Row Provenance Contract

Every D&D 5e data row introduced under `src/domains/rules/dnd5e/**` MUST carry a frozen `provenance` field constructed via `createSrd52Provenance(...)` and validated with `assertAllRowsHaveValidDnd5eProvenance(...)`:

- `source`: non-empty string referencing `SRD 5.2` or `SRD 5.2.1` (default: `System Reference Document 5.2.1 (SRD 5.2.1)`)
- `license`: `'CC-BY-4.0'`
- `srdVersion`: `'5.2.1'`
- `section` (optional): non-empty trimmed SRD section heading
- `page` (optional): positive safe integer

Legacy or external source tags matching `open5e`, `ogl`, `spellbook-edge-quarantine`, `quarantine`, `srd 5.1`, or `2014` are explicitly rejected at runtime and in CI self-tests.

## Closure of Legacy SRD / OGL / Open5e Review

The prior blocker tracked in [`status.json`](status.json) and [`contributor-provenance.md`](contributor-provenance.md) (*"Separate review of embedded SRD/OGL-shaped data and Open5e usage in `archive/supabase-legacy/supabase/functions/rulesets/index.ts`"*) is **closed**:

1. `archive/supabase-legacy/supabase/functions/rulesets/index.ts` is archived and unmounted (CUT-21); no Deno Edge runtime exists in the active stack.
2. `server/src/modules/rulesets/internal/edge-rulesets-quarantine.ts` remains strictly quarantined (`RULESETS_PUBLIC_ACTIVATION_AUTHORIZED === false`).
3. `server/src/modules/character/internal/spellbook-edge-quarantine.ts` remains strictly quarantined (`SPELLBOOK_PUBLIC_ACTIVATION_AUTHORIZED === false`); **zero** spell texts from that module are copied into active D&D ruleset code.
4. **Zero** runtime Open5e HTTP requests exist in the active rules kernel or frontend.
5. All active D&D 5e support is restricted exclusively to SRD 5.2 / 5.2.1 under CC-BY-4.0.

Automated enforcement: `node --experimental-strip-types scripts/mp-d01-srd-52-licensing.self-test.mjs` (wired into `npm run test-gate`).

> Note: Closing this SRD/OGL compliance item does **not** resolve the remaining owner-attestation blockers (§ A, § B, § C) tracked in [`status.json`](status.json). `open_source_release_ready` therefore remains `false` until those attestations are completed.
