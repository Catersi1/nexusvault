/**
 * Analysis tab signals:
 *
 * **Valence** (Positive / Negative / Neutral): subject stances + verdict + positive/negative lexicon on summary text.
 *
 * **Political framing** (Left ↔ Right): Reader tags (author + publisher lean) + Analysis document Bias +
 * optional `POLITICAL_*_LEXICON` hits on the same summary text (includes analyst summary when that is the active overview).
 *
 * Edit lexicons and `CURATED_WEIGHT_*` / `POLITICAL_CURATED_WEIGHT` below to tune behavior.
 */

import type { DocumentData, PoliticalLean } from '../types';

/** English + common Philippine political / news vocabulary (extend as needed). */
export const SENTIMENT_POSITIVE_LEXICON: string[] = [
  'progress',
  'improved',
  'resolved',
  'cooperate',
  'alignment',
  'favorable',
  'benefit',
  'opportunity',
  'strength',
  'support',
  'stabilize',
  'compliance',
  'growth',
  'success',
  // Tagalog / Filipino (add more for your corpus)
  'tagumpay',
  'pagbabago',
  'suporta',
  'tulong',
  'pag-unlad',
  'maayos',
  'kapayapaan',
  'pagsulong',
];

export const SENTIMENT_NEGATIVE_LEXICON: string[] = [
  'risk',
  'fraud',
  'violat',
  'breach',
  'failure',
  'collapse',
  'sanction',
  'launder',
  'conflict',
  'threat',
  'violence',
  'instability',
  'deficit',
  'loss',
  'corrupt',
  'crime',
  // Tagalog / Filipino
  'korapsyon',
  'iskandalo',
  'kontrobersya',
  'pandaraya',
  'karahasan',
  'banta',
  'abuso',
  'suhol',
];

/** When you have curated subject stances, how much they weigh vs summary keywords (0–1). */
const CURATED_WEIGHT_BASE = 0.45;
const CURATED_WEIGHT_PER_SUBJECT = 0.08;
const CURATED_WEIGHT_CAP = 0.82;

/** Curated author/publisher/bias vs summary-axis keywords (0–1). Higher = trust tags more. */
const POLITICAL_CURATED_WEIGHT = 0.58;

/** Optional: words in summary text that nudge the Left ↔ Right axis (edit for your corpus). */
export const POLITICAL_LEFT_LEXICON: string[] = [
  'left',
  'leftist',
  'left-wing',
  'progressive',
  'liberal',
  'socialist',
  'socialismo',
  'makakaliwa',
  'radikal',
  'reformist',
  'labor',
  'union',
  'welfare',
];

export const POLITICAL_RIGHT_LEXICON: string[] = [
  'right',
  'rightist',
  'right-wing',
  'conservative',
  'konserbatibo',
  'reaksyonaryo',
  'traditional',
  'nationalist',
  'free market',
  'deregulation',
];

export type SentimentSourceKind = 'summary_lexicon' | 'curated_subjects' | 'blended' | 'none';

export type PoliticalFramingLabel = 'Left-leaning' | 'Center / mixed' | 'Right-leaning' | 'Uncurated';

export type PoliticalFramingResult = {
  /** −1 = rightward framing … +1 = leftward framing (curated + summary keywords). */
  score: number;
  label: PoliticalFramingLabel;
  /**
   * Strength toward the **left** pole (0 = fully right-leaning … 100 = fully left-leaning).
   * UI maps this to screen position as `100 - percent` so **Left** sits on the **left** of the bar.
   */
  percent: number;
  detail: string;
};

export type DocumentSentimentResult = {
  score: number;
  label: 'Negative' | 'Neutral' | 'Positive';
  explanation: string;
  reasonSummary: string;
  sourceKind: SentimentSourceKind;
  /** Short note for UI, e.g. how curated data was used */
  sourceDetail: string;
  /** Ideological axis: author/publisher lean + document bias + summary (incl. analyst write-up). */
  politicalFraming: PoliticalFramingResult;
};

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function leanToAxisScore(l: PoliticalLean | undefined): number | null {
  if (l === undefined || l === 'None') return null;
  if (l === 'Left') return 1;
  if (l === 'Right') return -1;
  return 0;
}

