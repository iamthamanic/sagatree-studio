# Security Checklist — aiberto-companion-rebuild

- **Date:** 2026-03-09
- **Mode:** inline / diff
- **Verdict:** PASS (inline gates)

## Summary

| ID | Result | Notes |
|----|--------|-------|
| SC-01 | PASS | Tools still Owned-Ports; no new IDOR surface |
| SC-02 | PASS | `mode` only selects ask path; images must be data:image; no remote URL fetch |
| SC-03 | PASS | Ask + separate transcribe rate stores; Whisper URL loopback-only by default |
| SC-06 | PASS | No keys to FE; Organize decrypt stays host-side; Whisper API key host-only |

## STT / Whisper (added)

| Check | Result | Notes |
|-------|--------|-------|
| Loopback SSRF | PASS | Non-loopback `AIBERTO_WHISPER_BASE_URL` rejected unless `ALLOW_REMOTE` |
| Authz | PASS | Same `aiberto.ask` Policy; session actor only |
| Payload | PASS | 12 MB audio cap; audio MIME allowlist |
| Secrets | PASS | No audio content logged; no API keys to FE |

## Residual

- Vision depends on model capability (glm text-only may ignore images)
- Host Whisper requires local speech server (whisper.cpp / OpenWhisper-compatible); Web Speech fallback when unset
