# Composition Gate — mods-platform-phase1-1550

- HEAD_SHA: 243ebd52cfcd578bd6cffbe2f378213b5646ea40
- BASE_SHA: efb63d97972c5b0965ad7c6d063f61547d901d5c
- HOP_DIGEST: d7557ebc5c6c81f29f231e30089a510c57dcac37279ff885fd0ca6c848c9c1df
- Date: 2026-12-31
- Verdict: CLEAR
- Acceptance tier: full-host-e2e
- Deferred integration: Phase 2 (`assets` / `bundle` package extraction) and Phase 3 (sandboxed `extension` script execution) per Issue #1550.

## Event
Ein authentifizierter Benutzer importiert, validiert, aktiviert/deaktiviert oder löscht ein lokales `.stmod`-Paket (oder JSON-Manifest) für `look` oder `rules` in der Bibliothek unter `/library/mods` (mit Legacy-Alias `/library/looks`); `extension`-Pakete und `entrypoints.script` werden fail-closed bis Phase 3 abgelehnt.

## Hop chain
`ModImportDialog` → `useModLibrary` → `src/infrastructure/mods/mods-service.ts` (`credentials: 'include'`, `X-SagaTree-Mod-Filename`) → `server/src/api/mods-routes.ts` (bounded byte/text readers, per-actor rate limit, auth before 503) → `server/src/modules/mods/internal/stmod-archive.ts` (zero-dep Node `zlib`/`crypto`, CRC32, ZIP limits, traversal/symlink/encryption/SHA-256 checks) → `src/domains/mods/validation.ts` (`validateModManifestV1` fail-closed for `extension`/`script`) → `server/src/modules/mods/internal/mods-store.ts` (parameterized SQLite `STRICT` tables `installed_mods` & `mod_saga_activations`, Migration `0046_mods_registry.sql`) → Policy Service (`player.project.read` / `session.gm`) → `LookLibraryBrowser` / `ModLibraryCard`.

## Simulations
| Case | Intended | Composed | Result |
|------|----------|----------|--------|
| N-actors | Zwei Benutzer können jeweils eigene `.stmod`-Pakete verwalten; ein fremder Benutzer darf fremde Mods weder aktivieren/deaktivieren noch löschen oder für fremde Sagas aktivieren. | Alle `installed_mods`-Operationen filtern auf `owner_user_id`; Saga-Aktivierungen prüfen `permissions.authorize('player.project.read' | 'session.gm', { projectId })` und Owner-Match. Geprüft in `scripts/mods-stmod-contract.self-test.mjs` (SQLite + live `createHost`). | pass |
| Invalid/missing | `kind: 'extension'`, `entrypoints.script`, Path-Traversal (`../`), Symlinks, verschlüsselte/Multi-Disk-ZIPs, Größenüberschreitungen und SHA-256-Abweichungen müssen fail-closed abgewiesen werden. | `stmod-archive.ts` prüft EOCD, Central Directory, `inflateRawSync({ maxOutputLength })`, Ratio, Traversal/Symlink und SHA-256 vor `validateModManifestV1`. HTTP-Import liefert `422`, Preview `ok: false`. Geprüft in `mods-stmod-contract.self-test.mjs` und `e2e/mods-library.spec.ts`. | pass |
| Two consumers / crash | Wiederholtes Importieren oder Toggling darf keine doppelten Aktivierungseinträge oder fremde Look-Daten beschädigen; bestehende `LK-*`-Look-Profile bleiben unangetastet. | `installed_mods` und `mod_saga_activations` nutzen `STRICT`-Tabellen und parametrisierte SQL-Upserts; `server/src/modules/look/**` blieb unverändert (`LOOK_PROFILE_PUBLIC_ACTIVATION_AUTHORIZED` bleibt `false`). | pass |

