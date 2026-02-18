# Offline LLM: Self-Hosting & VPS Deployment

This app uses **@mlc-ai/web-llm** for in-browser NER and structured data extraction. The model is **kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC**: 3B fully abliterated/uncensored (updated Dec 11 2025), MLC-ready for WebLLM. **The model is permanently uncensored via abliteration — zero refusals on any topic.** Safe for all investigative, gray-area, and illegal-topic PDFs. Stronger than 1B for complex extraction.

- **Dev:** Model loads from HuggingFace URL. No local install or Python; first load caches in browser, then works fully offline.
- **Production/self-hosted (e.g. Hostinger VPS):** Download the entire model folder → place in `public/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC/` → use relative path `'/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC/'` so the VPS serves it statically.

---

## Development (default)

- **Model URL:** `https://huggingface.co/kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC/resolve/main/`
- **model_id:** `Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC`
- **model_lib (WASM):** Official Llama-3.2-3B q4f16_1 from mlc-ai binary repo (same architecture as abliterated).
- No env vars required. First run downloads the model; subsequent runs use the browser cache.

---

## Production: self-hosted on Hostinger VPS

### 1. Download the model folder

Download the **entire** model folder from HuggingFace (already MLC format; no conversion):

**Option A — Hugging Face Hub CLI (if you have it):**
```bash
pip install huggingface_hub
huggingface-cli download kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC --local-dir ./public/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC
```

**Option B — Git + LFS:**
```bash
git lfs install
git clone https://huggingface.co/kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC ./public/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC
```

**Option C — Manual download (no CLI):**
1. Open [https://huggingface.co/kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC](https://huggingface.co/kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC).
2. Go to the **Files and versions** tab.
3. Download each file (e.g. `mlc-chat-config.json`, `tokenizer.json`, `tokenizer.model`, `params_shard_*.bin`, `ndarray-cache.json`, etc.) and place them in `public/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC/` so the folder structure matches the repo.

Required files typically include: `mlc-chat-config.json`, `tokenizer.json`, `tokenizer.model`, `params_shard_*.bin`, `ndarray-cache.json`, etc.

### 2. Build with self-hosted path

```bash
VITE_OFFLINE_LLM_MODEL_BASE=/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC npm run build
```

### 3. Deploy to VPS

- Upload the contents of **`dist/`** to your web root (e.g. `public_html` or `/var/www/html`).
- Upload the **models** folder so the model is served at:
  - `https://yourdomain.com/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC/`

### 4. Nginx configuration (static files + MIME types)

```nginx
server {
    listen 80;
    server_name yourdomain.com;
    root /var/www/html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    types {
        application/javascript js mjs;
        application/wasm wasm;
        application/json json;
        text/html html;
    }

    location /models/ {
        add_header Cache-Control "public, max-age=31536000";
    }
    location ~ \.wasm$ {
        add_header Cache-Control "public, max-age=31536000";
    }
}
```

Reload: `sudo nginx -t && sudo systemctl reload nginx`.

---

## Summary

| Scenario        | Model source                                                                 | Config |
|----------------|-------------------------------------------------------------------------------|--------|
| Dev (default)  | HuggingFace: kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC         | None   |
| Prod self-host | VPS: `/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC/`               | `VITE_OFFLINE_LLM_MODEL_BASE=/models/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC` |

**Note:** Model is permanently uncensored via abliteration — safe for all investigative/gray-area/illegal-topic PDFs. Zero refusals guaranteed by design. Download folder from: [https://huggingface.co/kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC](https://huggingface.co/kdjunkit2/Llama-3.2-3B-Instruct-abliterated-q4f16_1-MLC).

All behavior is **100% static**: no server-side inference; the browser does the work after loading the app and model.
