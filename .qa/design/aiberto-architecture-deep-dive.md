# Aiberto — Architektur Deep Dive

SagaTree Lorekeeper worktree · Companion = FE Dock + Host Ask/Tools/Transcribe · Stand nach Fast-path / Hybrid-Create / Stream-Abort-Fixes.

---

## 1. Overview

Aiberto ist kein freier Chatbot im Frontend. Der Companion ist eine Shell-UI; alle KI- und Tool-Entscheidungen laufen über den Host (Hono). Das FE darf nur bekannte Intents lokal ausführen (Client-Fast-Path) oder SSE vom Host streamen.

| Metric | Value |
|--------|-------|
| HTTP surfaces | 3 (ask, tools, transcribe) |
| Execution modes | 2 (Client Fast-Path · Host Harness) |
| Harness tool rounds | 5 |

### Schichten

| Layer | Location | Darf |
|-------|----------|------|
| Shell UI | `src/app/ai-assistant/*` | Chat, Rules, Prefs, Mascot — kein Persistenz-SDK |
| Infrastructure | `src/infrastructure/ai/*` | `fetch` + `credentials: 'include'` zu Host |
| Host application | `server/src/application/aiberto-ask\|tools\|transcribe` | Prepare, Fast-path, Harness, Policy |
| Host modules | `server/src/modules/{ai,character,project,…}` | Inference + Owned Ports |
| HTTP | `server/src/api/ai-routes.ts` | JSON + SSE + Invoke |

### Zwei Ausführungsmodi

**Client Fast-Path**  
Bekannter Intent → `tools.invoke` ohne LLM. Sofortige Navigation + vorformulierte DE-Antwort. Wird übersprungen, wenn Lore/Advice bewertet werden muss (`needsModelEvaluation`).

**Host Harness (SSE)**  
`POST /api/v1/ai/aiberto-ask/stream` → prepareAsk → optional Host-Fast-Path → LLM-Loop (≤5) mit JSON-Tool-Calls → Tokens/Final. Hybrid: Create deterministisch, dann Modell für Traits/Archetyp.

### Kern-Dateien

| Concern | File |
|---------|------|
| Companion dock | `src/app/ai-assistant/AibertoCompanion.tsx` |
| Chat send / SSE | `src/app/ai-assistant/AibertoChatPanel.tsx` |
| FE fast-path | `src/app/ai-assistant/aiberto-client-fast-path.ts` |
| Ask client | `src/infrastructure/ai/aiberto-ask-service.ts` |
| Ask use-case | `server/src/application/aiberto-ask/index.ts` |
| Host fast-path | `server/src/application/aiberto-ask/chat-fast-path.ts` |
| Tool protocol | `server/src/application/aiberto-ask/tool-protocol.ts` |
| Tool registry | `server/src/application/aiberto-tools/registry.ts` |
| Tool dispatch | `server/src/application/aiberto-tools/index.ts` |
| Navigate allowlist | `server/src/application/aiberto-tools/navigate-allowlist.ts` |
| Inference | `server/src/modules/ai/internal/text-inference.ts` |
| HTTP mount | `server/src/api/ai-routes.ts` |
| Live chat RAM | `src/app/ai-assistant/aiberto-live-chat.ts` |
| History/Memory LS | `src/app/ai-assistant/aiberto-chat-store.ts` |

Flags default ON: `VITE_AIBERTO_*` / `AIBERTO_CHAT_ENABLED` / `AIBERTO_TOOLS_READ_ENABLED`.

---

## 2. Request pipeline (Chat mode)

