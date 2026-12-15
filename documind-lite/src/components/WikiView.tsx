import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { askLocal, downloadJson, downloadText, entityIndex, uid } from '../lib/workspace'
import { entityKey } from '../lib/entityClean'
import { deriveLinks } from '../lib/entityLinks'
import {
  RELATIONSHIP_KINDS,
  inverseRelationship,
  makeRelationship,
  relationshipEvidence,
  relationshipPhrase,
  relationshipVerb,
  sameRelationship,
} from '../lib/relationships'
import { PERSON_TITLE_SUGGESTIONS, tagPerson, titleForPerson } from '../lib/people'
import {
  buildTitlePrompt,
  currentTitle,
  entitiesForTitles,
  evidenceFor,
  fetchArticleText,
  levelLabel,
  mergeFindings,
  parseTitleResponse,
  scanTitles,
  suggestTitlesFromArticle,
  titleWithDates,
  titlesByName,
  type TitleFinding,
} from '../lib/titles'
import { parseJson } from '../lib/ollama'
import {
  dataLabels,
  findingsForProfile,
  levelSummary,
  needsSuggestionPass,
  suggestedCount,
  summaryCredit,
  summaryCreditSentence,
  type DataLabel,
} from '../lib/labels'
import { buildLiveWikiUrl, encodeWikiSnapshot, wikiSnapshotFromLocation } from '../lib/share'
import { revisionDiffers, revisionLabel, revisionSource, revisionToPatch, recordRevision } from '../lib/revisions'
import { loadRevisions as listRevisions, type WikiRevision } from '../lib/vault'
import { bioContext, mentionedWith, pagesNeedingBio } from '../lib/wiki'
import { askWiki, type WikiAnswer } from '../lib/askWiki'
import { parserStatusName } from '../lib/providers'
import type {
  ProjectState,
  WikiProfile,
  WikiRelationship,
  WorkspaceDoc,
  WorkspaceSettings,
} from '../types'

interface Props {
  docs: WorkspaceDoc[]
  project: ProjectState
  setProject: React.Dispatch<React.SetStateAction<ProjectState>>
  settings: WorkspaceSettings
  focusEntity?: string
}

const CATEGORIES = ['Person', 'Organization', 'Place', 'Event', 'Other']

