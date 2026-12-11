# Acceptance — aiberto-companion-rebuild

Slug: `aiberto-companion-rebuild`

## Intent

Split **Regeln** (SagaTree-Core-Handbuch / Volltext) from **Chat** (Aiberto companion on Organize LLM). Chat must call the connected provider without evidence-gate hard-stop. Tools Read/Nav usable; voice → text; images understood when provider allows. Secure-by-default; #94 layers.

## Preconditions

- Organize text provider (Ollama Cloud / API) can be stored encrypted
- Companion shell (AIB-02) + rulebook index (AIB-01) present
- Host `aiberto-ask` remains for rulebook-evidence Q&A

## Adaptive surface

- Overlay companion dock/sheet — **AU-02**, **AU-08**, **AU-09**, **AU-10**, **AU-12**

## Happy Path

- [ ] Chat tab sends `mode: chat` → host streams from Organize provider without evidence gate
- [ ] „Hallo“ / freeform gets model reply (or clear not-configured), not „keine belegbare Stelle“
- [ ] Regeln tab remains offline handbook search/TOC (no LLM required)
- [ ] Rulebook-evidence ask still available (`mode: rulebook` / default API)
- [ ] Tools Read/Nav available when flags on; navigate allowlisted; owned character reads only
- [ ] Voice: transcript enters composer (host local Whisper / OpenWhisper-compatible when `AIBERTO_WHISPER_BASE_URL` set; else Web Speech fallback)
- [ ] Image: chat can include image parts for openai-compatible vision; fail closed with DE copy otherwise
- [ ] UI: Chat/Regeln tabs and composer controls ≥44px, theme tokens

## Edge Cases

- [ ] No provider → `not-configured` DE message; Regeln still works
- [ ] Oversized image/audio rejected with DE message
- [ ] Forged client identity ignored (session actor only)
- [ ] Evidence mode unchanged for `mode: rulebook`

## Security Coverage

- B-01/B-02: session actor; Policy `aiberto.ask` / `aiberto.tools`
- B-09: no client-supplied userId for authz
- SC-01: owned ports for character tools
- SC-02: mode/provider never trust client elevation
- SC-03: rate limits on ask/chat/tools/transcribe
- SC-06: no keys to FE; encrypt at rest unchanged
- F-xss: safe markdown for model text
- P-02: no secrets in logs

## Launch Checklist (SC)

- SC-01, SC-02, SC-03, SC-06 in scope (inline)
- SC-04/05/07 — N/A — not a launch ticket

## Implementation Notes

- Host `aiberto-ask` accepts `mode: chat|rulebook`; chat skips evidence gate, uses companion system prompt
- FE `streamAibertoAsk` defaults to `mode: chat`; optional `images` as data-URLs
- Text-inference supports multimodal content parts (openai-compatible) + Ollama `images`
- Tools Read/Nav + Chat flags default **on** (explicit `0` disables)
- Regeln tab: handbook framing + search UX polish; tabs Cyan active styling
- Voice: Host `POST /api/v1/ai/aiberto-transcribe` → loopback OpenAI-compatible Whisper (whisper.cpp / OpenWhisper speech server); Web Speech fallback when not configured
- Self-test: `scripts/aiberto-companion-chat-mode.self-test.mjs`, `scripts/aiberto-transcribe-local.self-test.mjs`
- Ops: `docs/ops/aiberto-local-whisper.md`
