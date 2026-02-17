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
3. **Open in browser:** [http://localhost:3000](http://localhost:3000)

Optional: set `GEMINI_API_KEY` in [.env.local](.env.local) if you want to use **Gemini (cloud)** for AI features.

## Using a local LLM (Ollama)

You can run AI features **100% offline** with [Ollama](https://ollama.com):

1. **Install Ollama** on your Mac: [ollama.com](https://ollama.com) or `brew install ollama`.
2. **Start Ollama** (if not running): `ollama serve`.
3. **Pull a model**, e.g. `ollama pull llama3.2`.
4. In the app, go to **Settings → AI / LLM Provider** and choose **Ollama (local)**. Click **Check Ollama** and select your model.
5. **Run AI**, **Intelligence Wiki** (Generate), and **Case Logic → Synthesize** will then use your local model.

No API key is required when using Ollama.
