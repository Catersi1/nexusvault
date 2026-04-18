# Documind Nexus — Cheat script sheet

Quick reference for scripts and commands. Keep this file in the app folder and use **Settings → Cheat script sheet** in the app to view it.

---

## Mounted instance address

- **Default (dev):** `http://localhost:3000`
- **Current instance:** In the app, open **Settings** and check the **Cheat script sheet** section — the mounted address is shown at the top (it’s the URL you’re using right now). Bookmark it to keep the same vault.

---

## Dev server (single instance on port 3000)

```bash
# Standard: kill other dev ports (5173, 4173, 3001), then kill 3000, then start Vite. Only one instance.
npm run dev

# Start Vite only (no kill). Use if port 3000 is already free.
npm run dev:raw
```

Only one dev server runs: `npm run dev` clears other instances first. App URL: **http://localhost:3000**. In the app, opening a second tab at the same address shows a warning (dismissible); Settings → Vault Integrity has “Warn when another tab is open” to turn this off.

---

## Kill port 3000 manually

**macOS / Linux**
```bash
lsof -ti :3000 | xargs kill -9
```

**Windows (PowerShell / CMD)**
```bash
netstat -ano | findstr :3000
# Note the PID (last column), then:
taskkill /PID <PID> /F
```

The app’s `npm run dev` runs `scripts/kill-port-3000.mjs` before Vite, so you usually don’t need to run these by hand.

---

## Kill other dev instances (keep main on 3000)

If you have multiple dev servers or tabs and LM Studio connection is flaky, kill **other** instances only (leaves port 3000 and LM Studio on 1234 alone):

```bash
npm run kill-other-dev
```

This kills processes on ports 5173, 4173, and 3001. Use one tab at **http://localhost:3000** as your main instance.

---

## Build & preview

```bash
npm run build    # Production build → dist/
npm run preview  # Serve dist/ locally (default port 4173)
```

---

## Local AI / LM Studio

