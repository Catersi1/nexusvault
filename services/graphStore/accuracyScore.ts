import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { flipCommaPerson, normalizeEntityKey } from './entityAliases';
import { ingestSampleFiles } from './sampleCorpus';
import { parseTimelineDate } from '../../utils/timelineDates';
import type { DocumentData } from '../../types';
import { deserializeGraph } from '../GraphService';

export type AccuracyGold = {
  entities: string[];
  notEntities: string[];
  links: [string, string][];
  notLinks: [string, string][];
  dates: Array<{ raw: string; iso?: string; ambiguous?: boolean }>;
  forbiddenIsoDates: string[];
};

export type Ratio = { precision: number; recall: number; tp: number; predicted: number; gold: number };

export type AccuracyReport = {
  entities: Ratio;
  links: Ratio;
  dates: Ratio;
  falseEntities: string[];
  missedEntities: string[];
  falseLinks: string[];
  missedLinks: string[];
  badDates: string[];
};

export function canonicalKey(name: string): string {
  return normalizeEntityKey(flipCommaPerson(name) || name);
}

function ratio(tp: number, predicted: number, gold: number): Ratio {
  return {
    tp,
    predicted,
    gold,
    precision: predicted === 0 ? 0 : tp / predicted,
    recall: gold === 0 ? 1 : tp / gold,
  };
}

function pairKey(a: string, b: string): string {
  const left = canonicalKey(a);
  const right = canonicalKey(b);
  return left < right ? `${left}||${right}` : `${right}||${left}`;
}

export function scoreExtraction(documents: DocumentData[], serialized: ReturnType<typeof deserializeGraph>, gold: AccuracyGold): AccuracyReport {
  const predictedNames = new Set<string>();
  for (const doc of documents) {
    for (const entity of doc.entities) predictedNames.add(canonicalKey(entity.name));
    if (doc.author) predictedNames.add(canonicalKey(doc.author));
    if (doc.publisher) predictedNames.add(canonicalKey(doc.publisher));
  }
  const goldNames = new Set(gold.entities.map(canonicalKey));
  const banned = new Set(gold.notEntities.map(canonicalKey));
  let entityTp = 0;
  const missedEntities: string[] = [];
  for (const name of gold.entities) {
    if (predictedNames.has(canonicalKey(name))) entityTp += 1;
    else missedEntities.push(name);
  }
  const falseEntities = [...predictedNames].filter((name) => !goldNames.has(name) || banned.has(name));
  const entityHits = [...predictedNames].filter((name) => goldNames.has(name) && !banned.has(name)).length;

  const graph = serialized;
  const labels = new Map<string, string>();
  const predictedLinks = new Set<string>();
  if (graph) {
    graph.forEachNode((id, attrs) => labels.set(id, attrs.label || id));
    graph.forEachEdge((_edge, _attrs, source, target) => {
      const a = labels.get(source);
      const b = labels.get(target);
      if (a && b) predictedLinks.add(pairKey(a, b));
    });
  }
  const goldLinks = new Set(gold.links.map(([a, b]) => pairKey(a, b)));
  const bannedLinks = new Set(gold.notLinks.map(([a, b]) => pairKey(a, b)));
  let linkTp = 0;
  const missedLinks: string[] = [];
  for (const [a, b] of gold.links) {
    if (predictedLinks.has(pairKey(a, b))) linkTp += 1;
    else missedLinks.push(`${a} — ${b}`);
  }
  const falseLinks = [...predictedLinks].filter((link) => !goldLinks.has(link) || bannedLinks.has(link));

  const extractedDates = documents.flatMap((doc) => doc.timeline.map((event) => event.date).filter(Boolean));
  const parsed = extractedDates.map((raw) => ({ raw, parsed: parseTimelineDate(raw) }));
  const goldIso = new Set(gold.dates.filter((date) => date.iso).map((date) => date.iso as string));
  const foundIso = new Set(parsed.map((item) => item.parsed.isoDate).filter((iso): iso is string => !!iso));
  let dateTp = 0;
  for (const iso of goldIso) if (foundIso.has(iso)) dateTp += 1;
  const badDates = [
    ...parsed.filter((item) => item.parsed.isoDate && gold.forbiddenIsoDates.includes(item.parsed.isoDate)).map((item) => item.raw),
    ...parsed.filter((item) => {
      const goldDate = gold.dates.find((date) => date.ambiguous && item.raw.includes(date.raw));
      return goldDate && item.parsed.isoDate;
    }).map((item) => item.raw),
    ...[...foundIso].filter((iso) => !goldIso.has(iso)),
  ];

  return {
    entities: ratio(entityHits, predictedNames.size, goldNames.size),
    links: ratio(linkTp, predictedLinks.size, goldLinks.size),
    dates: ratio(dateTp, foundIso.size, goldIso.size),
    falseEntities,
    missedEntities,
    falseLinks,
    missedLinks,
    badDates,
  };
}

export function scoreAccuracyDirectory(directory: string): AccuracyReport {
  const gold = JSON.parse(readFileSync(join(directory, 'gold.json'), 'utf8')) as AccuracyGold;
  const files = readdirSync(directory)
    .filter((name) => name.endsWith('.txt'))
    .sort()
    .map((filename) => ({ filename, text: readFileSync(join(directory, filename), 'utf8') }));
  const { documents, graph } = ingestSampleFiles(files);
  return scoreExtraction(documents, deserializeGraph(graph), gold);
}
