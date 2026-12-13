import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DocumentData } from '../../types';
import type { ReaderSession } from '../../hooks/useReaderSession';
import { ReaderSignalsPanel } from './ReaderSignalsPanel';

function session(): ReaderSession {
  const doc = {
    id: 'letter-1',
    title: 'Harbor letter',
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: false,
    aiContext: '',
    manualContext: '',
    textContent: 'Elena Vargas signed.',
    manualSummary: '',
    pagePreviews: [],
    entities: [],
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [{
      id: 'sig-1',
      category: 'Person',
      value: 'Elena Vargas',
      bias: 'Neutral',
      politicalBias: 'None',
      trustScore: 50,
      priorConvictions: 'Unknown',
    }],
    infoFound: [],
    manualFacts: [],
  } as DocumentData;
  return {
    doc,
    isDarkMode: true,
    newSignal: { value: '', category: 'Person', bias: 'Neutral', politicalBias: 'None', trustScore: 50, forensicRole: '' },
    editingSignalId: null,
    editSignalDraft: { value: '', category: 'Person', forensicRole: '' },
    nonEntityPreview: null,
    cleanupFeedback: null,
    pinningGlobal: null,
    editingLockedPublisher: false,
    editingLockedAuthor: false,
    getLeanMarkerClass: () => '',
    isPinnedGlobally: () => false,
    getPinnedRegistryEntry: () => undefined,
    setNewSignal: () => undefined,
    onUpdateDoc: () => undefined,
    handleAddSignal: () => undefined,
    startEditingSignal: () => undefined,
    saveEditingSignal: () => undefined,
    cancelEditingSignal: () => undefined,
    removeSignal: () => undefined,
    updateSignal: () => undefined,
    openNonEntityPreview: () => undefined,
    confirmRemoveNonEntities: () => undefined,
    setEditingLockedPublisher: () => undefined,
    setEditingLockedAuthor: () => undefined,
    handlePinToRegistry: () => undefined,
  } as unknown as ReaderSession;
}

describe('ReaderSignalsPanel labels', () => {
  it('names the signal form and the controls for an existing subject', () => {
    const html = renderToStaticMarkup(<ReaderSignalsPanel session={session()} />);
    expect(html).toContain('for="reader-signal-name"');
    expect(html).toContain('aria-label="Add signal"');
    expect(html).toContain('aria-label="Edit Elena Vargas"');
    expect(html).toContain('aria-label="Political lean for Elena Vargas"');
    expect(html).toContain('<form');
  });
});
