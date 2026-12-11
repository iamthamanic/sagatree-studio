# Aiberto Local-First MCP

Stand: 2026-12-10 · ergänzt Aiberto 2.0 Phase 6

## Prinzip

**One SagaTree Tool Core. Multiple AI Clients. Local-First Execution. Explicit Permissions. Observable Activity.**

- Unified Tool Registry (`createAibertoToolsUseCases`) bleibt einzige fachliche Quelle.
- MCP ist Adapter + Transport, keine zweite Business-Logic.
- Local-First: stdio-Launcher + Streamable HTTP auf Loopback; Cloud-Remote default **aus**.

## Packaging / Lifecycle

| Aspekt | Ist (Host) | Soll (Studio) |
|--------|------------|---------------|
| Runtime | Node/Hono Host (`create-host`) | Mit Studio gebündelte Host-Binary (kein globales npm) |
| MCP HTTP | `/mcp` auf demselben Host-Prozess | Start/Stop mit Studio; optional Background nur nach Opt-in |
| stdio | `scripts/aiberto-mcp-stdio.mjs` proxied → `/mcp` | Launcher mit Studio-`node`/execPath ausliefern |
| Daten | `SAGATREE_DATA_DIR` SQLite | Pro Installation / Profil; Token hashen |

Kein zweiter Backend-Stack. Kein Docker für lokale MCP-Nutzung.

## Transporte

1. **Streamable HTTP** — `WebStandardStreamableHTTPServerTransport`, stateless (`sessionIdGenerator: undefined`), Bearer-Token, Loopback-only default.
2. **stdio** — Client startet Launcher; Launcher verbindet sich zum laufenden Host. Host offline → klarer Fehler (keine stille Queue).

## Offline

Lokal ohne Internet: Registry, Owned-Writes, Activity, stdio/HTTP zwischen Client und Host.

Benötigt externe Verbindung: Cloud-Remote/ChatGPT-Tunnel (Block 6, nicht Pflicht).

## Offene Packaging-Punkte

- Electron/Tauri-Studio-Bundle: MCP-Launcher + Host-Binary in Installer (aktuell Vite+Host-Dev).
- Autostart-Hintergrunddienst: nur explizite User-Einstellung, nie still.