| Step | Where | What happens |
|------|-------|----------------|
| 1 Build askBody | `AibertoChatPanel` | Context-Chips + Attachment-Note + Draft. FE hard-cap 120k Zeichen. |
| 2 Client fast-path? | `aiberto-client-fast-path` | Intent-Head (480 chars). Create+Advice → `null`. Sonst invoke + canned Answer + navigate. |
| 3 SSE open | `aiberto-ask-service` | `POST /aiberto-ask/stream`, cookie, body: question, mode, history≤12, memory≤24, disabled*. |
| 4 prepareAsk | `aiberto-ask/index` | Flag, body size, actor, `aiberto.ask` Policy, Rate-Limit, Provider-Resolve, parse question. |
| 5 Host fast-path | `chat-fast-path` | Create-first. `character.create` oder navigate. Hybrid → `handoffToModel`. |
| 6 Harness loop | `runChatHarness` | Lean tool catalog prompt. `inferText` → parse `{"tool","args"}` → `invokeTool` → `TOOL_RESULT`. ≤5 Rounds. |
| 7 Stream events | `ai-routes` SSE | `meta` → `tool*` → `token*` → `final\|error`. Navigate-Pfad vom FE erst nach Stream-Ende. |
| 8 Persist | chat-store / live-chat | Live RAM + LS History (text≤4k) + Memory-Facts aus Exchange-Heuristik. |

### Beispiel: Lore-Bibel + „Traits / als was anlegen?“

1. FE erkennt `create-named` + `needsModelEvaluation` → kein Client-Canned-Path.
2. Host: `character.create` mit Name + Description (≤1500 aus Body nach Intent-Head) → SSE tool → SYSTEM-Handoff „schon angelegt, bewerte Lore / Archetyp / Skills“.
3. LLM antwortet inhaltlich; optional `character.update` (Skills/Attribute merge). Kein `character.list` → fremden PC öffnen.
4. FE navigiert erst nach `final` zu `/characters/CH-…`.

### Rulebook mode

`mode: rulebook` (Default wenn nicht chat): Retrieval + Evidence-Gate, dann Inference. Companion-Chat nutzt `mode: 'chat'`.

### Auth / Policy

| Check | Mechanism |
|-------|-----------|
| Session | Better Auth Cookie · `credentials: 'include'` |
| Ask | `permissions.authorize('aiberto.ask')` |
| Tools | `permissions.authorize('aiberto.tools')` · `world.read` wo nötig |
| Writes | Owned/GM Ports only — keine client-elevated `ownerUserId`/`role` |
| CSRF | JSON Content-Type required · Origin/Host checks |

### HTTP endpoints

| Method | Path | Notes |
|--------|------|-------|
| `POST` | `/api/v1/ai/aiberto-ask` | JSON → `ask.ask` |
| `POST` | `/api/v1/ai/aiberto-ask/stream` | SSE `meta` / `token` / `tool` / `final` / `error` |
| `GET` | `/api/v1/ai/aiberto-tools/capabilities` | Catalog (nicht Grant) |
| `POST` | `/api/v1/ai/aiberto-tools/invoke` | `{ toolId, args }` |
| `GET` | `/api/v1/ai/aiberto-transcribe/status` | Whisper readiness |
| `POST` | `/api/v1/ai/aiberto-transcribe` | Multipart audio |

Ask body: `question|query|message`, `mode` (`chat`/`companion` vs default `rulebook`), optional `images`, `history`, `memory`, `disabledToolIds`, `disabledNavRouteGroups`.

---

## 3. Tools & Fast-path

### Registry

| Kind | Tools |
|------|--------|
| **read** | `rulebook.search`, `rulebook.get_section`, `character.list/get`, `inventory.list`, `item.list/get`, `npc.list/get`, `look.list/get`, `world.list/get`, `project.list`, `session.list`, `session.get_state` |
| **nav** | `app.navigate` — Deny-by-default Allowlist + Aliases |
| **write** | `character.create`, `character.update`, `project.create`, `project.update`, `session.create` |

Inventory / NPC / Look / Item / Lore / Atlas Writes = noch **navigate-only**.

**`character.create`:** `createOwnedCharacter(userId, { name, description?, … })` → DTO + `clientAction` `/characters/CH-…`.

**`character.update`:** Owned resolve; merge skills/attributes/sheet; elevated Args werden gestrippt.

### Fast-path Intent-Ordnung (create-first)

