import { buildTimeline } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/components/TimelineView'
import type { Extraction } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/types'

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

const extraction: Extraction = {
  fileName: 'inv.txt',
  chars: 100,
  ocr: false,
  summary: '',
  keyValues: [{ key: 'Invoice Date', value: 'December 9, 2026' }],
  people: [],
  organizations: [],
  places: [],
  dates: ['December 9, 2026', 'January 8, 2027'],
  amounts: [],
  actionItems: [],
  relationships: [],
  warnings: [],
  mode: 'ai',
}

const events = buildTimeline([{ fileName: 'inv.txt', extraction }])
console.log('events:', events.map((e) => `${e.label}=${e.detail} [${e.source}]`))

eq('AI dates reach the timeline', events.length, 2)
eq('labeled date keeps its key', events[0].label, 'Invoice Date')
eq('standalone date is added', events[1].label, 'Date mentioned')
eq('standalone date value', events[1].detail, 'January 8, 2027')
eq('no duplicate for the labeled date', events.filter((e) => e.detail === 'December 9, 2026').length, 1)
eq('chronological order', events[0].time < events[1].time, true)
eq('stable key present', events.every((e) => typeof e.key === 'string' && e.key.length > 0), true)

console.log('manual events still work')
const manual = buildTimeline([
  { fileName: 'x.txt', extraction: undefined, timeline: [{ id: 'e1', date: '2026-03-01', event: 'Signed', location: 'Tulsa' }] },
])
eq('manual event added', manual.length === 1 && manual[0].label === 'Signed', true)

console.log(failures === 0 ? '\nPASS: timeline build' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
