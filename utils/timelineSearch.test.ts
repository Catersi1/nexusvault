import { describe, expect, it } from 'vitest';
import { filterTimelineEvents } from './timelineSearch';

const events = [
  { date: '2024-03-12', event: 'Minutes signed', location: 'Harbor', docTitle: 'Harbor letter' },
  { date: '2024-04-01', event: 'Invoice paid', userNotes: 'Check the account' },
];

describe('filterTimelineEvents', () => {
  it('matches the date, the place, the note, or the source document', () => {
    expect(filterTimelineEvents(events, '').map((event) => event.event)).toEqual(['Minutes signed', 'Invoice paid']);
    expect(filterTimelineEvents(events, 'harbor').map((event) => event.event)).toEqual(['Minutes signed']);
    expect(filterTimelineEvents(events, 'account').map((event) => event.event)).toEqual(['Invoice paid']);
    expect(filterTimelineEvents(events, '2024-04').map((event) => event.event)).toEqual(['Invoice paid']);
  });
});
