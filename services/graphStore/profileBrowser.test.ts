import { describe, expect, it } from 'vitest';
import { collectProfiles } from './profileBrowser';
import type { DocumentData, ForensicWiki } from '../../types';

const doc = (partial: Partial<DocumentData>): DocumentData => ({
  id: 'd', title: 'd', type: 'text/plain', size: '0.01 MB', date: '2024-03-12',
  status: 'complete', hasAiAnalysis: false, aiContext: '', manualContext: '',
  textContent: '', manualSummary: '', pagePreviews: [], entities: [], locations: [],
  timeline: [], hotWords: [], manualSignals: [], infoFound: [], manualFacts: [], ...partial,
});

describe('profile browser', () => {
  it('groups people, places, organizations, and everything else', () => {
    const profiles = collectProfiles(
      [doc({
        entities: [
          { name: 'Elena Vargas', type: 'Person' },
          { name: 'Harbor Foundation', type: 'Org' },
        ],
        locations: [{ name: 'New York', lat: 40.7, lng: -74 }],
      })],
      [{ name: 'Case Binder', category: 'Asset' } as ForensicWiki],
      (name) => (name === 'Elena Vargas' ? ['President'] : [])
    );
    expect(profiles.find((item) => item.name === 'Elena Vargas')).toMatchObject({ kind: 'People', titles: ['President'] });
    expect(profiles.find((item) => item.name === 'Harbor Foundation')?.kind).toBe('Organizations');
    expect(profiles.find((item) => item.name === 'New York')?.kind).toBe('Places');
    expect(profiles.find((item) => item.name === 'Case Binder')?.kind).toBe('Other');
  });

  it('keeps one card when a comma-reversed name is the same person', () => {
    const profiles = collectProfiles(
      [doc({ entities: [{ name: 'Elena Vargas', type: 'Person' }, { name: 'Vargas, Elena', type: 'Person' }] })],
      [],
      () => ['Author'],
      (name) => (name.toLowerCase().includes('vargas') ? 'Elena Vargas' : name)
    );
    expect(profiles.map((item) => item.name)).toEqual(['Elena Vargas']);
    expect(profiles[0].titles).toEqual(['Author']);
  });

  it('keeps a wiki person as a person when extraction also called them an organization', () => {
    const profiles = collectProfiles(
      [doc({ entities: [{ name: 'Elena Vargas', type: 'Org' }] })],
      [{ name: 'Elena Vargas', category: 'Subject' } as ForensicWiki],
      () => []
    );
    expect(profiles).toHaveLength(1);
    expect(profiles[0].kind).toBe('People');
  });
});
