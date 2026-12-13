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
export function cooccurrenceSpan(text: string, left: string, right: string, gap = 240): CooccurrenceSpan | null {
  const source = text || '';
  const a = indexOfWholeName(source, left);
  const b = indexOfWholeName(source, right);
  if (a < 0 || b < 0) return null;
  const aEnd = a + left.trim().length;
  const bEnd = b + right.trim().length;
  const start = Math.min(a, b);
  const end = Math.max(aEnd, bEnd);
  const between = Math.min(Math.abs(a - bEnd), Math.abs(b - aEnd));
  if (between > gap) return null;
  const evidence = source.slice(start, end);
  if (!evidence.toLowerCase().includes(left.trim().toLowerCase()) || !evidence.toLowerCase().includes(right.trim().toLowerCase())) {
    return null;
  }
  return { start, end, evidence };
}
