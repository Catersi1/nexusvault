/** Index of a whole name, not a piece of a longer word. */
export function indexOfWholeName(text: string, name: string): number {
  const source = text || '';
  const needle = name.trim().toLowerCase();
  if (needle.length < 2) return -1;
  const lower = source.toLowerCase();
  let from = 0;
  while (from < lower.length) {
    const index = lower.indexOf(needle, from);
    if (index < 0) return -1;
    const before = index === 0 ? '' : lower[index - 1];
    const after = lower[index + needle.length] || '';
    const boundary = (char: string) => char === '' || !/[a-z0-9]/i.test(char);
    if (boundary(before) && boundary(after)) return index;
    from = index + needle.length;
  }
  return -1;
}

export type CooccurrenceSpan = { start: number; end: number; evidence: string };

/**
 * Both names must appear as whole words, with at most `gap` characters between them.
 * The evidence string is the exact slice of the source that covers both names.
 */
function sentenceSpans(text: string): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = [];
  const marks = /[.!?]+/g;
  let start = 0;
  let mark: RegExpExecArray | null;
  while ((mark = marks.exec(text)) !== null) {
    const word = (text.slice(0, mark.index).match(/[A-Za-z]+$/) || [''])[0];
    if (word.length === 1 || /^[A-Z]{2,3}$/.test(word) || /^(dr|mr|ms|mrs|prof|inc|ltd|jr|sr|st)$/i.test(word)) {
      continue;
    }
    const end = mark.index + mark[0].length;
    if (end > start) spans.push({ start, end });
    start = end;
    while (text[start] === ' ' || text[start] === '\n') start += 1;
  }
  if (start < text.length) spans.push({ start, end: text.length });
  return spans;
}

/** Exact sentences that contain one of the names as a whole word. A new line starts a new sentence. */
export function sentencesContaining(text: string, names: string[]): Array<{ sentence: string; start: number }> {
  const source = text || '';
  const needles = names.map((name) => name.trim()).filter((name) => name.length >= 2);
  const found: Array<{ sentence: string; start: number }> = [];
  let lineStart = 0;
  for (let index = 0; index <= source.length; index += 1) {
    if (index !== source.length && source[index] !== '\n') continue;
    let start = lineStart;
    let end = index;
    while (source[start] === ' ' || source[start] === '\r') start += 1;
    while (end > start && (source[end - 1] === ' ' || source[end - 1] === '\r')) end -= 1;
    if (end > start) {
      const piece = source.slice(start, end);
      for (const span of sentenceSpans(piece)) {
        const sentence = piece.slice(span.start, span.end);
        if (needles.some((name) => indexOfWholeName(sentence, name) >= 0)) {
          found.push({ sentence, start: start + span.start });
        }
      }
    }
    lineStart = index + 1;
  }
  return found;
}

/** Both names must be whole words in the same sentence. The evidence is that sentence, unchanged. */
export function cooccurrenceSpan(text: string, left: string, right: string): CooccurrenceSpan | null {
  const source = text || '';
  for (const span of sentenceSpans(source)) {
    const sentence = source.slice(span.start, span.end);
    if (indexOfWholeName(sentence, left) < 0 || indexOfWholeName(sentence, right) < 0) continue;
    return { start: span.start, end: span.end, evidence: sentence };
  }
  return null;
}
