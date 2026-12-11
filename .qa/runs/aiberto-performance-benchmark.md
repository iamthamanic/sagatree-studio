# Aiberto Performance Benchmark

Stand: 2026-12-09

## Status

**Keine erfundenen PASS/p95-Werte.** Messkampagne mit realen Provider/Hardware-Läufen steht noch aus.

## Instrumentierung (vorhanden / geplant)

| Phase | Status |
|-------|--------|
| Deterministic fast-path (0 LLM) | Code-Pfad vorhanden; Self-test beweist 0 Infer-Calls |
| Tool invoke | Rate-limit + timeout hints in registry-meta |
| LLM TTFT / total | noch keine strukturierten Run-IDs/Metriken persistiert |
| Parallel independent reads | noch nicht |

## Zielwerte (Orientierung, nicht Garantie)

| Szenario | Ziel p95 |
|----------|----------|
| Deterministische Navigation | &lt; 150 ms |
| Einfaches Read-Tool | &lt; 500 ms |
| Erste KI-Ausgabe | &lt; 2 s (provider/hardware) |
| Einfache KI-Antwort | &lt; 5 s (provider/hardware) |

## Nächster Messschritt

1. Host lokal mit festem Ollama-Modell
2. 50× `öffne meinen stärksten Charakter` (fast-path)
3. 20× `character.list` via tools.invoke
4. 10× chat mit native tools (OpenAI-compatible) und text-channel (Ollama)
5. Ergebnisse hier als Tabelle nachtragen (Vorher/Nachher)
