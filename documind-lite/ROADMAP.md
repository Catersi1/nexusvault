# DocuMind Lite — Nexus utility set

Source of truth for the original: `../documind-nexus/FEATURES_MECHANICS_SPEC.md` (DocuMind Nexus).

This app is the full intended utility set, not a trimmed demo. It stays offline-first by
default: no uploads, no account, no cloud. Optional online actions (web research, Nominatim
geocoding) are explicit per action and labeled.

## What it has now

- PDF, image, DOCX, TXT/MD/CSV ingestion with local OCR (Tesseract, English bundled).
- Heuristic extraction: key values, people, organizations, places, dates, amounts,
  action items, and relationships (invoice/PO/total triples and line items). The entity
  pass reads labeled values on the same or next line, all-caps organizations, and
  city/state/ZIP localities, and rejects street-line fragments (for example "St, Shawnee").
  A deterministic consistency pass recomputes each line total (qty × unit), the line-item
  sum against the subtotal, and subtotal + tax against the total, and reports any mismatch
  as a visible warning — so OCR/parse slips and model arithmetic are caught without a model.
- Optional local AI (Ollama, or any OpenAI-compatible endpoint) with chunked extraction,
  6000-token output budget, JSON repair/retry, per-chunk isolation, merge with the
  heuristic baseline, summaries, automatic fallback to a smaller model with a visible
  note, and visible failure warnings. A vault-wide **AI all** run shows a per-document
  progress counter, can be stopped (completed documents are kept, the in-flight one is
  left untouched), and ends with a done/fallback/local-only summary. New documents can be
  parsed automatically on upload (Settings → **Auto-run AI on new documents**, on by
  default when a model is selected); auto-runs are queued one at a time so a multi-file
  upload cannot overload a single-slot model server, and a run queued before the tab was
  closed or reloaded resumes on the next load. Every document carries a live status
  (reading → AI queued → running AI % → done with AI / local scan only / could not read)
  shown on the Extract card, in the Library list, and in the Library detail panel, with a
  live percentage and bar while local AI runs.
- **Timeline** tab: dated items across documents, oldest → newest, with source file. Pulls
  from labeled dates **and** the extractor/AI `dates` list (so AI-found dates appear), each
  row carrying an accuracy level (Level 1 auto → Level 2 human-reviewed) and a review link.
- **Analytics** tab: document/signal/bit/fact counts, verdict matrix, signal-category
  donut, people union, signal density, hot words, entities, related documents, and key data.
- **Library**: IndexedDB vault, duplicate skip, search/sort, folder upload, export/import,
  backup/restore, vault health, persistent storage, per-document JSON/download-all/clear, and
  bulk CSV export of the current filtered view. Every document carries an accuracy level —
  the row shows **Level 1 · open** (a button that opens the document page so a person can
  check it against the original) and flips to **✓ Level 2 reviewed** once someone presses
  **Mark human-reviewed** in the detail panel, with a `Reviewed` filter, a human-reviewed
  counter, and a **Review link** (`?tab=library&doc=<id>`) that reopens the library focused
  on that document.
- **Persistence rules** (why nothing is lost when you leave the tab): the project (wiki
  profiles, human verification, manual signals, case work) is written **400 ms after every
  change**, not only when the tab is hidden, and both the vault and the project are flushed
  on `pagehide`/`visibilitychange`. A failed or aborted re-analysis never replaces an
  existing AI extraction with the deterministic baseline; a connectivity failure keeps the
  document queued so it retries when the local server is reachable. The header shows a
  **vault badge** (`● Saved 4:34 PM` / `● Vault save failed`) so a failed write is visible
  instead of silent, and persistent storage is requested on the first upload. Data is stored
  per browser **and per URL** — a different address (e.g. a new tunnel hostname) is a
  different, empty vault.
- **Reader**: full transcript/source, page index, zoom, manual signals, info bits, facts,
  timeline events, notes, Ask this document (local AI or keyword fallback), and
  translation with original/English side-by-side. The PDF source view shows the browser's
  original viewer plus the extracted page text beneath it, so it is still readable when a
  platform blocks the embedded PDF viewer.
