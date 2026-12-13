import { describe, expect, it } from 'vitest';
import type { CaseLogic, DocumentData } from '../types';
import { buildInvestigationReport } from './investigationReport';

const logic: CaseLogic = {
  hypothesis: 'The letter names the chair.',
  aiHypothesis: '',
  facts: ['Minutes exist.'],
  actors: ['Elena Vargas'],
  notes: 'Check the signature page.',
};

function doc(): DocumentData {
  return {
    id: 'letter-1',
    title: 'Harbor letter',
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: false,
    aiContext: '',
    manualContext: '',
    textContent: 'Elena Vargas signed the minutes.',
    manualSummary: '',
    pagePreviews: [],
    entities: [{ name: 'Elena Vargas', type: 'Person' }],
    locations: [{ name: 'Harbor', lat: 0, lng: 0 }],
    timeline: [{ id: 't1', date: '2024-03-12', event: 'Minutes signed' }],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
  };
}

describe('buildInvestigationReport', () => {
  it('includes the hypothesis, the entity, and the timeline without page images', () => {
    const report = buildInvestigationReport([doc()], logic);
    expect(report).toContain('The letter names the chair.');
    expect(report).toContain('Check the signature page.');
    expect(report).toContain('Elena Vargas (Person)');
    expect(report).toContain('2024-03-12: Minutes signed');
    expect(report).toContain('Harbor');
    expect(report).not.toContain('data:image');
  });
});
