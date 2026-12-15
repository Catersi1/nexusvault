import { buildPdf, layoutDocument, toAscii, wrapText, type PdfDocument } from '../src/lib/pdf.ts'
import { buildFeatureGuidePdf, guideFileName, guideSections, stamp } from '../src/lib/guide.ts'
import { FEATURE_AREAS, featureCount } from '../src/lib/features.ts'

let failures = 0
function checkTrue(name: string, value: unknown, detail = '') {
  const ok = Boolean(value)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : detail ? `\n   ${detail}` : ''}`)
  if (!ok) failures += 1
}
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}

const decode = (bytes: Uint8Array): string => Array.from(bytes, (b) => String.fromCharCode(b)).join('')

// ---------------------------------------------------------------------------
// Text handling: one byte per character is what makes the offsets exact.
// ---------------------------------------------------------------------------
check('curly punctuation becomes ASCII', toAscii('Marcus’s “invoice” — 1,251 places · opt-in'), "Marcus's \"invoice\" - 1,251 places - opt-in")
checkTrue('nothing above byte 127 survives', Array.from(toAscii('café — naïve · ünïcode')).every((c) => c.charCodeAt(0) < 128))
check('words wrap at the budget', wrapText('one two three four', 7), ['one two', 'three', 'four'])
check('a paragraph break is kept', wrapText('a\nb', 20), ['a', 'b'])
checkTrue('a word longer than the line is broken, not dropped', wrapText('supercalifragilistic', 8).join('').includes('supercal'))
check('an empty line survives as an empty line', wrapText('', 20), [''])
checkTrue('a long word keeps every character', wrapText('abcdefghij', 4, ).join('') === 'abcdefghij')

// ---------------------------------------------------------------------------
// Layout and pagination.
// ---------------------------------------------------------------------------
const long: PdfDocument = {
  title: 'A document long enough to need several pages',
  subtitle: 'with a subtitle',
  footer: 'x',
  sections: Array.from({ length: 8 }, (_, i) => ({
    heading: `Section ${i + 1}`,
    lines: Array.from({ length: 24 }, (_, j) => `- Item ${i + 1}.${j + 1}: ${'text '.repeat(12)}`),
  })),
}
const pages = layoutDocument(long)
checkTrue(`a long document is split across pages (${pages.length})`, pages.length >= 3)
checkTrue('no page is empty', pages.every((page) => page.length > 0))
checkTrue('the first page starts with the title', pages[0][0].text.startsWith('A document long enough'))
checkTrue('every line is inside the page width', pages.every((page) => page.every((line) => line.text.length < 100)))

const short = layoutDocument({ title: 'Short', subtitle: '', footer: '', sections: [{ heading: 'One', lines: ['a line'] }] })
check('a short document is one page', short.length, 1)

// ---------------------------------------------------------------------------
// The file itself: header, trailer, and a cross-reference table that really points at the objects.
// ---------------------------------------------------------------------------
const bytes = buildPdf(long)
const text = decode(bytes)
checkTrue('it starts with the PDF header', text.startsWith('%PDF-1.4\n'))
checkTrue('it ends with the end-of-file marker', text.trimEnd().endsWith('%%EOF'))
checkTrue('no byte above 127 is written', bytes.every((b) => b < 128))
checkTrue('it declares a catalog', /\/Type \/Catalog/.test(text))
checkTrue('it declares a page tree', /\/Type \/Pages/.test(text))
checkTrue('it embeds both fonts', /\/BaseFont \/Helvetica\b/.test(text) && /\/BaseFont \/Helvetica-Bold/.test(text))

const pageObjects = text.match(/\/Type \/Page\b(?!s)/g) ?? []
check('there is one page object per laid-out page', pageObjects.length, pages.length)
checkTrue('the page tree agrees on the count', new RegExp(`/Count ${pages.length}\\b`).test(text))

// The cross-reference table must be right, or readers reject the file.
const xrefMatch = text.match(/xref\n0 (\d+)\n([\s\S]*?)trailer/)
checkTrue('there is a cross-reference table', Boolean(xrefMatch))
const size = Number(xrefMatch?.[1] ?? 0)
const entries = (xrefMatch?.[2] ?? '').trim().split('\n')
check('the table has one entry per object plus the free head', entries.length, size)
let offsetsOk = 0
for (let i = 1; i < entries.length; i += 1) {
  const offset = Number(entries[i].slice(0, 10))
  if (text.slice(offset, offset + `${i} 0 obj`.length) === `${i} 0 obj`) offsetsOk += 1
}
check('every xref offset points at its object', offsetsOk, size - 1)
const startxref = Number(text.match(/startxref\n(\d+)/)?.[1] ?? -1)
check('startxref points at the table', text.slice(startxref, startxref + 4), 'xref')

// Every content stream must declare its own length correctly.
const lengths = [...text.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)]
check('there is one content stream per page', lengths.length, pages.length)
checkTrue('every stream length matches the bytes it carries', lengths.every(([, declared, body]) => Number(declared) === body.length))

// ---------------------------------------------------------------------------
// The guide: every feature present, and the date and time printed.
// ---------------------------------------------------------------------------
const facts = {
  generatedAt: '2026-12-14T19:43:16.000Z',
  docs: 3,
  characters: 12345,
  entities: 7,
  located: 2,
  provider: 'DeepSeek API',
  model: 'deepseek-chat',
  appOrigin: 'http://127.0.0.1:4175',
}
const sections = guideSections(facts)
const flat = sections.flatMap((section) => [section.heading, ...section.lines]).join('\n')
checkTrue('the guide names every feature', FEATURE_AREAS.every((area) => area.features.every((feature) => flat.includes(feature.name))))
checkTrue(`the guide counts the features (${featureCount()})`, new RegExp(`${featureCount()} features in ${FEATURE_AREAS.length} areas`).test(flat))
checkTrue('the guide names every tab', FEATURE_AREAS.every((area) => flat.includes(`[${area.tab}]`)))
checkTrue('the guide marks offline and opt-in', flat.includes('[offline]') && flat.includes('[opt-in]'))
checkTrue('the guide says when it was made', flat.includes('Generated:'))
checkTrue('the guide reports the vault', /Documents: 3/.test(flat) && /Characters read: 12,345/.test(flat))
checkTrue('the guide names the provider in use', /AI provider selected: DeepSeek API \(model: deepseek-chat\)/.test(flat))
checkTrue('the guide warns when the provider is a cloud service', /DeepSeek, a cloud service/.test(flat))
checkTrue('a local provider gets the local wording', /runs on this machine/.test(guideSections({ ...facts, provider: 'Ollama', model: 'llama3' }).flatMap((s) => s.lines).join(' ')))
checkTrue(
  'Grok is described as a cloud service',
  /Grok, a cloud service/.test(guideSections({ ...facts, provider: 'Grok', model: 'grok-4.7', cloud: true }).flatMap((s) => s.lines).join(' ')),
)
checkTrue('the changelog is included with dates', /2026-12-14 —/.test(flat))

const guideBytes = buildFeatureGuidePdf(facts)
const guideText = decode(guideBytes)
checkTrue('the guide is a valid PDF by the same rules', guideText.startsWith('%PDF-1.4') && guideText.trimEnd().endsWith('%%EOF'))
checkTrue('the guide is more than one page', (guideText.match(/\/Type \/Page\b(?!s)/g) ?? []).length > 1)
checkTrue('the stamp carries the date and the time', /\d{1,2} \w+ \d{4} at \d{1,2}:\d{2}:\d{2}/.test(stamp(facts.generatedAt)))
check('the file name carries the date', guideFileName(facts.generatedAt), 'documind-feature-guide-2026-12-14.pdf')
checkTrue('the guide mentions this PDF itself', flat.includes('downloadable PDF'))

console.log(failures === 0 ? '\nPASS: the feature guide PDF is well formed and complete' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
