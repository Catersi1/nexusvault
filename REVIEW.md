# DocuMind Nexus code review

Reviewed the tree at `cursor/phase4-graph-library-2d0c` (`f581c309`), including app code, the Neo4j bridge, `kg_extractor`, scripts, config, and the files parked in `_unrelated/`. This is a read of the current tip, not only the files the earlier phases edited.

Update: Neo4j is no longer required. The graph lives in the vault (`services/graphStore/`). The bridge server and the `neo4j-driver` package are not part of setup. H1 and L6 described that bridge; they do not apply to the running app. A password from an old commit can still be in git history.

Severity: **high** should be fixed before anyone else runs the bridge or ships a build with a cloud key. **Medium** is a real bug, leak, or offline break. **Low** is debt. Nothing here was merged.

## Findings

| ID | Severity | Area | Issue |
| --- | --- | --- | --- |
| H1 | High | `server/neo4jBridge.mjs` | CORS reflects any website origin. The API key is optional, so a page on the internet can read and write the local Neo4j database while `npm run neo4j-bridge` is running. |
| H2 | High | `vite.config.ts` | `GEMINI_API_KEY` is compiled into the browser bundle via `define`. A production build ships the key to every visitor. |
| H3 | High | git history | `.env` and `.env.rtf` were committed before phase 1 untracked them. `NEO4J_PASSWORD` and `NEO4J_USERNAME` still exist in old commits. History was not rewritten. |
| M1 | Medium | `services/geminiService.ts`, `hooks/useDocumentPipeline.ts` | Every NLP pass geocodes place names through OpenStreetMap Nominatim, including when the browser is offline. Names leave the machine, and each name waits 1.1s even after a failed request. |
| M2 | Medium | `vite.config.ts` | The `/models` file server checks `filePath.startsWith(resolvedRoot)` without a path separator, so a sibling directory whose name extends the model folder can be read. |
| M3 | Medium | `services/vaultService.ts` | `importVault` clears the document and state stores before it checks that the file is a vault object. A bad file wipes the vault. |
| M4 | Medium | `services/registryHidden.ts`, `components/IntelligenceWiki.tsx` | Hidden-registry JSON is loaded as `Set<unknown>`. Non-strings are kept. `tsc` already reports this. |
| M5 | Medium | `components/LocationsView.tsx` | Opening the map always requests OpenStreetMap tiles. Offline, the map is a blank grid of failed requests. |
| M6 | Medium | `index.html` | A load error is written with `innerHTML`. Only `<` is escaped, so `&` and quotes in a browser error string are not. |
| M7 | Medium | `services/geminiService.ts` | `generateVideoBriefing` appends `process.env.API_KEY` to a download URL. The caller is quarantined, but the helper still builds a URL that can leak the key into logs and history. |
| M8 | Medium | `hooks/useVaultSession.ts` | Every change rewrites the full document batch, including page-preview images, about 800ms later. Large vaults stall the main thread. Left as-is in the fix PRs because splitting that write changes save timing. |
| L1 | Low | `components/LibraryView.tsx` | `onInitialize`, `onDeepScan`, `onNeuralLink`, `onRunAiScan`, and `onExportCSV` are accepted and unused. CSV export is a no-op in `AppShell`. |
| L2 | Low | `components/quarantine/` | `PremiumTools` and `LiveInterrogation` are unmounted. They still call Gemini video and live audio. |
| L3 | Low | `nexus-pdf-extract.html` | Standalone page still loads pdf.js from cdnjs. The app itself no longer does. |
| L4 | Low | `_unrelated/` | Resume, outreach kit, post generator, and photo enhancer are still in the repo. They are not part of the app. |
| L5 | Low | `scripts/kill-port-3000.mjs`, `scripts/kill-other-dev-ports.mjs` | `npm run dev` kills whatever is listening on 3000, 5173, 4173, and 3001. |
| L6 | Low | `server/neo4jBridge.mjs` | `maxHops` is interpolated into Cypher. It is clamped to 1–15, so this is not an injection, but it is still string-built Cypher. |
| L7 | Low | types | `tsc --noEmit` is not clean: error-boundary `props`, `navigator.gpu`, and `typeof import("../types").DocumentData`. No ESLint config. |
| L8 | Low | tests | Eight unit tests cover text lines, author cut, and graph-library conversion. No tests for the bridge, vault import, or geocoding. |
| L9 | Low | providers | Grok, Kimi, Claude, Gemini, and WebLLM remain reachable. That matches the phase 2 decision. Keys for Grok, Kimi, and Claude sit in `localStorage`. |

## Area notes

### App shell

`App.tsx` is a boot shell. `components/AppShell.tsx` routes tabs and wires Settings export to the same download as the Library. `index.tsx` shows a boot error in React, which escapes text. `index.html` does not (M6). The THREE/AFRAME shim is only there so `react-force-graph` can load its unused 3D path.

### Vault and pipeline

