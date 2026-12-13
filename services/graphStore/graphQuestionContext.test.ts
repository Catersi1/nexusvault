import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../../types';
import { buildGraph } from '../GraphService';
import { graphLinesForQuestion } from './graphQuestionContext';

function doc(): DocumentData {
  return {
    id: 'letter-1',
    title: 'Harbor letter',
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: true,
    aiContext: '',
    manualContext: '',
    textContent: 'Elena Vargas signed for Harbor Foundation.',
    manualSummary: '',
    pagePreviews: [],
    entities: [
      { name: 'Elena Vargas', type: 'Person' },
      { name: 'Harbor Foundation', type: 'Org' },
    ],
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
  };
}

describe('graphLinesForQuestion', () => {
  it('adds the local link for a name in the question', () => {
    const lines = graphLinesForQuestion(buildGraph([doc()], [], null), 'Who is Elena linked to?');
    expect(lines[0]).toContain('Elena Vargas');
    expect(lines[0]).toContain('Harbor Foundation');
    expect(lines[0]).toContain('mentioned with');
  });
});
