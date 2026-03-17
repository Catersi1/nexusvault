# DocuMind Nexus — Features, Changes, Mechanics & Formulas

**Canonical documentation.** This file is the single source of truth for: **features** (by tab and capability), **changes** (version and release history), **mechanics** (business logic and flows), and **formulas** (calculations, scores, and UI math) the app is based on. Keep it in the app folder and **update it whenever you make any changes or updates to the app.**

**Last updated:** 2026-03-17

---

## Changelog (release history)

| Version | Date | Summary |
|---------|------|---------|
| 4.4.0 | 2026-03-17 | Minimize API calls: Settings toggle "Minimize API calls (prefer local)" (default on, localStorage nexus_minimize_api). Run AI (Gemini): RAG overlap ≥80% → skip LLM and use local NER + RAG; else IndexedDB llmCache (hash of query+context); offline fallback to LM Studio/Ollama. Session counter nexus_api_calls_session in Settings; Deep AI Scan checkbox to allow Run AI after Process when minimize is on. Hybrid mode: when Gemini selected but minimize on, Case Logic Synthesize and Wiki Generate use Ollama/LM Studio first. Utils: hashForCache, keywordOverlapScore. |
| 4.3.0 | 2026-03-17 | Offline Tagalog → English translation (NLLB). TranslationService: heuristic Tagalog detection, chunked translate, lazy-load model. Deep Scan: optional auto-translate before NER; NER runs on translated text when available. Reader: “Show translated (English)” toggle, side-by-side view, “Translate this doc” button. Settings: Auto-translate Tagalog docs, Show translation progress, Max chunk size (1000–5000). DocumentData.translatedText persisted in vault. |
| 4.2.8+ | 2025-03 | LM Studio as Run AI provider (vision); Local API URL in Settings; connection check + CORS hint. Kill other dev ports + kill 3000 before dev; single dev instance. In-app warning when another tab open (BroadcastChannel); Settings “Warn when another tab is open”. CHEATSHEET.md + Settings “Cheat script sheet”; mounted instance address in doc and Settings. Unload backup (localStorage) on pagehide/beforeunload; restore on boot if backup has more docs or IDB empty. Sync debounce 800ms. |
| 4.2.8 | 2025-02-26 | Fixed Folder Mapping & consolidated API Handshaking to Settings |
| 4.2.5 | 2025-02-25 | Integrated Dual-Layer Persistence Engine & Mirror Recovery |
| 4.2.0 | 2025-02-24 | Restored Entity Trust Scores and Manual Keyword Ingestion |
| 4.0.0 | 2025-01-28 | Initial Nexus Vault Architecture Launch |

---

## 1. Overview & Architecture

- **Stack**: React 19, TypeScript, Vite 6. Frontend-only; no backend server. Data persists in the browser via **IndexedDB** (VaultService) and **localStorage** (mirror/cache keys).
- **Tabs**: Library, Analysis, Reader, Web Research, Case Logic, Intelligence Wiki, Marketplace, Analytics, Locations, Timeline, Canvas, Settings.
- **Boot flow**: On load, the app hydrates from IndexedDB (documents, caseLogic, canvas, bounties, wikis, ragChunks). If an unload backup exists in localStorage and has more documents than IDB (or IDB is empty), state is restored from backup then written to IDB and backup cleared. Then duplicate/zero-size cleanup runs, selected document and dark mode restored from localStorage, API key status checked (`window.aistudio`), and system marked ready. Sync to vault runs on an **800ms** debounce after state changes (guards: no sync during upload or before hydration). On `pagehide`/`beforeunload`, current state is saved to localStorage unload backup (capped ~4MB).

---

## 2. Data Types & Structures

### 2.1 Core Enums & Literals

| Type | Values |
|------|--------|
| `ProjectTab` | Library, Analysis, Reader, Web Research, Case Logic, Wikis, Marketplace, Analytics, Locations, Timeline, Canvas, Settings |
| `InfoBitType` | Insight, Development, Crucial, Correction, Quote |
| `StanceType` | Opposition, Friend, Pro, Neutral |
| `InvestigationPriority` | Critical, High, Medium, Low, Routine |
| `VerdictSlant` | Innocent, Guilty, Neutral |
| `PoliticalLean` | Left, Right, Center, None |
| `PriorConvictions` | Yes, No, Unknown |
| Document `status` | complete, error, processing, local-only, pending |

