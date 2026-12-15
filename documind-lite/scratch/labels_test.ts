import type { ProjectState, WikiProfile } from '../src/types.ts'
import {
  dataLabels,
  dataLevel,
  findingsForProfile,
  labelLines,
  levelSummary,
  needsSuggestionPass,
  suggestedCount,
  summaryCredit,
  summaryCreditSentence,
  titleLineFor,
} from '../src/lib/labels.ts'
import { publishedHtml } from '../src/components/WikiView.tsx'
import type { TitleFinding } from '../src/lib/titles.ts'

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

const profile = (over: Partial<WikiProfile> = {}): WikiProfile =>
  ({
    id: 'p1',
    name: 'Marcus Webb',
    category: 'Person',
    bio: '',
    keySignals: [],
    relationships: [],
    supportingDocIds: [],
    lastUpdated: '2026-12-14T00:00:00.000Z',
    valuation: 0,
    ...over,
  }) as WikiProfile

const finding = (over: Partial<TitleFinding> = {}): TitleFinding =>
  ({
    id: 'marcus webb|purchasing manager|2024|agreement.txt',
    name: 'Marcus Webb',
    key: 'marcus webb',
    title: 'Purchasing Manager',
    from: '2024',
    docName: 'agreement.txt',
    quote: 'Marcus Webb, Purchasing Manager, signed the agreement.',
    source: 'scan',
    level: 1,
    at: '2026-12-14T00:00:00.000Z',
    ...over,
  }) as TitleFinding

// 1. An empty page is level 0 — nothing has been established at all.
check('an empty page is level 0', dataLevel(profile(), []), 0)
check('an empty page says so plainly', levelSummary([]), 'level 0 · nothing recorded yet')

// 2. A page built from the user's own documents is level 1, automatically.
check('a page with a model bio is level 1', dataLevel(profile({ bio: 'A supplier contact.' }), []), 1)
check('a title read from a document makes the page level 1', dataLevel(profile(), [finding()]), 1)
check('a page never rises above its own review state', dataLevel(profile({ bio: 'x', bioSource: 'ai' }), []), 1)

// 3. A suggestion alone leaves the page at level 0.
check('a suggested title alone is level 0', dataLevel(profile(), [finding({ level: 0, source: 'wikipedia' })]), 0)

// 4. A person's action is level 2, whether it is a review or a human-written bio.
check('a reviewed page is level 2', dataLevel(profile({ verifiedAt: '2026-12-14T00:00:00.000Z' }), []), 2)
check('a human-written bio is level 2', dataLevel(profile({ bio: 'I checked this.', bioSource: 'human' }), []), 2)
check('a confirmed title makes the page level 2', dataLevel(profile(), [finding({ level: 2 })]), 2)

// 5. Every item on the page is labelled with its level and where it came from.
const labels = dataLabels(profile({ bio: 'A supplier contact.' }), [
  finding(),
  finding({ id: 'wiki-1', title: 'Vice President', from: '2021', to: '2024' }),
  finding({
    id: 'wiki-2',
    title: 'Director',
    level: 0,
    source: 'wikipedia',
    origin: { kind: 'wikipedia', title: 'Acme Corp', url: 'https://en.wikipedia.org/wiki/Acme' },
  }),
])
check('an older bio does not claim a local model', labels.find((l) => l.what === 'Bio')?.from, 'written from your documents')
check(
  'a bio names the model that wrote it',
  dataLabels(profile({ bio: 'A supplier contact.', bioSource: 'ai', bioModel: 'Grok · grok-4.7' }), []).find((l) => l.what === 'Bio')?.from,
  'written by Grok · grok-4.7 from your documents',
)
check('the bio is level 1', labels.find((l) => l.what === 'Bio')?.level, 1)
check('a document title names its document', labels.find((l) => /Purchasing Manager/.test(l.what))?.from, 'read from agreement.txt')
check('a Wikipedia suggestion names the article', labels.find((l) => /Director/.test(l.what))?.from, 'suggested by Wikipedia\'s “Acme Corp”')
check('a suggestion keeps its address', labels.find((l) => /Director/.test(l.what))?.url, 'https://en.wikipedia.org/wiki/Acme')
check('a suggestion keeps its sentence', labels.find((l) => /Director/.test(l.what))?.quote, 'Marcus Webb, Purchasing Manager, signed the agreement.')
check('a reviewed page also labels the review', dataLabels(profile({ verifiedAt: '2026-12-14T00:00:00.000Z', verifiedBy: 'Dana' }), []).some((l) => /Dana/.test(l.from)), true)

