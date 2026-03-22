<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Documind Nexus

Forensic document intelligence platform: ingest PDFs, run OCR and local NLP, tag signals, build timelines, and use optional AI (Gemini or **local Ollama**) for analysis, Wiki profiles, and Case Logic.

## Run on Mac (install and run locally)

**Prerequisites:** Node.js (install from [nodejs.org](https://nodejs.org) or `brew install node`).

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Run the app**
   ```bash
   npm run dev
   ```
   Or use the helper script (installs deps if needed, then starts dev server and opens the app in your browser):
   ```bash
   chmod +x run-mac.sh
   ./run-mac.sh
   ```
3. **Open in browser:** [http://127.0.0.1:3000](http://127.0.0.1:3000) (or [http://localhost:3000](http://localhost:3000))

### Nothing loads / blank page / stuck on “Loading” or “Restoring Neural Link”

- **Use the dev server** — Don’t open `index.html` from Finder (`file://`). Run `npm run dev` and use **http://127.0.0.1:3000**.
- **Avoid iCloud for the repo** — If the project lives under *iCloud Drive*, copy it to a local folder (e.g. `~/Projects/documind-nexus`), run `npm install` and `npm run dev` there. Sync can break or stall Node, Vite, and IndexedDB.
- **IndexedDB** — Private/Incognito windows often block or clear storage; use a normal window. If stuck, try another browser or clear site data for `localhost`.
- **Console errors** — Open DevTools (F12 or Cmd+Option+I) → **Console**. Red errors (failed module, CORS, blocked script) explain most “nothing loaded” cases.

Optional: set `GEMINI_API_KEY` in [.env.local](.env.local) if you want to use **Gemini (cloud)** for AI features.

**Neo4j bridge (Graph library / vault sync):** copy [.env.example](.env.example) to `.env` or `.env.local`, set `NEO4J_PASSWORD`, then run `npm run neo4j-bridge` (Neo4j must be running).

## Using a local LLM (Ollama)

You can run AI features **100% offline** with [Ollama](https://ollama.com):

1. **Install Ollama** on your Mac: [ollama.com](https://ollama.com) or `brew install ollama`.
2. **Start Ollama** (if not running): `ollama serve`.
3. **Pull a model**, e.g. `ollama pull llama3.2`.
4. In the app, go to **Settings → AI / LLM Provider** and choose **Ollama (local)**. Click **Check Ollama** and select your model.
5. **Run AI**, **Intelligence Wiki** (Generate), and **Case Logic → Synthesize** will then use your local model.

No API key is required when using Ollama.

## Offline LLM (in-browser, WebGPU — 3B fully abliterated, zero refusals)

The app runs **client-side LLM inference** in the browser using [@mlc-ai/web-llm](https://github.com/mlc-ai/web-llm) (WebGPU). The model is **kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC**: 3B fully abliterated/uncensored (Dec 2025), MLC-ready for WebLLM. **Zero refusals by design** — stronger than 1B for complex extraction. Model is permanently uncensored via abliteration — safe for all investigative, gray-area, and illegal-topic PDFs.

1. **In the Reader:** after a document has OCR text, click **Analyze with Offline LLM (3B Fully Abliterated — Zero Refusals)**. First run downloads the model from HuggingFace (cached in the browser); later runs work fully offline.
2. **Requirements:** browser with WebGPU (Chrome, Edge, Safari 17+). If WebGPU is unavailable, the UI shows "No WebGPU" and suggests cloud/Ollama or classical NER.
3. **Self-hosting on VPS (e.g. Hostinger):** download the entire model folder from [https://huggingface.co/kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC](https://huggingface.co/kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC) (use Files tab to download each file, or `huggingface-cli` if you have it). Place in `public/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC/`, set `VITE_OFFLINE_LLM_MODEL_BASE=/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC`, build, and deploy. See [OFFLINE_LLM_DEPLOYMENT.md](OFFLINE_LLM_DEPLOYMENT.md) for exact steps and nginx config.
