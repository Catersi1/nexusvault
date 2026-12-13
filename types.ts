
export enum ProjectTab {
  LIBRARY = 'Library',
  KNOWLEDGE_GRAPH = 'Graph library',
  ANALYSIS = 'Analysis',
  READER = 'Reader',
  WEB_RESEARCH = 'Web Research',
  CASE_LOGIC = 'Case Logic',
  WIKIS = 'Intelligence Wiki',
  PUBLIC_MARKET = 'Marketplace',
  ANALYTICS = 'Analytics',
  LOCATIONS = 'Locations',
  TIMELINE = 'Timeline',
  CANVAS = 'Canvas',
  SETTINGS = 'Settings'
}

export type InfoBitType = 'Insight' | 'Development' | 'Crucial' | 'Correction' | 'Quote';
export type StanceType = 'Opposition' | 'Friend' | 'Pro' | 'Neutral';

export interface ResearchSignal {
  id: string;
  title: string;
  url: string;
  snippet?: string;
  timestamp: string;
  source: string;
}

export interface ForensicRelationship {
  id: string;
  targetId: string; // ID of another ManualSignal
  targetName: string;
  type: StanceType;
  notes?: string;
}

export interface InformationBit {
  id: string;
  text: string;
  type: InfoBitType;
  timestamp: string;
  linkedEntityId?: string; // Link to a ManualSignal
}

export interface BountyAnswer {
  id: string;
  author: string;
  text: string;
  timestamp: string;
  isVerified: boolean;
  comments: { author: string, text: string, timestamp: string }[];
}

export interface BountyQuestion {
  id: string;
  title: string;
  description: string;
  rewardValue: number;
  importance: 'Critical' | 'High' | 'Medium' | 'Low';
  status: 'Open' | 'Resolved' | 'Disputed';
  answers: BountyAnswer[];
  createdAt: string;
}

export interface ForensicWiki {
  id: string;
  name: string;
  category: string;
  bio: string;
  imageUrl?: string;
  keySignals: string[];
  relationships: ForensicRelationship[];
  supportingDocIds: string[];
  lastUpdated: string;
  valuation: number;
  /** Political leaning of the subject (person/entity). */
  politicalLean?: PoliticalLean;
}

export interface Entity {
  name: string;
  type: 'Person' | 'Org' | 'Gov' | 'Object' | 'Other';
}

export interface Location {
  name: string;
  lat: number;
  lng: number;
}

export interface TimelineEvent {
  id: string;
  date: string;
  event: string;
  location?: string;
  userNotes?: string;
  linkedDocIds?: string[];
  isAiGenerated?: boolean;
   /** Visual importance for heat-coloring in the timeline. */
  importance?: 'low' | 'medium' | 'high' | 'critical';
}

export interface HotWord {
  word: string;
  count: number;
}

export type InvestigationPriority = 'Critical' | 'High' | 'Medium' | 'Low' | 'Routine';
export type VerdictSlant = 'Innocent' | 'Guilty' | 'Neutral';
export type PoliticalLean = 'Left' | 'Right' | 'Center' | 'None';
export type PriorConvictions = 'Yes' | 'No' | 'Unknown';

export interface ManualSignal {
  id: string;
  category: 'Person' | 'Entity' | 'Location' | 'Publisher' | 'Author' | 'Document' | 'Official Record' | 'Topic' | 'Event';
  value: string;
  autoDetected?: boolean;
  bias: string;
  politicalBias?: PoliticalLean;
  trustScore?: number; // 0-100
  priorConvictions?: PriorConvictions; // Prior legal convictions (person/entity)
  forensicRole?: string; // Freeform description / label for the signal
  connections?: ForensicRelationship[];
  linkedBitIds?: string[]; // IDs of linked InformationBits
}

/** Library relevance/importance tag for a document. */
export type DocumentRelevanceTag = 'related' | 'somewhat_related' | 'unrelated_but_relevant';

/**
 * Canonical keys for items the user removed in the Reader. Re-Process / Run AI will not re-add
 * matching extractions (signals, timeline rows, map pins).
 */
export interface ReprocessSuppressions {
  /** `category|normalizedValue`, same shape as mergeEntitiesIntoManualSignals keys (e.g. Person|jane doe). */
  signalKeys?: string[];
  /** normalizeRegistryKey(location name) — blocks the same place in doc.locations. */
  locationKeys?: string[];
  /** normalizeRegistryKey(`${date}|${event}`) — blocks the same timeline row text. */
  timelineKeys?: string[];
}

