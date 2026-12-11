# GIT-STATE

## Identity

branch=feat/aiberto-companion-rebuild
HEAD=95a3e69119a8bcd71532ef81708c4374dca2c2eb
upstream=origin/feat/aiberto-companion-rebuild
main=708320d3d9130fe7825d89e6e9ff11f219cb5b6b
origin_main=670c11acac66af55e78f88d472ff9e52619f7b0f
ahead_behind=0	28

## Branch tip commits (15)

```
95a3e6911 feat(aiberto): companion chat mode without evidence gate
b0923dade chore(qa): pin lorekeeper composition HEAD after enc-key bootstrap
545f1688e fix(host): solo-provision CREDENTIALS_ENCRYPTION_KEY under dataDir
8ea054f7f chore(qa): pin lorekeeper composition HEAD after Aiberto E2E tab fix
e0c00ff1e fix(e2e): open Regeln tab for Aiberto Phase-A; refresh mobile library snapshot
03d17bd7a chore(qa): pin lorekeeper composition HEAD after Aiberto E2E seed
c8511dba8 fix(e2e): seed Aiberto hatched prefs for Phase-A and adaptive UI
59d9b8aa5 chore(qa): pin lorekeeper composition HEAD after Ollama probe fix
75d1e6707 fix(ai): wire Ollama model probe into host createAiPorts
cbe008425 chore(qa): pin lorekeeper composition HEAD after CLEAR marker fix
98afc76ab chore(qa): fix composition CLEAR simulation markers for lorekeeper
c2194d62a chore(qa): add BASE_SHA and pin composition proof to tip
af5efd76a chore(qa): align composition-gate proof with tip SHA
27c0ab21b chore(qa): pin composition-gate HEAD after ECC finding fixes
2abe383f7 fix(aiberto): wire BYOK resolvers, scope lore refs, clear ECC findings
```

## vs main (committed divergence)

- Commits on HEAD not in main: 28
- Commits on main not in HEAD: 0

### Diffstat main...HEAD (full branch, abbreviated)

```
 src/app/profile/AiConnectionChoice.tsx             |  112 +
 src/app/profile/LlmProviderConnectDialog.tsx       |  266 +++
 src/app/profile/OllamaOrganizePanel.tsx            |  273 ++-
 src/app/profile/Profile.tsx                        |   19 +-
 src/app/profile/index.ts                           |    2 +
 src/app/project/SagaResourceScreen.tsx             |   21 +-
 src/app/project/SagaWorldSubNav.tsx                |    2 +-
 src/app/shell/Layout.tsx                           |   51 +-
 src/app/shell/routing/routes.ts                    |   27 +-
 src/domains/ai-providers/contracts.ts              |    8 +-
 src/domains/ai-providers/index.ts                  |    8 +
 src/domains/ai-providers/llm-providers.ts          |  121 +
 .../lorekeeper/contracts/lorekeeper.types.ts       |  380 ++++
 src/domains/lorekeeper/index.ts                    |   10 +
 .../lorekeeper/use-cases/lore-visibility.ts        |   37 +
 .../project/contracts/saga-workspace-nav.ts        |    1 +
 .../ai/ai-provider-credentials-service.ts          |   50 +-
 src/infrastructure/ai/aiberto-ask-service.ts       |   25 +-
 .../lorekeeper/lorekeeper-service.ts               |  424 ++++
 108 files changed, 18415 insertions(+), 889 deletions(-)
```

### Aiberto-related paths touched on branch vs main (name-only)

