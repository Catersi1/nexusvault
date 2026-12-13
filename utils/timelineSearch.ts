export type TimelineSearchFields = {
  date: string;
  event: string;
  location?: string;
  userNotes?: string;
  docTitle?: string;
};

/** Local timeline filter. An empty query returns every event. */
export function filterTimelineEvents<T extends TimelineSearchFields>(events: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return events;
  return events.filter((event) =>
    [event.date, event.event, event.location, event.userNotes, event.docTitle]
      .filter((part) => part && part.trim())
      .join('\n')
      .toLowerCase()
      .includes(q)
  );
}