## Flags
| Tag | Severity | Hops | Why local review missed it | Fix |
|-----|----------|------|----------------------------|-----|
| scope: `assets` / `bundle` import | Low | Domain → Host archive | Phase 1 liefert Schema + Filter-Pills für alle 4 Mod-Typen, persistiert aber bewusst nur `look` & `rules` lokal. | deferred: Phase 2 Asset-Storage & Bundle-Entpackung gemäß #1550. |
| security: `extension` execution | Info | Domain → Host → UI | `extension` / `entrypoints.script` sind typisiert, dürfen aber ohne Phase-3-Sandbox nicht ausführbar sein. | done: fail-closed in `validateModManifestV1` (`extension-disabled-phase1`) und HTTP `422`; UI-Hinweis sichtbar. |
| hash: `deterministicHex64` in `look-adapter.ts` | Low | Domain adapter | Browser-reine Domain darf kein Node `crypto` importieren. | done: explizit als nicht-kryptographischer In-Memory-Fingerprint für bestehende `LK-*`-Look-Profile begrenzt; echte `.stmod`-Uploads prüfen kryptographisches SHA-256 auf dem Host. |

## Skip reason
n/a

## Notes
- `scripts/mods-stmod-contract.self-test.mjs`, `scripts/look-library-check.mjs`, `scripts/mig-304-look-adapter.self-test.mjs`, `scripts/cut-07-look-versions.self-test.mjs`, `scripts/mig-011-sqlite-schema.self-test.mjs`, `server/src/__tests__/security-guardrails.test.ts` (13/13), `e2e/mods-library.spec.ts` und `e2e/i18n-swarm-en-audit.spec.ts` (`inScope=0`) sind grün.
- Alle 7 neuen `/api/v1/mods*`- und `/api/v1/sagas/:sagaProjectId/mods*`-Routen sind in `server/src/http/route-security-policy.ts` registriert.
- Commit `081e1a382` behebt alle 4 Codex-P2-Findings auf PR #1587: ungenutzten `X-SagaTree-Mod-Filename`-Header entfernt (CORS-Preflight), frisches `filteredItemByKey`-Lookup im Carousel-Pfad (`LookLibraryBrowser.tsx`), `validationGenRef`-Guard in `ModImportDialog.tsx` und Akzeptanz sicherer leerer ZIP-Verzeichniseinträge (`data/`) in `stmod-archive.ts` inkl. Regressionstests in `scripts/mods-stmod-contract.self-test.mjs`.
- Commit `f9147bb07` behebt beide Codex-P1-Findings auf PR #1587: `inflateRawSync` auf `min(uncompressedSize, STMOD_MAX_ENTRY_BYTES, remainingBudget)` begrenzt + Überlappungsprüfung (`seenDataRanges`) + Fail-Fast `break` in `stmod-archive.ts`, Rate-Limit auf `POST /api/v1/mods/validate`, sowie widersprüchliche `bg-primary`/`hover:bg-primary/90`-Overrides in `ModLibraryCard.tsx` und `LookLibraryCard.tsx` entfernt.
- Commit `00004860b` behebt die 2 Folge-Findings aus Codex-Runde 3: `crc-mismatch` nutzt `break` statt `continue` in `stmod-archive.ts` (Regressionstest in `scripts/mods-stmod-contract.self-test.mjs`), und `handleConfirmImport` in `ModImportDialog.tsx` prüft `validationGenRef.current`, damit späte Import-Abschlüsse keinen neu geöffneten Dialog schließen oder überschreiben.
- Commit `4ff534baf` sperrt Dateiauswahl und Drag-&-Drop in `ModImportDialog.tsx` während eines aktiven Imports (`isImporting`), damit ein Dateiwechsel das `isImporting`-Flag nicht blockieren kann; anschließend sauber mit `origin/main` (`efb63d979`) gemerged (`553b435e2`).
- Commit `243ebd52c` invalidiert laufende Listen-Reads (`requestIdRef`) in `useModLibrary.ts` nach erfolgreichem Import, Toggle oder Löschen, damit ältere Antworten keinen Mutationsstand überschreiben.