- **Intelligence Wiki**: entity profiles, generated bios, supporting docs, relationships,
  and export. Entities are canonicalized across the vault before listing — subset/alias
  variants collapse and street-line fragments are dropped in one shared cleanup pass used
  by the heuristic, AI, merge, and vault-index paths. **Profile all entities** creates the
  profiles, and **Link relationships** derives entity↔entity links (with a coarse
  stance label and the document predicate as the note) from the documents' relationship
  triples, resolved against the known entities. Each profile carries an accuracy level —
  **Level 1** auto-extracted, **Level 2** once a person marks it human-verified (with an
  optional reviewer name and date) — plus a **Review link** deep link a human can open to
  land on that exact profile. Every card has a **Review** button that opens the *proposed*
  profile in a dialog: proposed summary, signals, relationships, and the evidence (each
  supporting document with the excerpt around the entity name, marked local AI vs local
  scan), with the three decisions in one place — **✓ Verify by a human**, **Delete profile**,
  and close. Profiles are grouped by type everywhere — **People / Places / Organizations /
  Other** (events and anything else fall into Other) — both in the profile list and in the
  **Review all profiles** panel. That panel lists every profile with its item progress
  (`2/5 items checked`), opens a per-profile **item checklist** (entity, category, summary,
  each signal, each relationship, each supporting document with its excerpt), and only
  enables **✓ Verify** once every item is checked.
- **Contact details are extracted** (email, phone, website): found by shape, not by label, so an
  unlabelled "send remittance to billing@… or call (405) 555-0142" still lands in key data. Values the
  document already stated are not repeated, the same detail written two ways counts once, and an
  invoice number sitting on the header line without a colon is captured too.
- **The reader shows what was pulled out**: a **What was pulled out** panel at the top of the reader
  sidebar groups People, Organizations, Places, Dates, Amounts, Key values and Action items for the
  document being read. The grouping lives in `lib/extractionGroups.ts` so it is tested, not buried in
  JSX.
- **Extraction accuracy fixes found by reading the app's own output**: a person with a job title
  ("Marcus Webb, Purchasing Manager") is no longer filed as a Place, while real places stay; and when
  the model restates a fact under its own label (`billing_email` for `Email`) the merge keeps one row
  instead of two.
