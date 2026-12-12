# Documind Nexus architecture

Local-first forensic document app. Vite 6, React 19, TypeScript. The vault is IndexedDB (`DocuMind_Forensic_Vault_v2`, version 4) via `services/vaultService.ts`. Phase 2 does not change that schema.

`SAAS_PIVOT_ARCHITECTURE.md` is a future note only. It is not wired into the app.

## Layout

| Path | Role |
| --- | --- |
| `App.tsx` | Boot screen vs main shell. |
| `components/AppShell.tsx` | Sidebar, tab routing, file inputs. Settings export uses the same vault download as Library. |
| `hooks/useVaultSession.ts` | Hydrate the vault, debounced save, unload backup. Neo4j auto-push still runs only when that setting is on. |
| `hooks/useDocumentPipeline.ts` | Upload, OCR queue, local NLP, Run AI, RAG re-embed. |
| `hooks/useReaderSession.ts` | Reader state and signal / event / location actions. |
| `hooks/useSettingsController.ts` | Settings state, provider choice, Xenova and RAG controls. |
| `components/reader/` | Reader pieces: signal ledger, offline LLM result, shared constants. |
| `components/settings/` | Advanced (Neo4j + WebLLM flag), LLM provider, vault integrity. |
| `components/quarantine/` | `PremiumTools` and `LiveInterrogation`. Not mounted. |
| `pipeline/analyzeWithProvider.ts` | The only Run AI entry. Ollama, Gemini, LM Studio, Grok, Kimi, Claude, and flagged WebLLM. |
| `services/pdfjsSetup.ts` | Bundled pdf.js 3.11.174 and its worker. No CDN. |
| `services/GraphService.ts` | In-browser graph. This is the source of truth for the investigator. |
| `server/neo4jBridge.mjs` | Optional. Hidden until Settings → Advanced → Show Neo4j bridge. |
| `kg_extractor/` | Optional Python batch tool. It can write JSON the Graph library opens. It is not the app graph. |

IndexedDB store names and the document shape in `types.ts` are unchanged.

## Processing loop

1. Upload writes a pending `DocumentData` and the PDF bytes into the vault.
2. OCR uses the bundled pdf.js build. Text items are grouped into lines (y position and `hasEOL`) so labels such as `Author:` stay on their own line. A local heuristic pass follows. At most two documents run at once.
3. NLP optionally translates Tagalog, tries in-browser Transformers NER, then always runs `performLocalNer`. A missing model falls back to the heuristic.
4. Run AI calls `analyzeDocumentWithActiveProvider` only. Wiki profiles and case hypotheses are a different shape, so they call `dispatchByProvider` in `pipeline/dispatchLlm.ts` instead of that document analyzer. The provider switch itself is shared. WebLLM synthesis still uses the caller's local handler.
   - New installs with an empty vault persist `ollama` as the provider.
   - An existing vault that never saved a provider is written as `gemini`, which is what those installs already used.
   - A saved provider is left alone.
   - WebLLM is off until `VITE_ENABLE_WEBLLM=true` or the Advanced checkbox. It then shows up in the same provider list and uses `extractStructuredData`.
   - Those synthesis handlers for WebLLM call Ollama. WebLLM itself stays on document Run AI.
5. The vault hook persists about 800ms after a change.

Library **Process** is still OCR, then NLP, then Run AI only when Minimize API calls is off or Deep AI Scan is on.

## What is local

pdf.js and Tailwind are compiled into the Vite build. The core loop (upload, OCR, local NLP) does not request a CDN. Google Fonts are not loaded; the UI uses system font stacks. Leaflet marker images are served from `public/vendor/leaflet/`.

## Graph

The canvas / `GraphService` graph is the one Process and Run AI update. The Graph library opens local JSON by default. The Neo4j source button and the Neo4j settings block appear only when Advanced is on (or auto-sync was already enabled, so that control stays reachable). `kg_extractor/` is documented as an optional side tool in its README.

## Tests

`npm test` runs Vitest on `pipeline/`. It checks line grouping, the author and publisher cut, the local name list, and that an explicit Gemini choice does not get sent to Ollama.

## Still open

The graph library state lives in `hooks/useKgLibrary.ts`. The spreadsheet tables are `components/kg/KgGraphTables.tsx` and `components/kg/KgVaultTables.tsx`. Conversions are tested in `components/kg/kgLibraryModel.test.ts`. Transformers NER and the Tagalog translator still download models on first use unless local files are configured. The page chrome around Settings and the reader remains in the parent views.

After the Neo4j password is rotated, purging it from git history is still an owner step. A later pass can split the Graph library the same way, and can add a browser check that the Locations map draws the local marker.
