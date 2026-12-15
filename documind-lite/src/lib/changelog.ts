/**
 * What changed, so the app can hand the user a written record rather than a memory. Newest first.
 * Each entry is a date and the changes made that day, in the user's words rather than commit speak.
 */
export interface ChangeEntry {
  date: string
  title: string
  items: string[]
}

export const CHANGELOG: ChangeEntry[] = [
  {
    date: '2026-12-15',
    title: 'Connections can be filtered, and a chain can be followed',
    items: [
      'Kind, case, name, order, and matrix size narrow the picture. The verbs the documents state, and the verbs on wiki pages, are listed.',
      'Chain between two names follows the shortest path, including a person they both meet.',
    ],
  },
  {
    date: '2026-12-15',
    title: 'Research can find files, FTP addresses and mail addresses',
    items: [
      'A search also asks Zenodo for dataset files, DOAJ for open-access articles, and Europe PMC for life-science papers.',
      'FTP addresses in the results can be opened through the app. Mail addresses can be copied. The app does not sign in to a mail server.',
    ],
  },
  {
    date: '2026-12-15',
    title: 'The connections pyramid is yours to rearrange',
    items: [
      'Drag a name onto another rung, or move it up and down. You can copy the document ranking or start an empty pyramid.',
      'A pyramid can be what you know or what you are guessing, including names the documents never mention. The documents themselves stay as they were.',
    ],
  },
  {
    date: '2026-12-15',
    title: 'Download the record of every change',
    items: [
      'Download changes is on every page, and again in Settings next to the dated list. It saves the PDF of every change in the app.',
    ],
  },
  {
    date: '2026-12-15',
    title: 'Wiki relationships name the real connection',
    items: [
      'A wiki link is a defined relationship, such as works for, owns, located in, or opposes, and the other page records the inverse.',
      'The words from the document stay attached when they say more than the defined verb. Older pages that only stored a stance still read from their note.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'The top status names the model that is parsing',
    items: [
      'The status at the top of the page says which model is working — "Parsing with Grok · grok-4.7" — instead of "local AI" or "checking the AI server".',
      'The same line names Ollama, LM Studio, or DeepSeek when one of those is selected, and the browser tab title does too.',
      'Switching providers clears the previous server’s error, so a failed local check is not shown as Grok being down. The feature guide says Grok sends text off this machine.',
      'Library, the reader, Interrogate, Case Logic, and the wiki name the same model the header does, so a Grok parse is not labeled “local AI” on those screens.',
      'A Grok parse asks for the shortest reasoning that model allows, caps the wait at 90 seconds, and leaves “parsing” when the call ends instead of staying queued.',
      'The live site calls LM Studio at its LAN address from this browser, instead of a proxy on the public host that cannot see that network.',
      'A wiki summary names the model that wrote it, such as Grok · grok-4.7, instead of saying every summary came from a local model.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'Grok can parse documents',
    items: [
      'Grok is a choice in AI settings, on the Extract page and in Settings, next to Ollama, LM Studio and DeepSeek.',
      'Picking it parses documents with the same extractor the local models use. It is asked to answer directly, so a development run does not wait on a long chain of thought.',
      'The Grok key is separate from the DeepSeek key. It stays in this browser and is passed to xAI by your own server — it is never written to a file, and vault backups do not contain it.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'The AI provider you pick is the one the Extract page shows',
    items: [
      'DeepSeek was missing from the server menu on the Extract page, so that menu could show Ollama while the app was actually calling DeepSeek. Extract and Settings now share one list.',
      'Choosing DeepSeek on the Extract page asks for the key there, locks the endpoint, and offers deepseek-chat and deepseek-reasoner even before the server answers.',
      'The menu is labelled AI provider, and it says when the choice sends text to a cloud model. Settings stops saying “no cloud” while DeepSeek is selected.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'A dropped file now survives an interrupted read',
    items: [
      'The document record is written to the vault the moment a file is dropped, not after the read finishes — reloading during a long PDF or OCR run no longer loses the file.',
      'The stored status keeps "reading" and "analyzing" instead of being flattened, so a record interrupted mid-read is recognised rather than looking finished and empty.',
      'A record found like that now says so: "This tab closed before the file finished being read. Drop the file again to read it."',
    ],
  },
  {
    date: '2026-12-14',
    title: 'AI server status, and a DeepSeek option',
    items: [
      'A live indicator in the top bar names the provider you picked and shows whether it answered: green live (with a model count), red for a missing key, a rejected key, or no answer, amber while checking. Tap it to re-check.',
      'DeepSeek can be chosen as the AI provider. Its endpoint is fixed, the model defaults to deepseek-chat, and the key field is checked with DeepSeek about a second after you stop typing, telling you plainly whether the key was accepted.',
      'The key stays in your browser and is passed to DeepSeek by your own server — it is never written to a file, and vault backups do not contain it.',
      'Switching provider now moves the endpoint with it, in every direction (a real bug: switching back from DeepSeek used to keep the DeepSeek address).',
      'The wording no longer claims "no cloud" while a cloud provider is selected. The app says what it is: parsed here, AI from a cloud model you opt into.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'A guide to every feature, and this PDF',
    items: [
      'Settings lists every capability the app has, generated from the same source the code uses, so it cannot drift: 78 features across 14 areas, each marked offline or opt-in.',
      'A filter over that list, and this downloadable PDF with the same content plus the date and time it was made.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'Open and free sources for research',
    items: [
      'Checked 27 public APIs against the live endpoints rather than trusting a directory, and recorded what each one actually allows.',
      'New sources searched at once: Open Library (books), Internet Archive (archived documents), Semantic Scholar (papers with citation counts), PubMed, and GLEIF (company legal-entity records).',
      'SEC EDGAR full-text search and arXiv are reachable through the app\'s own server, which unlocks sources that answer anonymous callers but refuse browser calls. The route reads only an allow-list of hosts, over https, with size and time caps.',
      'Directory entries that no longer work were dropped: the dead public API list, data.gov, GovTrack, and two sources that now demand an account.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'Connections: who is who, and how they connect',
    items: [
      'A new tab ranks every person, organization and place by significance in the case, in a pyramid from the apex down to the base.',
      'The ranking is explainable: tap anyone to see the arithmetic — documents, connections, relationships, case weight.',
      'A connections matrix shows shared documents between entities as a heat grid, and tapping a cell shows the exact sentences naming both sides.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'Locations that work without a network',
    items: [
      'Places are put on the map using a bundled list of 1,251 notable places, with no network call at all — the tab used to look broken because nothing could be located until you geocoded online.',
      'The world map is always drawn, even before anything is located, so the tab is never a blank page.',
      'Every place says where its coordinates came from: the offline list, the online lookup, or you.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'The canvas stopped being a static picture',
    items: [
      'Drag to pan, wheel or pinch to zoom at the pointer, and a Fit button to frame everything.',
      'Edges carry arrowheads and labels; selecting a node lights up its own connections and dims the rest, so the relationships are obvious.',
      'Documents sit in a column on the left, with people, organizations and places laid out to the right by how connected they are.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'One definition for the values the app shows twice',
    items: [
      'The invoice number was derived by three separate pieces of code — the extractor, the document list and the CSV export could disagree. They now share one pattern, and a test proves all three agree.',
      'File sizes, de-duplication and key-value lookup were each implemented more than once (two of them disagreed). They are now single definitions in shared modules.',
      'A guard test fails if any of these helpers grows a second definition, because that is how two parts of the app start contradicting each other.',
    ],
  },
]
