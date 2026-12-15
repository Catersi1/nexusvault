import type { ProjectState, WikiProfile } from '../types'
import { entityKey } from './entityClean'
import { currentTitle, levelLabel, titlesByName, titleWithDates, type TitleFinding } from './titles'

/**
 * The verification level of a whole profile, on the same ladder as everything else in the app:
 *   0 — suggested: built from outside sources (Wikipedia, an API) or nothing checked yet
 *   1 — read from the user's own documents, automatically, not human-checked
 *   2 — a person has read and confirmed it
 * The level is derived, never stored, so it cannot go stale when a bio is rewritten or a title is
 * confirmed.
 */
export type DataLevel = 0 | 1 | 2

export interface DataLabel {
  level: DataLevel
  /** What the item is: a bio, a title, a relationship. */
  what: string
  /** Where it came from, in words a person can check. */
  from: string
  /** A link to the outside origin, when there is one. */
  url?: string
  /** The sentence or note backing it, when there is one. */
  quote?: string
}

/** Where an automatic bio says it came from. A recorded model is named; an older page does not claim a local model. */
export function bioFromModel(profile: Pick<WikiProfile, 'bioModel'>): string {
  const who = profile.bioModel?.trim()
  return who ? `written by ${who} from your documents` : 'written from your documents'
}

/** The chip under a summary. A person, the named model, or the documents when the writer was not recorded. */
export function summaryCredit(profile: Pick<WikiProfile, 'bioSource' | 'bioModel'>): string {
  if (profile.bioSource === 'human') return 'written by a person'
  const who = profile.bioModel?.trim()
  return who ? `summary written by ${who}` : 'summary written from your documents'
}

/** The same credit as a sentence on a printed page. */
export function summaryCreditSentence(profile: Pick<WikiProfile, 'bioSource' | 'bioModel'>): string {
  if (profile.bioSource === 'human') return 'Summary written by a person.'
  const who = profile.bioModel?.trim()
  return who ? `Summary written by ${who}.` : 'Summary written from your documents.'
}

/** The level of one piece of profile data. */
export function dataLevel(profile: WikiProfile, findings: TitleFinding[]): DataLevel {
  if (profile.verifiedAt || profile.bioSource === 'human') return 2
  const hasVerified = findings.some((finding) => finding.level === 2)
  if (hasVerified) return 2
  const hasDocument = findings.some((finding) => finding.level === 1) || Boolean(profile.bio)
  if (hasDocument) return 1
  if (findings.length > 0) return 0
  return 0
}

/** Every piece of data on a page, labelled with its level and where it came from. */
export function dataLabels(profile: WikiProfile, findings: TitleFinding[]): DataLabel[] {
  const labels: DataLabel[] = []
  if (profile.bio) {
    labels.push({
      level: profile.bioSource === 'human' ? 2 : 1,
      what: 'Bio',
      from: profile.bioSource === 'human' ? 'written by a person' : bioFromModel(profile),
    })
  }
  for (const finding of [...findings].sort((a, b) => b.level - a.level)) {
    labels.push({
      level: finding.level,
      what: `Title: ${titleWithDates(finding)}`,
      from:
        finding.origin?.kind === 'wikipedia'
          ? `suggested by Wikipedia's “${finding.origin.title}”`
          : finding.origin?.kind === 'api'
            ? `suggested by the API entry “${finding.origin.title}”`
            : `read from ${finding.docName}`,
      url: finding.origin?.url,
      quote: finding.quote,
    })
  }
  if (profile.verifiedAt) {
    labels.push({
      level: 2,
      what: 'Page review',
      from: `confirmed by ${profile.verifiedBy?.trim() || 'a person'} on ${new Date(profile.verifiedAt).toLocaleDateString()}`,
    })
  }
  return labels
}

/** The one line shown on a card: the page's level and what it rests on. */
export function levelSummary(labels: DataLabel[]): string {
  if (labels.length === 0) return 'level 0 · nothing recorded yet'
  let worst: DataLevel = 2
  let best: DataLevel = 0
  for (const label of labels) {
    if (label.level < worst) worst = label.level
    if (label.level > best) best = label.level
  }
  if (worst === best) return `level ${worst} · ${levelLabel(worst)}`
  return `level ${worst}–${best} · some of this page is ${levelLabel(worst)}`
}

/** How many items on a page are still unverified suggestions. */
export function suggestedCount(labels: DataLabel[]): number {
  return labels.filter((label) => label.level === 0).length
}

/** The findings that belong to one profile, newest first. */
export function findingsForProfile(findings: TitleFinding[], profile: WikiProfile): TitleFinding[] {
  const key = entityKey(profile.name)
  if (!key) return []
  return titlesByName(findings).get(key) ?? []
}

/**
 * Whether a profile should get an automatic outside suggestion pass. Once per page: the marker is
 * written when the pass runs, so opening the tab repeatedly does not fetch the same article again.
 */
export function needsSuggestionPass(profile: WikiProfile, findings: TitleFinding[]): boolean {
  if (profile.suggestedAt) return false
  // A page a person has already confirmed needs no suggestions.
  if (profile.verifiedAt) return false
  return findings.every((finding) => finding.level > 0)
}

/** The title line for a page header: what a person set, else what the findings say. */
export function titleLineFor(profile: WikiProfile, findings: TitleFinding[]): string | undefined {
  if (profile.title) return profile.title
  const current = currentTitle(findings)
  return current ? titleWithDates(current) : undefined
}

/** A readable dump of a page's data labels, used by the published wiki and the export. */
export function labelLines(project: ProjectState, profile: WikiProfile): string[] {
  const findings = findingsForProfile(project.titleFindings ?? [], profile)
  return dataLabels(profile, findings).map((label) => {
    const origin = label.url ? ` — ${label.url}` : ''
    return `[level ${label.level}] ${label.what}: ${label.from}${origin}`
  })
}
