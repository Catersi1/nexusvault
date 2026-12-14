# Roadmap

Local-first investigator. Cloud providers stay off unless the user turns one on. Nothing in this list is merged until the owner reviews the stack.

## Done

- Phase 1: git hygiene, build, pipeline pulled out of `App.tsx`.
- Phase 2: Ollama default for new installs, bundled pdf.js and Tailwind, settings export, Neo4j behind Advanced.
- Phase 3: tests for line grouping and names, shared provider switch, Leaflet icons served locally.
- Phase 4: graph library split. Local JSON is the source that opens first.
- Review: `REVIEW.md`.
- Bridge CORS limited to loopback. Production builds do not embed `GEMINI_API_KEY`.
- Offline geocoding and map tiles skipped. Vault import is checked before stores are cleared.
- Incremental document saves: only changed documents are written. A refresh still reads the full vault from IndexedDB.
- Dev-port scripts kill Node, npm, or Vite only. Path queries use a fixed hop list. `tsc --noEmit` is clean. Unused library callbacks are gone.
- Library search matches extracted text and entity names, still offline. Vault numbers such as `#42` still open that row.
- Case Logic can ask Ollama a question over vault text. The answer cites source documents. Other providers are not called.
- Case Logic can download a markdown investigation report. The file is built on this machine and does not include PDF bytes.
- Skip link, labeled library search, section navigation, and a focusable main landmark.
- Local graph build keeps people and organizations from processed documents, records every source document on the node, and links entities that appear in the same document. No network call.
- Reader signal, event, intel, and location forms have labels. Enter in a single-line field submits the form. Icon buttons have names.
- Canvas can ask Ollama for typed relationships such as employed_by. That button is the only trigger. A typed link replaces a same-document “mentioned with” edge.
- Case Logic has a case-file note. It is saved with the vault, included in the local report, and available to local retrieval.
- The timeline can be filtered by date, place, note, or source document without leaving the machine.
- The graph store is local. Boot builds a graph from vault entities when none is saved. Graph library → Vault reads that store. Neo4j is not required to build, run, or test.
- Graph library can find a short path between two names in that local graph.
- A comma-reversed name is merged automatically when the other form is already in the graph. The merge records that a rule did it and how confident it is, and it can be undone. Initials and a different given name are not merged.
- A co-occurrence link is added only when both names appear near each other in the document text. The edge stores that exact slice, and it is marked as a rule. A model link is marked as a model suggestion that was applied.
- A cited answer must name a real document id. A quotation has to appear in that document's excerpt. Otherwise the answer says the vault does not contain the cited passage. A passage shown for an entity is an exact slice of the source text.
- Timeline days are calendar dates. `2024-03-12` stays March 12 with no timezone shift. `03/04/2024` and a bare year are ambiguous and are not stored as January 1 or sorted as one guessed day.
- The three sample texts in `public/samples` are parsed by the offline pipeline in tests. An empty vault, including the GitHub Pages preview, loads them on boot.
- A push to a `cursor/*` branch publishes the static build to GitHub Pages at `/nexusvault/`. The preview has no cloud key. Asking the vault there says local Ollama is required. The phone layout opens sections from a menu.
- A messy accuracy corpus (OCR wraps, all-caps names, mixed dates, name variants, duplicates across documents) scores entity, link, and date precision and recall. The current floors are 1.0 after the extractor fixes. Before those fixes the same gold set scored entities 0.50/0.67 and links 0.14/0.25.
- Focusing an entity shows the link's source sentence, whether a rule or a model produced it, and the confidence.
- A title is stored on the person only when it sits immediately beside that person's full name, or when someone assigns it. Removed titles are not applied again. `President Elena Vargas met author John Smith` tags each person once and does not cross the titles.
- The Wiki profile browser groups People, Places, Organizations, and Other, with a count and the titles already stored on each profile.
- Level-2 review lists a profile's documents, the exact source sentence, links, timeline rows, aliases, and titles. Each item can be marked reviewed or flagged, and the arrow keys move to the next item.
- Graph library can filter entities by type and list the links around one name.
- Focusing a name shows the passage in each document that mentions that name or an alias.
- The same focus lists signals and timeline rows for that name across the vault.
- Asking Ollama includes local graph links for names in the question. The model still runs only after you ask, and only when Ollama is selected.

## Next

- Name the remaining icon-only buttons in the canvas header.
- Keep scanning reader and canvas icon buttons for missing names.
- If a vault is slow with hundreds of documents, virtualize the library list.

## Owner

A Neo4j password and username from `.env.rtf` can still be in old commits. Rotate them if that database was real, then purge history yourself if you want the values gone. The app does not use them. Do not commit a live Gemini key.
