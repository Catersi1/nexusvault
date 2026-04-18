# Local Transformers.js models (optional)

For **fully offline** RAG, NER, and translation, the browser loads models from the URL **`/models/...`**.

## Option A — `~/Downloads/xenova` (default in dev)

If your Xenova files live in **`Downloads/xenova`**, you usually don’t need to copy them: **Vite dev** and **`vite preview`** serve that folder at **`/models/`** automatically (override with `VITE_XENOVA_FILES_DIR` in `.env`).

1. `.env`: `VITE_TRANSFORMERS_ALLOW_REMOTE=false` and keep `VITE_TRANSFORMERS_LOCAL_MODEL_PATH=/models/` (default).

2. Folder layout under `Downloads/xenova` must still match the Hub, e.g. `Downloads/xenova/Xenova/all-MiniLM-L6-v2/...`.

## Option B — `public/models/` (works in production build)

Mirror repos here so they are copied into `dist/` when you run `vite build`.

1. Set in `.env`:
   - `VITE_TRANSFORMERS_ALLOW_REMOTE=false`
   - `VITE_TRANSFORMERS_LOCAL_MODEL_PATH=/models/`
   - (optional) `VITE_TRANSFORMERS_MODEL_FILE_NAME=onnx/model_quantized.onnx`

2. Folder layout must match the **model id** the app loads, e.g.:
   - `public/models/Xenova/all-MiniLM-L6-v2/` — embeddings (RAG)
   - `public/models/Xenova/bert-base-multilingual-cased-ner-hrl/` — NER (primary)
   - `public/models/Xenova/bert-base-NER/` — NER fallback
   - `public/models/Xenova/nllb-200-distilled-600M/` — Tagalog → English

3. Download the same files the Hub would serve (`config.json`, tokenizer, `onnx/` weights, etc.).

**Note:** This Vite app runs in the **browser**. Use paths under `public/` (URL `/models/`), not macOS absolute paths like `/Users/you/...`.
