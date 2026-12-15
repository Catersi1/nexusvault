import {
  filterResources,
  hostOf,
  isBlocked,
  isSaved,
  makeResource,
  removeResource,
  resourceCounts,
  resourceOrder,
  setResourceList,
  statusOf,
  toggleBookmark,
  upsertResource,
} from '../src/lib/researchResources.ts'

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

// 1. Hosts, so one entry covers every page on a site.
check('a host is read without www', hostOf('https://www.example.com/path?q=1'), 'example.com')
check('a bare domain is accepted', hostOf('example.com'), 'example.com')
check('an unusable address has no host', hostOf('not a url'), '')
check('an empty address has no host', hostOf(''), '')

// 2. Adding from the form.
const added = makeResource('r1', { name: 'Court records', url: 'https://www.okbar.org/search' })
check('a new resource is named from its host when unnamed', makeResource('r2', { url: 'okbar.org' }).name, 'okbar.org')
check('a new resource is bookmarked on add', added.bookmark, true)
check('a scheme-less address is fixed on add', makeResource('r3', { url: 'okbar.org' }).url, 'https://okbar.org')
check('the name the user typed is kept', added.name, 'Court records')

// 3. Add, then add the same host again: update, never duplicate.
let list = [added]
list = upsertResource(list, makeResource('r9', { url: 'okbar.org', description: 'Oklahoma Bar Association' }))
check('the same host does not duplicate', list.length, 1)
check('the second add fills in the description', list[0].description, 'Oklahoma Bar Association')
check('bookmarking twice is not needed', list[0].bookmark, true)
const second = makeResource('r4', { name: 'Weather', url: 'https://forecast.weather.gov' })
list = upsertResource(list, second)
check('a different host is added', list.length, 2)

// 4. Bookmarks toggle off and on.
list = toggleBookmark(list, 'r1')
check('a bookmark toggles off', list.find((r) => r.id === 'r1')?.bookmark, false)
list = toggleBookmark(list, 'r1')
check('a bookmark toggles back on', list.find((r) => r.id === 'r1')?.bookmark, true)

// 5. Green and block lists, and that block always wins.
list = setResourceList(list, 'r1', 'green')
check('a resource can join the green list', statusOf(list, 'https://okbar.org/other-page'), 'green')
list = setResourceList(list, 'r1', 'block')
check('a resource can move to the block list', statusOf(list, 'okbar.org'), 'block')
check('a blocked host is blocked anywhere on the site', isBlocked(list, 'https://www.okbar.org/anything'), true)
check('an unknown host is neither', statusOf(list, 'https://example.org'), null)
list = setResourceList(list, 'r1', null)
check('a resource can leave both lists', statusOf(list, 'okbar.org'), null)

// 6. Saved check, so a catalog row knows its state.
check('a saved host is recognised', isSaved(list, 'https://okbar.org/whatever'), true)
check('an unsaved host is not', isSaved(list, 'https://nasa.gov'), false)

// 7. Filtering and counts.
list = setResourceList(list, 'r4', 'green')
const blocked = makeResource('r5', { name: 'Spam', url: 'spam.example' })
list = setResourceList(upsertResource(list, blocked), 'r5', 'block')
check('counts cover every list', resourceCounts(list), { all: 3, bookmarked: 3, green: 1, blocked: 1 })
check('the blocked filter shows only blocked entries', filterResources(list, 'blocked').map((r) => r.name), ['Spam'])
check('the green filter shows only trusted entries', filterResources(list, 'green').map((r) => r.name), ['Weather'])
check('a search matches a name or address', filterResources(list, 'all', 'okbar').map((r) => r.name), ['Court records'])
check('an unbookmarked resource drops out of the bookmark filter', filterResources(toggleBookmark(list, 'r4'), 'bookmarked').length, 2)
check('bookmarked resources come first', resourceOrder(list)[0].bookmark, true)

// 8. Deleting.
list = removeResource(list, 'r5')
check('a deleted resource is gone', list.some((r) => r.id === 'r5'), false)
check('deleting the last one leaves an empty list', removeResource([added], 'r1'), [])

console.log(failures === 0 ? '\nPASS: research resources (add, bookmark, green, block, delete)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
