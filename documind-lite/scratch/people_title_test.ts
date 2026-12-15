import { tagPerson, titleForPerson, titlesByKey } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/people'
import { emptyProject, type ProjectState, type WikiProfile } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/types.ts'

let failures = 0
const eq = (label: string, actual: unknown, expected: unknown) => {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  if (a === b) console.log(`  ok   ${label}`)
  else {
    failures += 1
    console.log(`  FAIL ${label}\n       got      ${a}\n       expected ${b}`)
  }
}

const base: ProjectState = emptyProject()

// Tagging a brand-new person records the directory entry and creates the wiki profile.
const tagged = tagPerson(base, 'Dana Reed', 'Author')
console.log('titles dir:', JSON.stringify(tagged.peopleTitles))
console.log('profiles:', tagged.wikis.map((w) => `${w.name}(${w.category}, ${w.title ?? 'no title'})`).join(' | '))

eq('directory entry is keyed by the normalized name', tagged.peopleTitles?.['dana reed'], 'Author')
eq('a wiki profile is created', tagged.wikis.length, 1)
eq('the new profile is a Person', tagged.wikis[0].category, 'Person')
eq('the title lands on the profile', tagged.wikis[0].title, 'Author')
eq('titleForPerson resolves the tag', titleForPerson(tagged, 'Dana Reed'), 'Author')
eq('resolution ignores case and padding', titleForPerson(tagged, '  dana reed '), 'Author')
eq('titlesByKey exposes the tag for auto-labelling', titlesByKey(tagged).get('dana reed'), 'Author')

// A future document mentioning the same person resolves the same title with no extra work.
const futurePeople = ['Dana Reed', 'Someone New']
eq(
  'future document people resolve titles automatically',
  futurePeople.map((p) => titleForPerson(tagged, p) ?? '—'),
  ['Author', '—'],
)

// Tagging a person who already has a profile updates it instead of duplicating.
const existing: WikiProfile = {
  id: 'w1',
  name: 'Miza Dont Trip',
  category: 'Person',
  bio: 'Long-standing contact.',
  keySignals: ['known'],
  relationships: [],
  supportingDocIds: [],
  lastUpdated: '2026-12-01T00:00:00.000Z',
  valuation: 0,
}
const withExisting = tagPerson({ ...base, wikis: [existing] }, 'Miza Dont Trip', 'President')
eq('no duplicate profile is created', withExisting.wikis.length, 1)
eq('the existing profile keeps its id', withExisting.wikis[0].id, 'w1')
eq('the existing profile keeps its bio', withExisting.wikis[0].bio, 'Long-standing contact.')
eq('the existing profile gains the title', withExisting.wikis[0].title, 'President')

// Changing a title replaces the old value.
const retagged = tagPerson(tagged, 'Dana Reed', 'President')
eq('re-tagging updates the directory', retagged.peopleTitles?.['dana reed'], 'President')
eq('re-tagging updates the profile', retagged.wikis[0].title, 'President')
eq('re-tagging does not add a profile', retagged.wikis.length, 1)

// A title that only lives on a profile still resolves (old records, edited profiles).
const profileOnly = tagPerson({ ...base, wikis: [{ ...existing, title: 'Editor' }] }, 'Miza Dont Trip', '')
eq('profile title is a fallback source', titleForPerson(profileOnly, 'Miza Dont Trip'), undefined)
eq(
  'profile-only title resolves before clearing',
  titleForPerson({ ...base, wikis: [{ ...existing, title: 'Editor' }] }, 'Miza Dont Trip'),
  'Editor',
)

// Clearing a title removes it everywhere and never creates an empty profile.
const cleared = tagPerson(tagged, 'Dana Reed', '')
eq('clearing removes the directory entry', cleared.peopleTitles?.['dana reed'], undefined)
eq('clearing clears the profile title', cleared.wikis[0].title, undefined)
eq('clearing resolves to nothing', titleForPerson(cleared, 'Dana Reed'), undefined)
const clearedUnknown = tagPerson(base, 'Nobody Here', '')
eq('clearing an unknown person adds no profile', clearedUnknown.wikis.length, 0)

// Blank names are ignored rather than creating junk.
eq('a blank name is ignored', tagPerson(base, '   ', 'Author').wikis.length, 0)

console.log(failures === 0 ? '\nPASS: person titles (tag → wiki + future data)' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
