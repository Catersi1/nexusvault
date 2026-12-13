import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../types';
import { applyDocumentSync, planDocumentSync, signatureMap } from './documentSync';

function doc(id: string, title: string, preview = ''): DocumentData {
  return {
    id,
    title,
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: false,
    aiContext: '',
    manualContext: '',
    textContent: title,
    pagePreviews: preview ? [preview] : [],
    entities: [],
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
    manualSummary: '',
    investigationPriority: 'Routine',
    verdictSlant: 'Neutral',
    docBias: 'None',
    docCategory: 'Forensic Unit',
  };
}

describe('planDocumentSync', () => {
  it('writes only the document that changed and still restores the full vault', () => {
    const original = [doc('a', 'Alpha', 'preview-a'), doc('b', 'Beta', 'preview-b')];
    const stored = new Map(original.map((item) => [item.id, item]));
    const previous = signatureMap(original);
    const next = [doc('a', 'Alpha revised', 'preview-a'), original[1]];
    const plan = planDocumentSync(previous, next);
    expect(plan.upserts.map((item) => item.id)).toEqual(['a']);
    expect(plan.deleteIds).toEqual([]);
    const restored = applyDocumentSync(stored, previous, next);
    expect(restored.map((item) => item.title).sort()).toEqual(['Alpha revised', 'Beta']);
  });

  it('removes a document that left a non-empty vault and keeps the rest', () => {
    const original = [doc('a', 'Alpha'), doc('b', 'Beta')];
    const stored = new Map(original.map((item) => [item.id, item]));
    const previous = signatureMap(original);
    const next = [original[0]];
    const plan = planDocumentSync(previous, next);
    expect(plan.deleteIds).toEqual(['b']);
    expect(plan.upserts).toEqual([]);
    expect(applyDocumentSync(stored, previous, next).map((item) => item.id)).toEqual(['a']);
  });

  it('does not wipe a populated store when the next list is empty', () => {
    const original = [doc('a', 'Alpha')];
    const plan = planDocumentSync(signatureMap(original), []);
    expect(plan.deleteIds).toEqual([]);
    expect(plan.upserts).toEqual([]);
  });
});
