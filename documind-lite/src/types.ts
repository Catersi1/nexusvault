import type { TitleFinding } from './lib/titles'

export interface KeyValue {
  key: string
  value: string
}

export interface Relationship {
  subject: string
  predicate: string
  object: string
}

export interface Extraction {
  fileName: string
  chars: number
  ocr: boolean
  ocrConfidence?: number
  summary: string
  keyValues: KeyValue[]
  people: string[]
  organizations: string[]
  places: string[]
  dates: string[]
  amounts: string[]
  /** Short, self-contained claims the document states — the raw material of the Facts view. */
  facts: string[]
  actionItems: string[]
  relationships: Relationship[]
  warnings: string[]
  mode: 'heuristic' | 'ai'
  /**
   * The model that actually produced this extraction. Recorded because a fallback can be used when the
   * model you picked fails — without this, a document could read as a clean AI parse while a different
   * model did the work, and nothing said so.
   */
  model?: string
}

export type SignalCategory = 'Person' | 'Entity' | 'Location' | 'Publisher' | 'Author' | 'Event'
export type InfoBitType = 'Insight' | 'Development' | 'Crucial' | 'Correction' | 'Quote'
export type InvestigationPriority = 'Routine' | 'Low' | 'Medium' | 'High' | 'Critical'
export type VerdictSlant = 'Innocent' | 'Neutral' | 'Guilty'
export type PoliticalLean = 'Left' | 'Right' | 'Center' | 'None'
export type PriorConvictions = 'Yes' | 'No' | 'Unknown'
export type StanceType = 'Opposition' | 'Friend' | 'Pro' | 'Neutral'

export interface ManualSignal {
  id: string
  category: SignalCategory
  value: string
  note?: string
  politicalBias?: PoliticalLean
  trustScore?: number
  priorConvictions?: PriorConvictions
  forensicRole?: string
  createdAt?: string
}

export interface InformationBit {
  id: string
  text: string
  type: InfoBitType
  createdAt?: string
  linkedEntityId?: string
}

export interface WikiRelationship {
  target: string
  /** Coarse stance kept so pages saved before kinds still load. */
  type: StanceType
  /** Defined kind, such as "works-for". The other page stores the inverse kind. */
  kind?: string
  /** The document's own words, when they are more specific than the kind. */
  notes?: string
}

export interface WikiProfile {
  id: string
  name: string
  category: string
  bio: string
  keySignals: string[]
  relationships: WikiRelationship[]
  supportingDocIds: string[]
  lastUpdated: string
  valuation: number
  /** Human-in-the-loop review. Level 1 = auto-extracted, level 2 = a person verified it. */
  verifiedAt?: string
  verifiedBy?: string
  /** Per-item review checklist: item key → ISO timestamp the reviewer confirmed it. */
  itemChecks?: Record<string, string>
  /** Person title/role the user assigned (author, president, owner…). */
  title?: string
  /** Who wrote `bio`: a model, or a person editing the page. */
  bioSource?: 'ai' | 'human'
  /** The model that wrote `bio`, such as "Grok · grok-4.7". Absent when a person wrote it or the writer was not recorded. */
  bioModel?: string
  /** When outside suggestions (Wikipedia/API) were fetched for this page, so it happens once. */
  suggestedAt?: string
}

/** A resource the user keeps for research: a manual entry, or a catalog entry they saved. */
export interface ResearchResource {
  id: string
  name: string
  url: string
  description?: string
  category?: string
  addedAt: string
  /** Bookmarked resources surface first and survive catalog reloads. */
  bookmark?: boolean
  /** 'green' = trusted, 'block' = never used and never imported. */
  list?: 'green' | 'block'
}

export interface CanvasNode {
  id: string
  type: 'doc' | 'actor' | 'node' | 'entity-bubble' | 'note' | 'info-bit'
  x: number
  y: number
  label: string
  refId?: string
  size?: number
}

export interface CanvasLink {
  id: string
  sourceId: string
  targetId: string
  label?: string
}

export interface CaseLogic {
  hypothesis: string
  aiHypothesis: string
  facts: string[]
  actors: string[]
}

export interface BountyComment {
  author: string
  text: string
  timestamp: string
}

export interface BountyAnswer {
  id: string
  author: string
  text: string
  timestamp: string
  isVerified: boolean
  comments: BountyComment[]
}

export interface Bounty {
  id: string
  title: string
  description: string
  rewardValue: number
  importance: 'Critical' | 'High' | 'Medium' | 'Low'
  status: 'Open' | 'Resolved' | 'Disputed'
  answers: BountyAnswer[]
  createdAt: string
}