| # | Kind | Warum hier |
|---|------|------------|
| 1 | create-named / navigate-create | Vor open-strongest — verhindert Brenna-Falle |
| 2 | open-active-adventure | „öffne mein Abenteuer“ |
| 3 | open-strongest / mein Charakter | Nur wenn nicht `createish` / kurz ≤180 |
| 4 | settings / library / marketplace / host-live / create-saga | Nav shortcuts |
| 5 | open-named-character | „öffne Brenna“ |
| 6 | list-* | „zeig meine Charaktere“ |

**Intent-Head** = erste **480** Zeichen. Lange Lore-Pastes dürfen Create/Open-Intents nicht umkippen. `STRONGEST` matched nicht „am besten“ — nur stärkst/mächtigst/…

### `needsModelEvaluation` → Hybrid

`true` wenn Länge ≥ 600 oder Advice-Keywords (`wie` / `traits` / `archetyp` / `bewerte` / `build` …).

- FE: Fast-Path `null`
- Host: Create/Nav ausführen, dann LLM mit SYSTEM-Kontext statt Canned „Fertig — …“

### Tool-Protocol (Lean Prompt)

Modell darf nur `{"tool":"…","args":{…}}` oder Klartext. Create-first-Regeln, keine Fake-UI, Skills via `character.update`-Merge. OpenUI-Prompt nur wenn Tools aus.

---

## 4. Limits & Stores

| Constant | Value | Purpose |
|----------|-------|---------|
| `AIBERTO_ASK_MAX_QUESTION_CHARS` | 120 000 | Serienbibeln / Lore-Pastes |
| `AIBERTO_ASK_MAX_REQUEST_BYTES` | 1 500 000 | JSON inkl. History/Images |
| `INTENT_HEAD_CHARS` | 480 | Verb-Routing ohne Lore-Noise |
| Create description extract | 1 500 | `character.create` description |
| `HARNESS_MAX_TOOL_ROUNDS` | 5 | Tool-Loop Cap |
| Ask rate limit | 10 / 60s | `AIBERTO_ASK_RATE_LIMIT_PER_MINUTE` |
| Tools rate limit | 30 / 60s | Invoke Cap |
| Tools body / args | 16k / 8k | Invoke Envelope |
| Infer timeout (Ollama/OpenAI-comp.) | 180 000 ms | Lange Pastes / Cloud |
| Stream OpenAI-comp. timeout | 90 000 ms | Token stream |
| History → Host | 12 × 1 200 chars | prior turns |
| Memory → Host | 24 × 280 chars | durable facts |
| LS history msg | 80 × 4 000 chars | persist only |

### Speicher

| Store | Location | Caps |
|-------|----------|------|
| Live transcript | `aiberto-live-chat.ts` (RAM) | Überlebt ChatPanel-Remounts |
| Durable history | `sagatree-aiberto-chat-history-v1` | max 80 msgs; text slice 4 000 |
| Memory facts | `sagatree-aiberto-memory-v1` | max 64; lexical retrieve |
| Prefs | `sagatree-aiberto-prefs` | dock, hatch, disabledToolIds, … |

Hinweis: LS speichert User-Bubbles nur mit 4k Truncation — die Live-Bubble kann länger sein. Ask sendet immer den vollen Draft aus dem Input, nicht den LS-Schnitt.

---

## 5. Incidents → Root Cause → Fix

Chronologie aus der Lorekeeper-Aiberto-Arbeit (Create-Registry, Kamara/Brenna, Limits, Stream).

