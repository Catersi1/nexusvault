# Documind Nexus architecture

Local-first forensic document app. Vite 6, React 19, TypeScript. The vault is IndexedDB (`DocuMind_Forensic_Vault_v2`, version 4) via `services/vaultService.ts`. This layout does not change that schema.

`SAAS_PIVOT_ARCHITECTURE.md` is a future note only. It is not wired into the app.

## Layout

| Path | Role |
| --- | --- |
| `App.tsx` | Boot screen vs main shell. No processing logic. |
| `components/AppShell.tsx` | Sidebar, tab routing, file inputs. |
| `hooks/useVaultSession.ts` | Hydrate the vault, debounced save, unload backup, optional Neo4j push. |
| `hooks/useDocumentPipeline.ts` | Upload, OCR queue, local NLP, Run AI, RAG re-embed. |
| `pipeline/normalizeDocument.ts` | Entity label mapping and stale-`processing` recovery on boot. |
| `pipeline/analyzeWithProvider.ts` | One entry for the existing providers. Preflight, RAG/cache/offline fallbacks, error text. |
| `services/*` | Provider clients, vault, in-browser graph, RAG, Neo4j bridge client. |
| `server/neo4jBridge.mjs` | Optional local bridge to Neo4j. Not required to investigate offline. |
| `kg_extractor/` | Separate Python extractor. Not on the browser path. |

IndexedDB store names, localStorage keys, and the document shape in `types.ts` are unchanged.

## Processing loop

1. Upload writes a pending `DocumentData` and the PDF bytes into the vault.
2. OCR (`GeminiService.extractTextFromPDF`, pdf.js) plus a local heuristic pass. At most two documents run at once; the rest wait on a queue.
3. NLP (`handleDeepScan`) optionally translates Tagalog, tries in-browser Transformers NER, then always runs `performLocalNer`. Failures in the model fall back to the heuristic.
4. Run AI calls `analyzeDocumentWithActiveProvider`. The provider is still the Settings value (`gemini`, `ollama`, `lmstudio`, `grok`, `kimi`, `claude`). Minimize-API and offline fallbacks are the same as before.
5. The vault hook persists documents and project state about 800ms after a change. Auto Neo4j sync stays off unless Settings turns it on.

Library **Process** still means OCR, then NLP, then Run AI only when Minimize API calls is off or Deep AI Scan is on.

## What is still sprawling

- `ReaderView.tsx`, `SettingsView.tsx`, and `KgLibraryView.tsx` are still very large.
- `PremiumTools` and `LiveInterrogation` are not mounted.
- Settings **Export** is still a no-op. Library export is the one that downloads `nexus-export.json`.
- Graph data exists in three places: `services/GraphService.ts` (browser), `server/neo4jBridge.mjs`, and `kg_extractor/`.
- WebLLM (`services/llmService.ts`) is not in the provider switch. NER via Transformers is a separate path.
- pdf.js, Tailwind, and fonts still load from CDNs in `index.html`, so a cold boot is not fully offline.

## Recommended phase 2

1. Make the local investigator the default. Keep `analyzeDocumentWithActiveProvider` as the only call site. Prefer Ollama for Run AI. Keep Gemini as the optional cloud path. Put WebLLM behind an explicit flag and route it through the same function. Leave Grok, Kimi, Claude, and LM Studio as adapters behind that function until one local path is the one you actually use. Do not delete them in the same change as the default switch.
2. Split `ReaderView` and `SettingsView` the same way as `App.tsx`: view components plus a hook for the actions they trigger.
3. Either mount `PremiumTools` and `LiveInterrogation` or delete them once you confirm nothing imports them.
4. Point Settings export at `VaultService.exportVault` (the Library button already does this).
5. Treat `GraphService` as the source of truth. Keep the Neo4j bridge as an optional push. Decide whether `kg_extractor` stays a batch tool or goes away.
6. Vendor pdf.js (and drop the Tailwind CDN) so OCR works with no network.
7. Add a small test around `performLocalNer` / `normalizeDocEntities` so the offline extract path does not depend on a manual click-through.
8. Secrets that were committed are still in git history. Rotating them is an owner step. Rewriting history was intentionally not part of phase 1.

Analytics charts are computed from vault documents and wikis, not from hardcoded scores.
