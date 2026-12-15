/**
 * Every capability the app has, in one place. The Settings tab renders this list, so a feature that
 * ships without being described here is a bug the feature-inventory test catches. `needsNetwork`
 * records the honest network story: 'no' means it works with the connection off, 'opt-in' means it
 * only reaches out when the user asks, and 'yes' means it needs a reachable source.
 */
export type NetworkUse = 'no' | 'opt-in' | 'yes'

export interface Feature {
  name: string
  what: string
  needsNetwork: NetworkUse
}

export interface FeatureArea {
  area: string
  tab: string
  summary: string
  features: Feature[]
}

export const FEATURE_AREAS: FeatureArea[] = [
  {
    area: 'Extract & OCR',
    tab: 'extract',
    summary: 'Get documents into the vault and turn them into text, entirely on this machine.',
    features: [
      { name: 'Drag-and-drop upload', what: 'Drop PDFs, images, text, Markdown, CSV or JSON, or paste text straight in.', needsNetwork: 'no' },
      { name: 'In-browser OCR', what: 'Scanned pages and photos are read with local Tesseract — no page leaves the device.', needsNetwork: 'no' },
      { name: 'Local text extraction', what: 'PDF text layer, .txt, .md, .csv, .json and pasted text, with page and character counts.', needsNetwork: 'no' },
      { name: 'Parse queue by difficulty', what: 'Small, easy documents are parsed first so readable results appear while heavy scans run.', needsNetwork: 'no' },
      { name: 'Automatic parsing', what: 'New uploads are queued for AI extraction on their own, with a live progress strip.', needsNetwork: 'no' },
      { name: 'Per-document status', what: 'Each document shows reading, analyzing, done or failed, with the extraction mode it used.', needsNetwork: 'no' },
      { name: 'Duplicate guard', what: 'The same file dropped twice is recognised instead of being parsed again.', needsNetwork: 'no' },
      { name: 'Registry actions', what: 'Open, preview, rename, tag, delete (two-step) and re-run extraction per document.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Reader',
    tab: 'extract',
    summary: 'Read a document with everything that was pulled out of it beside it.',
    features: [
      { name: 'Reader view', what: 'The full text, with page previews for PDFs and the original file kept intact.', needsNetwork: 'no' },
      { name: 'What was pulled out', what: 'People, organizations, places, dates, amounts, key values and facts, grouped.', needsNetwork: 'no' },
      { name: 'Quoted evidence', what: 'Every extracted item carries the sentence it came from, so nothing has to be taken on trust.', needsNetwork: 'no' },
      { name: 'Invoice checks', what: 'Line items are added up against the stated total and mismatches are flagged.', needsNetwork: 'no' },
      { name: 'Notes', what: 'Free notes per document, stored in the vault.', needsNetwork: 'no' },
      { name: 'Ask the document', what: 'Ask a question and get an answer grounded in that document through the local AI.', needsNetwork: 'no' },
      { name: 'Translate to English', what: 'Any document can be translated locally; the original text is always kept.', needsNetwork: 'no' },
      { name: 'Verification ladder', what: 'Each reading is marked level 1 (read from your documents) or level 2 (you confirmed it).', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Library',
    tab: 'library',
    summary: 'Every document in one sortable, filterable list.',
    features: [
      { name: 'Filtered list', what: 'Filter by status, extraction mode, tag or free text, and sort by date, size or name.', needsNetwork: 'no' },
      { name: 'Bulk CSV export', what: 'Export the filtered view as a 23-column CSV that opens cleanly in a spreadsheet.', needsNetwork: 'no' },
      { name: 'Running totals', what: 'Documents, characters, pages and how many were read by AI versus the local scan.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Timeline',
    tab: 'timeline',
    summary: 'Every date found in the vault, in order, with where it came from.',
    features: [
      { name: 'Dated events', what: 'Dates are normalised and sorted, with the document and sentence behind each one.', needsNetwork: 'no' },
      { name: 'Source preview', what: 'Expand an event to see the excerpt the date was taken from.', needsNetwork: 'no' },
      { name: 'Confirm or dismiss', what: 'Mark an event verified (level 2) or wrong, and the vault remembers.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Analytics',
    tab: 'analytics',
    summary: 'Counts and distributions across the whole vault.',
    features: [
      { name: 'Signal mix', what: 'How many amounts, dates, deadlines and references were found, by type.', needsNetwork: 'no' },
      { name: 'Verdict matrix', what: 'Which documents support, contradict or say nothing about the working hypothesis.', needsNetwork: 'no' },
      { name: 'People union', what: 'Every name across every document, with how often it appears.', needsNetwork: 'no' },
      { name: 'Facts panel', what: 'Extracted facts surfaced next to the case view so they can be kept or dropped.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Intelligence Wiki',
    tab: 'wiki',
    summary: 'An entity profile for every person, organization and place in the vault.',
    features: [
      { name: 'Entity profiles', what: 'One page per entity with its documents, quotes, relationships and dates.', needsNetwork: 'no' },
      { name: 'Automatic titles', what: 'Titles read from your own documents (level 1), each with the sentence that proves it.', needsNetwork: 'no' },
      { name: 'Suggested titles', what: 'Titles suggested from Wikipedia are labelled level 0, showing there nobody has verified them.', needsNetwork: 'opt-in' },
      { name: 'Review queue', what: 'Accept or reject each finding; accepted findings become level 2.', needsNetwork: 'no' },
      { name: 'Cross-links', what: 'Wiki links are derived from the relationships found in the documents.', needsNetwork: 'no' },
      { name: 'Published wiki', what: 'Publish a multi-page HTML wiki of the whole project, with editable text per page.', needsNetwork: 'no' },
      { name: 'Shareable snapshot', what: 'A single link carries a read-only snapshot of the wiki for someone else to open.', needsNetwork: 'no' },
      { name: 'Revision history', what: 'Wiki text keeps its revisions, so an edit can be traced or reverted.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Forensic Canvas',
    tab: 'canvas',
    summary: 'The evidence as a navigable graph, not a static picture.',
    features: [
      { name: 'Pan and zoom', what: 'Drag to pan, wheel or pinch to zoom at the pointer, and a Fit button to frame everything.', needsNetwork: 'no' },
      { name: 'Obvious connections', what: 'Edges carry arrowheads and labels, and selecting a node highlights its own links while dimming the rest.', needsNetwork: 'no' },
      { name: 'Columns by kind', what: 'Documents on the left, people, organizations and places laid out to the right by how connected they are.', needsNetwork: 'no' },
      { name: 'Draggable nodes', what: 'Move any node where you want it; the position is kept.', needsNetwork: 'no' },
      { name: 'Legend and inspector', what: 'A key for every node type, and an inspector for whatever is selected.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Case Logic',
    tab: 'case',
    summary: 'The working hypothesis, the facts that support it and the people involved.',
    features: [
      { name: 'Hypothesis', what: 'Your own theory, plus an AI-read version built only from the vault.', needsNetwork: 'no' },
      { name: 'Kept facts', what: 'Facts from the documents, each with the document and sentence it came from.', needsNetwork: 'no' },
      { name: 'Actors', what: 'The people and organizations on the case, with what ties them in.', needsNetwork: 'no' },
      { name: 'Evidence search', what: 'Search the whole vault for the sentences behind a fact or a name.', needsNetwork: 'no' },
      { name: 'Deterministic checks', what: 'Arithmetic and date checks that need no model at all, so results are repeatable.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Connections',
    tab: 'connections',
    summary: 'Who is who, ranked by the documents or by a pyramid you drag into place.',
    features: [
      { name: 'Significance pyramid', what: 'Entities banded from the apex — the centre of the case — down to the base.', needsNetwork: 'no' },
      { name: 'Your own pyramid', what: 'A ranking you create from what you know or what you are guessing, including names the documents never mention.', needsNetwork: 'no' },
      { name: 'Drag the pyramid', what: 'Drag a name onto another rung, or move it up and down. The documents stay as they were.', needsNetwork: 'no' },
      { name: 'Explainable score', what: 'Every rank is the sum of counted parts (documents, connections, relationships, case), shown on tap.', needsNetwork: 'no' },
      { name: 'Connections matrix', what: 'A heat grid of shared documents between entities; the diagonal is each entity own documents.', needsNetwork: 'no' },
      { name: 'Pair evidence', what: 'Tap any matrix cell or connection to see the exact sentences naming both sides.', needsNetwork: 'no' },
      { name: 'Why someone matters', what: 'A one-line "who is who" for each entity, plus an on-the-case flag.', needsNetwork: 'no' },
      { name: 'Connection options', what: 'Filter by kind, case, or a name, change the order, and choose how many names the matrix holds.', needsNetwork: 'no' },
      { name: 'Named links', what: 'The verbs the documents state, and the verbs on wiki pages, listed and openable.', needsNetwork: 'no' },
      { name: 'Chain between two names', what: 'The shortest path through a shared document or a named link, including a person in between.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Web Research',
    tab: 'research',
    summary: 'Deliberate, opt-in reach outside the vault for fresh sources.',
    features: [
      { name: 'Online opt-in', what: 'Nothing is requested until you ask; the tab says so plainly.', needsNetwork: 'opt-in' },
      { name: 'Multi-source search', what: 'One query searches Wikipedia, OpenAlex, Crossref, Zenodo, DOAJ, Europe PMC and the API catalog at once.', needsNetwork: 'opt-in' },
      { name: 'Files and addresses', what: 'A search also returns dataset files and any FTP or mail address found with the results. Mail addresses are copied; the app does not sign in to a mail server.', needsNetwork: 'opt-in' },
      { name: 'Merged, credited results', what: 'The same work found in several sources appears once, credited to each, freshest first.', needsNetwork: 'opt-in' },
      { name: 'In-app reader', what: 'Open a result inside the app and read the fetched text without leaving.', needsNetwork: 'opt-in' },
      { name: 'API catalog', what: 'Thousands of public APIs, with auth and CORS flags, so a source can be judged before use.', needsNetwork: 'opt-in' },
      { name: 'My resources', what: 'Add, import, bookmark, green-list or block-list a source; the list is yours and lives in the vault.', needsNetwork: 'no' },
      { name: 'Import as document', what: 'Turn a result or a resource into a document, so it joins the vault and the timeline.', needsNetwork: 'opt-in' },
      { name: 'FTP reading', what: 'Read ftp:// and ftps:// addresses through the app own server, with file-size and time caps.', needsNetwork: 'opt-in' },
    ],
  },
  {
    area: 'Interrogate',
    tab: 'interrogate',
    summary: 'Ask questions across the whole vault.',
    features: [
      { name: 'Vault Q&A', what: 'Questions are answered from the documents through the local AI, with the turns kept.', needsNetwork: 'no' },
      { name: 'Grounded answers', what: 'Answers cite the documents they came from, so they can be checked.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Locations',
    tab: 'locations',
    summary: 'Every place in the vault, on a real world map.',
    features: [
      { name: 'Offline gazetteer', what: '1,251 notable places are bundled, so places are put on the map with no network at all.', needsNetwork: 'no' },
      { name: 'Always-visible world map', what: 'The bundled map draws even with no dots yet, so the tab is never a blank page.', needsNetwork: 'no' },
      { name: 'Weighted red dots', what: 'A dot grows with how often the place comes up in your documents.', needsNetwork: 'no' },
      { name: 'Place index', what: 'Every place the documents mention, with how many documents name it and where it came from.', needsNetwork: 'no' },
      { name: 'Online fallback', what: 'Only the names the offline list does not know are sent to OpenStreetMap Nominatim, on request.', needsNetwork: 'opt-in' },
      { name: 'Manual coordinates', what: 'Type a latitude and longitude yourself for anywhere the lists do not cover.', needsNetwork: 'no' },
      { name: 'Map links and export', what: 'Open any point in a maps app, or export the place list as JSON.', needsNetwork: 'opt-in' },
    ],
  },
  {
    area: 'Marketplace',
    tab: 'marketplace',
    summary: 'Turn findings into work someone can pick up.',
    features: [
      { name: 'Bounties', what: 'Post and track bounties against the case, kept in the project.', needsNetwork: 'no' },
      { name: 'Drafts', what: 'Draft listings from what the vault already holds.', needsNetwork: 'no' },
    ],
  },
  {
    area: 'Settings & Vault',
    tab: 'settings',
    summary: 'Control the local AI, see what is stored, and keep backups.',
    features: [
      { name: 'AI provider', what: 'Choose Ollama, an OpenAI-compatible server, DeepSeek, or Grok. Extract and Settings offer the same list, and a cloud choice is labelled as one. Grok parses documents with the same extractor, asked to answer directly so a run stays quick.', needsNetwork: 'no' },
      { name: 'Model picker', what: 'List the models the server offers and pick one; chat models are separated from the rest.', needsNetwork: 'no' },
      { name: 'Output budget', what: 'Set how many tokens each AI call may produce, from 256 to 32,000.', needsNetwork: 'no' },
      { name: 'Auto-parse and auto-translate', what: 'Turn automatic parsing and Tagalog auto-translation on or off.', needsNetwork: 'no' },
      { name: 'Vault backup and restore', what: 'Export the whole vault and project as JSON, and import it back on any device.', needsNetwork: 'no' },
      { name: 'Storage control', what: 'See usage against the quota and ask the browser for persistent storage.', needsNetwork: 'no' },
      { name: 'Saved-data audit', what: 'Compare what this tab shows against what is actually written to the vault, document by document.', needsNetwork: 'no' },
      { name: 'Offline app shell', what: 'A service worker keeps the app itself working with the connection off.', needsNetwork: 'no' },
      { name: 'Appearance', what: 'Paper and Ink themes.', needsNetwork: 'no' },
      { name: 'Feature inventory', what: 'This list — every capability, grouped, with its network story.', needsNetwork: 'no' },
    ],
  },
]

/** A feature with the area it belongs to, for counting and tests. */
export interface FlatFeature extends Feature {
  area: string
  tab: string
}

/** Every feature, flattened. */
export function allFeatures(): FlatFeature[] {
  return FEATURE_AREAS.flatMap((group) =>
    group.features.map((feature) => ({ ...feature, area: group.area, tab: group.tab })),
  )
}

/** How many features the app advertises. */
export function featureCount(): number {
  return FEATURE_AREAS.reduce((n, group) => n + group.features.length, 0)
}

/** The tabs that hold at least one feature — used to prove no tab is missing from this list. */
export function tabsCovered(): string[] {
  return [...new Set(FEATURE_AREAS.map((group) => group.tab))]
}

/** How many features need nothing but this machine. */
export function offlineFeatureCount(): number {
  return allFeatures().filter((feature) => feature.needsNetwork === 'no').length
}
