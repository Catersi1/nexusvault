import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { scoreAccuracyDirectory } from './accuracyScore';

describe('extraction accuracy', () => {
  it('reports precision and recall for the messy accuracy corpus', () => {
    const report = scoreAccuracyDirectory(join(process.cwd(), 'public/samples/accuracy'));
    expect(report.entities).toMatchObject({ precision: 1, recall: 1 });
    expect(report.links).toMatchObject({ precision: 1, recall: 1 });
    expect(report.dates).toMatchObject({ precision: 1, recall: 1 });
    expect(report.falseEntities).toEqual([]);
    expect(report.missedEntities).toEqual([]);
    expect(report.falseLinks).toEqual([]);
    expect(report.missedLinks).toEqual([]);
    expect(report.badDates).toEqual([]);
  });
});
