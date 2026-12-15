import type { ProjectState, WikiProfile } from '../types'
import { entityKey } from './entityClean'
import { currentTitle, titleWithDates, titlesByName } from './titles'
import { uid } from './workspace'

/** Suggested titles offered in the Analytics tagging box. */
export const PERSON_TITLE_SUGGESTIONS = [
  'Author',
  'President',
  'Owner',
  'Founder',
  'CEO',
  'Editor',
  'Witness',
  'Contractor',
  'Client',
  'Vendor',
  'Buyer',
  'Seller',
  'Employee',
  'Manager',
  'Director',
  'Investor',
  'Attorney',
  'Accountant',
  'Journalist',
  'Officer',
  'Agent',
  'Recipient',
  'Contact',
  'Executor',
  'Beneficiary',
]

/**
 * The title known for a person. The vault-wide directory wins, then the wiki profile,
 * so tagging in Analytics or on a profile both resolve to the same answer.
 */
export function titleForPerson(project: ProjectState, name: string): string | undefined {
  const key = entityKey(name)
  if (!key) return undefined
  const tagged = project.peopleTitles?.[key]
  if (tagged) return tagged
  const profile = project.wikis.find((entry) => entityKey(entry.name) === key)
  if (profile?.title) return profile.title
  // Nothing a person set: fall back to what the documents say, newest first.
  const found = titlesByName(project.titleFindings ?? []).get(key)
  return found ? titleWithDates(currentTitle(found) ?? found[0]) : undefined
}

/** Every known title, keyed by normalized name — used to auto-label people in new documents. */
export function titlesByKey(project: ProjectState): Map<string, string> {
  const map = new Map<string, string>()
  for (const profile of project.wikis) {
    const key = entityKey(profile.name)
    if (profile.title && key) map.set(key, profile.title)
  }
  for (const [key, title] of Object.entries(project.peopleTitles ?? {})) {
    if (title) map.set(key, title)
  }
  return map
}

/**
 * Assign a title to a person: records it in the directory (so future documents tag
 * themselves) and creates or updates the person's wiki profile. An empty title clears it.
 */
export function tagPerson(project: ProjectState, name: string, title: string): ProjectState {
  const clean = name.trim()
  const key = entityKey(clean)
  if (!clean || !key) return project
  const value = title.trim()

  const peopleTitles = { ...(project.peopleTitles ?? {}) }
  if (value) peopleTitles[key] = value
  else delete peopleTitles[key]

  const existing = project.wikis.find((profile) => entityKey(profile.name) === key)
  let wikis = project.wikis
  if (existing) {
    wikis = project.wikis.map((profile) =>
      profile === existing
        ? { ...profile, title: value || undefined, lastUpdated: new Date().toISOString() }
        : profile,
    )
  } else if (value) {
    const profile: WikiProfile = {
      id: uid(),
      name: clean,
      category: 'Person',
      bio: '',
      keySignals: [],
      relationships: [],
      supportingDocIds: [],
      lastUpdated: new Date().toISOString(),
      valuation: 0,
      title: value,
    }
    wikis = [profile, ...project.wikis]
  }

  return { ...project, peopleTitles, wikis, updatedAt: new Date().toISOString() }
}