| Symptom | Root cause | Fix |
|---------|------------|-----|
| „öffne stärksten“ / Brenna statt Kamara anlegen | „was am besten“ + Charakter in Lore → open-strongest vor Create; `STRONGEST` zu breit | Create-first Ordering; `STRONGEST` nur Rank-Adjektive; `createish`-Guard (anlegen/nämlich/≥600); Intent-Head 480 |
| Create öffnet leeren Editor, Name falsch („Anlegen“) | Name-Extraktion matchte Verben; `/i` + Title-Case Lücken | `looksLikePersonName`; nämlich letter-only; Title Case Normalisierung |
| Nur Canned „Fertig — Charakter…“ trotz Lore-Frage | Fast-Path returnte Final ohne LLM | `needsModelEvaluation` → FE skip; Host `handoffToModel` + SYSTEM nach create |
| Ungültige Frage (1–2000) bei langer Bibel | Altes Limit 2k; Message-Text veraltet trotz 16k/48k | Limit 120k; Error mit reason (`too_long`/`empty`/`missing`) + Ist-Länge; FE Preflight |
| Aiberto-Ask Stream fehlgeschlagen nach Navigate | Tool `clientAction` navigierte sofort → Panel-Remount → `AbortController` onUnmount → Host enqueue throw | Kein Abort onUnmount; `pendingNavigatePath` erst nach Stream-Ende; Host `write()` swallow disconnect; Infer-Timeout 180s; Errors mit Detail |
| Klicks tot in Cursor-Browser | IDE `browser_lock` während Diagnose | Unlock; separat: HatchModal `restoreShellChrome` bei stuck Radix `pointer-events` |
| Copy fehlte an Chat-Bubbles | Library hatte CopySimple, Chat nicht | `AibertoChatCopyButton` an User/Assistant Bubbles |

### Architektur-Prinzipien aus den Fixes

1. **Writes deterministisch** (Fast-Path / Tool), **Urteil** (Traits) ans Modell — Hybrid, nicht entweder-oder.
2. **Intent nur aus dem Command-Head**; Lore-Body ist Payload, kein Intent-Trigger.
3. **Side-Effects die Remounts auslösen** (Navigate) dürfen den Ask-Stream nicht killen.
4. **Fehlertexte** müssen echte Limits/Ursachen nennen — stale Copy = Debugging-Falle.
5. **Owner-scoped Ports**: Client darf keine elevated Origins/FKs erfinden.

### Bekannte Restlücken

| Gap | Status |
|-----|--------|
| Inventory / NPC / Look / Item / Lore / Atlas Writes | Navigate-only — kein Write-Tool |
| Modell-Mismatch (UI glm-4b vs DB glm-5.4 / lokal glm-5.1:cloud) | Ops/Settings — Provider muss existieren |
| LS History 4k Truncation vs Live-Länge | Bewusst; Ask nutzt Draft |
| OpenUI nur bei Tools-off | By design (Prompt-Budget) |

---

## 6. Datenfluss-Diagramm (Hybrid Create + Advice)

```
FE ChatPanel.send
  │
  ├─ askBody length OK (< 120k)
  ├─ runAibertoClientFastPath(question)
  │     detect → create-named-character
  │     needsModelEvaluation → true
  │     → return null  (skip FE canned path)
  │
  └─ streamAibertoAsk → POST /api/v1/ai/aiberto-ask/stream
        body: { question, mode:'chat', history≤12, memory≤24, disabled* }
              │
              ▼
        prepareAsk (flag, size, cookie actor, aiberto.ask, rate, provider)
              │
              ▼
        runChatHarness
          lean system = buildHarnessToolCatalogPrompt (+ memory)
          detectAibertoChatFastPath → create-named-character  [create-first]
          plan → character.create { name, description≤1500 }
              │
              ├─ SSE tool start/result (create + clientAction /characters/CH-…)
              ├─ needsModelEvaluation → true
              ├─ messages += tool call + SYSTEM “already created; evaluate lore / traits;
              │              optional character.update; no list→foreign PC”
              └─ LLM loop (≤5): inferText → maybe character.update / Klartext advice
                    SSE token… → final
              │
              ▼
        FE: tool cards, streaming answer, ingest memory;
            navigateToPath AFTER stream (character screen)
```

---

Source: `sagatree-lorekeeper` · aiberto-ask / aiberto-tools / AibertoChatPanel · Stand der Hybrid-Create + Stream-Abort Session.