function lexicalPoliticalAxis(text: string | undefined | null): { score: number; leftHits: number; rightHits: number } {
  const raw = (text || '').toLowerCase();
  if (!raw.trim()) return { score: 0, leftHits: 0, rightHits: 0 };
  let leftHits = 0;
  let rightHits = 0;
  for (const w of POLITICAL_LEFT_LEXICON) {
    const m = raw.match(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'));
    if (m) leftHits += m.length;
  }
  for (const w of POLITICAL_RIGHT_LEXICON) {
    const m = raw.match(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'));
    if (m) rightHits += m.length;
  }
  const t = leftHits + rightHits;
  if (!t) return { score: 0, leftHits: 0, rightHits: 0 };
  const score = clamp((leftHits - rightHits) / t, -1, 1);
  return { score, leftHits, rightHits };
}

/**
 * Weighted blend of **Reader** tags: author lean, publisher lean, and **Analysis** document bias.
 */
function computeCuratedPoliticalFraming(doc: DocumentData): {
  score: number;
  lines: string[];
} | null {
  const weighted: { s: number; w: number; line: string }[] = [];
  const au = leanToAxisScore(doc.authorPoliticalLean);
  if (au !== null) {
    const name = (doc.author || '').trim();
    weighted.push({
      s: au,
      w: 0.52,
      line: `Author${name ? ` (${name})` : ''}: ${doc.authorPoliticalLean}`,
    });
  }
  const pub = leanToAxisScore(doc.publisherPoliticalLean);
  if (pub !== null) {
    const name = (doc.publisher || '').trim();
    weighted.push({
      s: pub,
      w: 0.3,
      line: `Publisher${name ? ` (${name})` : ''}: ${doc.publisherPoliticalLean}`,
    });
  }
  const db = leanToAxisScore(doc.docBias);
  if (db !== null) {
    weighted.push({
      s: db,
      w: 0.35,
      line: `Document bias (Analysis): ${doc.docBias}`,
    });
  }
  if (weighted.length === 0) return null;
  const tw = weighted.reduce((a, x) => a + x.w, 0);
  const score = weighted.reduce((a, x) => a + x.s * x.w, 0) / tw;
  return { score: clamp(score, -1, 1), lines: weighted.map((x) => x.line) };
}

/**
 * Left ↔ Right **framing** (separate from valence). Uses tagged leans + words in `summaryText`
 * (AI overview, analyst summary, or extracted text — whatever is passed in).
 */
export function computePoliticalFraming(doc: DocumentData, summaryText: string): PoliticalFramingResult {
  const trimmed = (summaryText || '').trim();
  const curated = computeCuratedPoliticalFraming(doc);
  const { score: lexScore, leftHits, rightHits } = lexicalPoliticalAxis(trimmed);
  const hasLex = leftHits + rightHits > 0;
  const analystNote = (doc.manualSummary || '').trim().length >= 40;

  if (!curated && !hasLex) {
    return {
      score: 0,
      label: 'Uncurated',
      percent: 50,
      detail:
        'Set author/publisher political lean in the Reader, document Bias in Analysis below, and/or write an analyst summary — axis keywords in that text then nudge this meter.',
    };
  }

  let score: number;
  if (curated && hasLex) {
    score = clamp(
      POLITICAL_CURATED_WEIGHT * curated.score + (1 - POLITICAL_CURATED_WEIGHT) * lexScore,
      -1,
      1
    );
  } else if (curated) {
    score = curated.score;
  } else {
    score = lexScore;
  }

  const label: PoliticalFramingLabel =
    score > 0.22 ? 'Left-leaning' : score < -0.22 ? 'Right-leaning' : 'Center / mixed';
  const percent = Math.round(((score + 1) / 2) * 100);

  const bits: string[] = [];
  if (curated) bits.push(`Tagged: ${curated.lines.join(' · ')}`);
  if (hasLex) bits.push(`Summary keywords (L ${leftHits} / R ${rightHits})`);
  if (analystNote) bits.push('Long analyst summary is included in the keyword scan');
  const detail = bits.join('. ') + '.';

  return { score, label, percent, detail };
}

function lexicalSentimentFromText(text: string | undefined | null): {
  score: number;
  label: 'Negative' | 'Neutral' | 'Positive';
  positiveMatches: string[];
  negativeMatches: string[];
} {
  const raw = (text || '').toLowerCase();
  if (!raw.trim()) {
    return { score: 0, label: 'Neutral', positiveMatches: [], negativeMatches: [] };
  }
  let posHits = 0;
  let negHits = 0;
  const positiveMatches: string[] = [];
  const negativeMatches: string[] = [];
  for (const w of SENTIMENT_POSITIVE_LEXICON) {
    const m = raw.match(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'));
    if (m) {
      posHits += m.length;
      positiveMatches.push(w);
    }
  }
  for (const w of SENTIMENT_NEGATIVE_LEXICON) {
    const m = raw.match(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'));
    if (m) {
      negHits += m.length;
      negativeMatches.push(w);
    }
  }
  const total = posHits + negHits;
  if (!total) {
    return { score: 0, label: 'Neutral', positiveMatches: [], negativeMatches: [] };
  }
  const rawScore = (posHits - negHits) / total;
  const score = clamp(rawScore, -1, 1);
  const label: 'Negative' | 'Neutral' | 'Positive' =
    score > 0.15 ? 'Positive' : score < -0.15 ? 'Negative' : 'Neutral';
  return { score, label, positiveMatches, negativeMatches };
}

type CuratedSlice = {
  score: number;
  /** Number of subjects that contributed a non-neutral stance */
  stanceCount: number;
  proFriend: number;
  opposition: number;
  verdictDelta: number;
};

function computeCuratedSlice(doc: DocumentData): CuratedSlice {
  let sum = 0;
  let stanceCount = 0;
  let proFriend = 0;
  let opposition = 0;
  for (const s of doc.manualSignals || []) {
    const b = (s.bias || '').trim();
    if (b === 'Pro' || b === 'Friend') {
      sum += 1;
      stanceCount += 1;
      proFriend += 1;
    } else if (b === 'Opposition') {
      sum -= 1;
      stanceCount += 1;
      opposition += 1;
    }
  }
  let score = 0;
  if (stanceCount > 0) {
    score = sum / stanceCount;
  }

  let verdictDelta = 0;
  const v = doc.verdictSlant;
  if (v === 'Innocent') verdictDelta += 0.35;
  else if (v === 'Guilty') verdictDelta -= 0.35;

  if (stanceCount > 0) {
    score = clamp(score + verdictDelta * 0.4, -1, 1);
  } else if (verdictDelta !== 0) {
    score = clamp(verdictDelta, -1, 1);
  }

  return { score, stanceCount, proFriend, opposition, verdictDelta };
}

function lexicalExplanation(
  label: 'Negative' | 'Neutral' | 'Positive',
  positiveMatches: string[],
  negativeMatches: string[]
): { explanation: string; reasonSummary: string } {
  const citedTerms = (
    label === 'Positive'
      ? positiveMatches
      : label === 'Negative'
        ? negativeMatches
        : [...negativeMatches.slice(0, 2), ...positiveMatches.slice(0, 2)]
  )
    .filter((term, index, arr) => arr.indexOf(term) === index)
    .slice(0, 4);

  const explanation =
    label === 'Positive'
      ? 'Summary language is tilted toward stability, cooperation, or improvement.'
      : label === 'Negative'
        ? 'Summary language is tilted toward risk, conflict, or adverse events.'
        : 'Positive and negative cues roughly balance out in the summary.';

  const reasonSummary =
    label === 'Positive'
      ? `Keyword matches in the summary suggest a positive tilt${citedTerms.length ? ` (e.g. ${citedTerms.join(', ')})` : ''}. This is a rough heuristic — not true NLP of Filipino politics.`
      : label === 'Negative'
        ? `Keyword matches in the summary suggest a negative tilt${citedTerms.length ? ` (e.g. ${citedTerms.join(', ')})` : ''}. Add subject stances in Analysis for curated context.`
        : `Few strong valence keywords in the summary${citedTerms.length ? `; mixed cues include ${citedTerms.join(', ')}` : ''}. Use subject stances (Pro / Opposition) to steer the score.`;

  return { explanation, reasonSummary };
}

/**
 * Full-document sentiment: blends **summary text** keyword scan with **curated** Analysis fields:
 * subject **Stance** (Pro, Opposition, Friend, Neutral) and **Verdict** (Innocent / Guilty / Neutral).
 */
export function computeDocumentSentiment(doc: DocumentData, summaryText: string): DocumentSentimentResult {
  const trimmed = (summaryText || '').trim();
  const politicalFraming = computePoliticalFraming(doc, summaryText);
  const lex = lexicalSentimentFromText(trimmed);
  const cur = computeCuratedSlice(doc);

  const hasCuratedStances = cur.stanceCount > 0;
  const hasVerdictOnly = !hasCuratedStances && (doc.verdictSlant === 'Innocent' || doc.verdictSlant === 'Guilty');
  const hasCurated = hasCuratedStances || hasVerdictOnly;

  if (!trimmed && !hasCurated) {
    return {
      score: 0,
      label: 'Neutral',
      explanation: 'No summary text and no subject stances or verdict to analyze.',
      reasonSummary:
        'Curate subjects (stance: Pro / Opposition / Friend) and set Verdict in Analysis, or add a summary so keyword heuristics can run.',
      sourceKind: 'none',
      sourceDetail: 'No valence inputs — political framing may still use Reader author/publisher tags.',
      politicalFraming,
    };
  }

  if (!trimmed && hasCurated) {
    const score = cur.score;
    const label: 'Negative' | 'Neutral' | 'Positive' =
      score > 0.15 ? 'Positive' : score < -0.15 ? 'Negative' : 'Neutral';
    const parts: string[] = [];
    if (cur.stanceCount > 0) {
      parts.push(
        `${cur.proFriend} Pro/Friend and ${cur.opposition} Opposition subject(s) (average stance drives this score).`
      );
    }
    if (doc.verdictSlant === 'Innocent') parts.push('Verdict: Innocent (slight positive nudge).');
    if (doc.verdictSlant === 'Guilty') parts.push('Verdict: Guilty (slight negative nudge).');
    return {
      score,
      label,
      explanation: 'Based only on curated Analysis data — no summary text to scan.',
      reasonSummary: parts.join(' ') || 'Curated signals from this document.',
      sourceKind: 'curated_subjects',
      sourceDetail: 'Subjects + verdict (no summary text)',
      politicalFraming,
    };
  }

  const alpha = hasCurated
    ? clamp(CURATED_WEIGHT_BASE + cur.stanceCount * CURATED_WEIGHT_PER_SUBJECT, 0.25, CURATED_WEIGHT_CAP)
    : 0;
  const blended = hasCurated ? alpha * cur.score + (1 - alpha) * lex.score : lex.score;
  const score = clamp(blended, -1, 1);
  const label: 'Negative' | 'Neutral' | 'Positive' =
    score > 0.15 ? 'Positive' : score < -0.15 ? 'Negative' : 'Neutral';

  const lexExplain = lexicalExplanation(lex.label, lex.positiveMatches, lex.negativeMatches);

  if (!hasCurated) {
    return {
      score,
      label,
      explanation: lexExplain.explanation,
      reasonSummary: `${lexExplain.reasonSummary} Political framing blends author/publisher tags (Reader) + document bias + summary text — see below.`,
      sourceKind: 'summary_lexicon',
      sourceDetail: 'Valence: summary keywords. Framing: tags + axis words in same summary text.',
      politicalFraming,
    };
  }

  const curatedBit =
    cur.stanceCount > 0
      ? `Subject stances: ${cur.proFriend} Pro/Friend, ${cur.opposition} Opposition (${Math.round(alpha * 100)}% weight vs summary keywords).`
      : `Verdict (${doc.verdictSlant}) nudges the score together with summary keywords.`;

  return {
    score,
    label,
    explanation: lexExplain.explanation,
    reasonSummary: `${curatedBit} ${lexExplain.reasonSummary} Framing (Left↔Right) uses your author/publisher/bias tags plus words in the analyst or AI summary.`,
    sourceKind: 'blended',
    sourceDetail: 'Blended valence: subjects/verdict + summary. Framing: tags + political lexicon on summary.',
    politicalFraming,
  };
}
