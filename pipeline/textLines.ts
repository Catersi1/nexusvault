export type PdfTextItem = { str?: string; transform?: number[]; hasEOL?: boolean };

/** Keep pdf.js text items on their own lines instead of joining the whole page with spaces. */
export function textItemsToLines(items: PdfTextItem[] | null | undefined): string {
  const lines: string[] = [];
  let line = '';
  let lastY: number | null = null;
  for (const item of items || []) {
    const str = typeof item?.str === 'string' ? item.str : '';
    if (!str) continue;
    const y = Number(item.transform?.[5]);
    const yChanged = lastY != null && Number.isFinite(y) && Math.abs(lastY - y) > 2;
    if (yChanged && line) {
      lines.push(line.trimEnd());
      line = '';
    }
    if (line && !line.endsWith(' ') && !str.startsWith(' ')) line += ' ';
    line += str;
    if (item.hasEOL) {
      lines.push(line.trimEnd());
      line = '';
      lastY = null;
      continue;
    }
    if (Number.isFinite(y)) lastY = y;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines.join('\n');
}
