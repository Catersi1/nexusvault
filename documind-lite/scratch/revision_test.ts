import 'fake-indexeddb/auto'
import {
  MAX_REVISIONS,
  revisionDiffers,
  revisionLabel,
  revisionSource,
  revisionToPatch,
  shouldStore,
  snapshotOf,
  trimRevisions,
} from '../src/lib/revisions.ts'
import { clearRevisions, deleteRevision, loadRevisions, saveRevision } from '../src/lib/vault.ts'
import type { WikiProfile } from '../src/types.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}
function checkTrue(name: string, value: unknown) {
  const ok = Boolean(value)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`)
  if (!ok) failures += 1
}

const page = (over: Partial<WikiProfile> = {}): WikiProfile =>
  ({
    id: 'p1',
    name: 'Dana Reed',
    category: 'Person',
    bio: 'Billed party on invoice INV-2026-7777.',
    keySignals: ['billed to: 123 Industrial Blvd'],
    relationships: [{ target: 'Northwind Traders', type: 'Neutral' }],
    supportingDocIds: ['d1'],
    lastUpdated: '2026-12-14T10:00:00.000Z',
    valuation: 0,
    ...over,
  }) as WikiProfile

// 1. What counts as a change.
check('identical pages do not differ', revisionDiffers(page(), page()), false)
check('a new summary differs', revisionDiffers(page(), page({ bio: 'Rewritten summary.' })), true)
check('a new signal differs', revisionDiffers(page(), page({ keySignals: ['billed to', 'Tulsa'] })), true)
check('a relationship differs', revisionDiffers(page(), page({ relationships: [{ target: 'Marcus Webb', type: 'Pro' }] })), true)
check('a verification differs', revisionDiffers(page(), page({ verifiedAt: '2026-12-14T11:00:00.000Z' })), true)
check('supporting documents are not content', revisionDiffers(page(), page({ supportingDocIds: [] })), false)

// 2. Where a change came from.
check('verification is labelled as such', revisionSource(page(), page({ verifiedAt: '2026-12-14T11:00:00.000Z' })), 'verify')
check('a model summary is labelled ai', revisionSource(page(), page({ bio: 'New from the model', bioSource: 'ai' })), 'ai')
check('a person edit is labelled edit', revisionSource(page(), page({ bio: 'Typed by hand', bioSource: 'human' })), 'edit')

// 3. A snapshot keeps what a restore needs, and nothing that would break identity.
const snap = snapshotOf(page(), 'edit')
check('snapshot points at the page', [snap.profileId, snap.profileName], ['p1', 'Dana Reed'])
check('snapshot keeps the summary', snap.bio, 'Billed party on invoice INV-2026-7777.')
check('snapshot keeps relationships', snap.relationships.length, 1)
checkTrue('snapshot has a timestamp', !Number.isNaN(new Date(snap.at).getTime()))

const patch = revisionToPatch({ ...snap, bio: 'An earlier version.' })
check('restore writes the summary back', patch.bio, 'An earlier version.')
checkTrue('restore does not touch identity', !('id' in patch) && !('supportingDocIds' in patch) && !('name' in patch))
checkTrue('restore refreshes the timestamp', Boolean(patch.lastUpdated))

// 4. Noise control: identical states and rapid duplicates are skipped.
const base = snapshotOf(page(), 'edit', '2026-12-14T10:00:00.000Z')
const same = snapshotOf(page(), 'edit', '2026-12-14T10:00:10.000Z')
check('an identical state is not stored again', shouldStore(base, same), false)
const changedSoon = snapshotOf(page({ bio: 'Different' }), 'edit', '2026-12-14T10:00:05.000Z')
check('same source seconds apart is throttled', shouldStore(base, changedSoon), false)
const changedLater = snapshotOf(page({ bio: 'Different' }), 'edit', '2026-12-14T10:05:00.000Z')
check('a later change is stored', shouldStore(base, changedLater), true)
const modelRun = snapshotOf(page({ bio: 'Model text' }), 'ai', '2026-12-14T10:00:02.000Z')
check('a different source is stored even if close in time', shouldStore(base, modelRun), true)
check('the first revision is always stored', shouldStore(undefined, base), true)

// 5. Trimming keeps the newest.
const many = Array.from({ length: 25 }, (_, i) =>
  snapshotOf(page({ bio: `version ${i}` }), 'edit', new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()),
)
const kept = trimRevisions(many)
check('history is capped', kept.length, MAX_REVISIONS)
check('the newest state is kept', kept[0].bio, 'version 24')
check('the oldest states are dropped', kept.some((rev) => rev.bio === 'version 0'), false)

// 6. History rows read like a story.
const label = revisionLabel(snap)
checkTrue('a row names the source', /edited/.test(label))
checkTrue('a row shows a summary', /Billed party/.test(label))

// 7. Storage round-trip in a real (fake) IndexedDB.
await clearRevisions()
await saveRevision(snapshotOf(page({ bio: 'first' }), 'edit', '2026-12-14T09:00:00.000Z'))
await saveRevision(snapshotOf(page({ bio: 'second' }), 'ai', '2026-12-14T09:30:00.000Z'))
await saveRevision(snapshotOf(page({ id: 'p2', name: 'Marcus Webb', bio: 'other page' }), 'edit', '2026-12-14T09:45:00.000Z'))

const forP1 = await loadRevisions('p1')
check('revisions are per page', forP1.length, 2)
check('newest first', forP1.map((rev) => rev.bio), ['second', 'first'])
check('another page is separate', (await loadRevisions('p2')).length, 1)

await saveRevision(snapshotOf(page({ bio: 'third' }), 'edit', '2026-12-14T10:00:00.000Z'))
const afterThird = await loadRevisions('p1')
check('adding keeps the newest on top', afterThird[0].bio, 'third')

await deleteRevision(forP1[1].id)
check('a single state can be removed', (await loadRevisions('p1')).some((rev) => rev.bio === 'first'), false)

await clearRevisions()
check('history can be cleared', (await loadRevisions('p1')).length, 0)

console.log(failures === 0 ? '\nPASS: page history (snapshots, throttling, storage)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