- **Dead code is checked, not guessed at**: `noUnusedLocals` and `noUnusedParameters` are on, so a
  symbol that nothing reads fails the build. The sweep that turned them on found two lost features
  (contact extraction, the reader's extraction panel), one silently-dead helper now wired in
  (location merging), and two `window.confirm` calls that do nothing inside phone webviews — both
  replaced with inline two-step confirms.
- **Page history with restore**: every change to a page's readable content — a hand edit, a model
  summary, a verification, a restore — first saves the state it is replacing (capped at 20 per page,
  identical states and rapid repeats skipped). The page modal lists it as a story
  (`edited · 2:28 PM — original summary`) with a **Restore** button, and a restore is itself undoable.
  Stored in a `revisions` store in the same vault (DB v3, upgraded in place without touching
  documents or pages).
- **The vault is never overwritten by an empty state**: if the stored vault cannot be read on load,
  saving is paused for that session and the reason is shown, instead of writing an empty project over
  data that is still there. A reload of the wiki keeps its pages: verified by dropping a document,
  profiling it, reloading, and finding the same profiles.
- **A live wiki link in the header**: **🔗 Live wiki link** sits first in the top-right of every tab.
  It copies a link whose fragment carries the pages (deflate + base64url), so it opens the same
  read-only wiki on a phone or any other browser with no vault of its own; a toast confirms the copy
  or, when the clipboard is blocked, shows the link itself to select.
- **Ask the wiki**: a question box over the vault. Retrieval runs first and locally — sentences are
  scored by the question's words, with a bonus for sentences that name the entity being asked about —
  so the same question always searches the same facts and the evidence is shown even with AI off.
  The model may only phrase an answer from that numbered evidence and must cite it (`[2]`); the
  answers panel lists every sentence used, links the page each one speaks to, and marks which the
  answer relied on. A silent, slow or broken model degrades to the evidence itself with the reason
  shown, and a question is cut off after 180s rather than spinning forever. Labels are never split
  from their values (`Contact: Marcus Webb, Purchasing Manager.` stays one fact).
- **Write up the whole wiki**: **Write up all pages (N)** asks the local model for a short summary on
  every page that has none, one page at a time, with a live progress row naming the page being
  written, a percentage bar, a **Stop** button and a skipped count if a page fails. Summaries are
  labelled `summary written by the local model` and flip to `written by a person` when a human edits
  them. Pages also show **Mentioned with** — entities named in the same sentence, with the sentence
  and file as evidence (read-only, never written to the vault).
- **Output budget per AI call** (Settings, default **10,000 tokens**): every AI call reads it, so
  parsing and write-ups get room for reasoning and full answers. Ollama's context window grows with
  the budget; a per-call override is still possible; values are clamped to 256–32,000, and a stored
  budget from an older build is migrated to the new default once instead of sticking. The LM Studio
  model is loaded with a matching 16k context.
- **A shareable link to the wiki**: the vault lives in the browser that built it, so a plain URL is
  empty on another device. **Copy link** links to this browser's wiki; **Share pages** encodes the
  pages (deflate + base64url) into the URL fragment — never sent to a server — so the link opens
  the same wiki read-only anywhere: `?tab=wiki&view=published#w=…`, with the editor and verify
  actions hidden and internal links still navigating. The published view also opens on a device
  with no documents at all (it no longer falls back to "wiki is empty").
- **Caching must not pin an old build**: `index.html`, `sw.js` and the manifest are served
  `no-cache`; only hashed `/assets/*` and the OCR data are `immutable` for a year. Serving the
  HTML shell as immutable hid every later deploy from browsers that had visited before.
- **Published wiki is a real wiki, not one document**: a browsable reader with a sidebar of pages
  grouped by People / Places / Organizations / Other (each with a level-1/level-2 dot), a search
  box over names, summaries, signals and relationships, breadcrumbs (`Wiki / People / Dana Reed`),
  and a page per entity — lead paragraph, key signals, relationships as **internal wiki links**,
  cited-in sources that link to the document in the Library, **Linked from** backlinks, and an
  *At a glance* infobox (type, title, accuracy level, updated, sources, in/out links) with
  Open editor / Verify / Review link. A link to a page that does not exist yet shows as a dashed
  "missing" link and creates the page when clicked, exactly like a wiki. The home page carries the
  category cards, recently updated, **Waiting for a human** and **All pages** indexes, and the open
  page is in the URL (`?tab=wiki&view=published&page=<id>`) so any page can be linked or shared.
- **Every entity and profile opens**: entity-registry rows are buttons — clicking an entity that is
  already in the wiki opens its **profile preview**, one that is not offers **+ add** (and creates
  the profile). Each row states its state plainly (`in wiki` / `✓ in wiki` / `+ add`) and a
  **Only entities not in the wiki (N)** filter hides the rest. Clicking a profile card (anywhere
  that is not a control), or its **Open** button, opens the same preview: category, title,
  valuation, level 1 vs level 2 with date and reviewer, bio, key signals, relationships, and the
  **evidence snippets** from each supporting document, with Edit / Review items / Generate bio /
  Verify / Delete / Review link in the footer.
- **Delete is a two-step in-app confirm** (`Delete` → `Confirm delete` / `Cancel`) instead of a
  browser `window.confirm`, which in-app browsers and webviews can suppress so the button appears
  dead. Editing scrolls the card into view, so the form never opens off-screen.
- **One name is one entity**: a label carrying a role (`Marcus Webb, Purchasing Manager`) is split
  into name + title and counted as a person whichever bucket the model used, and a name claimed by
  one type is never re-listed under another — previously the same person appeared twice, once as
  a person and once as a place.
- **Published wiki**: one continuous, read-only document — every profile grouped by People, Places,
  Organizations, Other with its level-2 badge, summary, signals, relationships and source
  documents. Reachable from the Wiki header or the deep link `?tab=wiki&view=published`, and it
  prints cleanly (**Print / Save PDF**), copies a shareable link, and exports a single
  self-contained HTML file that needs no scripts and no network.
- **Parsing state is always visible**: a sticky status strip sits above the tab bar on *every*
  tab while work is in flight — `Parsing with local AI — <file>` with a live progress bar, the
  percentage, `n/total parsed with AI`, and a **Stop** button that aborts a batch or an
  auto-run. When idle with unparsed documents it shows `n documents not parsed by AI` plus the
  reason (`auto-parse off — local AI is switched off`, `… — <server> is not reachable`) and a
  **Parse now** button when parsing is available. The document card shows a bar and
  `parsing with <model> · 47%`, and the browser tab title carries the percentage
  (`47% · parsing · DocuMind Lite`) so progress is visible even when the tab is in the
  background.
- **Source view for every file type**: the reader opens on **Source** for PDFs, images *and*
  text files, and the source pane renders whatever it actually has — the PDF viewer plus its
  text fallback, the image, or the file's own text with its name, MIME type and size, an
  **Open original in a new tab** link and a **Download original** button (both from a blob URL
  created for every document). A file with no readable text says so instead of showing a
  blank pane.
- **Auto-parse on upload** (default): when the model list loads and no model is chosen, the app
  picks a chat-capable one itself (skips embeddings/rerankers/vision/audio, prefers the 6–9B
  range, otherwise the largest that fits the machine) and replaces a stored model name the
  server no longer reports, so an upload starts parsing instead of silently doing nothing.
  Documents that were read while no model was available (or with AI switched off) are parsed
  automatically once a model is, one at a time, at most once per page load. A chip next to the
  upload box states it plainly — `Auto-parse on · <model>` or `Auto-parse off — <reason>`.
- **Saved-data audit** (Settings → Saved-data audit): compares what the tab is showing
  against what is actually written to the vault, per document — `in memory: AI · stored: AI ·
  saved`, flagging any document whose AI parse is not in the vault. A write is never allowed
  to downgrade a stored AI extraction to a local-scan one (re-running with the model
  unreachable, or with AI switched off, keeps the AI result and says so), and the header
  badge reports the last write and any write failure.
- **Person titles**: tag a person with a role (author, president, owner…) from **Analytics →
  People** or straight from their **Wiki** card (`Title` box + `Save title` / `Clear`, with 25
  suggestions). Tagging writes to the wiki profile *and* to a vault-wide title directory, so
  the title shows on the entity registry, the profile meta line, the review checklist, and
  every new document that mentions that person labels itself automatically.
- **Forensic Canvas**: automatic graph from the vault, drag nodes, add links/manual nodes,
  inspector, fit/zoom, and JSON export.
- **Case Logic**: hypothesis, facts/actors, AI synthesis, vault evidence with highlighting,
  and export.
- **Locations**: place index, schematic map, manual coordinates, Nominatim geocoding with
  rate limits, locate-all, and export.
- **Web Research**: Wikipedia search, clipped research signals, Intel report export, and a
  public-apis catalog with a built-in fallback when the live catalog is unavailable.
- **Interrogate**: persistent question/answer turns, local AI or keyword fallback, and
  preset prompts.
- **Marketplace**: local bounties, answers, verify/dispute/close, counters, and export.
- **Settings**: vault health, provider/model, backup/restore, translation, workflow/tabs,
  one-tab warning, and offline app-shell status.
- **Offline install**: installable PWA shell; the build generates a service worker that
  precaches the app shell, hashed assets, PDF worker, and Tesseract OCR assets, and the
  vault stays in IndexedDB.
- **Translation**: heuristic Tagalog/Filipino detection, chunked local-AI translation,
  Reader side-by-side original/English, background auto-translate for uploads, and
  export/import round-trips. The original text is preserved.

## Original utilities → where they land

| Utility (DocuMind Nexus) | Lite status |
|---|---|
| Library: upload/folder, batch, duplicate skip, export/import vault | **Built** (IndexedDB vault/restore, duplicate skip, export/import, search/sort, folder upload, backup/restore, vault health) |
| Reader: page source/transcript, zoom, manual signals, info bits, notes, offline LLM | **Built** (transcript/source, page index/zoom, manual signals/info bits/facts/events/notes, Ask, translation) |
| Analysis dashboard: stats, verdict matrix, filters, signal editing | **Built** (stats, matrix, filters, signal/bit editing, hot words, entities) |
| Web Research: search, clipped signals, Intel report, public APIs | **Built** (Wikipedia search, clips, report, catalog with fallback; live catalog may be unavailable) |
| Case Logic: hypothesis, facts, actors, AI synthesize, evidence highlighting | **Built** |
| Intelligence Wiki: profiles, relationships, AI-generated bios/valuation | **Built** (profiles, generated bios, relationships) |
| Marketplace/bounties | **Built** (bounties, answers, verify/dispute/close, export) |
| Analytics: category pies, people counts, keyword bars, saturation | **Built** (stats, matrix, signal-category donut, people union, density, keywords, entities, related docs) |
| Locations: list, world map, geocoding, location intel | **Built** (place index, schematic map, manual coordinates, Nominatim, Google Maps links; full Google grounding not included) |
| Timeline | **Built** (dated key fields) |
| Forensic Canvas: nodes/links, pan/zoom, evidence bank | **Built** (auto graph, drag, links, manual nodes, inspector, export) |
| Settings: vault health, provider, backup/restore, single-tab warning, cheat sheet | **Built** (vault health, provider/model, backup/restore, translation, workflow/tabs, one-tab warning, offline shell) |

## Remaining optional gaps

- The translation path uses Ollama chat rather than the original NLLB model; it is
  offline and local, but not the same engine.
- In-browser WebLLM 3B, KG/Neo4j, premium/cost tools, and Google Maps grounding are
  not included. These are optional and do not block the offline-first core.

## Research tab (expansive search + FTP)

### Free and open sources, verified against the live endpoints

Probed rather than copied from a directory (`scratch/probe_apis.py` writes `scratch/api_probe_results.json`).
The registry in `src/lib/openApis.ts` is the single source of truth shown in the Research tab.

- **No key, CORS open — searched straight from the tab:** Wikipedia, OpenAlex, Crossref, **Open Library**,
  **Internet Archive**, **Semantic Scholar** (bulk endpoint; the plain one rate-limits without a key),
  **PubMed** (two calls: ids, then summaries), **GLEIF** (company legal-entity records), plus data sources
  DBpedia, World Bank, REST Countries, Open-Meteo, USGS Earthquakes, Nominatim, Overpass.
- **No key but no CORS — read through the app's own server:** **SEC EDGAR full-text search** (every US
  public filing) and **arXiv**. `GET /api/fetch?url=<https url>` allows only the hosts in
  `FETCH_ALLOW_HOSTS`, https only, 1.5 MB and 25 s caps, and rejects everything else with 400.
