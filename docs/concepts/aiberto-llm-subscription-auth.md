# Aiberto LLM auth (product path)

## Product doors

| Door | What it means |
| --- | --- |
| **Aiberto in der App** | Ollama (local/cloud) or an **API key** (ChatGPT/OpenAI, Claude/Anthropic, Gemini, Grok, custom OpenAI-compatible URL). Aiberto speaks inside SagaTree. |
| **Extern per MCP** | ChatGPT / Claude (or another MCP client) stays the model. SagaTree exposes tools/content. Aiberto does **not** get a model from this path. |

## Removed (do not ship in Organize UI)

| Old kind | Why removed |
| --- | --- |
| `oauth_subscription` | Needs a provider-owned OAuth app (Codex/SIWC style). Not a SagaTree-owned “Mit Abo anmelden” product path. |
| `setup_token` / `cli_reuse` | Claude Code / CLI reuse is not the Organize BYOK contract. External Abo → MCP. |

## Storage

API keys remain encrypted in host SQLite (`user_ai_provider_credentials`) under `CREDENTIALS_ENCRYPTION_KEY`. List/upsert responses never return plaintext secrets.