`services/vaultService.ts` is the IndexedDB API (`DocuMind_Forensic_Vault_v2`, version 4). Export does not include the PDF bytes, so a JSON backup cannot restore the original files. Import clears first (M3). `hooks/useVaultSession.ts` hydrates, debounces a full save (M8), and pushes to Neo4j only when that setting is on. `hooks/useDocumentPipeline.ts` uploads PDFs, OCRs with the bundled pdf.js, runs local NLP, then optional Run AI. `pipeline/textLines.ts`, `pipeline/analyzeWithProvider.ts`, and `pipeline/dispatchLlm.ts` are the tested seams. `pipeline/normalizeDocument.ts` maps entity labels and recovers a stuck `processing` status.

### Reader, settings, library

`components/ReaderView.tsx` plus `hooks/useReaderSession.ts`, `components/reader/ReaderSignalsPanel.tsx`, and `components/reader/ReaderDocumentStage.tsx` render document text as React text, not HTML. `components/SettingsView.tsx` and `hooks/useSettingsController.tsx` plus `components/settings/*` hold provider, Xenova, RAG, and the Advanced Neo4j block. `components/LibraryView.tsx` is the ingest table. Several of its callbacks are unused (L1).

### Other views

`components/AnalysisDashboard.tsx`, `components/AnalyticsView.tsx`, `components/TimelineView.tsx`, `components/CaseLogicView.tsx`, `components/IntelligenceWiki.tsx`, `components/ForensicCanvas.tsx`, `components/PublicMarketplace.tsx`, `components/CostEstimator.tsx`, and `components/WebResearchView.tsx` read vault data and render it in React. Web Research calls Wikipedia, DuckDuckGo, and `api.publicapis.org` only after the user opens that panel or searches. `components/LocationsView.tsx` escapes popup text, then still loads OpenStreetMap tiles (M5). `components/KgLibraryView.tsx`, `hooks/useKgLibrary.ts`, and `components/kg/*` browse local JSON first.

### Services

`services/geminiService.ts` is still the local NLP implementation and the Gemini client. Geocoding is the problem (M1). Video briefing puts the key on a URL (M7). `services/ollamaService.ts`, `services/lmStudioService.ts`, `services/GrokService.ts`, `services/KimiService.ts`, and `services/ClaudeService.ts` are the other Run AI adapters. `services/llmService.ts` loads WebLLM from Hugging Face when the flag is on. `services/RagService.ts` and `services/transformersNerService.ts` download models unless local-only mode is set. `services/TranslationService.ts` downloads NLLB the same way. `services/GraphService.ts` is the in-browser graph. `services/neo4jBridgeService.ts` is the browser client for the bridge. `services/publicApisService.ts` is the Web Research catalog. `services/pdfjsSetup.ts` points pdf.js at the bundled worker. `services/advancedGraph.ts` is the Advanced flag. `utils/documentSentiment.ts`, `utils/entityRegistryUtils.ts`, `utils/llmCacheUtils.ts`, and `utils/reprocessSuppressions.ts` are pure helpers. `services/registryHidden.ts` is M4.

### Server, Python, scripts, config

`server/neo4jBridge.mjs` parameterizes almost all Cypher. CORS and the optional API key are H1. `kg_extractor/` reads a folder the operator names, chunks text locally, and talks to LM Studio on localhost. It does not walk parent directories. `scripts/kill-*.mjs` are L5. `vite.config.ts` is H2 and M2. `package.json` scripts are `dev`, `build`, `preview`, `test`, and `neo4j-bridge`. `vercel.json` only sets framework `vite`.

### Docs and parked files

`README.md`, `ARCHITECTURE.md`, `FEATURES_MECHANICS_SPEC.md`, `CHEATSHEET.md`, `OFFLINE_LLM_DEPLOYMENT.md`, `NEXUS_PASTE_GUIDE.md`, and `SAAS_PIVOT_ARCHITECTURE.md` describe the app. The SaaS doc is not wired in. `_unrelated/` is L4. `nexus-pdf-extract.html` is L3.

## Fix order

1. Restrict the bridge CORS allowlist and stop putting `GEMINI_API_KEY` in production bundles. Tighten the `/models` path check and the boot error HTML.
2. Skip Nominatim when offline, validate a vault file before clearing, and only store strings in the hidden registry. Skip map tiles when offline.
3. Leave M8 (full-vault rewrite) until there is a test that a refresh still restores documents. Do not rewrite git history in these PRs.

## Owner steps

Rotate `NEO4J_PASSWORD` and the Neo4j username that was stored in `.env.rtf`. Those values are still in git history. After rotating, purge history with a tool you run yourself (`git filter-repo` or BFG) and force-push only if you accept rewriting every clone. Do not put a live `GEMINI_API_KEY` in a committed env file. If the bridge must stay running, set `NEO4J_BRIDGE_API_KEY` and keep the process on `127.0.0.1`.
