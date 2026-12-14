import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../../types';
import { buildGraph, deserializeGraph } from '../GraphService';
import { applyAutomaticTitleTags, assignTitleTag, detectTitleMentions, readTitleTags, removeTitleTag, updateTitleTag } from './titleTags';

function doc(id: string, text: string, names: string[]): DocumentData {
  return {
    id,
    title: id,
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'text/plain',
    status: 'complete',
    hasAiAnalysis: false,
    aiContext: '',
    manualContext: '',
    textContent: text,
    manualSummary: '',
    pagePreviews: [],
    entities: names.map((name) => ({ name, type: 'Person' as const })),
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
  };
}

describe('detectTitleMentions', () => {
  const people = ['Elena Vargas', 'John Smith'];

  it('tags only the person whose name the title touches', () => {
    const text = 'President Elena Vargas met author John Smith in the hallway.';
    const hits = detectTitleMentions(text, people, ['president', 'author']);
    expect(hits.map((hit) => `${hit.title}:${hit.person}`).sort()).toEqual([
      'Author:John Smith',
      'President:Elena Vargas',
    ]);
    expect(hits.every((hit) => text.includes(hit.evidence) && hit.evidence.includes(hit.person))).toBe(true);
    expect(hits.find((hit) => hit.person === 'Elena Vargas')?.title).not.toBe('Author');
    expect(hits.find((hit) => hit.person === 'John Smith')?.title).not.toBe('President');
  });

  it('accepts a colon between the title and that person only', () => {
    const text = 'Author: Elena Vargas\nPublisher: Harbor Foundation\nJohn Smith reviewed the ledger.';
    const hits = detectTitleMentions(text, ['Elena Vargas', 'John Smith', 'Harbor Foundation'], ['author', 'publisher']);
    expect(hits.map((hit) => `${hit.title}:${hit.person}`).sort()).toEqual([
      'Author:Elena Vargas',
      'Publisher:Harbor Foundation',
    ]);
    expect(hits.some((hit) => hit.person === 'John Smith')).toBe(false);
  });

  it('does not tag a person when the title is only elsewhere in the paragraph', () => {
    const text = 'The president spoke to the room. Elena Vargas arrived later and sat beside John Smith.';
    expect(detectTitleMentions(text, people, ['president', 'author'])).toEqual([]);
  });

  it('does not treat a shorter name inside a longer one as the tagged person', () => {
    const text = 'President John Smithson opened the session.';
    expect(detectTitleMentions(text, ['John Smith', 'John Smithson'], ['president']).map((hit) => hit.person)).toEqual(['John Smithson']);
  });
});

describe('applyAutomaticTitleTags', () => {
  it('stores a rule tag with the source sentence and does not restore a removed tag', () => {
    const letter = doc('letter-1', 'President Elena Vargas signed the minutes.', ['Elena Vargas']);
    const graph = deserializeGraph(buildGraph([letter], [], null));
    expect(graph).toBeTruthy();
    applyAutomaticTitleTags(graph!, [{ id: letter.id, date: letter.date, text: letter.textContent }]);
    const tags = graph!.getNodeAttribute('elena_vargas', 'titleTags') || [];
    expect(tags.map((tag) => tag.title)).toEqual(['President']);
    expect(tags[0].source).toBe('rule');
    expect(tags[0].confidence).toBeGreaterThan(0.7);
    expect(letter.textContent.includes(tags[0].evidence || '')).toBe(true);
    expect(tags[0].docId).toBe('letter-1');

    const removed = removeTitleTag(graph!.export(), 'Elena Vargas', 'President');
    const again = deserializeGraph(removed)!;
    applyAutomaticTitleTags(again, [{ id: letter.id, date: letter.date, text: letter.textContent }]);
    expect(readTitleTags(again.export(), 'Elena Vargas')).toEqual([]);
  });

  it('lets a person edit a tag and keeps the new wording', () => {
    const empty = assignTitleTag(null, 'Elena Vargas', 'author');
    const edited = updateTitleTag(empty, 'Elena Vargas', 'author', 'poet');
    expect(readTitleTags(edited, 'Elena Vargas').map((tag) => tag.title)).toEqual(['poet']);
    expect(readTitleTags(edited, 'Elena Vargas')[0].source).toBe('user');
  });
});
