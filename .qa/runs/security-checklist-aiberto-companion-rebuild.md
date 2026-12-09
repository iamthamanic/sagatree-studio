# Security Checklist — aiberto-companion-rebuild

- **Date:** 2026-03-09
- **Mode:** inline / diff
- **Verdict:** PASS (inline gates)

## Summary

| ID | Result | Notes |
|----|--------|-------|
| SC-01 | PASS | Tools still Owned-Ports; no new IDOR surface |
| SC-02 | PASS | `mode` only selects ask path; images must be data:image; no remote URL fetch |
| SC-03 | PASS | Existing aiberto-ask rate limit applies to chat mode |
| SC-06 | PASS | No keys to FE; Organize decrypt stays host-side |

## Residual

- OpenAI Whisper host endpoint not yet shipped (browser Web Speech only)
- Vision depends on model capability (glm text-only may ignore images)
