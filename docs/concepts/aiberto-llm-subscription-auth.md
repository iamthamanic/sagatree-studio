# Aiberto LLM Subscription Auth (Hermes / OpenClaw parity)

## Intent

Aiberto must run on the user’s **existing AI subscription** where providers allow it
(ChatGPT / Claude / Gemini), not only on Platform API keys. Organize (Aiberto) is
the source of truth; the hatch “Ja” flow offers the same connect paths.

## Auth methods (first-class)

| Method | Providers | UX |
| --- | --- | --- |
| `oauth_subscription` | ChatGPT (Codex / SIWC), Gemini, Grok (xAI) | Browser / device-code OAuth; host stores refresh tokens encrypted |
| `setup_token` | Claude | User runs `claude setup-token`, pastes token into SagaTree |
| `cli_reuse` | Claude (self-host) | Host reuses local Claude Code login when CLI is installed beside the host |
| `api_key` | All | Classic BYOK Platform key |
| `openai_compatible` | Custom + Ollama | Base URL + optional key |

This matches the Hermes / OpenClaw split: **subscription auth ≠ API billing**.

## Provider reality (must stay honest in UI)

- **ChatGPT Plus/Pro** → OpenAI **Codex OAuth** or **Sign in with ChatGPT (SIWC)** when the host has a registered OAuth client (`SAGATREE_OPENAI_OAUTH_CLIENT_ID` + secret). Without client registration, UI still offers Abo and fails closed with a clear German message + API-Key fallback.
- **Claude Pro/Max** → **Setup-Token** or **Claude CLI reuse** on the host (same pattern as OpenClaw). Native third-party browser OAuth into claude.ai is not assumed.
- **Gemini** → Google OAuth / AI Studio when client env is set; otherwise API-Key fallback.
- **Grok** → xAI subscription/OAuth when client env is set; otherwise xAI API-Key.
- **Eigenes API** → always URL + Key (OpenRouter, Azure, proxies).

## Storage

- Owner-scoped rows in `user_ai_provider_credentials` (existing BYOK store).
- `meta.authKind` records which method connected the row.
- OAuth refresh tokens encrypted with `CREDENTIALS_ENCRYPTION_KEY` — never in FE localStorage.
- Preferred Aiberto LLM id may be mirrored in companion prefs for UX only; authorization remains host-side.

## Hatch flow

After Ja reply + magic kick:

1. Aiberto asks which AI to connect so he is “vollständig”.
2. User picks ChatGPT / Claude / Gemini / Eigenes API (Ollama available in Organize).
3. Connect sheet uses the same Organize dialogs.
4. Skip allowed → Aiberto hatched but `not-configured` until Organize connects a provider.

## Gates

- **ALM-01** Organize tab label is `Organize (Aiberto)` and lists all LLM providers.
- **ALM-02** Each provider card exposes Abo/subscription path when `supportedAuth` includes it.
- **ALM-03** Secrets never leave the host encrypted store; FE only shows hints/status.
- **ALM-04** Hatch Ja reaches connect step before sidebar poof (unless reduced-motion skip).
- **ALM-05** Missing OAuth client env → fail-closed German error, API-Key/setup-token still offered.