- **Real account required, recorded as such:** CourtListener, OpenSanctions, OpenCorporates, Google Books
  (quota). They are listed with the status they actually returned so nobody plans around them by mistake.
- Live proof: `"Chesapeake Energy"` → **162 results across 9 sources**, `"Tulsa Oklahoma"` → 52 across 7,
  both with no source errors.

- **Search covers every source**: the merged API catalog already on the machine
  (instant, works offline) plus Wikipedia, OpenAlex and Crossref. Results are merged
  by work, credited to every source that found them, and ordered freshest-first.
  One source failing never hides the others; the failures are named above the list.
- **Catalog sources**: `public-apis` README (parsed live) + `apis.guru` list, merged to
  4,485 APIs, with auth/HTTPS/CORS flags, a browser-ready filter and a 7-day cache.
  GDELT (rate limits, no CORS) and the dead `api.publicapis.org` are deliberately excluded.
- **ftp:// and other non-web schemes** are recognised, labelled and never rendered as
  web links a browser will ignore. The app's own server reads them at `/api/ftp`
  (curl via `execFile`, `--` guarded, 300 KB and 30 s caps, ftp/ftps only — `file://`
  and `http://` are refused), the text lands in the reader and can be imported and
  parsed. Sources discovered inside fetched text are listed with Open/Add actions.
