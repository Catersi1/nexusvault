import type { CaseLogic, DocumentData } from '../types';

/** Markdown report from the vault. It does not include PDF bytes or call a network. */
export function buildInvestigationReport(documents: DocumentData[], logic: CaseLogic): string {
  const lines: string[] = ['# Investigation report', ''];

  if (logic.hypothesis.trim()) {
    lines.push('## Hypothesis', '', logic.hypothesis.trim(), '');
  }
  if ((logic.notes || '').trim()) {
    lines.push('## Case file', '', (logic.notes || '').trim(), '');
  }
  if (logic.aiHypothesis.trim()) {
    lines.push('## Model hypothesis', '', logic.aiHypothesis.trim(), '');
  }
  if (logic.facts.length > 0) {
    lines.push('## Facts', '', ...logic.facts.map((fact) => `- ${fact}`), '');
  }
  if (logic.actors.length > 0) {
    lines.push('## Actors', '', ...logic.actors.map((actor) => `- ${actor}`), '');
  }

  lines.push('## Documents', '');
  const visible = documents.filter((doc) => parseFloat(doc.size) !== 0);
  if (visible.length === 0) lines.push('No documents in the vault.', '');

  for (const doc of visible) {
    lines.push(`### ${doc.title}`, '');
    if (doc.date) lines.push(`- Date: ${doc.date}`);
    if (doc.author) lines.push(`- Author: ${doc.author}`);
    if (doc.publisher) lines.push(`- Publisher: ${doc.publisher}`);
    if (doc.entities.length > 0) {
      lines.push(`- Entities: ${doc.entities.map((entity) => `${entity.name} (${entity.type})`).join(', ')}`);
    }
    if (doc.locations.length > 0) {
      lines.push(`- Locations: ${doc.locations.map((location) => location.name).join(', ')}`);
    }
    if (doc.timeline.length > 0) {
      lines.push('- Timeline:');
      for (const event of doc.timeline) {
        lines.push(`  - ${event.date}: ${event.event}`);
      }
    }
    const text = (doc.textContent || '').trim().slice(0, 1200);
    if (text) lines.push('', text);
    lines.push('');
  }

  lines.push('Generated on this machine from the vault. PDF files are not included.');
  return lines.join('\n');
}
