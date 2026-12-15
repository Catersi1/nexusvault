import { entityIndex, splitPersonLabel } from '../src/lib/workspace.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}

// 1. Labels that carry a role after a comma are split, so the person is indexed once.
check('split person + role', splitPersonLabel('Marcus Webb, Purchasing Manager'), {
  name: 'Marcus Webb',
  title: 'Purchasing Manager',
})
check('plain person', splitPersonLabel('Dana Reed'), { name: 'Dana Reed' })
check('place with comma', splitPersonLabel('Tulsa, Oklahoma'), { name: 'Tulsa, Oklahoma' })
check('address with digits survives', splitPersonLabel('Dana Reed, 123 Industrial Blvd'), {
  name: 'Dana Reed, 123 Industrial Blvd',
})
check('company suffix untouched', splitPersonLabel('Northwind Traders, Inc.'), {
  name: 'Northwind Traders, Inc.',
})

// 2. The same name must never appear under two types.
const doc = {
  id: 'd1',
  file: { name: 'invoice.txt' } as File,
  text: 'Invoice for Dana Reed',
  status: 'done' as const,
  extraction: {
    mode: 'ai' as const,
    people: ['Marcus Webb, Purchasing Manager', 'Dana Reed'],
    organizations: ['Northwind Traders'],
    places: ['Tulsa, Oklahoma', 'Marcus Webb, Purchasing Manager', 'Dana Reed'],
    dates: [],
    keyValues: {},
  },
  signals: [],
  facts: [],
  timeline: [],
  notes: [],
} as never

const entities = entityIndex([doc] as never)
const names = entities.map((e) => `${e.type}:${e.name}`)
check('no duplicate across types', names, [
  'person:Dana Reed',
  'person:Marcus Webb',
  'org:Northwind Traders',
  'place:Tulsa, Oklahoma',
])
check('role split keeps the title', entities.find((e) => e.name === 'Marcus Webb')?.title, 'Purchasing Manager')

console.log(failures === 0 ? '\nPASS: entity split + dedupe' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