export interface DocumentData {
  id: string;
  title: string;
  date: string;
  size: string;
  type: string;
  docCategory?: string;
  /** Tag for document importance: related, somewhat related, or unrelated but relevant. */
  relevanceTag?: DocumentRelevanceTag;
  status: 'complete' | 'error' | 'processing' | 'local-only' | 'pending';
  ocrProgress?: number;
  hasAiAnalysis: boolean;
  aiContext: string;
  manualContext: string;
  textContent: string;
  /** English translation of textContent when doc is Tagalog-heavy (offline NLLB). */
  translatedText?: string;
  manualSummary: string;
  pagePreviews: string[]; 
  entities: Entity[];
  locations: Location[];
  timeline: TimelineEvent[];
  hotWords: HotWord[];
  manualSignals: ManualSignal[];
  infoFound: InformationBit[];
  manualFacts: string[];
  publisher?: string;
  author?: string;
  publisherAutoDetected?: boolean;
  authorAutoDetected?: boolean;
  publisherPoliticalLean?: PoliticalLean;
  authorPoliticalLean?: PoliticalLean;
  importanceScore?: number;
  investigationPriority?: InvestigationPriority;
  verdictSlant?: VerdictSlant;
  docBias?: PoliticalLean;
  significanceRationale?: string;
  isApproved?: boolean;
  approvedAt?: string;
  isAnalysisVerified?: boolean;
  analysisVerifiedAt?: string;
  /** Reader intel stream (info bits) reviewed by a human. */
  intelHumanReviewed?: boolean;
  intelHumanReviewedAt?: string;
  /** Reader timeline / events reviewed by a human. */
  eventsHumanReviewed?: boolean;
  eventsHumanReviewedAt?: string;
  isConflict?: boolean;
  isDuplicate?: boolean;
  /** If true, this doc is marked for Knowledge Graph extraction. */
  includeInKg?: boolean;
  /** User-deleted signals / events / locations to ignore on future NLP or AI re-runs. */
  reprocessSuppressions?: ReprocessSuppressions;
}

export interface CaseLogic {
  hypothesis: string;
  aiHypothesis: string;
  facts: string[];
  actors: string[];
  /** Freeform case file. Older vaults omit this. */
  notes?: string;
}

/** A single chunk in the case-logic RAG knowledge base. Used to guide the LLM when synthesizing hypotheses. */
export interface RagChunk {
  id: string;
  title: string;
  content: string;
  category?: string;
  order?: number;
}

/** Vector RAG chunk stored in IndexedDB for LM Studio context retrieval. */
export type RagChunkType = 'text' | 'signal' | 'wiki' | 'event' | 'hypothesis';

export interface RagVectorChunkMetadata {
  docId?: string;
  type: RagChunkType;
  importance?: number;
}

export interface RagVectorChunk {
  id: string;
  /** Stored as number[] for IndexedDB/JSON compatibility. */
  vector: number[];
  text: string;
  metadata: RagVectorChunkMetadata;
}

/** Global registry entry for an entity/subject name across the vault. */
export interface EntityRegistryEntry {
  name: string;
  category: ManualSignal['category'];
  notes?: string;
}

/** Map of normalized name -> registry entry. */
export type EntityRegistry = Record<string, EntityRegistryEntry>;

/** Which canvas graph tool is active; each has its own tab and nodes/links. */
export type CanvasGraphType =
  | 'forensic'      // Evidence board (default)
  | 'process'      // Process flow chart
  | 'org'          // Organizational chart
  | 'story'        // Story map (e.g. seven-point structure)
  | 'mindmap'      // Mind map
  | 'visualstory'; // Visual storytelling templates

/** Node shape for flowcharts, story maps, etc. */
export type CanvasNodeShape = 'box' | 'rounded' | 'diamond' | 'oval' | 'hexagon' | 'parallelogram';

export interface CanvasNode {
  id: string;
  type: 'doc' | 'actor' | 'node' | 'entity-bubble' | 'note' | 'info-bit';
  x: number;
  y: number;
  label: string;
  refId?: string;
  size?: number;
  /** Which canvas tab this node belongs to. Omitted = forensic. */
  graphType?: CanvasGraphType;
  /** Shape for process/org/story modes. */
  shape?: CanvasNodeShape;
}

export interface CanvasLink {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
  /** Which canvas tab this link belongs to. Omitted = forensic. */
  graphType?: CanvasGraphType;
}

export type CanvasViewMode = 'Network' | 'Pyramid';
