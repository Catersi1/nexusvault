import type { DocumentData } from '../../types';

export type EntityProfile = {
  name: string;
  documents: Array<{ id: string; title: string }>;
  signals: Array<{ docTitle: string; category: string; value: string }>;
  timeline: Array<{ docTitle: string; date: string; event: string }>;
  locations: string[];
};

function mentions(value: string | undefined, key: string): boolean {
  return !!value && value.toLowerCase().includes(key);
}

/** Everything in the vault that names one entity. Matching is local text only. */
export function buildEntityProfile(documents: DocumentData[], name: string, aliases: string[] = []): EntityProfile {
  const keys = [name, ...aliases].map((item) => item.trim().toLowerCase()).filter((item) => item.length >= 2);
  const hit = (value: string | undefined) => keys.some((key) => mentions(value, key));
  const documentsHit: EntityProfile['documents'] = [];
  const signals: EntityProfile['signals'] = [];
  const timeline: EntityProfile['timeline'] = [];
  const locations = new Set<string>();

  for (const doc of documents) {
    const namedInDoc =
      hit(doc.textContent) ||
      hit(doc.title) ||
      (doc.entities || []).some((entity) => hit(entity.name)) ||
      (doc.manualSignals || []).some((signal) => hit(signal.value));
    if (namedInDoc) documentsHit.push({ id: doc.id, title: doc.title });
    for (const signal of doc.manualSignals || []) {
      if (hit(signal.value)) signals.push({ docTitle: doc.title, category: signal.category, value: signal.value });
    }
    for (const event of doc.timeline || []) {
      if (hit(event.event) || hit(event.location)) {
        timeline.push({ docTitle: doc.title, date: event.date, event: event.event });
      }
    }
    for (const location of doc.locations || []) {
      if (hit(location.name)) locations.add(location.name);
    }
  }

  return { name, documents: documentsHit, signals, timeline, locations: [...locations] };
}
