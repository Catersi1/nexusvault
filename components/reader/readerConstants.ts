import type { ManualSignal, PoliticalLean } from '../../types';

export const SIGNAL_CATEGORIES: ManualSignal['category'][] = ['Person', 'Entity', 'Location', 'Publisher', 'Author', 'Document', 'Official Record', 'Topic'];

/** Saturated fills + ring/glow so dots stay vivid on amber auto-detect rows and dark UI. */
export const LEAN_MARKER_CLASS: Record<Exclude<PoliticalLean, 'None'>, string> = {
  Left: 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.9)] ring-1 ring-white/90 dark:ring-slate-950/80',
  Center: 'bg-slate-300 dark:bg-slate-400 shadow-[0_0_5px_rgba(148,163,184,0.85)] ring-1 ring-white/90 dark:ring-slate-950/80',
  Right: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)] ring-1 ring-white/90 dark:ring-slate-950/80',
};
