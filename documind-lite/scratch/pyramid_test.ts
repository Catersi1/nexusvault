import { addMember, addTier, defaultTierLabel, moveMember, removeMember, removeTier } from '../src/lib/pyramidEdit.ts'
import type { PyramidMember } from '../src/types.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}

const person = (key: string): PyramidMember => ({ key, name: key, kind: 'person' })

const start = [[person('ada')], [person('engine'), person('babbage')]]

check('a name moves down a rung', moveMember(start, 'ada', 1).map((tier) => tier.map((item) => item.key)), [
  [],
  ['engine', 'babbage', 'ada'],
])

check(
  'a name moves before a neighbour',
  moveMember(start, 'babbage', 0, 0).map((tier) => tier.map((item) => item.key)),
  [['babbage', 'ada'], ['engine']],
)

check(
  'moving right inside a rung keeps the requested order',
  moveMember([[person('a'), person('b'), person('c')]], 'a', 0, 2).map((tier) => tier.map((item) => item.key)),
  [['b', 'a', 'c']],
)

check(
  'moving left inside a rung keeps the requested order',
  moveMember([[person('a'), person('b'), person('c')]], 'c', 0, 0).map((tier) => tier.map((item) => item.key)),
  [['c', 'a', 'b']],
)

check('a new lower rung is created when the move asks for one', moveMember([[person('ada')]], 'ada', 1).length, 2)

check('a duplicate name is refused', addMember(start, person('ada'), 1), null)

const added = addMember([[]], person('guess'), 0)
check('a guessed name lands on the apex', added?.map((tier) => tier.map((item) => item.key)), [['guess']])

check('removing a name leaves the rung', removeMember(start, 'ada').map((tier) => tier.map((item) => item.key)), [
  [],
  ['engine', 'babbage'],
])

check('an empty rung can be removed', removeTier([[], [person('ada')]], 0).length, 1)
check('a rung that holds a name stays', removeTier(start, 0).length, 2)
check('adding a rung appends an empty one', addTier(start).length, 3)
check('the bottom rung is called Base', defaultTierLabel(2, 3), 'Base')

console.log(failures === 0 ? '\nPASS: pyramid edits' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