export interface ResearchSignal {
  id: string
  title: string
  url: string
  snippet?: string
  timestamp: string
  source: string
}

export interface LocationPoint {
  name: string
  lat: number
  lng: number
  /** Where the coordinates came from: the bundled offline gazetteer, an online geocoder, or a person. */
  source?: 'gazetteer' | 'online' | 'manual'
}

export interface DocTimelineEvent {
  id: string
  date: string
  event: string
  location?: string
  userNotes?: string
  linkedDocIds?: string[]
  isAiGenerated?: boolean
}

export interface InterrogateTurn {
  id: string
  question: string
  answer: string
  source: string
  timestamp: string
}

export type PyramidKind = 'person' | 'organization' | 'place'

/** What a saved ranking is based on: something the user knows, or something they are guessing. */
export type PyramidBasis = 'known' | 'speculation'

/** One name on a user pyramid. It may be someone the documents never mention. */
export interface PyramidMember {
  key: string
  name: string
  kind: PyramidKind
  /** Why the user put them on this rung. */
  note?: string
}

/**
 * A ranking the user owns. The document pyramid stays computed; this one is dragged and edited,
 * because the user may know more than the documents, or may be laying out a guess.
 */
export interface UserPyramid {
  id: string
  name: string
  basis: PyramidBasis
  /** tiers[0] is the apex. Each tier is ordered left to right. */
  tiers: PyramidMember[][]
  tierLabels?: string[]
  updatedAt: string
}

export interface ProjectState {
  caseLogic: CaseLogic
  canvasNodes: CanvasNode[]
  canvasLinks: CanvasLink[]
  wikis: WikiProfile[]
  bounties: Bounty[]
  researchSignals: ResearchSignal[]
  /** Resources the user keeps for research: manual entries and saved catalog entries. */
  researchResources: ResearchResource[]
  locations: LocationPoint[]
  interrogateTurns: InterrogateTurn[]
  /** Human-in-the-loop review of timeline events, keyed by the event key. */
  timelineVerified?: Record<string, { at: string; by?: string }>
  /** Human-in-the-loop review of whole documents, keyed by the vault document id. */
  docsVerified?: Record<string, { at: string; by?: string }>
  /** Known person titles, keyed by normalized entity name, so new documents tag themselves. */
  peopleTitles?: Record<string, string>
  /** Titles found in the documents, with the sentence that says so. Kept as findings, not one string,
   *  so an old title and its dates survive a promotion. */
  titleFindings?: TitleFinding[]
  /** Rankings the user built by dragging, from what they know or what they are guessing. */
  pyramids?: UserPyramid[]
  /** The saved pyramid the Connections tab is showing. Absent means the document ranking. */
  activePyramidId?: string
  updatedAt: string
}

export interface WorkspaceDoc {
  id: string
  file: File
  text?: string
  pages?: string[]
  ocr?: boolean
  translatedText?: string
  translatedAt?: string
  translationError?: string
  extraction?: Extraction
  notes?: string[]
  signals?: ManualSignal[]
  infoBits?: InformationBit[]
  facts?: string[]
  locations?: LocationPoint[]
  timeline?: DocTimelineEvent[]
  priority?: InvestigationPriority
  verdict?: VerdictSlant
  bias?: PoliticalLean
  significance?: string
  hotWords?: { word: string; count: number }[]
  status?: 'reading' | 'analyzing' | 'done' | 'error'
  error?: string
}

export interface WorkspaceSettings {
  baseUrl: string
  model: string
  useAI: boolean
  mode: 'ollama' | 'openai' | 'deepseek' | 'grok'
  autoTranslateTagalog?: boolean
  /**
   * The DeepSeek key, stored in this browser only. The app never writes it to a file: it is sent to
   * the app's own server on this machine, which adds it to the request to DeepSeek. Vault exports
   * do not include it.
   */
  apiKey?: string
  /**
   * The Grok (xAI) key, stored separately from the DeepSeek key so one is never sent to the other.
   * Same rule: this browser only, passed through this app's server, never written to a file.
   */
  grokKey?: string
}

export const emptyProject = (): ProjectState => ({
  caseLogic: { hypothesis: '', aiHypothesis: '', facts: [], actors: [] },
  canvasNodes: [],
  canvasLinks: [],
  wikis: [],
  bounties: [],
  researchSignals: [],
  researchResources: [],
  locations: [],
  interrogateTurns: [],
  timelineVerified: {},
  docsVerified: {},
  peopleTitles: {},
  titleFindings: [],
  updatedAt: new Date().toISOString(),
})