```
.qa/acceptance/aiberto-companion-rebuild.md
.qa/aiberto-animated-reference.html
.qa/runs/aiberto-mascot-cyan-sidebar.png
.qa/runs/aiberto-mascot-gold-sidebar.png
docs/concepts/aiberto-llm-subscription-auth.md
e2e/aiberto-phase-a.spec.ts
e2e/helpers/aiberto-prefs.ts
scripts/aiberto-aib-04-ask-host.self-test.mjs
scripts/aiberto-aib-05-chat-ui.self-test.mjs
scripts/aiberto-aib-06-tools-read.self-test.mjs
scripts/aiberto-companion-chat-mode.self-test.mjs
server/src/api/ai-routes.ts
server/src/application/aiberto-ask/index.ts
server/src/application/aiberto-tools/index.ts
server/src/modules/ai/index.ts
server/src/modules/ai/internal/llm-model-list.ts
server/src/modules/ai/internal/registry.ts
server/src/modules/ai/internal/text-inference.ts
server/src/modules/ai/internal/text-provider-resolve.ts
src/app/ai-assistant/AibertoChatPanel.tsx
src/app/ai-assistant/AibertoCompanion.tsx
src/app/ai-assistant/AibertoDotFace.tsx
src/app/ai-assistant/RulebookBrowser.tsx
src/app/ai-assistant/ai-route-preference.ts
src/app/ai-assistant/aiberto-companion.css
src/app/ai-assistant/aiberto-flags.ts
src/app/ai-assistant/aiberto-prefs.ts
src/app/ai-assistant/index.ts
src/app/ai-assistant/mascot/AibertoAppearanceSettings.tsx
src/app/ai-assistant/mascot/AibertoEggCoachmark.tsx
src/app/ai-assistant/mascot/AibertoGalaxyEgg.tsx
src/app/ai-assistant/mascot/AibertoHatchModal.tsx
src/app/ai-assistant/mascot/AibertoLlmProviderMark.tsx
src/app/ai-assistant/mascot/AibertoMascot.tsx
src/app/ai-assistant/mascot/WizardHatIcon.tsx
src/app/ai-assistant/mascot/aiberto-galaxy-egg.css
src/app/ai-assistant/mascot/aiberto-hatch-copy.ts
src/app/ai-assistant/mascot/aiberto-mascot-engine.ts
src/app/ai-assistant/mascot/aiberto-mascot.css
src/app/ai-assistant/mascot/aiberto-palette.ts
src/app/ai-assistant/mascot/aiberto-runtime.ts
src/app/ai-assistant/mascot/aiberto-tutorial.ts
src/infrastructure/ai/aiberto-ask-service.ts
```

## Working tree (dirty) — Aiberto-focused

Local uncommitted/untracked Aiberto-related entries (product code includes major ask/tools/fast-path work not committed):

```
 M .qa/acceptance/aiberto-companion-rebuild.md
 M scripts/aiberto-aib-06-tools-read.self-test.mjs
 M server/src/application/aiberto-ask/index.ts
 M server/src/application/aiberto-tools/index.ts
 M server/src/application/aiberto-tools/navigate-allowlist.ts
 M server/src/application/aiberto-tools/registry.ts
 M src/app/ai-assistant/AibertoChatPanel.tsx
 M src/app/ai-assistant/AibertoCompanion.tsx
 M src/app/ai-assistant/AibertoToolActivityCard.tsx
 M src/app/ai-assistant/aiberto-prefs.ts
 M src/app/ai-assistant/index.ts
 M src/app/ai-assistant/mascot/aiberto-runtime.ts
 M src/infrastructure/ai/aiberto-ask-service.ts
?? .qa/acceptance/aiberto-harness-tool-loop.md
?? .qa/design/aiberto-architecture-deep-dive.md
?? .qa/design/aiberto-capability-inventory.md
?? docs/ops/aiberto-local-whisper.md
?? scripts/aiberto-chat-fast-path.self-test.mjs
?? scripts/aiberto-harness-tool-loop.self-test.mjs
?? scripts/aiberto-openui-detect.self-test.mjs
?? scripts/aiberto-transcribe-local.self-test.mjs
?? server/src/application/aiberto-ask/chat-fast-path.ts
?? server/src/application/aiberto-ask/generated/
?? server/src/application/aiberto-ask/openui-prompt.ts
?? server/src/application/aiberto-ask/tool-protocol.ts
?? server/src/application/aiberto-transcribe/
?? src/app/ai-assistant/AibertoCapabilitiesSettings.tsx
?? src/app/ai-assistant/AibertoChatCopyButton.tsx
?? src/app/ai-assistant/AibertoHeaderStatus.tsx
?? src/app/ai-assistant/AibertoMemorySettings.tsx
?? src/app/ai-assistant/AibertoOpenUiMessage.tsx
?? src/app/ai-assistant/AibertoSettingsPanel.tsx
?? src/app/ai-assistant/AibertoSettingsWorkspace.tsx
?? src/app/ai-assistant/AibertoStageMascot.tsx
?? src/app/ai-assistant/aiberto-chat-store.ts
?? src/app/ai-assistant/aiberto-client-fast-path.ts
?? src/app/ai-assistant/aiberto-library-cache.ts
?? src/app/ai-assistant/aiberto-live-chat.ts
?? src/app/ai-assistant/aiberto-open-adventure-intent.ts
?? src/app/ai-assistant/aiberto-session-metrics.ts
?? src/app/ai-assistant/aiberto-stage.css
?? src/app/ai-assistant/aiberto-tool-catalog.ts
?? src/app/ai-assistant/openui/
?? src/infrastructure/ai/aiberto-transcribe-service.ts
```

## Note

This audit reflects the **local working tree** (committed + dirty + untracked). It must not be assumed equal to GitHub `main` or even the remote branch tip without the dirty overlay.

Untracked local data dir `.sagatree-data-lorekeeper/` was **not** exported (contains DB/secrets surface).
