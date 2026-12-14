import type { DocumentData, Entity } from '../../types';
import { publicAsset } from '../../utils/publicAsset';
import { GeminiService } from '../geminiService';
import { buildGraph, deserializeGraph } from '../GraphService';
import { parseTimelineDate } from '../../utils/timelineDates';

export const SAMPLE_NAMES = [
  'harbor-letter.txt',
  'acme-memo.txt',
  'hearing-gap.txt',
  'accuracy/caps-ledger.txt',
  'accuracy/ocr-wrap.txt',
  'accuracy/mixed-dates.txt',
  'accuracy/name-variants.txt',
  'accuracy/cross-doc-a.txt',
  'accuracy/cross-doc-b.txt',
] as const;

const ENTITY_TYPES = new Set(['Person', 'Org', 'Gov', 'Object', 'Other']);

function entityType(value: string): Entity['type'] {
  return ENTITY_TYPES.has(value) ? value as Entity['type'] : 'Other';
}

/** Turn one sample file into a vault document using the offline extractor. */
export function documentFromSample(filename: string, text: string): DocumentData {
  const analysis = GeminiService.performLocalNer(filename, text);
  const bytes = new TextEncoder().encode(text).length;
  const sizeMb = Math.max(0.01, bytes / (1024 * 1024));
  return {
    id: `sample-${filename.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`,
    title: filename,
    date: '2024-03-12',
    size: `${sizeMb.toFixed(2)} MB`,
    type: 'text/plain',
    status: 'complete',
    hasAiAnalysis: false,
    aiContext: analysis.ai_context,
    manualContext: '',
    textContent: analysis.full_ocr_text || text,
    manualSummary: '',
    pagePreviews: [],
    entities: analysis.entities.map((entity) => ({ name: entity.name, type: entityType(entity.type) })),
    locations: analysis.locations.map((location) => ({ name: location.name, lat: location.lat, lng: location.lng })),
    timeline: analysis.timeline.map((event, index) => ({
      id: event.id || `${filename}-${index}`,
      date: event.date,
      event: event.event,
    })),
    hotWords: analysis.hotWords,
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
    author: analysis.author,
    publisher: analysis.publisher,
    investigationPriority: 'Routine',
    verdictSlant: 'Neutral',
    docBias: 'None',
    docCategory: analysis.doc_type,
  };
}

export function ingestSampleFiles(files: Array<{ filename: string; text: string }>) {
  const documents = files.map((file) => documentFromSample(file.filename, file.text));
  const graph = buildGraph(documents, [], null);
  return { documents, graph };
}

/** An empty vault loads these. The test reads the same files from disk. */
export async function fetchBundledSamples(): Promise<DocumentData[]> {
  const files: Array<{ filename: string; text: string }> = [];
  for (const filename of SAMPLE_NAMES) {
    const response = await fetch(publicAsset(`samples/${filename}`));
    if (!response.ok) continue;
    files.push({ filename, text: await response.text() });
  }
  return ingestSampleFiles(files).documents;
}
