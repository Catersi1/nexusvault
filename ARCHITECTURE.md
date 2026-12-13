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
4. Run AI calls `analyzeDocumentWithActiveProvider` only.
   - New installs with an empty vault persist `ollama` as the provider.
   - An existing vault that never saved a provider is written as `gemini`, which is what those installs already used.
   - A saved provider is left alone.
   - WebLLM is off until `VITE_ENABLE_WEBLLM=true` or the Advanced checkbox. It then shows up in the same provider list and uses `extractStructuredData`.
   - Wiki synthesis and case hypothesis still call their own helpers. When the provider is WebLLM they use Ollama, because WebLLM is the document Run AI path.
5. The vault hook persists about 800ms after a change.

Library **Process** is still OCR, then NLP, then Run AI only when Minimize API calls is off or Deep AI Scan is on.

## What is local

pdf.js and Tailwind are compiled into the Vite build. The core loop (upload, OCR, local NLP) does not request a CDN. Google Fonts are not loaded; the UI uses system font stacks. Leaflet marker images in Locations still point at unpkg and are not part of that loop.

## Graph

The canvas / `GraphService` graph is the one Process and Run AI update. The Graph library opens local JSON by default. The Neo4j source button and the Neo4j settings block appear only when Advanced is on (or auto-sync was already enabled, so that control stays reachable). `kg_extractor/` is documented as an optional side tool in its README.

## Still large, and phase 3

`KgLibraryView.tsx` is still one large file. `ReaderView` and `SettingsView` are smaller but the page chrome and the RAG / Xenova blocks are still in those files. Transformers NER and the NLLB translator still download models on first use unless local files are configured. There is no automated test around `performLocalNer`.

Phase 3 should:

1. Add a small test for line-grouped OCR text and `performLocalNer` / author extraction.
2. Finish splitting the RAG and Xenova settings blocks, and the reader transcript stage, the same way as the signal ledger.
3. Decide whether wiki and case-hypothesis generation should also go through `analyzeDocumentWithActiveProvider`, or stay as separate local prompts.
4. Vendor the Leaflet marker icons if the Locations tab must work offline.
5. After the Neo4j password is rotated, purge it from git history. That is still an owner step.
