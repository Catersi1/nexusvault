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

*Last updated with Nexus v4.2.8 — kill-and-refresh dev standard.*