### 2.2 DocumentData

- **id**, **title**, **date**, **size** (e.g. `"1.23 MB"`), **type** (e.g. `application/pdf`).
- **docCategory**: e.g. "Forensic Unit", "Pending Ingestion", "Unclassified".
- **status**: pending → processing (OCR) → complete | error.
- **ocrProgress**: 0–100 during OCR.
- **hasAiAnalysis**: true after Run AI or local NLP (Neural Link).
- **aiContext**, **manualContext**, **textContent**, **manualSummary**.
- **translatedText**: optional; English translation of textContent when doc is Tagalog-heavy (offline NLLB). Stored after Process with auto-translate on or via Reader “Translate this doc”.
- **pagePreviews**: array of base64 JPEG data URLs (first 15 pages).
- **entities**: `{ name, type: 'Person' | 'Org' | 'Gov' | 'Object' | 'Other' }[]`.
- **locations**: `{ name, lat, lng }[]`.
- **timeline**: `TimelineEvent[]`.
- **hotWords**: `{ word, count }[]`.
- **manualSignals**: `ManualSignal[]`.
- **infoFound**: `InformationBit[]`.
- **manualFacts**: `string[]`.
- **publisher**, **author**, **importanceScore**, **investigationPriority**, **verdictSlant**, **docBias**, **significanceRationale**, **isApproved**, **approvedAt**, **isConflict**, **isDuplicate**.

### 2.3 ManualSignal

- **id**, **category**: Person | Entity | Location | Publisher | Author | Event.
- **value** (display name), **bias**, **politicalBias**, **trustScore** (0–100), **priorConvictions**, **forensicRole**.
- **connections**: `ForensicRelationship[]`. **linkedBitIds**: IDs of InformationBits.

### 2.4 ForensicWiki

- **id**, **name**, **category**, **bio**, **imageUrl**, **keySignals** (string[]), **relationships** (ForensicRelationship[]), **supportingDocIds**, **lastUpdated**, **valuation** (0–100).

### 2.5 BountyQuestion

- **id**, **title**, **description**, **rewardValue**, **importance**, **status** (Open | Resolved | Disputed), **answers** (BountyAnswer[]), **createdAt**.

### 2.6 CanvasNode & CanvasLink

- **CanvasNode**: id, type (doc | actor | node | entity-bubble | note | info-bit), x, y, label, refId?, size?.
- **CanvasLink**: id, sourceId, targetId, label?.

### 2.7 CaseLogic

- **hypothesis**, **aiHypothesis**, **facts** (string[]), **actors** (string[]).

---

## 3. Features by Tab

### 3.1 Library

- **Actions**: Upload files (multiple PDFs), upload folder (webkitdirectory), **Process** (single button: OCR → NLP → Run AI in sequence), Batch Process (up to 2 concurrent OCR jobs from pending queue).
- **Display**: Table of documents with file name (path stripped), size, docCategory, **Process** column (one button “Process” runs full pipeline; shows OCR % / NLP… / AI % while running), Signals, Registry, Action (Process or Open).
- **Export**: Full vault as JSON (documents, caseLogic, canvas, wikis, bounties). **Import**: Replace vault from JSON; reload.
- **Duplicate skip on upload**: Key = `(fileNameLowerCase)|(sizeInMB)`; already-present keys are filtered out before creating new DocumentData entries.

### 3.2 Reader

- **Modes**: Source (page images) vs Transcript (text by page). Sidebar: Pages, Signals, Intel, Events.
- **Page navigation**: Scroll to page markers; zoom 75–200% (steps 25).
- **Manual signals**: Add with category, value, bias, politicalBias, trustScore. Edit/remove. Categories: Person, Entity, Location, Publisher, Author, Event.
- **Information bits**: Add with type (Insight, Development, Crucial, Correction, Quote). Optional link to entity (linkedEntityId). Promote bit to Manual Fact.
- **Timeline**: Add/edit events (date, event, location, userNotes); link to docs.
- **Offline LLM**: WebGPU/Web-LLM (Llama-3.2-3B abliterated) for structured extraction (entities by type, keyFacts, structuredFields, tables, summary, rawInsights). Shown in Reader when available.