- **Imported research becomes a document**: title, source, link and date become
  labelled lines, so the local scan and the AI pick up people, places, organizations,
  links and dates like any upload; the queue is ordered cheapest-first.

## Phased plan

1. **Timeline** — built.
2. **Analytics** — built.
3. **Library vault** — built (persistence, restore, duplicates, export/import, search/sort,
   folder upload, backup/restore, vault health).
4. **Reader + annotations** — built (full text/transcript, page index/zoom, signals/info
   bits/facts/events/notes, Ask, translation).
5. **Intelligence Wiki** — built (profiles, bios, relationships, export).
6. **Forensic Canvas** — built (auto graph, drag, links, manual nodes, inspector, export).
7. **Case Logic** — built (hypothesis, facts/actors, synthesize, evidence, export).
8. **Locations** — built (place index, map, manual coordinates, Nominatim, export).
9. **Optional extensions** — Web Research, local bounties, and translation are built;
   offline WebLLM, KG/Neo4j, and premium/cost tools remain optional/out of scope.

## Principles

- Heuristic baseline always runs; AI enriches and never replaces it.
- Model failures, timeouts, and OOMs keep usable local output with a visible reason.
- One utility per increment; no half-wired features.
- Privacy: local by default. Cloud/web features are explicit opt-ins and labeled.