// 6. The one line a card shows.
check('a mixed page admits it is mixed', levelSummary(labels), `level 0–1 · some of this page is suggested · not verified by AI or a person`)
check('a purely document-built page reads as level 1', levelSummary([{ level: 1, what: 'Bio', from: 'x' }]), 'level 1 · read from your documents · not human-checked')
check('the unverified count is reported', suggestedCount(labels), 1)
check('a clean page has nothing suggested', suggestedCount([{ level: 1, what: 'Bio', from: 'x' }]), 0)

// 7. Whether a page still needs its automatic suggestion pass — and it happens once.
check('a new page needs a suggestion pass', needsSuggestionPass(profile(), []), true)
check('a page already suggested to does not', needsSuggestionPass(profile({ suggestedAt: '2026-12-14T00:00:00.000Z' }), []), false)
check('a page a person reviewed needs nothing suggested', needsSuggestionPass(profile({ verifiedAt: '2026-12-14T00:00:00.000Z' }), []), false)
check('a page that already has a suggestion needs no second pass', needsSuggestionPass(profile(), [finding({ level: 0 })]), false)

// 8. Findings are matched to the page by the same identity the rest of the app uses.
const project = {
  titleFindings: [
    finding({ name: 'TULSA OFFICE', key: 'tulsa office' }),
    finding({ id: 'other', key: 'tulsa office', name: 'Tulsa Office' }),
  ],
} as unknown as ProjectState
check('a page finds its own findings', findingsForProfile(project.titleFindings ?? [], profile({ name: 'Tulsa Office' })).length, 2)
check('a page with no findings gets none', findingsForProfile(project.titleFindings ?? [], profile({ name: 'Nobody' })), [])
check('the card title line reads with its dates', titleLineFor(profile(), [finding()]), 'Purchasing Manager (2024–)')
check('a page with no findings has no title line', titleLineFor(profile(), []), undefined)

// 9. The exportable label lines carry the level and the origin.
const lines = labelLines(
  { titleFindings: [finding({ level: 0, source: 'wikipedia', origin: { kind: 'wikipedia', title: 'Acme', url: 'https://en.wikipedia.org/wiki/Acme' } })] } as unknown as ProjectState,
  profile(),
)
checkTrue('a label line states its level', lines.some((line) => line.startsWith('[level 0]')))
checkTrue('a label line states where it came from', lines.some((line) => /Acme/.test(line) && /en\.wikipedia\.org/.test(line)))

const grokPage = profile({ bio: 'A note.', bioSource: 'ai', bioModel: 'Grok · grok-4.7' })
check('the chip names Grok', summaryCredit(grokPage), 'summary written by Grok · grok-4.7')
check('a printed page names Grok', summaryCreditSentence(grokPage), 'Summary written by Grok · grok-4.7.')
const html = publishedHtml([{ label: 'People', profiles: [grokPage] }], { total: 1, verified: 0, generated: '2026-12-14' })
checkTrue('the printed wiki names the model', html.includes('Summary written by Grok · grok-4.7.'))
checkTrue('the printed wiki does not call every page local', !html.includes('local model'))

console.log(failures === 0 ? '\nPASS: profile data labels (level 0/1/2, automatic)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
