import {
  classifyPredicate,
  inverseRelationship,
  makeRelationship,
  relationshipEvidence,
  relationshipPhrase,
  relationshipVerb,
  sameRelationship,
} from '../src/lib/relationships.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}

check('works for is defined', classifyPredicate('works for').id, 'works-for')
check('located at is a place link', classifyPredicate('located at').id, 'located-in')
check('an unknown predicate stays associated', classifyPredicate('mentioned near').id, 'associated')
check('the inverse of works for is employs', classifyPredicate('works for').inverseId, 'employs')

const forward = makeRelationship('Analytical Engine', 'works-for', 'works for the firm')
check('a new link keeps the defined kind', forward.kind, 'works-for')
check('the phrase uses the defined verb', relationshipPhrase('Ada Lovelace', forward), 'Ada Lovelace works for Analytical Engine')
check('document words stay as evidence', relationshipEvidence(forward), 'works for the firm')

const back = inverseRelationship('Ada Lovelace', forward)
check('the other page says employs', relationshipPhrase('Analytical Engine', back), 'Analytical Engine employs Ada Lovelace')
check('the inverse keeps the document words', back.notes, 'works for the firm')

const older = { target: 'Shawnee, OK', type: 'Neutral' as const, notes: 'located at' }
check('an older link reads its note', relationshipVerb(older), 'located at')
check('the same fact is not added twice', sameRelationship(forward, { ...forward }), true)
check('a different kind is a different fact', sameRelationship(forward, makeRelationship('Analytical Engine', 'owns')), false)

console.log(failures === 0 ? '\nPASS: wiki relationships' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