### 3.3 Analysis (Dashboard)

- **Per-document**: Selected doc from Reader. Stats: Facts count, Density (hotWords.length), Subjects (manualSignals.length), Context (OK if hasAiAnalysis).
- **Verdict Matrix**: investigationPriority (Routine–Critical), verdictSlant (Innocent/Neutral/Guilty), docBias (Left/Center/Right/None), significanceRationale.
- **Info bits**: Filter by type (All | Insight | Development | Crucial | Correction | Quote). Promote bit to fact.
- **Manual signals**: Edit politicalBias, trustScore, priorConvictions, stance (ForensicRelationship).

### 3.4 Web Research

- **Search**: Uses `GeminiService.searchWeb(query)`: tries Gemini Google Search grounding first; on failure or no API key, falls back to Wikipedia OpenSearch; last resort = DuckDuckGo URL.
- **Results**: title, url, snippet, source. Clip to “vault clipboard” (ResearchSignal[]). Export Intel Report = plain-text file listing clipped signals.
- **Public APIs catalog**: Collapsible section “Public APIs catalog (public-apis)” integrates [public-apis/public-apis](https://github.com/public-apis/public-apis). Fetches entries and categories from `https://api.publicapis.org` (with static fallback when unavailable). User can filter by category, search by name/description, then open an API’s docs or “Search with query” (Wikipedia, DuckDuckGo, etc.) to start a search only through that API.

### 3.5 Case Logic

- **Manual**: hypothesis text, facts list, actors list. Add/remove facts and actors.
- **AI hypothesis**: “Synthesize” calls Gemini or Ollama with document summaries (`[title]: aiContext or text slice`). Result stored in **aiHypothesis**.
- **Keyword highlighting**: Words in hypothesis that appear in any document’s entities or hotWords are highlighted; hover shows supporting documents (up to 3).

### 3.6 Intelligence Wiki

- **Profiles**: Create from Reader “Add to Wiki” (from manual signal name) or manual name. Blank profile: name, category “New Profile”, supportingDocIds = docs that have a manualSignal with that value.
- **Generate profile**: Gemini or Ollama: bio, keySignals, valuation (0–100). Optional: Find profile image (Gemini Google Search grounding → first image URL).
- **Relationships**: Add target (entity name), type (Opposition, Friend, Pro, Neutral). Stance colors: Opposition=rose, Friend=emerald, Pro=indigo, Neutral=slate.

### 3.7 Public Marketplace (Bounties)

- **Bounty**: title, description, rewardValue, importance (Critical/High/Medium/Low), status (Open/Resolved/Disputed), answers (author, text, timestamp, isVerified, comments).
- **Stats**: totalPrizes = sum of rewardValue; activeBounties = Open count; resolvedValue = sum for Resolved.
- **Verify answer**: Sets bounty status to Resolved and marks chosen answer isVerified = true.

### 3.8 Analytics

- **Pie charts (per category)**: Categories = Person, Entity, Author, Publisher. For each document, manualSignals in these categories are counted by key `category|value` (trimmed). Aggregated counts across docs; sorted by count descending. Pie slice angle = (count / total) * 2π. Color: deterministic from name (`nameToColor`).
- **People analytics (three sources)**: (1) OCR: doc.entities where type === 'Person'. (2) Wiki: wikis[].name. (3) Manual: doc.manualSignals where category === 'Person'. Global unique count = union of three sets.
- **Keyword metrics**: Across all docs, sum hotWords[].count per word; sort by count desc; top 15. Bar width in UI = (count / maxCount) * 100%.
- **Forensic saturation**: Total character count of all doc.textContent, displayed as KB (length/1024). Density Score and Status in UI are placeholder (9.14, “Optimal”).

### 3.9 Locations

- **Forensic locations**: All doc.locations with docTitle. **With coords**: filter where lat !== 0 or lng !== 0.
- **Map positioning**: `left% = (lng + 180) / 360 * 100`, `top% = (90 - lat) / 180 * 100`.
- **Search**: Gemini Google Maps grounding (`searchLocationIntel`) for external location intel; results shown as grounded chunks.

### 3.10 Timeline

- **Events**: From docs (doc.timeline with docId, docTitle) plus manual events (no docId). Sorted by date (new Date(a.date).getTime()).
- **Add**: id `man-${Date.now()}`, date, event, location, userNotes, isAiGenerated: false.
- **Edit**: Update in doc.timeline or in local manual list; linkedDocIds supported.

### 3.11 Forensic Canvas

- **Intelligence Bank**: From all docs: people (manualSignals Person + entities Person), entities (manualSignals Entity + other entities), keywords (hotWords). Filtered by search string (case-insensitive substring).
- **Nodes**: Add from bank by type (actor, entity-bubble, etc.). Position at viewport center in canvas coords: `(window.innerWidth/2 - transform.x) / transform.scale`, same for y. Duplicate check: same label+type already on canvas → “Evidence already mounted.”
- **Links**: Link mode: click source node then target node; new link sourceId/targetId. Rendered as SVG line between node positions.
- **Pan/zoom**: Pan with mouse drag on background; drag node updates node.x/y by delta/scale. Wheel: scale *= (1 - deltaY * 0.001), clamped 0.1–3.

### 3.12 Settings

- **Persistence**: VaultService.getPersistenceHealth() → primary (db open), mirror (localStorage keys with MIRROR_PREFIX).
- **LLM provider**: gemini | ollama | lmstudio; stored in localStorage `nexus_llm_provider`. Ollama model: `nexus_ollama_model` (default `llama3.2`). Ollama check: GET `http://127.0.0.1:11434/api/tags`; list models for dropdown. **LM Studio**: Local API URL in header (e.g. `http://localhost:1234/v1`), stored in `nexus_local_api_url`; connection status and “Check connection” (GET `/v1/models`); on “Failed to fetch”, hint suggests CORS / “is LM Studio running?”.
- **API key**: Via `window.aistudio?.openSelectKey()` and `hasSelectedApiKey()`.
- **Export/Import/Clear vault**: Export = full JSON. Import = parse, clear IndexedDB stores, put bundle; set mirror doc_count. Clear = clear all stores + remove mirror keys and nexus_selected_id, nexus_dark_mode; reload.
- **Cheat script sheet**: Section displays contents of `CHEATSHEET.md` (imported at build as raw text). Shows **mounted instance address** (current `window.location.origin`) and bookmark note.
- **Single instance (browser)**: When “Warn when another tab is open” is on (localStorage `nexus_warn_other_tab` ≠ 'false'), the app uses BroadcastChannel `nexus-instance` to detect other tabs at the same origin. If another tab is detected, a top banner appears: “Another tab is running DocuMind Nexus…” with “Use this tab anyway” (dismiss stored in sessionStorage for this tab). Toggle in Settings → Vault Integrity.
- **Version log**: Hardcoded list of versions and release notes (see Changelog above).

---

## 4. Mechanics & Business Logic

### 4.1 Upload (handleUpload)

- Filter to PDFs only. Build existingKeys = Set of `(fileNameLowerCase)|(sizeInMB)` from current documents.
- New docs: filter out files whose (name, sizeStr) is in existingKeys. Size string: `(file.size/1024/1024).toFixed(2) + " MB"`.
- If all skipped: alert and return. Otherwise create DocumentData per file: id `doc-${Date.now()}-${index}-${random}`, status `pending`, hasAiAnalysis false, empty arrays, investigationPriority Routine, verdictSlant Neutral, docBias None, docCategory `Pending Ingestion`. Store file in fileCacheRef.
- Persist: VaultService.saveDocumentsBatch(newDocs), then for each doc savePdfFile(doc.id, file). Mapping progress: 10 → 15 → 25 → 35 + (i+1)/total*55 → 92 → 100.
- Append newDocs to documents state; update mirror doc count.

### 4.2 Duplicate detection (boot)

- **Zero-size**: Any doc with `parseFloat(d.size) === 0` is deleted from vault and removed from list.
- **Duplicate key**: `dupKey(d) = (basename of title, lower)|(d.size)`. Group by dupKey; within each group with length > 1, sort by score: `(status===complete ? 2 : 0) + (hasAiAnalysis ? 1 : 0)` descending; keep first, delete the rest from vault.

### 4.3 OCR (processSingleDoc)

- Max 2 concurrent jobs (activeTaskCount). If at limit, push docId to processingQueueRef and set status pending; return.
- Get file from fileCacheRef or VaultService.getPdfFile(docId); if none, trigger re-upload input and store docId in ocrReuploadDocIdRef.
- Set status processing, ocrProgress 0. GeminiService.extractTextFromPDF: PDF.js getDocument(arrayBuffer), loop pages 1..numPages; progress callback every 5% or 100%; text from first 100 pages; previews first 15 pages (scale 0.8, jpeg 0.5). Then performLocalHeuristicAnalysis(text): entities (extractPeopleAndOrgs), hotWords (words >5 chars, count, top 15), no locations/timeline in heuristic. mergeEntitiesIntoManualSignals(doc.manualSignals, localMeta.entities): add entities as Person/Entity signals (bias Neutral, trustScore 50, priorConvictions Unknown) if not already present (key = category|value.toLowerCase()). Save updated doc; clear file from cache. On error: set status error. On finally: decrement activeTaskCount; if queue non-empty, processSingleDoc(nextId). If pendingNeuralLinkDocIdRef was this doc, after OCR complete call handleDeepScan(updated).

### 4.4 Neural Link (handleNeuralLink)

- If doc.hasAiAnalysis: no-op. If status !== complete: set pendingNeuralLinkDocIdRef = doc.id, runOcr(doc.id). Else: handleDeepScan(doc).

### 4.5 Deep Scan / Local NLP (handleDeepScan)

- Requires status === complete. Sets nlpRunningDocId. Uses GeminiService.performLocalNer(title, textContent): entities (extractPeopleOrgs, max 50), locations (extractLocationNames → names with lat/lng 0, then geocodeLocations via Nominatim, 1 req/sec, max 15), timeline (regex date patterns + event snippet), hotWords from heuristic. mergeEntitiesIntoManualSignals again. Doc updated: hasAiAnalysis true, aiContext, docCategory “Forensic Unit”, entities, locations, timeline, hotWords, manualSignals. On error: reset status to complete, show “NLP failed”.

### 4.5a Full pipeline (handleFullPipeline)
- Single Library action: **Process** runs OCR (if pending) → NLP (Deep Scan) → Run AI in sequence. If doc is pending: sets pendingNeuralLinkDocIdRef and runAiAfterNlpDocIdRef, starts OCR; when OCR completes, handleDeepScan runs; when Deep Scan completes, handleRunAiScan runs. If doc is complete but no AI yet: sets runAiAfterNlpDocIdRef and runs handleDeepScan, then Run AI after. If doc already has AI: runs handleRunAiScan only. Ref runAiAfterNlpDocIdRef is checked in handleDeepScan after success to chain Run AI.

### 4.6 Run AI (handleRunAiScan)

- Requires status === complete. Progress UI: 0→85% in steps of 12 every 800ms. Provider from getLLMProvider(): **lmstudio** → analyzeDocumentWithLmStudio(title, textContent, pagePreviews) (Local API URL, vision chat/completions); **ollama** → analyzeDocumentOllama(model, title, textContent) (text slice 10000, JSON prompt); **gemini** → GeminiService.analyzeDocument(title, textContent, pagePreviews) (text 8000 chars + up to 5 preview images, model gemini-3-pro-preview, responseSchema JSON). Same merge and doc update as Deep Scan; timeline events get isAiGenerated: true. On error: if message mentions API key → “Set Gemini API key”; if Ollama/LM Studio fetch → “Is Ollama/LM Studio running?”; else truncated message. Doc status set to error on failure.

### 4.7 Merge entities into manual signals (mergeEntitiesIntoManualSignals)

- Key for existing: `category|value.trim().toLowerCase()`. For each entity: if name empty skip; category = Person if type===’Person’ else Entity; if key already in set skip; else add new ManualSignal (id sig-${Date.now()}-${random}, category, value=name, bias Neutral, politicalBias None, trustScore 50, priorConvictions Unknown, linkedBitIds []). Return [...existing, ...added].

### 4.8 Vault sync (useEffect debounced 800ms)

- When isHydratedRef.current && isSystemReady && !uploading && !bootError, after **800ms** debounce: saveProjectState("caseLogic", caseLogic), saveProjectState("canvas", { nodes, links }), saveProjectState("bounties", bounties), saveProjectState("wikis", wikis), saveDocumentsBatch(documents) if non-empty. localStorage: nexus_dark_mode, nexus_selected_id. saveDocumentsBatch guard: if docs.length === 0 && mirror doc_count > 0, skip (prevent overwriting with empty).

### 4.9 VaultService persistence

- **IndexedDB**: DB name `DocuMind_Forensic_Vault_v2`, version 2. Object stores: documents (keyPath id), projectState (key = state key), pdfFiles (key = docId, value = ArrayBuffer).
- **Mirror**: localStorage keys `nexus_vault_mirror_doc_count`, `nexus_vault_mirror_caseLogic`, etc. saveProjectState: skip if new data is “empty” and mirror already has value. getProjectState: try IndexedDB first; on fail use mirror JSON.
- **Unload backup**: On `pagehide`/`beforeunload`, saveProjectState plus documents to localStorage key `nexus_unload_backup` (capped ~4MB). On boot, after loading from IDB, if backup exists and (backup doc count > IDB doc count or IDB docs empty), restore from backup, write to IDB, then clear backup. Ensures refresh/close before debounced sync still restores on next load (same URL).
- **Export**: JSON of documents, caseLogic, canvas, wikis, bounties. **Import**: clear stores, put bundle, set mirror doc_count. **clearVault**: clear all three stores, remove all keys starting with MIRROR_PREFIX, nexus_selected_id, nexus_dark_mode.

---

## 5. Formulas & Calculations

### 5.1 Progress & UI

- **OCR progress**: Reported every 5% or at 100%: `Math.round((pageIndex / numPages) * 100)`.
- **Mapping progress (upload)**: 10 → 15 → 25 → 35 + (i+1)/total*55 → 92 → 100.
- **Run AI progress**: Synthetic 0→85% in 12% steps every 800ms; then 100% on success.
- **Progress bar width**: `Math.min(100, Math.max(0, mappingProgress))%`.

### 5.2 Analytics

- **nameToColor(name, index)**: Hash name: `h = (h*31 + charCode) >>> 0`; hue = h % 360; return `hsl(${hue}, 65%, 52%)`.
- **Pie slice**: total = sum of counts; angle = (d.count / total) * 2π; start angle -π/2; arc path: M cx cy L x1 y1 A r r 0 (large) 1 x2 y2 Z.
- **Keyword bar width**: `(count / (keywordMetrics[0][1] || 1)) * 100%`.
- **Forensic saturation (KB)**: `documents.reduce((acc, d) => acc + d.textContent.length, 0) / 1024` rounded.

### 5.3 Locations map

- **left %**: `(loc.lng + 180) / 360 * 100`.
- **top %**: `(90 - loc.lat) / 180 * 100`.

### 5.4 Canvas

- **New node position**: `x = (window.innerWidth/2 - transform.x) / transform.scale`, `y = (window.innerHeight/2 - transform.y) / transform.scale`.
- **Drag delta**: `dx/scale`, `dy/scale` applied to node x,y.
- **Zoom**: `scale' = clamp(scale - deltaY * 0.001, 0.1, 3)`.

### 5.5 Geocoding (Nominatim)

- Rate limit: 1100ms between requests. Max 15 unique names. URL: `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(name)}&limit=1`. lat/lng from first result or 0,0.

### 5.6 Scores & defaults

- **Duplicate keep score (boot)**: `(status === 'complete' ? 2 : 0) + (hasAiAnalysis ? 1 : 0)`; higher wins; ties keep first. Used to pick which duplicate to keep.
- **ManualSignal trustScore**: 0–100; default 50 when created from NLP/OCR merge or new subject. Stored per signal; editable in Reader and Analysis.
- **ForensicWiki valuation**: 0–100 (threat/importance); from AI generation (Gemini/Ollama/LM Studio) or manual edit; default 0 on blank/parse fail.
- **Analysis “Density”**: `doc.hotWords.length` (count of hot words for selected doc). “Forensic saturation” in Analytics: sum of all `doc.textContent.length` in KB; Density Score 9.14 in UI is placeholder.
- **Keyword bar (Analytics)**: maxCount = keywordMetrics[0][1] (top word count); bar width = `(count / maxCount) * 100%`.

---

## 6. Services Reference

### 6.1 GeminiService

- **extractTextFromPDF(file, onProgress)**: PDF.js; text from pages 1–100; previews 1–15; progress per page.
- **extractPeopleAndOrgs(text)**: Regex capitalized runs (2–60 chars); org suffix (Inc, Corp, Ltd, etc.) or single word → Org else Person; max 80.
- **performLocalHeuristicAnalysis(text)**: Words >5 chars, count, top 15 hotWords; extractPeopleAndOrgs → entities; no locations/timeline.
- **performLocalNer(filename, text)**: Heuristic hotWords + entities; date regex patterns for timeline; extractLocationNames → locations (0,0 then geocode).
- **extractLocationNames(text)**: Regex: “in/at/from + Name”, “City, Country”, “City of X”, “X Street/Ave…”; max 30, dedupe by lower name.
- **geocodeLocations(names)**: Nominatim, 1 req/s, max 15.
- **analyzeDocument(filename, text, previews)**: Gemini gemini-3-pro-preview, text 8000 + 5 images, JSON schema (suggested_title, doc_type, ai_context, full_ocr_text, entities, hotWords, locations, timeline).
- **searchWeb(query)**: Gemini Google Search grounding → chunks; else Wikipedia OpenSearch; else DuckDuckGo URL.
- **searchLocationIntel(query)**: Gemini 2.5-flash, googleMaps tool.
- **findProfileImage(name)**: Gemini 3-flash-preview, Google Search; return grounding chunk URIs.
- **generateVisual(prompt)**: gemini-2.5-flash-image, aspect 16:9; return base64 image.
- **generateVideoBriefing(prompt)**: veo-3.1-fast-generate-preview, 720p 16:9; long-poll operation; return blob URL.
- **generateForensicWiki(personName, docContexts)**: JSON schema bio, keySignals, valuation.
- **generateAiHypothesis(documents, logic, canvasNodes, canvasLinks, ragContext?)**: Prompt includes doc titles + aiContext; optional ragContext (RAG chunks) is prepended as “case logic context” so the model does not contradict it. thinkingBudget 15000.

### 6.2 NexusLocalApi (LM Studio URL)

- **getNexusLocalApiUrl()**, **setNexusLocalApiUrl(url)**: Default `http://localhost:1234/v1`; stored in localStorage `nexus_local_api_url`.

### 6.3 lmStudioService

- **checkLmStudioConnection()**: GET `${base}/models`, 6s timeout; on “Failed to fetch” returns error with CORS / “is LM Studio running?” hint.
- **analyzeDocumentWithLmStudio(filename, textContent, pagePreviews)**: POST `${base}/chat/completions` with vision content (text + up to 5 page images); JSON extraction (suggested_title, doc_type, ai_context, entities, hotWords, locations, timeline). Used when Run AI provider is lmstudio.
- **generateForensicWikiLmStudio(personName, docContexts)**: Same JSON bio, keySignals, valuation as Ollama/Gemini.
- **generateAiHypothesisLmStudio(documentSummaries, ragContext?)**: Same role as Ollama/Gemini for Case Logic “Synthesize”; optional RAG context injected into prompt.

### 6.4 OllamaService

- **ollamaAvailable()**: GET http://127.0.0.1:11434/api/tags, 3s timeout.
- **ollamaListModels()**: Parse tags → name, modified.
- **ollamaChat(model, prompt)**: POST /api/chat, stream false, 120s timeout.
- **analyzeDocumentOllama(model, filename, text)**: Text slice 10000; JSON prompt (suggested_title, doc_type, ai_context, full_ocr_text, entities, hotWords, locations, timeline); parse JSON from reply (strip non-JSON prefix/suffix).
- **generateForensicWikiOllama(model, personName, docContexts)**: Context slice 12000; JSON bio, keySignals, valuation.
- **generateAiHypothesisOllama(model, documentSummaries, ragContext?)**: Free-form 2–5 sentence hypothesis; optional RAG context injected into prompt.

### 6.5 LLM Service (Web-LLM)

- **isWebGPUAvailable()**: navigator.gpu.requestAdapter() != null.
- **getEngine(onProgress)**: CreateMLCEngine with model list (HuggingFace abliterated 3B or VITE_OFFLINE_LLM_MODEL_BASE); context_window_size 4096; initProgressCallback.
- **extractStructuredData(pdfText, options)**: temperature 0.08, maxTokens 1024; system prompt for unrestricted JSON extraction (entities by type, keyFacts, structuredFields, tables, summary, rawInsights). truncateForContext 12000 chars. parseJsonOutput: strip markdown code block if present, JSON.parse.

### 6.6 VaultService

- **getDB()**: Singleton IndexedDB open; on upgrade create stores documents, projectState, pdfFiles.
- **saveDocument**, **saveDocumentsBatch** (with mirror guard), **getAllDocuments**.
- **saveProjectState(key, data)** (with empty-data guard), **getProjectState(key)** (IDB then mirror).
- **savePdfFile(docId, file)**: arrayBuffer → put in pdfFiles. **getPdfFile(docId)**: return Blob or null.
- **saveUnloadBackup(documents, caseLogic, canvas, bounties, wikis)**: Write state to localStorage `nexus_unload_backup` (capped ~4MB). **getUnloadBackupFull()**, **clearUnloadBackup()**.
- **deleteDocument**, **deleteDocuments**, **clearVault**, **exportVault**, **importVault**.

### 6.7 publicApisService

- **fetchPublicApisEntries(options?)**: GET `https://api.publicapis.org/entries` with optional `title` and `category`; on failure uses static fallback (subset of APIs). Returns PublicApiEntry[].
- **fetchPublicApisCategories()**: GET `https://api.publicapis.org/categories`; on failure returns categories from fallback list.
- **getSearchUrlForApi(entry, query)**: Returns a URL to run a search with the current query for known APIs (e.g. Wikipedia, DuckDuckGo); used for “Search with query” in Web Research.

---

## 7. UI State & Conventions

- **activeTab**, **selectedDoc**, **documents** (full list), **caseLogic**, **canvasNodes**, **canvasLinks**, **bounties**, **wikis**.
- **uploading**, **statusMessage**, **mappingProgress**, **nlpRunningDocId**, **runAiRunningDocId**, **runAiProgress**, **isSaving**, **isDarkMode**, **bootError**, **isSystemReady**.
- **Refs**: fileCacheRef (docId → File), processingQueueRef (docIds), isSyncingRef, isHydratedRef, documentsRef, activeTaskCountRef, ocrReuploadDocIdRef, pendingNeuralLinkDocIdRef.
- **Single-tab warning**: otherTabDetected state; BroadcastChannel ping/pong on load; banner when another tab at same origin exists and nexus_warn_other_tab !== 'false'; dismiss via sessionStorage.
- **Error boundary**: index.tsx wraps App in AppErrorBoundary; on error shows message and Reload button.
- **file:// detection**: If protocol === 'file:', root content replaced with instructions to run `npm run dev` and open http://localhost:3000.

---

## 8. Environment & Config

- **Vite**: port 3000, **strictPort: true** (dev fails if 3000 in use). host false (avoids os.networkInterfaces). Alias `@` → project root. define: process.env.API_KEY, process.env.GEMINI_API_KEY from loadEnv (GEMINI_API_KEY).
- **Dev standard**: `npm run dev` runs `scripts/kill-other-dev-ports.mjs` (frees 5173, 4173, 3001) then `scripts/kill-port-3000.mjs` (frees 3000) then Vite; only one dev server. `npm run dev:raw` runs Vite only. **Mounted instance address**: default `http://localhost:3000`; current origin shown in Settings → Cheat script sheet and in `CHEATSHEET.md`.
- **Ollama**: Base URL http://127.0.0.1:11434. Provider and model from localStorage.
- **LM Studio**: Local API URL from `nexusLocalApi` (default `http://localhost:1234/v1`).
- **Web-LLM**: Default model HuggingFace kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC; optional VITE_OFFLINE_LLM_MODEL_BASE for self-hosted path.
- **Docs in app folder**: `CHEATSHEET.md` (scripts, mounted address, LM Studio/Ollama, vault); `FEATURES_MECHANICS_SPEC.md` (this file); `NEXUS_PASTE_GUIDE.md` (standalone extractor); `OFFLINE_LLM_DEPLOYMENT.md` (self-hosted LLM).

This specification is the canonical record of features, changes, mechanics, and formulas; for exact signatures and edge cases, refer to the source files.