export function WikiView({ docs, project, setProject, settings, focusEntity }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [newName, setNewName] = useState('')
  const [newCategory, setNewCategory] = useState('Person')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editCategory, setEditCategory] = useState('Person')
  const [editBio, setEditBio] = useState('')
  const [editSignals, setEditSignals] = useState('')
  const [editValuation, setEditValuation] = useState(0)
  const [editVerifiedBy, setEditVerifiedBy] = useState('')
  const [editTitle, setEditTitle] = useState('')
  const [titleDrafts, setTitleDrafts] = useState<Record<string, string>>({})
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [relationshipTarget, setRelationshipTarget] = useState('')
  const [relationshipKindId, setRelationshipKindId] = useState('works-for')
  const [relationshipNotes, setRelationshipNotes] = useState('')
  /** Feedback for the relationship form, so pressing Add always produces a visible result. */
  const [relationshipNotice, setRelationshipNotice] = useState('')
  const [relationshipFor, setRelationshipFor] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [writeUp, setWriteUp] = useState<{ done: number; total: number; current?: string; skipped?: number } | null>(
    null,
  )
  const writeUpStop = useRef(false)
  const skippedRef = useRef(0)
  const [askQuery, setAskQuery] = useState('')
  const [askResult, setAskResult] = useState<WikiAnswer | null>(null)
  const [askBusy, setAskBusy] = useState(false)
  const [askError, setAskError] = useState('')
  const [titleBusy, setTitleBusy] = useState<{ done: number; total: number; current: string } | null>(null)
  const [titleNote, setTitleNote] = useState('')
  const titleStop = useRef(false)

  /**
   * Suggest titles from the entity's Wikipedia article. This is the only place an outside source is
   * used, and everything it produces is marked level 0 — "suggested" — carrying the article it came
   * from, because neither the model nor a person has verified it.
   */
  const suggestFromWikipedia = async (name: string) => {
    setTitleNote(`Reading Wikipedia for ${name}…`)
    try {
      const article = await fetchArticleText(name)
      if (!article) {
        setTitleNote(`No Wikipedia article found for ${name}.`)
        return
      }
      const suggestions = suggestTitlesFromArticle({ entity: name, article })
      if (suggestions.length === 0) {
        setTitleNote(`Wikipedia's article “${article.title}” does not state a title for ${name}.`)
        return
      }
      setProject((prev) => ({
        ...prev,
        titleFindings: mergeFindings(prev.titleFindings ?? [], suggestions),
        updatedAt: new Date().toISOString(),
      }))
      setTitleNote(
        `${suggestions.length} suggested title${suggestions.length === 1 ? '' : 's'} from Wikipedia's “${article.title}” — level 0, nobody has verified them.`,
      )
    } catch {
      setTitleNote('Wikipedia could not be reached. Suggestions need a connection.')
    }
  }

  /** Confirm a title as a person would: level 2, which outranks anything the scan or model found. */
  const confirmFinding = (finding: TitleFinding, profileName: string) => {
    const key = entityKey(profileName)
    setProject((prev) => {
      const confirmed: TitleFinding = { ...finding, level: 2, source: 'scan' }
      const rest = (prev.titleFindings ?? []).filter((entry) => entry.id !== finding.id)
      return {
        ...prev,
        titleFindings: [...rest, confirmed],
        // A confirmed title is also what the rest of the app should label this person with.
        peopleTitles: { ...(prev.peopleTitles ?? {}), [key]: finding.title },
        updatedAt: new Date().toISOString(),
      }
    })
    setTitleNote(`Confirmed “${finding.title}” for ${profileName} — level 2.`)
  }

  /**
   * The deterministic title scan runs by itself: it costs nothing, needs no model, and every finding
   * quotes the sentence it came from. Only genuinely new findings are written, so it cannot loop.
   */
  useEffect(() => {
    if (docs.length === 0) return
    const known = [
      ...new Set([
        ...project.wikis.map((profile) => profile.name),
        ...docs.flatMap((doc) => [...(doc.extraction?.people ?? []), ...(doc.extraction?.organizations ?? [])]),
      ]),
    ]
    if (known.length === 0) return
    const found = scanTitles(docs, known)
    if (found.length === 0) return
    setProject((prev) => {
      const stored = prev.titleFindings ?? []
      const ids = new Set(stored.map((finding) => finding.id))
      if (found.every((finding) => ids.has(finding.id))) return prev
      return { ...prev, titleFindings: mergeFindings(stored, found), updatedAt: new Date().toISOString() }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs])

  /**
   * Ask the local model about the entities that appear most often, one at a time with visible
   * progress. Every title it returns must quote the evidence that was supplied, so a plausible but
   * unsupported office is dropped rather than written on to a page.
   */
  const findTitlesWithAi = async () => {
    const targets = entitiesForTitles(docs, 12)
    if (targets.length === 0) return
    titleStop.current = false
    setTitleBusy({ done: 0, total: targets.length, current: targets[0].name })
    const collected: TitleFinding[] = []
    for (const [index, target] of targets.entries()) {
      if (titleStop.current) break
      setTitleBusy({ done: index, total: targets.length, current: target.name })
      const evidence = evidenceFor(docs, target.name)
      if (evidence.length === 0) continue
      try {
        const reply = await askLocal(
          settings,
          'You read documents for job titles and offices, with evidence. You never guess and never invent a title.',
          buildTitlePrompt(target.name, evidence),
        )
        collected.push(...parseTitleResponse(parseJson(reply), { entity: target.name, evidence }).findings)
      } catch {
        // One failed entity must not lose the titles already collected.
      }
    }
    if (collected.length > 0) {
      setProject((prev) => ({
        ...prev,
        titleFindings: mergeFindings(prev.titleFindings ?? [], collected),
        updatedAt: new Date().toISOString(),
      }))
    }
    setTitleBusy(null)
  }
  const [evidenceOpen, setEvidenceOpen] = useState(true)
  const askStop = useRef<AbortController | null>(null)
  const askAnswerRef = useRef<HTMLDivElement | null>(null)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [onlyUnprofiled, setOnlyUnprofiled] = useState(false)
  const [published, setPublished] = useState(
    () => new URLSearchParams(window.location.search).get('view') === 'published',
  )
  const [wikiPage, setWikiPage] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get('page'),
  )
  const [wikiQuery, setWikiQuery] = useState('')
  const [wikiCategory, setWikiCategory] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  /** Pages carried by a shared link, so the wiki can be read on a device with no vault. */
  const [sharedWikis, setSharedWikis] = useState<WikiProfile[] | null>(null)
  const [shareCopied, setShareCopied] = useState(false)
  /** The shareable wiki address, so this tab can show a real link and not only a copy button. */
  const [liveHref, setLiveHref] = useState('')
  /** Saved states of the page being previewed, newest first. */
  const [history, setHistory] = useState<WikiRevision[]>([])
  /** Bumped after a revision is written, so the modal's list reloads after the write, not before. */
  const [historyTick, setHistoryTick] = useState(0)
  const [restoredFlash, setRestoredFlash] = useState(false)
  /** Set while a restore is being applied, so the change is labelled "restored" in history. */
  const restoringRef = useRef(false)
  /** The pages as of the previous render, compared against to notice edits worth keeping. */
  const lastWikisRef = useRef<WikiProfile[] | null>(null)

  useEffect(() => {
    let cancelled = false
    void wikiSnapshotFromLocation().then((snapshot) => {
      if (!cancelled && snapshot && snapshot.length > 0) {
        setSharedWikis(snapshot)
        setPublished(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const entities = useMemo(() => entityIndex(docs), [docs])
  const filteredEntities = entities.filter((e) => {
    const q = query.trim().toLowerCase()
    return (
      (!q || e.name.toLowerCase().includes(q)) &&
      (category === 'All' || (category === 'Person' && e.type === 'person') || (category === 'Organization' && e.type === 'org') || (category === 'Place' && e.type === 'place'))
    )
  })

  const updateWiki = (wikis: WikiProfile[]) => {
    setProject((prev) => ({ ...prev, wikis, updatedAt: new Date().toISOString() }))
  }

  const registry = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of entities) map.set(entityKey(e.name), e.name)
    return map
  }, [entities])

  const linksByName = useMemo(() => deriveLinks(docs, registry), [docs, registry])

  useEffect(() => {
    if (!focusEntity) return
    const match = project.wikis.find((w) => w.name.toLowerCase() === focusEntity.toLowerCase())
    if (!match) return
    document.getElementById(`wiki-${match.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusEntity, project.wikis])

  // Bring a fresh answer into view: on a phone the panel sits below the wiki's action buttons.
  useEffect(() => {
    if (askResult) askAnswerRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [askResult])

  // Keep the tab's live link in step with the pages: it should always carry the current wiki.
  useEffect(() => {
    let alive = true
    void buildLiveWikiUrl(project.wikis).then((url) => {
      if (alive) setLiveHref(url)
    })
    return () => {
      alive = false
    }
  }, [project.wikis])

  /**
   * Page history: whenever a page's readable content changes — an edit, a model summary, a
   * verification — keep the state it had before. This is the safety net for a bad AI run.
   */
  useEffect(() => {
    const previous = lastWikisRef.current
    lastWikisRef.current = project.wikis
    if (!previous) return
    const forced = restoringRef.current ? 'restore' : undefined
    restoringRef.current = false
    const writes: Promise<void>[] = []
    for (const next of project.wikis) {
      const before = previous.find((entry) => entry.id === next.id)
      if (!before || !revisionDiffers(before, next)) continue
      writes.push(recordRevision(before, forced ?? revisionSource(before, next)))
    }
    if (writes.length > 0) void Promise.all(writes).then(() => setHistoryTick((tick) => tick + 1))
  }, [project.wikis])

  // Load the history of the page open in the modal, and refresh it when that page changes.
  useEffect(() => {
    if (!previewId) {
      setHistory([])
      return
    }
    let active = true
    void listRevisions(previewId).then((entries) => {
      if (active) setHistory(entries)
    })
    return () => {
      active = false
    }
  }, [previewId, project.wikis, historyTick])

  /** Merge vault-derived links into profiles, keeping any manual relationships. */
  const linkProfiles = (profiles: WikiProfile[]): WikiProfile[] => {
    let changed = false
    const next = profiles.map((profile) => {
      const additions = linksByName.get(profile.name.toLowerCase())
      if (!additions?.length) return profile
      const relationships = profile.relationships.map((rel) => ({ ...rel }))
      let grew = false
      for (const addition of additions) {
        const hit = relationships.find((rel) => sameRelationship(rel, addition))
        if (hit) {
          if (!hit.kind && addition.kind) {
            hit.kind = addition.kind
            hit.type = addition.type
            grew = true
          }
          continue
        }
        relationships.push(addition)
        grew = true
      }
      if (!grew) return profile
      changed = true
      return { ...profile, relationships, lastUpdated: new Date().toISOString() }
    })
    return changed ? next : profiles
  }

  const linkAllRelationships = () => {
    if (project.wikis.length === 0) return
    const next = linkProfiles(project.wikis)
    if (next !== project.wikis) updateWiki(next)
  }

  const createProfile = (e: FormEvent) => {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    const profile: WikiProfile = {
      id: uid(),
      name,
      category: newCategory,
      bio: '',
      keySignals: [],
      relationships: [],
      supportingDocIds: docs.filter((d) => (d.text ?? '').toLowerCase().includes(name.toLowerCase())).map((d) => d.id),
      lastUpdated: new Date().toISOString(),
      valuation: 0,
    }
    updateWiki([profile, ...project.wikis])
    setNewName('')
    // Creating a page is the intent to build it: label it and look for suggestions now.
    setSuggestionTarget(profile.id)
  }

  const entityProfile = (name: string, type: 'person' | 'org' | 'place' | 'other'): WikiProfile => {
    const clean = name.trim()
    return {
      id: uid(),
      name: clean,
      category:
        type === 'person'
          ? 'Person'
          : type === 'org'
            ? 'Organization'
            : type === 'place'
              ? 'Place'
              : 'Other',
      bio: '',
      keySignals: [],
      relationships: [],
      supportingDocIds: docs.filter((d) => (d.text ?? '').toLowerCase().includes(clean.toLowerCase())).map((d) => d.id),
      lastUpdated: new Date().toISOString(),
      valuation: 0,
    }
  }

  /** Create a profile (if the name is new) and return its id, so a wiki link can open it. */
  const createEntityProfile = (
    name: string,
    type: 'person' | 'org' | 'place' | 'other' = 'other',
  ): string | undefined => {
    const clean = name.trim()
    if (!clean) return undefined
    const existing = project.wikis.find((w) => entityKey(w.name) === entityKey(clean))
    if (existing) return existing.id
    const profile = entityProfile(clean, type)
    updateWiki([profile, ...project.wikis])
    return profile.id
  }

  const profileAllEntities = () => {
    const existing = new Set(project.wikis.map((w) => w.name.toLowerCase()))
    const missing = entities.filter((e) => !existing.has(e.name.toLowerCase()))
    const combined = [...missing.map((e) => entityProfile(e.name, e.type)), ...project.wikis]
    const linked = linkProfiles(combined)
    if (missing.length === 0 && linked === project.wikis) return
    updateWiki(linked)
  }

  const startEdit = (profile: WikiProfile) => {
    setEditingId(profile.id)
    setEditName(profile.name)
    setEditCategory(profile.category)
    setEditBio(profile.bio)
    setEditSignals(profile.keySignals.join(', '))
    setEditValuation(profile.valuation)
    setEditVerifiedBy(profile.verifiedBy ?? '')
    setEditTitle(profile.title ?? '')
    // Show the form where the user is looking, instead of leaving it off-screen.
    requestAnimationFrame(() => {
      document.getElementById(`wiki-${profile.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
  }

  /** Human-in-the-loop: a person has checked this profile against its documents (accuracy level 2). */
  const markVerified = (profileId: string, by?: string) => {
    updateWiki(
      project.wikis.map((w) =>
        w.id === profileId
          ? {
              ...w,
              verifiedAt: new Date().toISOString(),
              verifiedBy: (by ?? w.verifiedBy ?? '').trim() || undefined,
              lastUpdated: new Date().toISOString(),
            }
          : w,
      ),
    )
  }

  const unmarkVerified = (profileId: string) => {
    updateWiki(
      project.wikis.map((w) =>
        w.id === profileId ? { ...w, verifiedAt: undefined, verifiedBy: undefined } : w,
      ),
    )
  }

  const saveEdit = (e: FormEvent) => {
    e.preventDefault()
    if (!editingId) return
    const current = project.wikis.find((w) => w.id === editingId)
    if (!current) return
    const nextName = editName.trim() || current.name
    const nextTitle = editTitle.trim()
    setProject((prev) => {
      // Keep the vault-wide title directory in sync with the profile.
      const peopleTitles = { ...(prev.peopleTitles ?? {}) }
      delete peopleTitles[entityKey(current.name)]
      if (nextTitle) peopleTitles[entityKey(nextName)] = nextTitle
      return {
        ...prev,
        peopleTitles,
        wikis: prev.wikis.map((w) =>
          w.id === editingId
            ? {
                ...w,
                name: nextName,
                category: editCategory,
                bio: editBio.trim(),
                bioSource: editBio.trim() && editBio.trim() !== current.bio.trim() ? 'human' : current.bioSource,
                bioModel: editBio.trim() && editBio.trim() !== current.bio.trim() ? undefined : current.bioModel,
                keySignals: editSignals.split(',').map((s) => s.trim()).filter(Boolean),
                valuation: Number(editValuation) || 0,
                verifiedBy: editVerifiedBy.trim() || undefined,
                title: nextTitle || undefined,
                lastUpdated: new Date().toISOString(),
              }
            : w,
        ),
        updatedAt: new Date().toISOString(),
      }
    })
    setEditingId(null)
  }

  const deleteProfile = (id: string) => {
    updateWiki(project.wikis.filter((w) => w.id !== id))
  }

  /**
   * Tag a person's title straight from their card. This writes through to the wiki profile and
   * to the vault-wide title directory, so new documents label the same person automatically.
   */
  const draftTitle = (profile: WikiProfile) => titleDrafts[profile.id] ?? profile.title ?? ''

  /** Titles read out of the documents, grouped per entity, with the sentence each came from. */
  const titleFindings = project.titleFindings ?? []
  const findingsByEntity = useMemo(() => titlesByName(titleFindings), [titleFindings])
  const findingsFor = (profile: WikiProfile): TitleFinding[] =>
    findingsByEntity.get(entityKey(profile.name)) ?? []
  /** Every profile carries its own level, derived from what it holds — nothing to click. */
  const labelsFor = (profile: WikiProfile) => dataLabels(profile, findingsForProfile(titleFindings, profile))

  /**
   * The automatic part: opening or creating a profile is the intent to build it, so that page labels
   * itself and asks Wikipedia once for suggestions (level 0) when it has nothing but its own texts.
   * Only the page the user is working on is fetched — opening the tab never fires a request per page.
   */
  const [suggestionTarget, setSuggestionTarget] = useState<string | null>(null)
  const suggestionRuns = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!suggestionTarget) return
    const profile = project.wikis.find((entry) => entry.id === suggestionTarget)
    if (!profile) return
    const findings = findingsForProfile(project.titleFindings ?? [], profile)
    if (!needsSuggestionPass(profile, findings)) return
    if (suggestionRuns.current.has(profile.id)) return
    suggestionRuns.current.add(profile.id)
    // Mark first, so a re-render cannot start a second pass for the same page.
    patchWiki(profile.id, (entry) => ({ ...entry, suggestedAt: new Date().toISOString() }))
    void (async () => {
      try {
        const article = await fetchArticleText(profile.name)
        if (!article) return
        const suggestions = suggestTitlesFromArticle({ entity: profile.name, article })
        if (suggestions.length === 0) return
        setProject((prev) => ({
          ...prev,
          titleFindings: mergeFindings(prev.titleFindings ?? [], suggestions),
          updatedAt: new Date().toISOString(),
        }))
        setTitleNote(
          `${suggestions.length} title${suggestions.length === 1 ? '' : 's'} suggested from Wikipedia for ${profile.name} — level 0, unverified.`,
        )
      } catch {
        // No connection, no suggestions: the page keeps whatever the documents gave it.
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestionTarget, project.wikis])

  const setDraftTitle = (id: string, value: string) =>
    setTitleDrafts((prev) => ({ ...prev, [id]: value }))

  const savePersonTitle = (profile: WikiProfile) => {
    setProject((prev) => tagPerson(prev, profile.name, draftTitle(profile)))
    setTitleDrafts((prev) => {
      const next = { ...prev }
      delete next[profile.id]
      return next
    })
  }

  /**
   * Patch one profile from the *current* project state. Review checklists get tapped quickly,
   * so computing the next value from a render snapshot drops all but the last tap.
   */
  const patchWiki = (id: string, patch: (profile: WikiProfile) => WikiProfile) => {
    setProject((prev) => ({
      ...prev,
      wikis: prev.wikis.map((w) => (w.id === id ? patch(w) : w)),
      updatedAt: new Date().toISOString(),
    }))
  }

  /**
   * Put an earlier version of a page back. The state being replaced is recorded by the history
   * observer above, so a restore is itself undoable.
   */
  const restoreRevision = (profile: WikiProfile, revision: WikiRevision) => {
    restoringRef.current = true
    patchWiki(profile.id, (entry) => ({ ...entry, ...revisionToPatch(revision) }))
    setRestoredFlash(true)
    window.setTimeout(() => setRestoredFlash(false), 2400)
  }

  /** Per-item review checklist, so level 2 means a person actually went through the data. */
  const toggleReviewItem = (profile: WikiProfile, key: string) => {
    patchWiki(profile.id, (w) => {
      const checks = { ...(w.itemChecks ?? {}) }
      if (checks[key]) delete checks[key]
      else checks[key] = new Date().toISOString()
      return { ...w, itemChecks: checks }
    })
  }

  const checkAllReviewItems = (profile: WikiProfile, keys: string[]) => {
    patchWiki(profile.id, (w) => {
      const checks = { ...(w.itemChecks ?? {}) }
      const now = new Date().toISOString()
      for (const key of keys) if (!checks[key]) checks[key] = now
      return { ...w, itemChecks: checks }
    })
  }

  const writerName = () => parserStatusName(settings.mode, settings.model)

  const generateBio = async (profile: WikiProfile) => {
    setBusy(true)
    try {
      const written = await writeBio(profile)
      if (!written.text) return
      updateWiki(
        project.wikis.map((w) =>
          w.id === profile.id
            ? {
                ...w,
                bio: written.text,
                bioSource: written.fromModel ? 'ai' : w.bioSource,
                bioModel: written.fromModel ? writerName() : undefined,
                lastUpdated: new Date().toISOString(),
              }
            : w,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  /** The evidence a page is written from: this entity, its signals, relationships and its documents. */
  const supportingDocsFor = (profile: WikiProfile) =>
    docs.filter(
      (d) =>
        profile.supportingDocIds.includes(d.id) ||
        (d.text ?? '').toLowerCase().includes(profile.name.toLowerCase()),
    )

  const writeBio = async (profile: WikiProfile, signal?: AbortSignal): Promise<{ text: string; fromModel: boolean }> => {
    const supporting = supportingDocsFor(profile)
    const generated = await askLocal(
      settings,
      'You write concise intelligence-wiki bios. Use only the supplied facts. Return 3-6 sentences, no headers, no invented facts.',
      `Write a bio for ${profile.name}. Context:\n\n${bioContext(profile, supporting)}`,
      // A bio is a few sentences; the budget is whatever Settings allows so it is never starved.
      { signal },
    )
    const text = generated.trim()
    if (text) return { text, fromModel: true }
    return { text: buildLocalBio(profile, supporting), fromModel: false }
  }

  /**
   * Write up every page that has no summary yet, one at a time so the model server is not
   * overloaded, with visible progress the user can stop. A page that runs too long is cut off
   * and the queue moves on rather than hanging.
   */
  const writeUpAll = async () => {
    const queue = pagesNeedingBio(project.wikis)
    if (queue.length === 0 || !settings.useAI || !settings.model) return
    writeUpStop.current = false
    setWriteUp({ done: 0, total: queue.length, current: queue[0].name, skipped: 0 })
    try {
      for (let index = 0; index < queue.length; index += 1) {
        if (writeUpStop.current) break
        const target = queue[index]
        setWriteUp({ done: index, total: queue.length, current: target.name, skipped: skippedRef.current })
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 300000)
        try {
          const written = await writeBio(target, controller.signal)
          if (written.text) {
            const who = writerName()
            patchWiki(target.id, (profile) => ({
              ...profile,
              bio: written.text,
              bioSource: written.fromModel ? 'ai' : profile.bioSource,
              bioModel: written.fromModel ? who : undefined,
              lastUpdated: new Date().toISOString(),
            }))
          } else {
            skippedRef.current += 1
          }
        } catch {
          // A failed or runaway page is skipped; the rest of the queue still gets written.
          skippedRef.current += 1
        } finally {
          clearTimeout(timer)
        }
        setWriteUp({ done: index + 1, total: queue.length, skipped: skippedRef.current })
      }
    } finally {
      setWriteUp(null)
      skippedRef.current = 0
    }
  }

  const addRelationship = (profileId: string, e: FormEvent) => {
    e.preventDefault()
    if (!relationshipTarget.trim()) {
      // Never a silent no-op: the button is disabled in this case, but a stray submit (Enter key)
      // lands here, so the reason is stated rather than swallowed.
      setRelationshipNotice('Type the other entity’s name before adding the relationship.')
      return
    }
    const profile = project.wikis.find((w) => w.id === profileId)
    if (!profile) return
    const typed = relationshipTarget.trim()
    const canonical = project.wikis.find((w) => entityKey(w.name) === entityKey(typed))?.name ?? typed
    const rel = makeRelationship(canonical, relationshipKindId, relationshipNotes)
    if (profile.relationships.some((existing) => sameRelationship(existing, rel))) {
      setRelationshipNotice(`${relationshipPhrase(profile.name, rel)} is already on this page.`)
      return
    }
    const back = inverseRelationship(profile.name, rel)
    const other = project.wikis.find((w) => entityKey(w.name) === entityKey(canonical))
    updateWiki(
      project.wikis.map((w) => {
        if (w.id === profileId) {
          return { ...w, relationships: [...w.relationships, rel], lastUpdated: new Date().toISOString() }
        }
        if (other && w.id === other.id && !w.relationships.some((existing) => sameRelationship(existing, back))) {
          return { ...w, relationships: [...w.relationships, back], lastUpdated: new Date().toISOString() }
        }
        return w
      }),
    )
    setRelationshipTarget('')
    setRelationshipNotes('')
    setRelationshipNotice(
      other
        ? `Added: ${relationshipPhrase(profile.name, rel)}. Also on ${other.name}: ${relationshipVerb(back)} ${profile.name}.`
        : `Added: ${relationshipPhrase(profile.name, rel)}. Create a page for ${canonical} to record the other side.`,
    )
  }

  const removeRelationship = (profileId: string, rel: WikiRelationship) => {
    const profile = project.wikis.find((w) => w.id === profileId)
    if (!profile) return
    const back = inverseRelationship(profile.name, rel)
    updateWiki(
      project.wikis.map((w) => {
        if (w.id === profileId) {
          return {
            ...w,
            relationships: w.relationships.filter((existing) => !sameRelationship(existing, rel)),
            lastUpdated: new Date().toISOString(),
          }
        }
        if (entityKey(w.name) === entityKey(rel.target)) {
          return {
            ...w,
            relationships: w.relationships.filter((existing) => !sameRelationship(existing, back)),
            lastUpdated: new Date().toISOString(),
          }
        }
        return w
      }),
    )
  }

  const supportingDocs = (profile: WikiProfile) =>
    docs.filter((d) => profile.supportingDocIds.includes(d.id) || (d.text ?? '').toLowerCase().includes(profile.name.toLowerCase()))

  // No hooks below this early return: a hook after it makes React render a different number of
  // hooks once documents arrive, which blanks the whole app (React error #310).
  if (docs.length === 0 && !published) {
    return (
      <div className="card empty">
        <h2>Intelligence Wiki is empty</h2>
        <p>Add documents first. The wiki builds an entity registry from people, organizations, places, and manual signals, then lets you profile each entity.</p>
        <p className="muted tiny">
          A browser keeps its vault for one address only. If you built this wiki at a different one (localhost, a
          LAN address such as 192.168.x.x, or a tunnel), open that same address again — the pages are still there,
          they are just not visible from {window.location.host}.
        </p>
      </div>
    )
  }

  const reviewTarget = project.wikis.find((w) => w.id === reviewId) ?? null
  const previewTarget = project.wikis.find((w) => w.id === previewId) ?? null
  const profileFor = (name: string) => project.wikis.find((w) => entityKey(w.name) === entityKey(name)) ?? null
  const unprofiledCount = entities.filter((e) => !profileFor(e.name)).length
  const registryEntities = onlyUnprofiled ? filteredEntities.filter((e) => !profileFor(e.name)) : filteredEntities
  const publishedHref = `${window.location.origin}${window.location.pathname}?tab=wiki&view=published`
  // A shared link carries its own pages; otherwise the published wiki is this browser's vault.
  const wikiSource = sharedWikis ?? project.wikis
  const readOnly = Boolean(sharedWikis)
  const publishedGroups = groupProfiles([...wikiSource].sort((a, b) => a.name.localeCompare(b.name)))
  const verifiedCount = wikiSource.filter((w) => w.verifiedAt).length

  // A browsable wiki: one page per profile, linked to each other and to their sources.
  const wikiPageTarget = wikiSource.find((w) => w.id === wikiPage) ?? null
  /** Resolve a name against the pages being read — the vault, or a shared snapshot. */
  const pageFor = (name: string) => wikiSource.find((w) => entityKey(w.name) === entityKey(name)) ?? null
  const sortedWikis = [...wikiSource].sort((a, b) => a.name.localeCompare(b.name))
  const recentWikis = [...wikiSource]
    .sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated))
    .slice(0, 6)
  const unverifiedWikis = sortedWikis.filter((w) => !w.verifiedAt)
  const groupFor = (category: string) => REVIEW_GROUPS.find((group) => group.match(category))
  const groupKeyFor = (category: string) => groupFor(category)?.key ?? 'other'
  const groupLabelFor = (category: string) => groupFor(category)?.label ?? 'Other'
  const groupLabelForKey = (key: string) => REVIEW_GROUPS.find((group) => group.key === key)?.label ?? 'Other'
  const categoryProfiles = sortedWikis.filter((w) => groupKeyFor(w.category) === wikiCategory)
  const wikiQueryValue = wikiQuery.trim().toLowerCase()
  const wikiResults = wikiQueryValue
    ? sortedWikis.filter((profile) =>
        [
          profile.name,
          profile.bio,
          profile.category,
          profile.title ?? '',
          ...profile.keySignals,
          ...profile.relationships.flatMap((rel) => [rel.target, relationshipVerb(rel), rel.notes ?? '']),
        ]
          .join(' ')
          .toLowerCase()
          .includes(wikiQueryValue),
      )
    : []
  const backlinksFor = (profile: WikiProfile) =>
    wikiSource.filter(
      (other) =>
        other.id !== profile.id &&
        other.relationships.some((rel) => entityKey(rel.target) === entityKey(profile.name)),
    )

  /** Entities named in the same sentence as this page — a weak, read-only hint, never stored. */
  const mentionLinks = wikiPageTarget
    ? mentionedWith(wikiPageTarget, docs, wikiSource.map((page) => page.name))
    : []

  /** Keep the address bar in step with the open page, so a page can be linked and shared. */
  const syncPublishedUrl = (pageId: string | null) => {
    const url = new URL(window.location.href)
    url.searchParams.set('tab', 'wiki')
    url.searchParams.set('view', 'published')
    if (pageId) url.searchParams.set('page', pageId)
    else url.searchParams.delete('page')
    window.history.replaceState(null, '', url.toString())
  }

  const homeWiki = () => {
    setWikiPage(null)
    setWikiCategory(null)
    syncPublishedUrl(null)
  }

  /** Ask the vault a question. Retrieval runs locally first, so the evidence is shown either way. */
  const runAsk = async () => {
    const question = askQuery.trim()
    if (!question) return
    askStop.current?.abort()
    const controller = new AbortController()
    askStop.current = controller
    // A question that runs away must not leave the panel spinning: cut it off and show the evidence.
    const timer = setTimeout(() => controller.abort(), 180000)
    setAskBusy(true)
    setAskError('')
    setEvidenceOpen(true)
    try {
      setAskResult(await askWiki(settings, question, docs, project.wikis, { signal: controller.signal }))
    } catch (error) {
      setAskError(error instanceof Error ? error.message : 'That question could not be answered.')
    } finally {
      clearTimeout(timer)
      setAskBusy(false)
      askStop.current = null
    }
  }

  const openWikiPage = (profile: WikiProfile) => {
    setPublished(true)
    setWikiPage(profile.id)
    setWikiCategory(null)
    syncPublishedUrl(profile.id)
  }

  /** A wiki link: open the page, or create the page first when the entity has none yet. */
  const openWikiLink = (name: string) => {
    const inWiki = pageFor(name)
    if (inWiki) {
      openWikiPage(inWiki)
      return
    }
    // A shared snapshot is read-only: it cannot create pages, only show what it carries.
    if (readOnly) return
    const found = entities.find((e) => entityKey(e.name) === entityKey(name))
    const id = createEntityProfile(found?.name ?? name, found?.type ?? 'other')
    if (id) {
      setPublished(true)
      setWikiPage(id)
      setWikiCategory(null)
      syncPublishedUrl(id)
    }
  }
  const reviewItems = reviewTarget ? profileReviewItems(reviewTarget, supportingDocs(reviewTarget)) : []
  const checkedCount = reviewTarget
    ? reviewItems.filter((item) => reviewTarget.itemChecks?.[item.key]).length
    : 0

  return (
    <div className="workspace-page">
      <div className="card">
        <div className="card-head">
          <div>
            <h4>Intelligence Wiki</h4>
            <span className="muted tiny">
              {entities.length} entities · {project.wikis.length} profiles ·{' '}
              {project.wikis.reduce((n, w) => n + w.relationships.length, 0)} relationships ·{' '}
              {project.wikis.filter((w) => w.verifiedAt).length} human-verified
            </span>
          </div>
          <div className="row">
            <button
              className="btn small ghost"
              onClick={() => (titleBusy ? (titleStop.current = true) : void findTitlesWithAi())}
              disabled={docs.length === 0}
              title="Read every document that mentions an entity and pull out the titles it states, with the sentence as evidence. Titles from your own documents are level 1; Wikipedia suggestions are level 0."
            >
              {titleBusy ? `Stop (${titleBusy.done}/${titleBusy.total})` : 'Read titles from documents'}
            </button>
            <button
              className="btn small"
              onClick={() => void writeUpAll()}
              disabled={pagesNeedingBio(project.wikis).length === 0 || Boolean(writeUp)}
              title={`Ask ${parserStatusName(settings.mode, settings.model)} to write a short summary for every page that has none yet`}
            >
              {writeUp
                ? `Writing up ${writeUp.done}/${writeUp.total}…`
                : `Write up all pages (${pagesNeedingBio(project.wikis).length})`}
            </button>
            <a
              className="btn small live-link-btn"
              href={liveHref || publishedHref}
              target="_blank"
              rel="noreferrer"
              title={`Open the published wiki read-only, with these pages inside the link:\n${liveHref || publishedHref}`}
            >
              🔗 Live wiki link ↗
            </a>
            <button
              className="btn small"
              onClick={() => setPublished(true)}
              disabled={project.wikis.length === 0}
              title="Open the complete wiki as one document you can read, print, or share"
            >
              Published wiki
            </button>
            <button
              className="btn small"
              onClick={() => {
                setReviewId(null)
                setReviewOpen(true)
              }}
              disabled={project.wikis.length === 0}
              title="Work through every profile as a list and mark each one human-verified"
            >
              Review all profiles
            </button>
            <button
              className="btn small"
              onClick={profileAllEntities}
              disabled={entities.every((e) => project.wikis.some((w) => w.name.toLowerCase() === e.name.toLowerCase()))}
            >
              Profile all entities
            </button>
            <button
              className="btn small"
              onClick={linkAllRelationships}
              disabled={project.wikis.length === 0}
              title="Derive entity-to-entity links from the documents' relationships"
            >
              Link relationships
            </button>
            <button className="btn small ghost" onClick={() => downloadJson('documind-wiki.json', project.wikis)}>
              Export wiki
            </button>
          </div>
        </div>

        <div className="ask-wiki">
          <div className="ask-wiki-head">
            <strong>Ask the wiki</strong>
            <span className="muted small">
              {settings.useAI && settings.model
                ? 'Answers are written only from sentences in your documents, and cite them.'
                : 'AI is off — this shows the matching sentences instead of an answer.'}
            </span>
          </div>
          <div className="ask-wiki-input">
            <input
              value={askQuery}
              onChange={(e) => setAskQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runAsk()
              }}
              placeholder="Who is the purchasing manager?"
              aria-label="Ask the wiki a question"
            />
            {askBusy ? (
              <button className="btn small ghost" onClick={() => askStop.current?.abort()}>
                Stop
              </button>
            ) : (
              <button className="btn small" onClick={() => void runAsk()} disabled={!askQuery.trim()}>
                Ask
              </button>
            )}
          </div>
          {askError && <p className="muted small">{askError}</p>}
          {askResult && (
            <div className="ask-wiki-answer" ref={askAnswerRef} role="status" aria-live="polite">
              <p className="ask-wiki-text">{askResult.answer}</p>
              {askResult.source === 'local' && (
                <p className="muted small">
                  Shown as evidence only{askResult.reason ? ` — ${askResult.reason}` : ''}. Ask again with the local
                  model on for a written answer.
                </p>
              )}
              {askResult.evidence.length > 0 && (
                <details
                  className="ask-wiki-evidence"
                  open={evidenceOpen}
                  onToggle={(e) => setEvidenceOpen((e.target as HTMLDetailsElement).open)}
                >
                  <summary>
                    {askResult.evidence.length} sentence{askResult.evidence.length === 1 ? '' : 's'} this answer is
                    based on
                  </summary>
                  <ol>
                    {askResult.evidence.map((item) => {
                      const page = item.page ? profileFor(item.page) : null
                      return (
                        <li
                          key={`${item.docId}-${item.ref}`}
                          className={askResult.cited.includes(item.ref) ? 'used' : ''}
                        >
                          <span className="ask-wiki-file">
                            [{item.ref}] {item.file}
                          </span>
                          {page && (
                            <button className="wikilink" onClick={() => openWikiPage(page)}>
                              {page.name}
                            </button>
                          )}
                          <span className="ask-wiki-sentence">{item.text}</span>
                        </li>
                      )
                    })}
                  </ol>
                </details>
              )}
            </div>
          )}
        </div>

        {titleNote && <p className="muted tiny wiki-title-note">{titleNote}</p>}
        {titleBusy && (
          <p className="muted tiny wiki-title-note">
            Reading documents for titles: {titleBusy.done}/{titleBusy.total} — {titleBusy.current}
          </p>
        )}
        {writeUp && (
          <div className="writeup-row" role="status" aria-live="polite">
            <span className="parse-spinner" aria-hidden="true" />
            <strong>
              Writing up {writeUp.done}/{writeUp.total} pages
              {writeUp.current ? ` — ${writeUp.current}` : ''}
              {writeUp.skipped ? ` · ${writeUp.skipped} skipped` : ''}
            </strong>
            <span className="parse-track">
              <span style={{ width: `${Math.round((writeUp.done / Math.max(1, writeUp.total)) * 100)}%` }} />
            </span>
            <span className="muted tiny">with {parserStatusName(settings.mode, settings.model)}</span>
            <button className="btn tiny ghost" onClick={() => (writeUpStop.current = true)}>
              Stop
            </button>
          </div>
        )}

        <div className="wiki-layout">
          <aside className="wiki-entities">
            <h5>Entity registry</h5>
            <div className="row">
              <input
                className="search"
                placeholder="Search entities…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select
                className="sort"
                aria-label="Entity category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="All">All</option>
                <option>Person</option>
                <option>Organization</option>
                <option>Place</option>
              </select>
            </div>
            <label className="entity-filter muted tiny">
              <input
                type="checkbox"
                checked={onlyUnprofiled}
                onChange={(e) => setOnlyUnprofiled(e.target.checked)}
              />
              Only entities not in the wiki ({unprofiledCount})
            </label>
            <ul className="entity-list">
              {registryEntities.length === 0 && (
                <li className="muted tiny">
                  {onlyUnprofiled ? 'Every entity is already in the wiki.' : 'No entities match.'}
                </li>
              )}
              {registryEntities.slice(0, 120).map((e) => {
                const profile = profileFor(e.name)
                const title = e.title ?? titleForPerson(project, e.name)
                return (
                  <li key={`${e.type}-${e.name}`}>
                    <button
                      className={`entity-row ${profile ? 'in-wiki' : ''}`}
                      onClick={() => (profile ? setPreviewId(profile.id) : createEntityProfile(e.name, e.type))}
                      title={profile ? `Open ${profile.name}` : `Add ${e.name} to the wiki`}
                    >
                      <span className={`entity-type ${e.type}`}>{e.type}</span>
                      <span className="entity-name">{e.name}</span>
                      {title && <span className="chip verified">{title}</span>}
                      <span className="muted tiny">
                        {e.docs.size} doc{e.docs.size === 1 ? '' : 's'}
                      </span>
                      <span className={`chip ${profile ? 'verified' : 'add'}`}>
                        {profile ? (profile.verifiedAt ? '✓ in wiki' : 'in wiki') : '+ add'}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <form className="stack-form" onSubmit={createProfile}>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New entity name" />
              <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <button className="btn tiny">Create profile</button>
            </form>
          </aside>

          <section className="wiki-profiles">
            {project.wikis.length === 0 && (
              <div className="empty-inline">
                <h5>No profiles yet</h5>
                <p className="muted tiny">Pick an entity above and choose “Profile”, or create one by name.</p>
              </div>
            )}
            {groupProfiles(project.wikis).map((group) => (
              <div className="wiki-group" key={group.key}>
                <h5 className="wiki-group-title">
                  {group.label} <span className="muted tiny">{group.profiles.length}</span>
                </h5>
                {group.profiles.map((profile) => {
                  const supporting = supportingDocs(profile)
              const reviewItems = profileReviewItems(profile, supporting)
              const checkedCount = reviewItems.filter((i) => profile.itemChecks?.[i.key]).length
              return (
                <article
                  className={`wiki-card ${
                    focusEntity && profile.name.toLowerCase() === focusEntity.toLowerCase() ? 'is-focus' : ''
                  }`}
                  id={`wiki-${profile.id}`}
                  key={profile.id}
                  onClick={(e) => {
                    const el = e.target as HTMLElement
                    if (el.closest('button, a, input, select, textarea, label, form')) return
                    setPreviewId(profile.id)
                    // Opening a page is the intent to build it: label it, and ask for suggestions once.
                    setSuggestionTarget(profile.id)
                  }}
                  title="Open this profile"
                >
                  {editingId === profile.id ? (
                    <form className="stack-form" onSubmit={saveEdit}>
                      <div className="grid two">
                        <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Name" />
                        <select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                          {CATEGORIES.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                        <input
                          className="span-two"
                          value={editSignals}
                          onChange={(e) => setEditSignals(e.target.value)}
                          placeholder="Key signals (comma separated)"
                        />
                        <input
                          className="span-two"
                          value={editBio}
                          onChange={(e) => setEditBio(e.target.value)}
                          placeholder="Bio"
                        />
                        <input
                          type="number"
                          value={editValuation}
                          onChange={(e) => setEditValuation(Number(e.target.value))}
                          placeholder="Valuation"
                        />
                        <input
                          className="span-two"
                          value={editVerifiedBy}
                          onChange={(e) => setEditVerifiedBy(e.target.value)}
                          placeholder="Reviewed by (optional)"
                        />
                        <input
                          list="wiki-title-suggestions"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="Title / role (author, president…)"
                        />
                      </div>
                      <div className="row">
                        <button className="btn tiny">Save profile</button>
                        <button className="btn tiny ghost" type="button" onClick={() => setEditingId(null)}>
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="wiki-head">
                        <div>
                          <h5>{profile.name}</h5>
                          <span className="muted tiny">
                            {profile.category}
                            {profile.title ? ` · ${profile.title}` : ''} · valuation {profile.valuation} · updated{' '}
                            {new Date(profile.lastUpdated).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="row">
                          <button className="btn tiny" onClick={() => setPreviewId(profile.id)} title="Open the full profile">
                            Open
                          </button>
                          <button
                            className="btn tiny ghost"
                            onClick={() => {
                              setReviewId(profile.id)
                              setReviewOpen(true)
                            }}
                            title="Open the item list for this profile and check it against the documents"
                          >
                            Review
                          </button>
                          <button className="btn tiny ghost" onClick={() => startEdit(profile)}>
                            Edit
                          </button>
                          {confirmDeleteId === profile.id ? (
                            <>
                              <button
                                className="btn tiny danger"
                                onClick={() => {
                                  deleteProfile(profile.id)
                                  setConfirmDeleteId(null)
                                }}
                              >
                                Confirm delete
                              </button>
                              <button className="btn tiny ghost" onClick={() => setConfirmDeleteId(null)}>
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              className="btn tiny ghost danger"
                              onClick={() => setConfirmDeleteId(profile.id)}
                              title="Delete this profile from the wiki"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="wiki-verify">
                        {profile.verifiedAt ? (
                          <>
                            <span className="pill verified">
                              ✓ Level 2 · human-verified
                              {profile.verifiedBy ? ` · ${profile.verifiedBy}` : ''} ·{' '}
                              {new Date(profile.verifiedAt).toLocaleDateString()}
                            </span>
                            <button className="btn tiny ghost" onClick={() => unmarkVerified(profile.id)}>
                              Undo
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="pill warn">Level 1 · not human-verified</span>
                            <button
                              className="btn tiny"
                              onClick={() => markVerified(profile.id)}
                              title="A person has checked this entity against its documents"
                            >
                              ✓ Mark human-verified
                            </button>
                          </>
                        )}
                        <span className="muted tiny">
                          {checkedCount}/{reviewItems.length} items checked
                        </span>
                        <a
                          className="review-link muted tiny"
                          href={`${window.location.origin}${window.location.pathname}?tab=wiki&entity=${encodeURIComponent(profile.name)}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Link another person can open to review this entity"
                        >
                          Review link
                        </a>
                      </div>
                      {labelsFor(profile).length > 0 && (
                        <details className="wiki-labels" open={suggestedCount(labelsFor(profile)) > 0}>
                          <summary>Data on this page — {levelSummary(labelsFor(profile))}</summary>
                          <ul>
                            {labelsFor(profile).map((label: DataLabel, index) => (
                              <li key={`${label.what}-${index}`}>
                                <span className={`chip level-${label.level}`}>level {label.level}</span>{' '}
                                <b>{label.what}</b>
                                <span className="muted tiny"> · {label.from}</span>
                                {label.url && (
                                  <a
                                    className="review-link muted tiny"
                                    href={label.url}
                                    target="_blank"
                                    rel="noreferrer noopener"
                                  >
                                    {' '}
                                    open source ↗
                                  </a>
                                )}
                                {label.quote && <p className="muted tiny">“{label.quote}”</p>}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {profile.category === 'Person' && (
                        <div className="wiki-title-row">
                          <span className="muted tiny">Title</span>
                          <input
                            list="wiki-title-suggestions"
                            value={draftTitle(profile)}
                            placeholder="Tag title (author, president…)"
                            aria-label={`Title or role for ${profile.name}`}
                            onChange={(e) => setDraftTitle(profile.id, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                savePersonTitle(profile)
                              }
                            }}
                          />
                          <button className="btn tiny" onClick={() => savePersonTitle(profile)}>
                            Save title
                          </button>
                          <button
                            className="btn tiny ghost"
                            onClick={() => void suggestFromWikipedia(profile.name)}
                            title="Suggest titles from this entity's Wikipedia article — saved as level 0, unverified by AI or a person"
                          >
                            Suggest (Wikipedia)
                          </button>
                          {profile.title && (
                            <button
                              className="btn tiny ghost"
                              title="Remove the title"
                              onClick={() => {
                                setProject((prev) => tagPerson(prev, profile.name, ''))
                                setTitleDrafts((prev) => {
                                  const next = { ...prev }
                                  delete next[profile.id]
                                  return next
                                })
                              }}
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      )}
                      {findingsFor(profile).length > 0 && (
                        <details className="wiki-title-findings">
                          <summary>
                            {findingsFor(profile).length} title
                            {findingsFor(profile).length === 1 ? '' : 's'} found for this page
                            {findingsFor(profile).some((finding) => finding.level === 0)
                              ? ` · ${findingsFor(profile).filter((finding) => finding.level === 0).length} suggested, unverified`
                              : ''}
                            {currentTitle(findingsFor(profile))
                              ? ` — now: ${titleWithDates(currentTitle(findingsFor(profile)) as TitleFinding)}`
                              : ''}
                          </summary>
                          <ul>
                            {findingsFor(profile).map((finding) => (
                              <li key={finding.id}>
                                <b>{titleWithDates(finding)}</b>{' '}
                                <span className={`chip level-${finding.level}`}>level {finding.level}</span>
                                <span className="muted tiny">
                                  {' '}
                                  · {finding.docName} · {levelLabel(finding.level)}
                                </span>
                                {finding.origin && (
                                  <a
                                    className="review-link muted tiny"
                                    href={finding.origin.url}
                                    target="_blank"
                                    rel="noreferrer noopener"
                                    title="Where this suggestion comes from"
                                  >
                                    source: {finding.origin.title} ↗
                                  </a>
                                )}
                                <p className="muted tiny">“{finding.quote}”</p>
                                {finding.level < 2 && (
                                  <button
                                    className="btn tiny"
                                    onClick={() => confirmFinding(finding, profile.name)}
                                    title="You have checked this: it becomes level 2 and labels this person everywhere"
                                  >
                                    ✓ Confirm as a person
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {profile.bio && (
                        <>
                          <p>{profile.bio}</p>
                          <span className={`chip ${profile.bioSource === 'human' ? 'verified' : 'plain'}`}>
                            {summaryCredit(profile)}
                          </span>
                        </>
                      )}
                      {profile.keySignals.length > 0 && (
                        <div className="chip-list">
                          {profile.keySignals.map((signal) => (
                            <span className="chip" key={signal}>
                              {signal}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="wiki-supporting">
                        <b>Supporting docs ({supporting.length})</b>
                        <ul>
                          {supporting.length === 0 && <li className="muted tiny">No documents matched by name.</li>}
                          {supporting.map((d) => (
                            <li key={d.id}>{d.file.name}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="wiki-relationships">
                        <b>Relationships ({profile.relationships.length})</b>
                        <ul>
                          {profile.relationships.length === 0 && <li className="muted tiny">None yet.</li>}
                          {profile.relationships.map((r, i) => (
                            <li key={`${r.target}-${r.kind ?? r.type}-${i}`}>
                              <span>
                                <span className="rel-verb">{relationshipVerb(r)}</span>{' '}
                                <button type="button" className="wikilink" onClick={() => openWikiLink(r.target)}>
                                  {r.target}
                                </button>
                              </span>
                              {relationshipEvidence(r) && <span className="muted tiny">{relationshipEvidence(r)}</span>}
                              <button className="btn tiny ghost" onClick={() => removeRelationship(profile.id, r)}>
                                Remove
                              </button>
                            </li>
                          ))}
                        </ul>
                        <form className="relationship-form" onSubmit={(e) => addRelationship(profile.id, e)}>
                          <select
                            aria-label="Relationship"
                            value={relationshipKindId}
                            onChange={(e) => setRelationshipKindId(e.target.value)}
                          >
                            {RELATIONSHIP_KINDS.map((kind) => (
                              <option key={kind.id} value={kind.id}>
                                {kind.label}
                              </option>
                            ))}
                          </select>
                          <input
                            value={relationshipFor === profile.id ? relationshipTarget : ''}
                            onChange={(e) => {
                              setRelationshipFor(profile.id)
                              setRelationshipTarget(e.target.value)
                            }}
                            placeholder="Other page"
                            list="wiki-page-names"
                            aria-label="Other page in this relationship"
                          />
                          <input
                            value={relationshipNotes}
                            onChange={(e) => setRelationshipNotes(e.target.value)}
                            placeholder="Words from the document"
                            aria-label="Words from the document"
                          />
                          {/*
                            The handler used to return silently when the name was blank, so picking a
                            type like Opposition and pressing Add looked like a dead button. Say what is
                            missing and refuse the click instead of doing nothing.
                          */}
                          {!(relationshipFor === profile.id && relationshipTarget.trim()) && (
                            <span className="muted tiny">
                              Type the other entity’s name first — a relationship needs two sides.
                            </span>
                          )}
                          <button
                            className="btn tiny"
                            type="submit"
                            disabled={!(relationshipFor === profile.id && relationshipTarget.trim())}
                            title={
                              relationshipFor === profile.id && relationshipTarget.trim()
                                ? `Add “${relationshipVerb(makeRelationship(relationshipTarget, relationshipKindId))}”`
                                : 'Type the other page’s name first'
                            }
                          >
                            Add
                          </button>
                          {relationshipNotice && <span className="note tiny">{relationshipNotice}</span>}
                        </form>
                      </div>
                    </>
                  )}
                </article>
              )
                })}
              </div>
            ))}
          </section>
        </div>
      </div>

      <datalist id="wiki-page-names">
        {project.wikis.map((page) => (
          <option key={page.id} value={page.name} />
        ))}
      </datalist>
      <datalist id="wiki-title-suggestions">
        {PERSON_TITLE_SUGGESTIONS.map((suggestion) => (
          <option key={suggestion} value={suggestion} />
        ))}
      </datalist>

      {previewTarget &&
        createPortal(
          <div
            className="review-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Profile · ${previewTarget.name}`}
            onClick={() => setPreviewId(null)}
          >
            <div className="review-panel preview-panel" onClick={(e) => e.stopPropagation()}>
              <div className="review-panel-head">
                <div>
                  <p className="muted tiny">
                    {previewTarget.category}
                    {previewTarget.title ? ` · ${previewTarget.title}` : ''} · valuation{' '}
                    {previewTarget.valuation}
                  </p>
                  <h4>{previewTarget.name}</h4>
                  <span className="muted tiny">
                    {previewTarget.verifiedAt
                      ? `Level 2 · human-verified${previewTarget.verifiedBy ? ` by ${previewTarget.verifiedBy}` : ''} · ${new Date(previewTarget.verifiedAt).toLocaleDateString()}`
                      : 'Level 1 · not human-verified'}
                  </span>
                </div>
                <button className="btn tiny ghost" onClick={() => setPreviewId(null)}>
                  Close
                </button>
              </div>
              <div className="review-panel-body">
                {previewTarget.bio ? (
                  <>
                    <p>{previewTarget.bio}</p>
                    <span className={`chip ${previewTarget.bioSource === 'human' ? 'verified' : 'plain'}`}>
                      {summaryCredit(previewTarget)}
                    </span>
                  </>
                ) : (
                  <p className="muted tiny">No summary yet — use Generate bio, or Edit to write one.</p>
                )}
                <div>
                  <b>Key signals</b>
                  {previewTarget.keySignals.length > 0 ? (
                    <div className="chip-list">
                      {previewTarget.keySignals.map((signal) => (
                        <span className="chip" key={signal}>
                          {signal}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="muted tiny">None yet.</p>
                  )}
                </div>
                <div>
                  <b>Relationships ({previewTarget.relationships.length})</b>
                  {previewTarget.relationships.length > 0 ? (
                    <ul className="preview-list">
                      {previewTarget.relationships.map((rel, i) => (
                        <li key={`${rel.target}-${i}`}>
                          <span className="rel-verb">{relationshipVerb(rel)}</span>{' '}
                          <button
                            type="button"
                            className="wikilink"
                            onClick={() => {
                              const other = pageFor(rel.target)
                              if (other) setPreviewId(other.id)
                              else openWikiLink(rel.target)
                            }}
                          >
                            {rel.target}
                          </button>
                          {relationshipEvidence(rel) ? <span className="muted tiny"> — {relationshipEvidence(rel)}</span> : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted tiny">None yet.</p>
                  )}
                </div>
                <div>
                  <b>Evidence ({supportingDocs(previewTarget).length})</b>
                  {supportingDocs(previewTarget).length > 0 ? (
                    <ul className="review-evidence">
                      {supportingDocs(previewTarget).map((doc) => (
                        <li key={doc.id}>
                          <strong>{doc.file.name}</strong>
                          <span className="muted tiny">{evidenceSnippet(doc, previewTarget.name)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted tiny">No document mentions this name.</p>
                  )}
                </div>
                <div className="wiki-history">
                  <b>History ({history.length})</b>
                  {restoredFlash && <span className="chip verified">restored ✓</span>}
                  {history.length === 0 ? (
                    <p className="muted tiny">
                      Every edit, model summary and verification is kept here from now on, so a bad run can be undone.
                    </p>
                  ) : (
                    <ul className="preview-list">
                      {history.map((revision) => (
                        <li key={revision.id} className="wiki-history-row">
                          <span className="muted tiny">{revisionLabel(revision)}</span>
                          <button
                            className="btn tiny ghost"
                            onClick={() => restoreRevision(previewTarget, revision)}
                            title="Put this earlier version of the page back"
                          >
                            Restore
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <p className="muted tiny">
                  Updated {new Date(previewTarget.lastUpdated).toLocaleString()} · page id{' '}
                  {previewTarget.id}
                </p>
              </div>
              <div className="review-panel-foot">
                <button
                  className="btn tiny"
                  onClick={() => {
                    setPreviewId(null)
                    startEdit(previewTarget)
                  }}
                >
                  Edit
                </button>
                <button
                  className="btn tiny ghost"
                  onClick={() => {
                    setPreviewId(null)
                    setReviewId(previewTarget.id)
                    setReviewOpen(true)
                  }}
                >
                  Review items
                </button>
                <button
                  className="btn tiny ghost"
                  onClick={() => void generateBio(previewTarget)}
                  disabled={busy}
                >
                  {busy ? 'Thinking…' : 'Generate bio'}
                </button>
                {previewTarget.verifiedAt ? (
                  <button className="btn tiny ghost" onClick={() => unmarkVerified(previewTarget.id)}>
                    Undo verification
                  </button>
                ) : (
                  <button className="btn tiny" onClick={() => markVerified(previewTarget.id)}>
                    ✓ Verify by a human
                  </button>
                )}
                {confirmDeleteId === previewTarget.id ? (
                  <>
                    <button
                      className="btn tiny danger"
                      onClick={() => {
                        deleteProfile(previewTarget.id)
                        setConfirmDeleteId(null)
                        setPreviewId(null)
                      }}
                    >
                      Confirm delete
                    </button>
                    <button className="btn tiny ghost" onClick={() => setConfirmDeleteId(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button className="btn tiny ghost danger" onClick={() => setConfirmDeleteId(previewTarget.id)}>
                    Delete
                  </button>
                )}
                <a
                  className="review-link muted tiny"
                  href={`${window.location.origin}${window.location.pathname}?tab=wiki&entity=${encodeURIComponent(previewTarget.name)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Review link
                </a>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {published &&
        createPortal(
          <div className="pubwiki" role="dialog" aria-modal="true" aria-label="Published wiki">
            <header className="pubwiki-bar">
              <button className="pubwiki-brand" onClick={homeWiki}>
                <span className="pubwiki-logo" aria-hidden="true">
                  W
                </span>
                <span className="pubwiki-brand-text">
                  <strong>Wiki</strong>
                  <span className="muted tiny">
                    {wikiSource.length} pages · {verifiedCount} verified
                    {readOnly ? ' · shared read-only' : ''}
                  </span>
                </span>
              </button>
              <input
                className="pubwiki-search"
                placeholder="Search pages, signals, relationships…"
                aria-label="Search the wiki"
                value={wikiQuery}
                onChange={(e) => setWikiQuery(e.target.value)}
              />
              <div className="row no-print pubwiki-actions">
                <button className="btn tiny ghost" onClick={() => window.print()}>
                  Print
                </button>
                <button
                  className="btn tiny ghost"
                  onClick={() => {
                    void navigator.clipboard?.writeText(
                      wikiPage ? `${publishedHref}&page=${encodeURIComponent(wikiPage)}` : publishedHref,
                    )
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1800)
                  }}
                  title="Link to this wiki in this browser's vault"
                >
                  {copied ? 'Link copied ✓' : 'Copy link'}
                </button>
                <button
                  className="btn tiny ghost"
                  onClick={() => {
                    void encodeWikiSnapshot(wikiSource).then((payload) => {
                      const url = `${publishedHref}#w=${payload}`
                      void navigator.clipboard?.writeText(url)
                      setShareCopied(true)
                      setTimeout(() => setShareCopied(false), 2200)
                    })
                  }}
                  title="Link that carries these pages, so anyone can read the wiki without your vault"
                >
                  {shareCopied ? 'Shared link copied ✓' : 'Share pages'}
                </button>
                <button
                  className="btn tiny ghost"
                  onClick={() =>
                    downloadText(
                      'documind-published-wiki.html',
                      publishedHtml(publishedGroups, {
                        total: wikiSource.length,
                        verified: verifiedCount,
                        generated: new Date().toLocaleString(),
                      }),
                      'text/html',
                    )
                  }
                >
                  Export HTML
                </button>
                <button className="btn tiny ghost" onClick={() => setPublished(false)}>
                  Close
                </button>
              </div>
            </header>

            <div className="pubwiki-body">
              <nav className="pubwiki-nav no-print" aria-label="Wiki pages">
                {wikiQueryValue ? (
                  <div className="pubwiki-group">
                    <h6>
                      Results <span className="muted tiny">{wikiResults.length}</span>
                    </h6>
                    <ul>
                      {wikiResults.length === 0 && <li className="muted tiny">No page matches.</li>}
                      {wikiResults.map((page) => (
                        <li key={page.id}>
                          <button
                            className={`pubwiki-nav-item ${wikiPage === page.id ? 'active' : ''}`}
                            onClick={() => openWikiPage(page)}
                          >
                            <span className={`pubwiki-dot ${page.verifiedAt ? 'ok' : 'warn'}`} aria-hidden="true" />
                            <span className="pubwiki-nav-name">{page.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  publishedGroups.map((group) => (
                    <div className="pubwiki-group" key={group.key}>
                      <h6>
                        <button
                          className="pubwiki-group-link"
                          onClick={() => {
                            setWikiCategory(group.key)
                            setWikiPage(null)
                            syncPublishedUrl(null)
                          }}
                        >
                          {group.label} <span className="muted tiny">{group.profiles.length}</span>
                        </button>
                      </h6>
                      <ul>
                        {group.profiles.map((page) => (
                          <li key={page.id}>
                            <button
                              className={`pubwiki-nav-item ${wikiPage === page.id ? 'active' : ''}`}
                              onClick={() => openWikiPage(page)}
                            >
                              <span className={`pubwiki-dot ${page.verifiedAt ? 'ok' : 'warn'}`} aria-hidden="true" />
                              <span className="pubwiki-nav-name">{page.name}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </nav>

              <main className="pubwiki-main">
                {wikiPageTarget ? (
                  <article className="pubwiki-page">
                    <nav className="pubwiki-crumbs" aria-label="Breadcrumb">
                      <button onClick={homeWiki}>Wiki</button>
                      <span aria-hidden="true">/</span>
                      <button
                        onClick={() => {
                          setWikiCategory(groupKeyFor(wikiPageTarget.category))
                          setWikiPage(null)
                          syncPublishedUrl(null)
                        }}
                      >
                        {groupLabelFor(wikiPageTarget.category)}
                      </button>
                      <span aria-hidden="true">/</span>
                      <span>{wikiPageTarget.name}</span>
                    </nav>

                    <h1 className="pubwiki-title">
                      {wikiPageTarget.name}
                      {wikiPageTarget.verifiedAt ? (
                        <span className="pill verified">
                          ✓ Level 2
                          {wikiPageTarget.verifiedBy ? ` · ${wikiPageTarget.verifiedBy}` : ''}
                        </span>
                      ) : (
                        <span className="pill warn">Level 1</span>
                      )}
                    </h1>
                    <p className="pubwiki-meta muted tiny">
                      {wikiPageTarget.category}
                      {wikiPageTarget.title ? ` · ${wikiPageTarget.title}` : ''} · updated{' '}
                      {new Date(wikiPageTarget.lastUpdated).toLocaleDateString()} ·{' '}
                      {supportingDocs(wikiPageTarget).length} source document
                      {supportingDocs(wikiPageTarget).length === 1 ? '' : 's'}
                    </p>

                    <div className="pubwiki-columns">
                      <div className="pubwiki-prose">
                        <p className="pubwiki-lead">
                          {wikiPageTarget.bio ||
                            'Level 1 page: this entity was found in the documents, and nobody has written it up yet.'}
                        </p>
                        {wikiPageTarget.bio && (
                          <span className={`chip ${wikiPageTarget.bioSource === 'human' ? 'verified' : 'plain'}`}>
                            {wikiPageTarget.bioSource === 'human' ? 'summary written by a person' : summaryCredit(wikiPageTarget)}
                          </span>
                        )}

                        <h2>Key signals</h2>
                        {wikiPageTarget.keySignals.length > 0 ? (
                          <div className="chip-list">
                            {wikiPageTarget.keySignals.map((signal) => (
                              <span className="chip" key={signal}>
                                {signal}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="muted tiny">None recorded.</p>
                        )}

                        <h2>Relationships ({wikiPageTarget.relationships.length})</h2>
                        {wikiPageTarget.relationships.length > 0 ? (
                          <ul className="pubwiki-links">
                            {wikiPageTarget.relationships.map((rel, i) => (
                              <li key={`${rel.target}-${i}`}>
                                <span className="rel-verb">{relationshipVerb(rel)}</span>{' '}
                                <button
                                  className={`wikilink ${pageFor(rel.target) ? '' : 'missing'}`}
                                  onClick={() => openWikiLink(rel.target)}
                                  title={
                                    pageFor(rel.target)
                                      ? `Open the ${rel.target} page`
                                      : 'No page yet — click to create one'
                                  }
                                >
                                  {rel.target}
                                </button>
                                {relationshipEvidence(rel) ? <span className="muted tiny"> — {relationshipEvidence(rel)}</span> : null}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="muted tiny">
                            None yet — the editable view has <b>Link relationships</b> to derive them.
                          </p>
                        )}

                        <h2>Cited in ({supportingDocs(wikiPageTarget).length})</h2>
                        {supportingDocs(wikiPageTarget).length > 0 ? (
                          <ul className="pubwiki-sources">
                            {supportingDocs(wikiPageTarget).map((doc) => (
                              <li key={doc.id}>
                                <a
                                  href={`${window.location.origin}${window.location.pathname}?tab=library&doc=${encodeURIComponent(doc.id)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {doc.file.name}
                                </a>
                                <span className="muted tiny">{evidenceSnippet(doc, wikiPageTarget.name)}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="muted tiny">No document mentions this name yet.</p>
                        )}

                        {backlinksFor(wikiPageTarget).length > 0 && (
                          <>
                            <h2>Linked from ({backlinksFor(wikiPageTarget).length})</h2>
                            <ul className="pubwiki-links">
                              {backlinksFor(wikiPageTarget).map((other) => {
                                const rel = other.relationships.find(
                                  (item) => entityKey(item.target) === entityKey(wikiPageTarget.name),
                                )
                                return (
                                  <li key={other.id}>
                                    <button className="wikilink" onClick={() => openWikiPage(other)}>
                                      {other.name}
                                    </button>
                                    {rel ? (
                                      <span className="muted tiny">
                                        {' '}
                                        {relationshipVerb(rel)} {wikiPageTarget.name}
                                      </span>
                                    ) : null}
                                  </li>
                                )
                              })}
                            </ul>
                          </>
                        )}

                        {mentionLinks.length > 0 && (
                          <>
                            <h2>Mentioned with ({mentionLinks.length})</h2>
                            <ul className="pubwiki-sources">
                              {mentionLinks.map((mention) => (
                                <li key={mention.name}>
                                  <button className="wikilink" onClick={() => openWikiLink(mention.name)}>
                                    {mention.name}
                                  </button>
                                  <span className="muted tiny">
                                    {mention.file} — {mention.evidence}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </div>

                      <aside className="pubwiki-infobox">
                        <h6>At a glance</h6>
                        <dl>
                          <dt>Type</dt>
                          <dd>{wikiPageTarget.category}</dd>
                          {wikiPageTarget.title && (
                            <>
                              <dt>Title</dt>
                              <dd>{wikiPageTarget.title}</dd>
                            </>
                          )}
                          <dt>Accuracy</dt>
                          <dd>{wikiPageTarget.verifiedAt ? 'Level 2 · human-verified' : 'Level 1 · not verified'}</dd>
                          <dt>Updated</dt>
                          <dd>{new Date(wikiPageTarget.lastUpdated).toLocaleDateString()}</dd>
                          <dt>Sources</dt>
                          <dd>{supportingDocs(wikiPageTarget).length}</dd>
                          <dt>Links</dt>
                          <dd>
                            {wikiPageTarget.relationships.length} out · {backlinksFor(wikiPageTarget).length} in
                          </dd>
                        </dl>
                        {!readOnly && (
                          <div className="row no-print">
                            <button
                              className="btn tiny"
                              onClick={() => {
                                setPublished(false)
                                setPreviewId(wikiPageTarget.id)
                              }}
                            >
                              Open editor
                            </button>
                            {wikiPageTarget.verifiedAt ? (
                              <button className="btn tiny ghost" onClick={() => unmarkVerified(wikiPageTarget.id)}>
                                Undo verification
                              </button>
                            ) : (
                              <button className="btn tiny ghost" onClick={() => markVerified(wikiPageTarget.id)}>
                                ✓ Verify
                              </button>
                            )}
                          </div>
                        )}
                        <a
                          className="review-link muted tiny"
                          href={`${window.location.origin}${window.location.pathname}?tab=wiki&entity=${encodeURIComponent(wikiPageTarget.name)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Review link
                        </a>
                      </aside>
                    </div>
                  </article>
                ) : wikiCategory ? (
                  <article className="pubwiki-page">
                    <nav className="pubwiki-crumbs" aria-label="Breadcrumb">
                      <button onClick={homeWiki}>Wiki</button>
                      <span aria-hidden="true">/</span>
                      <span>{groupLabelForKey(wikiCategory)}</span>
                    </nav>
                    <h1 className="pubwiki-title">{groupLabelForKey(wikiCategory)}</h1>
                    <p className="pubwiki-meta muted tiny">
                      {categoryProfiles.length} page{categoryProfiles.length === 1 ? '' : 's'}
                    </p>
                    <ul className="pubwiki-list">
                      {categoryProfiles.map((page) => (
                        <li key={page.id}>
                          <button className="wikilink" onClick={() => openWikiPage(page)}>
                            {page.name}
                          </button>
                          <span className="muted tiny">
                            {page.bio
                              ? page.bio.slice(0, 140)
                              : `${supportingDocs(page).length} source document(s) · level ${page.verifiedAt ? '2' : '1'}`}
                          </span>
                        </li>
                      ))}
                      {categoryProfiles.length === 0 && <li className="muted tiny">No pages in this group yet.</li>}
                    </ul>
                  </article>
                ) : (
                  <article className="pubwiki-page pubwiki-home">
                    <h1 className="pubwiki-title">Wiki</h1>
                    <p className="pubwiki-lead">
                      Every entity these documents mention, one page each. {verifiedCount} of{' '}
                      {wikiSource.length} pages have been read and verified by a person (level 2); the rest
                      are level 1 — taken from the documents and still waiting for a person.
                    </p>

                    <div className="pubwiki-cards">
                      {publishedGroups.map((group) => (
                        <button
                          className="pubwiki-card"
                          key={group.key}
                          onClick={() => {
                            setWikiCategory(group.key)
                            setWikiPage(null)
                            syncPublishedUrl(null)
                          }}
                        >
                          <strong>{group.label}</strong>
                          <span className="muted tiny">{group.profiles.length} pages</span>
                          <span className="pubwiki-card-names">
                            {group.profiles.slice(0, 3).map((p) => p.name).join(' · ')}
                            {group.profiles.length > 3 ? ' …' : ''}
                          </span>
                        </button>
                      ))}
                    </div>

                    <h2>Recently updated</h2>
                    <ul className="pubwiki-list">
                      {recentWikis.map((page) => (
                        <li key={page.id}>
                          <button className="wikilink" onClick={() => openWikiPage(page)}>
                            {page.name}
                          </button>
                          <span className="muted tiny">
                            {page.category} · {new Date(page.lastUpdated).toLocaleDateString()}
                          </span>
                        </li>
                      ))}
                      {recentWikis.length === 0 && <li className="muted tiny">No pages yet.</li>}
                    </ul>

                    {unverifiedWikis.length > 0 && (
                      <>
                        <h2>Waiting for a human ({unverifiedWikis.length})</h2>
                        <ul className="pubwiki-list">
                          {unverifiedWikis.slice(0, 10).map((page) => (
                            <li key={page.id}>
                              <button className="wikilink" onClick={() => openWikiPage(page)}>
                                {page.name}
                              </button>
                              <span className="muted tiny">level 1 · needs a person</span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}

                    <h2>All pages ({wikiSource.length})</h2>
                    <ul className="pubwiki-all">
                      {sortedWikis.map((page) => (
                        <li key={page.id}>
                          <button className="wikilink" onClick={() => openWikiPage(page)}>
                            {page.name}
                          </button>
                        </li>
                      ))}
                      {sortedWikis.length === 0 && <li className="muted tiny">No pages yet.</li>}
                    </ul>
                  </article>
                )}
              </main>
            </div>
          </div>,
          document.body,
        )}

      {reviewOpen &&
        createPortal(
          <div
            className="review-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Review wiki profiles"
            onClick={() => setReviewOpen(false)}
          >
          <div className="review-panel" onClick={(e) => e.stopPropagation()}>
            <div className="review-panel-head">
              {reviewTarget ? (
                <div>
                  <p className="muted tiny">
                    Proposed profile ·{' '}
                    {reviewTarget.verifiedAt ? 'Level 2 · human-verified' : 'Level 1 · not verified yet'}
                  </p>
                  <h4>{reviewTarget.name}</h4>
                  <span className="muted tiny">
                    {reviewTarget.category} · {checkedCount} of {reviewItems.length} items checked
                  </span>
                </div>
              ) : (
                <div>
                  <p className="muted tiny">Review all profiles · level 2 needs a person</p>
                  <h4>
                    {project.wikis.length} profile{project.wikis.length === 1 ? '' : 's'}
                  </h4>
                  <span className="muted tiny">
                    {project.wikis.filter((w) => w.verifiedAt).length} human-verified ·{' '}
                    {project.wikis.filter((w) => w.itemChecks && Object.keys(w.itemChecks).length > 0).length} started
                  </span>
                </div>
              )}
              <div className="row">
                {reviewTarget && (
                  <button className="btn tiny ghost" onClick={() => setReviewId(null)}>
                    All profiles
                  </button>
                )}
                <button className="btn tiny ghost" onClick={() => setReviewOpen(false)}>
                  Close
                </button>
              </div>
            </div>

            <div className="review-panel-body">
              {reviewTarget ? (
                <>
                  <p className="muted tiny">
                    Read each item against the evidence, then confirm it. A person can only set this profile to level 2
                    once every item is checked.
                  </p>
                  <ul className="review-items">
                    {reviewItems.map((item) => {
                      const checked = Boolean(reviewTarget.itemChecks?.[item.key])
                      return (
                        <li key={item.key} className={checked ? 'is-checked' : ''}>
                          <button
                            type="button"
                            className="review-item-toggle"
                            aria-pressed={checked}
                            onClick={() => toggleReviewItem(reviewTarget, item.key)}
                          >
                            <span className="tick" aria-hidden="true">
                              {checked ? '✓' : '○'}
                            </span>
                            <span className="review-item-copy">
                              <span className="review-item-kind">{item.kind}</span>
                              <span className="review-item-label">{item.label}</span>
                              {item.detail && <span className="muted tiny">{item.detail}</span>}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  <p className="muted tiny">
                    {checkedCount === reviewItems.length
                      ? 'All items checked — this profile can be marked level 2.'
                      : `${reviewItems.length - checkedCount} item${
                          reviewItems.length - checkedCount === 1 ? '' : 's'
                        } still unchecked.`}
                  </p>
                </>
              ) : project.wikis.length === 0 ? (
                <p className="muted tiny">No profiles yet — create them from the entity registry first.</p>
              ) : (
                <div className="review-list">
                  {groupProfiles(project.wikis).map((group) => (
                    <section className="review-group" key={group.key}>
                      <h5 className="review-group-title">
                        {group.label} <span className="muted tiny">{group.profiles.length}</span>
                      </h5>
                      <ul className="review-list-rows">
                        {group.profiles.map((profile) => {
                          const items = profileReviewItems(profile, supportingDocs(profile))
                    const done = items.filter((i) => profile.itemChecks?.[i.key]).length
                    const all = items.length > 0 && done === items.length
                    return (
                      <li key={profile.id} className={profile.verifiedAt ? 'is-verified' : ''}>
                        <button
                          type="button"
                          className="review-list-main"
                          onClick={() => setReviewId(profile.id)}
                          title="Open the item list for this profile"
                        >
                          <b>{profile.name}</b>
                          <span className="muted tiny">
                            {profile.category} · {done}/{items.length} items checked
                            {profile.bio?.trim() ? '' : ' · no summary yet'}
                          </span>
                        </button>
                        <div className="review-list-actions">
                          {profile.verifiedAt ? (
                            <span className="pill verified">✓ Level 2</span>
                          ) : (
                            <>
                              <span className="pill warn">Level 1</span>
                              <button
                                className="btn tiny"
                                onClick={() => markVerified(profile.id)}
                                disabled={!all}
                                title={all ? 'Every item checked' : 'Open the items and check them first'}
                              >
                                ✓ Verify
                              </button>
                            </>
                          )}
                          <button className="btn tiny ghost" onClick={() => setReviewId(profile.id)}>
                            Items
                          </button>
                          <button
                            className="btn tiny ghost danger"
                            onClick={() => deleteProfile(profile.id)}
                            title="Delete this profile"
                          >
                            Delete
                          </button>
                        </div>
                      </li>
                    )
                        })}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>

            {reviewTarget && (
              <div className="review-panel-foot">
                {reviewTarget.verifiedAt ? (
                  <>
                    <span className="pill verified">
                      ✓ Level 2 · human-verified
                      {reviewTarget.verifiedBy ? ` · ${reviewTarget.verifiedBy}` : ''} ·{' '}
                      {new Date(reviewTarget.verifiedAt).toLocaleDateString()}
                    </span>
                    <button className="btn small ghost" onClick={() => unmarkVerified(reviewTarget.id)}>
                      Undo verification
                    </button>
                  </>
                ) : (
                  <>
                    <span className="pill warn">Level 1 · waiting for a person</span>
                    <button
                      className="btn small"
                      onClick={() => markVerified(reviewTarget.id)}
                      disabled={checkedCount < reviewItems.length}
                      title={
                        checkedCount < reviewItems.length
                          ? 'Check every item first — level 2 means a person read this data'
                          : 'A person has read every item and checked it against the documents'
                      }
                    >
                      ✓ Verify by a human
                    </button>
                  </>
                )}
                <button
                  className="btn small ghost"
                  onClick={() => checkAllReviewItems(reviewTarget, reviewItems.map((i) => i.key))}
                  disabled={checkedCount === reviewItems.length}
                  title="Confirm the remaining items after reading them"
                >
                  Confirm all remaining
                </button>
                <button
                  className="btn small ghost danger"
                  onClick={() => {
                    deleteProfile(reviewTarget.id)
                    setReviewId(null)
                  }}
                >
                  Delete profile
                </button>
                <a
                  className="review-link muted tiny"
                  href={`${window.location.origin}${window.location.pathname}?tab=wiki&entity=${encodeURIComponent(reviewTarget.name)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Review link
                </a>
              </div>
            )}
          </div>
        </div>,
          document.body,
        )}
    </div>
  )
}

/** A self-contained, printable copy of the published wiki — no scripts, no external assets. */
export function publishedHtml(
  groups: { label: string; profiles: WikiProfile[] }[],
  meta: { total: number; verified: number; generated: string },
): string {
  const esc = (value: string) =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const sections = groups
    .map(
      (group) => `<section>
  <h2>${esc(group.label)} <span class="count">${group.profiles.length}</span></h2>
${group.profiles
  .map(
    (p) => `  <article>
    <h3>${esc(p.name)}${p.title ? ` <em>${esc(p.title)}</em>` : ''} ${
      p.verifiedAt ? '<span class="ok">&#10003; human-verified</span>' : '<span class="warn">unverified</span>'
    }</h3>
    <p class="meta">${esc(p.category)} &middot; ${p.supportingDocIds.length} source document(s) &middot; updated ${esc(
      new Date(p.lastUpdated).toLocaleDateString(),
    )}</p>
    ${p.bio ? `<p>${esc(p.bio)}</p>` : '<p class="meta">No summary yet.</p>'}
    ${p.bio ? `<p class="meta">${esc(summaryCreditSentence(p))}</p>` : ''}
    ${p.keySignals.length ? `<p class="meta">Signals: ${esc(p.keySignals.join(' · '))}</p>` : ''}
    ${
      p.relationships.length
        ? `<ul>${p.relationships
            .map((r) => {
              const evidence = relationshipEvidence(r)
              return `<li>${esc(relationshipPhrase(p.name, r))}${evidence ? ` <span class="meta">(${esc(evidence)})</span>` : ''}</li>`
            })
            .join('')}</ul>`
        : ''
    }
  </article>`,
  )
  .join('\n')}
</section>`,
    )
    .join('\n')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Wiki — published view</title>
<style>
  body{font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;max-width:760px;margin:40px auto;padding:0 18px;color:#16181d;background:#fff}
  h1{font-size:24px;margin:0 0 4px} h2{font-size:18px;margin:28px 0 8px;border-bottom:1px solid #e2e5ea;padding-bottom:4px}
  h3{font-size:16px;margin:18px 0 2px} h3 em{font-style:normal;font-weight:400;color:#4a5260}
  .meta{color:#5b6472;font-size:13px;margin:2px 0} .count{color:#5b6472;font-size:13px;font-weight:400}
  .ok{color:#146c43;font-size:12px;font-weight:600} .warn{color:#8a6d1f;font-size:12px;font-weight:600}
  ul{margin:6px 0 0 18px;padding:0} hr{border:0;border-top:1px solid #e2e5ea;margin:28px 0 10px}
</style></head>
<body>
<h1>Wiki — published view</h1>
<p class="meta">${meta.total} profile(s) &middot; ${meta.verified} human-verified &middot; generated ${esc(meta.generated)}</p>
${sections || '<p class="meta">No profiles yet.</p>'}
<hr>
<p class="meta">Level 1 = taken from the documents. Level 2 = read and verified by a person.</p>
</body></html>`
}

function evidenceSnippet(doc: WorkspaceDoc, name: string): string {
  const text = (doc.text ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return 'No text extracted from this document.'
  const idx = text.toLowerCase().indexOf(name.toLowerCase())
  if (idx < 0) return `${text.slice(0, 160)}${text.length > 160 ? '…' : ''}`
  const start = Math.max(0, idx - 80)
  const end = Math.min(text.length, idx + name.length + 100)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

export interface ReviewItem {
  key: string
  kind: string
  label: string
  detail?: string
}

const REVIEW_GROUPS: { key: string; label: string; match: (category: string) => boolean }[] = [
  { key: 'people', label: 'People', match: (c) => c === 'Person' },
  { key: 'places', label: 'Places', match: (c) => c === 'Place' },
  { key: 'organizations', label: 'Organizations', match: (c) => c === 'Organization' },
  {
    key: 'other',
    label: 'Other',
    match: (c) => c !== 'Person' && c !== 'Place' && c !== 'Organization',
  },
]

/** Group profiles by type (people, places, organizations, other) in a fixed order. */
export function groupProfiles(profiles: WikiProfile[]) {
  return REVIEW_GROUPS.map((group) => ({
    key: group.key,
    label: group.label,
    profiles: profiles.filter((p) => group.match(p.category)),
  })).filter((group) => group.profiles.length > 0)
}

/** One checklist row per proposed data point, so a person can read a profile item by item. */
export function profileReviewItems(profile: WikiProfile, supporting: WorkspaceDoc[]): ReviewItem[] {
  const items: ReviewItem[] = [
    { key: 'entity', kind: 'Entity', label: profile.name, detail: `Extracted as a ${profile.category.toLowerCase()}` },
    { key: 'category', kind: 'Category', label: profile.category, detail: 'Check this is the right kind of entity' },
  ]
  if (profile.title) {
    items.push({ key: 'title', kind: 'Title', label: profile.title, detail: 'Role tagged by the user' })
  }
  if (profile.valuation) {
    items.push({ key: 'valuation', kind: 'Valuation', label: `$${profile.valuation.toLocaleString()}` })
  }
  if (profile.bio?.trim()) items.push({ key: 'summary', kind: 'Summary', label: profile.bio.trim() })
  for (const signal of profile.keySignals) {
    items.push({ key: `signal:${signal}`, kind: 'Signal', label: signal })
  }
  for (const rel of profile.relationships) {
    items.push({
      key: `rel:${rel.target}|${rel.type}`,
      kind: 'Relationship',
      label: relationshipPhrase(profile.name, rel),
      detail: rel.notes,
    })
  }
  for (const doc of supporting) {
    items.push({
      key: `doc:${doc.id}`,
      kind: 'Evidence',
      label: doc.file.name,
      detail: evidenceSnippet(doc, profile.name),
    })
  }
  return items
}

function buildLocalBio(profile: WikiProfile, supporting: WorkspaceDoc[]): string {
  const docsText = supporting.map((d) => d.file.name).join(', ') || 'no documents'
  const signals = profile.keySignals.join('; ') || 'no manual signals'
  return `${profile.name} is a ${profile.category.toLowerCase()} referenced in ${docsText}. Known signals: ${signals}. This profile was built from the vault. Generate a richer bio when a model is available.`
}