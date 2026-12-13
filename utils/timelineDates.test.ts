import { describe, expect, it } from 'vitest';
import { GeminiService } from '../services/geminiService';
import { compareTimelineDates, parseTimelineDate } from './timelineDates';

describe('parseTimelineDate', () => {
  it('keeps a calendar day and does not invent a timezone', () => {
    const parsed = parseTimelineDate('2024-03-12');
    expect(parsed.isoDate).toBe('2024-03-12');
    expect(parsed.ambiguous).toBe(false);
    expect(parseTimelineDate('March 12, 2024').isoDate).toBe('2024-03-12');
    expect(parseTimelineDate('12 March 2024').isoDate).toBe('2024-03-12');
    expect(parseTimelineDate('2024-02-31').isoDate).toBeNull();
  });

  it('refuses to choose a month for a slash date or a bare year', () => {
    expect(parseTimelineDate('03/04/2024')).toMatchObject({ isoDate: null, ambiguous: true });
    expect(parseTimelineDate('2024')).toMatchObject({ isoDate: null, ambiguous: true });
    expect(compareTimelineDates('2024-04-01', '2024-03-12')).toBeGreaterThan(0);
    expect(compareTimelineDates('03/04/2024', '2024-03-12')).toBeGreaterThan(0);
  });

  it('does not turn a mentioned year into January 1', () => {
    const analysis = GeminiService.performLocalNer('hearing.txt', 'On March 12, 2024 Elena Vargas signed the minutes. The 2024 budget was attached.');
    expect(analysis.timeline.map((event) => event.date)).toContain('March 12, 2024');
    expect(analysis.timeline.map((event) => event.date)).not.toContain('2024-01-01');
  });
});
