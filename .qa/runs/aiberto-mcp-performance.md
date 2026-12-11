# Aiberto MCP Performance

Date: 2026-12-10

| Metric | Status | Notes |
|--------|--------|-------|
| Extra process for MCP HTTP | none | shares Host |
| stdio launcher | thin proxy | requires Host up |
| Idle CPU/memory delta | Nicht gemessen | measure with Host up vs baseline |
| Tool discovery latency | Nicht gemessen | |
| Activity SSE overhead | hub in-process | no poll |

No second inference stack inside MCP.
