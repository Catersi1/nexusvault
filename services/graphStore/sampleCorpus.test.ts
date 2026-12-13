import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deserializeGraph } from '../GraphService';
import { ingestSampleFiles } from './sampleCorpus';
import { parseTimelineDate } from '../../utils/timelineDates';
import { cooccurrenceSpan } from './cooccurrence';

describe('bundled sample documents', () => {
  it('ingests every sample with the offline pipeline', () => {
    const directory = join(process.cwd(), 'public/samples');
    const files = readdirSync(directory).filter((name) => name.endsWith('.txt')).sort().map((filename) => ({
      filename,
      text: readFileSync(join(directory, filename), 'utf8'),
    }));
    expect(files.map((file) => file.filename)).toEqual(['acme-memo.txt', 'harbor-letter.txt', 'hearing-gap.txt']);
    const { documents, graph } = ingestSampleFiles(files);
    const serialized = deserializeGraph(graph);
    const names = documents.flatMap((doc) => doc.entities.map((entity) => entity.name));

    expect(names).toEqual(expect.arrayContaining(['Elena Vargas', 'Vargas, Elena', 'John Smith', 'Harbor Foundation', 'Alice Chen', 'Bob Hale', 'Acme Corp']));
    expect(serialized?.mapNodes((_id, attrs) => attrs.label)).toContain('Elena Vargas');
    expect(serialized?.mapNodes((_id, attrs) => attrs.label)).not.toContain('Vargas, Elena');
    expect(serialized?.getNodeAttribute(
      serialized.findNode((_id, attrs) => attrs.label === 'Elena Vargas')!,
      'aliasSource'
    )).toBe('rule');

    const harbor = documents.find((doc) => doc.id.includes('harbor'));
    expect(harbor?.author).toBe('Elena Vargas');
    expect(harbor?.publisher).toBe('Harbor Foundation');
    expect(cooccurrenceSpan(harbor!.textContent, 'Elena Vargas', 'Harbor Foundation')).not.toBeNull();
    const edge = serialized?.getEdgeAttributes('elena_vargas', 'harbor_foundation');
    expect(edge?.evidence && harbor!.textContent.includes(edge.evidence)).toBe(true);

    const hearing = documents.find((doc) => doc.id.includes('hearing'));
    expect(cooccurrenceSpan(hearing!.textContent, 'Maria Ortiz', 'David Cho')).toBeNull();
    expect(serialized?.hasDirectedEdge('maria_ortiz', 'david_cho')).toBe(false);
    const slash = hearing?.timeline.find((event) => event.date.includes('/'));
    expect(slash && parseTimelineDate(slash.date).ambiguous).toBe(true);
  });
});
