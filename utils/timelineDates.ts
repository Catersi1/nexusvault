export type ParsedTimelineDate = {
  /** Calendar day YYYY-MM-DD. No timezone is applied. */
  isoDate: string | null;
  ambiguous: boolean;
  source: string;
  note: string;
};

const MONTHS: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

function calendar(year: string, month: string, day: string): string | null {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/**
 * Read a timeline date as a calendar day. Slash dates stay ambiguous instead of
 * picking a month, and the result is not an instant that a timezone can shift.
 */
export function parseTimelineDate(input: string): ParsedTimelineDate {
  const source = (input || '').trim();
  if (!source) return { isoDate: null, ambiguous: false, source, note: 'Missing date.' };

  const iso = source.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    const isoDate = calendar(iso[1], iso[2], iso[3]);
    return isoDate
      ? { isoDate, ambiguous: false, source, note: 'Calendar date.' }
      : { isoDate: null, ambiguous: false, source, note: 'Not a real calendar date.' };
  }

  if (/^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/.test(source)) {
    return { isoDate: null, ambiguous: true, source, note: 'Month and day order is ambiguous, so this is not sorted as one day.' };
  }

  if (/^\d{4}$/.test(source)) {
    return { isoDate: null, ambiguous: true, source, note: 'A year alone is not a day.' };
  }

  const monthFirst = source.match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (monthFirst && MONTHS[monthFirst[1].toLowerCase()]) {
    const isoDate = calendar(monthFirst[3], MONTHS[monthFirst[1].toLowerCase()], monthFirst[2]);
    return isoDate
      ? { isoDate, ambiguous: false, source, note: 'Month name.' }
      : { isoDate: null, ambiguous: false, source, note: 'Not a real calendar date.' };
  }

  const dayFirst = source.match(/^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})$/);
  if (dayFirst && MONTHS[dayFirst[2].toLowerCase()]) {
    const isoDate = calendar(dayFirst[3], MONTHS[dayFirst[2].toLowerCase()], dayFirst[1]);
    return isoDate
      ? { isoDate, ambiguous: false, source, note: 'Month name.' }
      : { isoDate: null, ambiguous: false, source, note: 'Not a real calendar date.' };
  }

  return { isoDate: null, ambiguous: false, source, note: 'Unrecognized date.' };
}

/** Known calendar days sort first, as dates. Ambiguous and unknown dates sort after them, by the original text. */
export function compareTimelineDates(a: string, b: string): number {
  const left = parseTimelineDate(a);
  const right = parseTimelineDate(b);
  if (left.isoDate && right.isoDate) return left.isoDate.localeCompare(right.isoDate);
  if (left.isoDate) return -1;
  if (right.isoDate) return 1;
  return (a || '').localeCompare(b || '');
}
