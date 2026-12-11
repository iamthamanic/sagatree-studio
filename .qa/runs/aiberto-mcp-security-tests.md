# Aiberto MCP Security Tests

Date: 2026-12-10

| Check | Result | Notes |
|-------|--------|-------|
| Token hash-at-rest | PASS | plaintext only at create response |
| Revoke invalidates token | PASS | self-test |
| Read connection cannot write tools | PASS | `authorizeMcpToolCall` |
| Loopback-only `/mcp` | Implemented | route rejects non-loopback host |
| Cookie not sent to MCP clients | Design | Bearer only |
| Cross-owner via forged actor | Mitigated | actor from connection owner |
| Claimed client spoof | Mitigated | UI label „Externer MCP-Client“ when unverified |
| DNS-rebinding / OAuth remote | Open | Block 6 |
| Approval offline ≠ auto-approve | Open | write-with-approval UX pending |
