# Aiberto — local Whisper / OpenWhisper STT

SagaTree does **not** send voice to the cloud. The browser records audio; the host
POSTs it to a **loopback** OpenAI-compatible speech server
(`POST /v1/audio/transcriptions`) — the same API OpenWhisper uses when you point
it at a local speech backend.

## Env (host)

```bash
AIBERTO_WHISPER_ENABLED=1
AIBERTO_WHISPER_BASE_URL=http://127.0.0.1:8178
# whisper.cpp native path (/inference). Use `openai` for Speaches / OpenAI-compatible servers.
AIBERTO_WHISPER_API_STYLE=whisper-cpp
AIBERTO_WHISPER_MODEL=whisper-1
AIBERTO_WHISPER_LANGUAGE=de
# optional: AIBERTO_WHISPER_API_KEY=...
# optional CLI instead of HTTP:
# AIBERTO_WHISPER_CLI=/opt/homebrew/bin/whisper-cli
# AIBERTO_WHISPER_MODEL_PATH=$HOME/.cache/whisper/ggml-base.bin
```

Remote (non-loopback) URLs are rejected unless `AIBERTO_WHISPER_ALLOW_REMOTE=1`.

## Option A — whisper.cpp server (recommended)

```bash
brew install whisper-cpp
mkdir -p "$HOME/.cache/whisper"
curl -L -o "$HOME/.cache/whisper/ggml-base.bin" \
  "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin"

# --convert needs ffmpeg so browser WebM works
whisper-server \
  -m "$HOME/.cache/whisper/ggml-base.bin" \
  --host 127.0.0.1 \
  --port 8178 \
  --convert
```

Host posts to `http://127.0.0.1:8178/inference` when `AIBERTO_WHISPER_API_STYLE=whisper-cpp`.
Restart the SagaTree host after changing env.

## Option B — OpenWhisper desktop

1. Install [OpenWhisper](https://github.com/Knuckles92/OpenWhisper).
2. In OpenWhisper settings, configure a **local OpenAI-compatible speech server**
   (whisper.cpp / Speaches / MLX) — same stack as Option A.
3. Point SagaTree `AIBERTO_WHISPER_BASE_URL` at **that speech server** (not
   OpenWhisper’s History/Live API on `:8766` / `:8767` — those are for search /
   dictation control, not file STT).

OpenWhisper Live API can start system-wide dictation; Aiberto Chat uses
in-app mic → host → speech server so the transcript lands in the composer.

## Option C — CLI one-shot

```bash
AIBERTO_WHISPER_CLI=/opt/homebrew/bin/whisper-cli
AIBERTO_WHISPER_MODEL_PATH=$HOME/.cache/whisper/ggml-base.bin
# leave AIBERTO_WHISPER_BASE_URL unset
```

Browser WebM may need a server that accepts WebM (Option A) rather than CLI-only.

## Verify

```bash
node --experimental-strip-types scripts/aiberto-transcribe-local.self-test.mjs
curl -sS -H "Cookie: …" http://127.0.0.1:8788/api/v1/ai/aiberto-transcribe/status
```

Mic button shows “Whisper lokal” when status reports `configured: true`.