- **LM Studio:** Start LM Studio, load a vision-capable model, enable “Local server” (e.g. http://localhost:1234). In Nexus **Settings**, set **LM Studio / Local API URL** to `http://localhost:1234/v1` and choose **LM Studio (vision)** under AI/LLM Provider.
- **"Failed to fetch" when checking connection:** When you run the app at **http://localhost:3000** with LM Studio URL **http://localhost:1234/v1**, the dev server proxies requests (no CORS). Ensure LM Studio is running, a model is loaded, and Local Server is on, then restart the dev server (`npm run dev`) and try again. For other URLs or production, CORS may still apply.
- **Ollama:** Install from ollama.com, then:
  ```bash
  ollama serve
  ollama pull llama3.2
  ```
  In Settings, choose **Ollama (local)** and pick the model.

---

## Neo4j bridge & Graph library

- **Tab:** **Graph library** — spreadsheet view for **kg_extractor JSON** or **Neo4j** (via bridge).
- **Bridge:** From the project root, with Neo4j running. Easiest: copy `.env.example` to **`.env`** or **`.env.local`**, set **`NEO4J_PASSWORD`**, then:
  ```bash
  npm run neo4j-bridge
  ```
  Or one-off: `NEO4J_PASSWORD=yourpass npm run neo4j-bridge`
  Default HTTP: `http://127.0.0.1:4747`. **Dev or `vite preview` (port 3000):** empty or `127.0.0.1:4747` in Settings — the app calls **`/neo4j-bridge`** (Vite proxy → 4747) so the browser stays same-origin. **Neo4j connection status** persists in localStorage; **last sidebar tab** persists on reload (`nexus_active_tab`).
- **Auto-sync:** Settings → Neo4j → enable **Automatically sync vault to Neo4j** — ~50s after you stop editing, the app pushes the vault (bridge must stay running).
- **Canvas:** Select rows → **Open on Canvas** merges those nodes and internal links into the forensic Canvas tab.
- **Vault + RAG mirror:** **Settings → Neo4j bridge → Push vault + RAG to Neo4j** calls `POST /sync/nexus-vault` and sends documents (excerpts), Case Logic RAG text, **embedded RAG chunks** from IndexedDB (after Re-embed), wikis, manual signals, intel bits, case notes, and the serialized knowledge graph. In Neo4j: `NexusDocument`, `NexusRagEntry`, `NexusVectorChunk`, `NexusWiki`, `NexusCaseNote`, `NexusManualSignal`, `NexusInformationBit`, plus `GraphNode` / `GRAPH_REL` and `EVIDENCE_IN` / `FROM_DOCUMENT` / `SUPPORTS_DOCUMENT` links.
- **Browse vault in app:** Graph library → Neo4j → **Refresh** uses `GET /export?vault=1` to load **Vault docs**, **Curated RAG**, **Embedding RAG**, etc.
- **Graph-only sync:** `POST /sync` still accepts `{ nodes, links }` only.

---

## Vault & data

- **Same URL = same data.** Always use the same origin (e.g. http://localhost:3000). Bookmark it.
- **Export backup:** Settings → Create Recovery Node (or Library → Export backup).
- **Restore:** Settings → Restore Node (or Library → Restore) and select a backup file.
- **Empty vault on new URL:** Expected. Restore from backup if you have one.

---

## Standalone PDF extractor

- **File:** `nexus-pdf-extract.html` (open in browser).
- **Paste guide:** See `NEXUS_PASTE_GUIDE.md` for where to paste extracted blocks in the main app.

---

## Offline @xenova/transformers (RAG / NER / translation)

This app configures Transformers.js in **`services/transformersEnvSetup.ts`** (not ad-hoc in each feature).

- **Browser:** models load from the URL **`/models/`**. Dev server maps **`~/Downloads/xenova`** → `/models/` by default (override with `VITE_XENOVA_FILES_DIR`). For production builds, use **`public/models/`** or another host. Do **not** put filesystem paths into the client bundle.
- **Settings UI:** **Settings → Offline Xenova models** — toggle local-only (no Hub download), edit `/models` path and optional ONNX file, **Apply paths**, or **Reset to build defaults** (uses `.env` again).
- **Copy** `.env.example` → `.env`, then e.g.:
  - `VITE_TRANSFORMERS_ALLOW_REMOTE=false`
  - `VITE_TRANSFORMERS_LOCAL_MODEL_PATH=/models/`
  - Optional ONNX override: `VITE_TRANSFORMERS_MODEL_FILE_NAME=onnx/model_quantized.onnx` (library option is **`model_file_name`**, not `model_file_path`).
- **Layout:** `public/models/Xenova/<model-id>/` with Hub files (see `public/models/README.md`).

---

## Library performance (dev notes)

- **Scroll:** Library scroll position uses a **ref** in `App.tsx` (`libraryScrollTopRef`), not React state — scrolling no longer re-renders the whole app each tick.
- **Column widths:** Saved to `localStorage` on **pointer up** (or double-click reset), not on every drag move.
- **Vault #:** Each row shows **Vault #N** under the file metadata (stable order: all non–zero-size docs in the vault). Search **`#42`** or **`42`** (digits only) to jump to that vault number.

---

## Analysis tab — document sentiment

- **Logic file:** `utils/documentSentiment.ts` — edit **positive/negative** lists for valence, **`POLITICAL_LEFT_LEXICON` / `POLITICAL_RIGHT_LEXICON`** for the Left↔Right meter, and **`CURATED_WEIGHT_*`** / **`POLITICAL_CURATED_WEIGHT`**.
- **Valence:** Subject **Stance** + **Verdict** + summary keywords.
- **Political framing:** **Reader** → author & publisher **political lean**; **Analysis** → document **Bias**; plus political cue words in the **same** summary text (AI, analyst, or extracted overview). Tagging a left-leaning author + a rich analyst summary gives a more grounded axis than keywords alone.

---

*Last updated with Nexus v4.2.8 — kill-and-refresh dev standard.*
