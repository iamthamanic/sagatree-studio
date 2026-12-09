# Security Checklist — CREDENTIALS_ENCRYPTION_KEY solo bootstrap

- **Date:** 2026-03-09
- **Mode:** inline (secrets / host bootstrap)
- **HEAD SHA:** (pending commit on `feat/lorekeeper-worldbuilding-aiberto`)
- **Stack notes:** Node/Hono host, SQLite under `SAGATREE_DATA_DIR`, AES-256-GCM BYOK
- **Verdict:** PASS (inline gates)

## Summary

| ID | Gate | Result | Severity | Notes |
|----|------|--------|----------|-------|
| SC-01 | Authorization / IDOR | N/A | — | No new resource-id routes; key is host-local bootstrap only |
| SC-02 | Never trust the client | PASS | Critical | Key never accepted from request body; only env or server-side file |
| SC-03 | Rate limiting | N/A | — | No new public endpoint; existing AI credential rate limits unchanged |
| SC-04 | Supply chain | N/A | — | No new dependencies |
| SC-05 | Logging & monitoring | PASS | Minor (diff) | Errors are generic; key material never logged/returned |
| SC-06 | Secrets | PASS | Critical | No hardcoded default; env wins; solo file 0600; remote fail-closed absent; gitignore |
| SC-07 | Backups & recovery | N/A | — | Inline mode; ops restore of dataDir remains operator duty |

## Evidence

### SC-02
- Resolver only reads `envRaw` / dataDir file — no HTTP path.
- Self-test: invalid env does not mint a key file.

### SC-06
- `resolveCredentialsEncryptionKey`: env validated via `parseCredentialsEncryptionKey`; invalid → host boot fail.
- Solo: exclusive create (`O_EXCL`) + `chmod 0600`; corrupt file fails closed (no silent regen).
- Remote: `source: 'absent'`, `keyRaw: null` — BYOK encrypt remains fail-closed until ops sets env.
- `**/credentials-encryption.key` in `.gitignore`; `.env.example` documents remote vs solo.
- Self-test: `scripts/credentials-encryption-key.self-test.mjs` → PASS.

### SC-05
- Error strings: path/file “unreadable or invalid” / invalid env shape — no key bytes in messages.

## Findings to fix

| ID | Issue | Action |
|----|-------|--------|
| — | none blocking | — |

## Out of scope / N/A

- SC-01 / SC-03 / SC-04 / SC-07 — no new API surface, deps, or launch claim.

## Secure-by-Default cross-ref

- **B-10:** no public/hardcoded encryption default; missing remote key stays absent.
- **P-02:** no secrets in logs/errors.
- **F-03 / F-05:** key not shipped to client; only server dataDir / env.
- `@security-review`: applied (secrets + fail-closed).
- `@security-auditor`: delegated adversarial review (parallel).

## Next steps

1. Restart solo host so bootstrap writes/loads key under dataDir.
2. Confirm Organize Speichern succeeds without manual `CREDENTIALS_ENCRYPTION_KEY` in `.env`.
3. Remote/VPS: set `CREDENTIALS_ENCRYPTION_KEY` explicitly before enabling BYOK.
