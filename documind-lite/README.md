# DocuMind Lite

An offline-first document extractor. Drop in PDFs, images, DOCX, or text files; it pulls
out key data, dates, amounts, action items, and relationships locally in your browser.
Scanned PDFs and images are read with local OCR. Optional local AI via
[Ollama](https://ollama.com) adds a fuller summary and richer relationships — no uploads,
no account, no cloud.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

Or build and preview the production bundle:

```bash
npm run build   # also generates dist/sw.js with the current precache manifest
npm run preview
```

## OCR

OCR runs in the browser with [Tesseract.js](https://tesseract.js) using locally bundled
assets (`public/tesseract/`, `public/tessdata/eng.traineddata`), so nothing is uploaded.
Each OCR document shows its confidence; scans below 70% also get a low-confidence warning.
An image-only scanned invoice is included as `public/scanned.pdf` (and `scanned.png`);
offline extraction should read `INV-2026-0417` and `$758.12`.
A PDF is OCR'd per page when its text layer is missing or too small; images are OCR'd
directly. English is bundled; drop another `eng.traineddata`-style file into
`public/tessdata/` and change the language in `src/lib/files.ts` to add it.

## AI mode

Ollama running locally with a model installed:

```bash
ollama serve
ollama run llama3.2
```

The app defaults to LM Studio on the LAN (`http://192.168.4.20:1234`) when it detects a
private/LAN origin, and uses the site's same-origin `/api/llm` proxy on remote/hosted URLs.
It also works with Ollama at `http://localhost:11434`. It lists chat models (excluding
embeddings, vision, audio, and clip models) and picks a small model by default; override
the dropdown. On this machine the 27B is blocked by LM Studio's memory guardrail, so the
app falls back to the 9B and notes the switch.

Requests allow up to 6000 output tokens and disable chain-of-thought thinking where
supported. Responses are parsed from the first complete JSON object (tolerating prose,
code fences, and trailing commas), retried with a simpler prompt, and long documents are
processed per chunk; one bad chunk no longer discards the rest. If the selected model
cannot load or respond, the app retries with a smaller model and says so. If all AI fails,
it keeps the local extraction and explains why.

Only traffic to the Ollama URL you configure leaves the machine; everything else stays
in the browser.

## How it works

1. **Text extraction is local.** PDFs via pdf.js (text layer, or OCR per page when needed),
   images via Tesseract OCR, DOCX via mammoth, and text/Markdown/CSV as-is.
2. **Heuristic scan always runs** — money amounts, dates, URLs, `Label: value` lines,
   bullet-style action items, and **relationships**: invoice/PO/total triples, plus
   per-line-item quantity, unit price, and line total. These work even with AI off.
3. **Local AI (optional).** Text is chunked and sent to `/api/chat` with `format: "json"`
   for structured output, including `relationships` (subject → predicate → object). Long
   documents are processed per chunk and merged, then a final call writes the summary. If
   Ollama is unavailable or a model is too large, the app falls back to the local scan
   and says so.
4. **Related items across files.** People, organizations, and places found in one document
   are checked against the others and shown under "Also mentioned in".

## Timeline

The **Timeline** tab collects every dated key field across the documents currently
loaded and lists them oldest → newest, with the source file. It is derived locally and
needs no model. Dates in `YYYY-MM-DD`, `M/D/YYYY`, `Month D, YYYY`, or `D Month YYYY`
formats are recognized.

## Analytics

The **Analytics** tab summarizes the current session: text size, OCR/AI counts,
relationships, action items, entity presence by document, a signal-category donut,
a people union, top keywords, common fields, relationship verbs, and the amounts
found. Everything is computed locally — no model needed.

## Run the live/server build

```bash
npm run build
npm start
```

`npm start` serves the built app on port 4175 and proxies `/api/llm/*` to the local LM Studio
server (`http://127.0.0.1:1234` by default). On a LAN address the app uses LM Studio directly;
on a hosted/remote address it automatically uses the same-origin `/api/llm` proxy, so the browser
does not need direct access to the private LAN IP. Override with `LM_BASE_URL` or `PORT` if needed.

If you deploy only the static `dist` folder to a host that has no `/api/llm` endpoint, the app
cannot reach a local AI server from a remote browser. Serve it with `server.mjs` (or add a proxy
for `/api/llm`) on remote URLs; LAN addresses still use LM Studio directly. Stale Ollama/localhost
settings are migrated to the correct endpoint when the app loads.

## Vault & library

Documents are stored in this browser's IndexedDB together with the original file and
the extracted text, and are restored when you come back. Duplicate files are skipped.
**Export vault / Import vault** move the vault (text + extracted data; re-OCR needs the
original file). The Documents list has search and sorting, and the server/model settings
are remembered. Use **Folder** under the dropzone to add a whole folder at once.
**Download CSV** exports the documents currently shown as a 23-column spreadsheet
(file metadata, status, OCR/AI mode, warnings, summary, invoice/PO/total/date, key values,
people/orgs/places/dates/amounts/action items, relationships, and character count).

## Offline / install

Served over HTTPS or localhost, DocuMind Lite is installable from the browser’s install
menu. `npm run build` generates `dist/sw.js` with a precache manifest for the current
hashed JS/CSS, PDF worker, and Tesseract worker/wasm/language data, so the app shell and
vault open offline after installation. Local AI endpoints are not proxied: extraction
still works, while AI enrichment and translation need Ollama/LM Studio reachable.
Settings shows whether the offline app shell is ready.

## Reader

Click **Read** on any document to open a reader with the full text, extracted key data,
relationships, warnings, and per-document notes. Notes are saved in the browser vault
and survive reloads. The layout is responsive for phone screens.

## Translation

The Reader can translate any document to English with the selected local AI. It uses a
heuristic Tagalog/Filipino check to suggest translation, chunks long text, and keeps the
original beside the English. Turn on **Settings → Translation → Auto-translate Tagalog
uploads** to translate Tagalog documents in the background after upload. Translations are
stored with the document, included in vault exports/imports, and survive reloads. The
original text is never replaced.

## Roadmap

`ROADMAP.md` tracks the plan to bring the original DocuMind Nexus utility set (library,
reader, analysis, wiki, canvas, case logic, analytics, locations, timeline, and more)
into Lite one increment at a time.

## Scope / limits

- OCR is English-only as bundled and works best on clean, upright scans; handwriting and
  very low-resolution scans will be imperfect.
- Extraction is assistive. It is not a substitute for legal, medical, or accounting review.
- Large documents use multiple model calls and can be slow on small hardware.
- Very large models may not fit in RAM; the app will fall back rather than crash.

## Tests / sample files

- `npm run test:pdf` regenerates `public/sample.pdf` (a sample invoice).
- `python3 scripts/make-scan.py` creates `public/scanned.png` and `public/scanned.pdf`
  (an image-only PDF used to test the OCR path).
- `node scripts/ocr-test.mjs` OCRs the scanned image in Node.
- `npx tsx scripts/heur-test.ts /tmp/sample.txt` prints heuristic relationships.
- `npx tsx scripts/ai-test.ts /tmp/sample.txt <model>` prints AI extraction/relationships.
- `python3 scripts/extract-text.py` dumps the sample PDF text to `/tmp/sample.txt`.
