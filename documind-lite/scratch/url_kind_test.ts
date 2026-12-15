import {
  classifyUrl,
  findNonWebLinks,
  ftpProxyUrl,
  ftpTargetLabel,
  isFtpUrl,
  nonWebSummary,
  schemeNote,
} from '../src/lib/urlKind.ts'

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

// 1. Schemes are told apart, including the ones a browser refuses.
check('https is web', classifyUrl('https://example.com/a'), 'web')
check('http is web', classifyUrl('http://example.com'), 'web')
check('a bare host counts as web', classifyUrl('example.com'), 'web')
check('ftp is ftp', classifyUrl('ftp://ftp.ncbi.nlm.nih.gov/genomes/'), 'ftp')
check('ftps is ftp', classifyUrl('ftps://secure.example/pub'), 'ftp')
check('file is file', classifyUrl('file:///Users/me/report.pdf'), 'file')
check('mailto is mail', classifyUrl('mailto:a@b.c'), 'mail')
check('an unknown scheme is other', classifyUrl('gopher://example.com'), 'other')
check('an empty address is other', classifyUrl(''), 'other')
check('scheme matching is case-insensitive', classifyUrl('FTP://FTP.GNU.ORG/'), 'ftp')
check('ftp is recognised as ftp', isFtpUrl('ftp://ftp.gnu.org/'), true)
check('https is not ftp', isFtpUrl('https://ftp.gnu.org/'), false)

// 2. The warning tells the truth for each scheme.
checkTrue('ftp explains the browser limit', /not opened by browsers/.test(schemeNote('ftp://ftp.gnu.org/')))
checkTrue('the ftp note offers the local helper', /local helper/.test(schemeNote('ftp://x/')))
checkTrue('file explains itself', /cannot be opened from a web page/.test(schemeNote('file:///x')))
check('web needs no warning', schemeNote('https://example.com'), '')
checkTrue('mail says it is copied and not contacted', /does not sign in to a mail server/.test(schemeNote('mailto:a@b.c')))

// 3. Discovery in fetched text: real archives are reported, web links are not.
const page = `Mirrors live at ftp://ftp.ncbi.nlm.nih.gov/genomes/ and backup at ftps://ftp.funet.fi/pub/.
See https://example.com/docs for notes, or the local copy at file:///tmp/notes.txt. Punctuation: (ftp://ftp.gnu.org/gnu/) ends the sentence.`
const links = findNonWebLinks(page)
check('every non-web scheme is found, web links are skipped', links.filter((l) => l.kind === 'web').length, 0)
check('the ftp sources are found', links.filter((l) => l.kind === 'ftp').length, 3)
check('the file path is found', links.filter((l) => l.kind === 'file').length, 1)
check('a duplicated address is reported once', links.filter((l) => l.url === 'ftp://ftp.ncbi.nlm.nih.gov/genomes/').length, 1)
checkTrue('a trailing paren is not part of the address', links.some((l) => l.url === 'ftp://ftp.gnu.org/gnu/'))
checkTrue('no address keeps a trailing full stop', links.every((l) => !/[.,;:!?]$/.test(l.url)))
check('an empty page discovers nothing', findNonWebLinks(''), [])
check('plain prose discovers nothing', findNonWebLinks('nothing to see here'), [])
const withMail = findNonWebLinks('Data is at ftp://ftp.gnu.org/gnu/ and questions go to mailto:archive@example.org or ada@example.org.')
check('a mailto and a bare mail address are both found', withMail.filter((link) => link.kind === 'mail').map((link) => link.url).sort(), [
  'mailto:ada@example.org',
  'mailto:archive@example.org',
])
check('the ftp address beside a mail address is still found', withMail.filter((link) => link.kind === 'ftp').length, 1)

// 4. The opening route and the label.
check('the helper is given the encoded address', ftpProxyUrl('ftp://ftp.gnu.org/gnu/'), '/api/ftp?url=ftp%3A%2F%2Fftp.gnu.org%2Fgnu%2F')
check('a root address is labelled as a listing', ftpTargetLabel('ftp://ftp.ncbi.nlm.nih.gov/'), 'ftp.ncbi.nlm.nih.gov (root listing)')
check('a path is shown on the host', ftpTargetLabel('ftp://ftp.gnu.org/gnu/'), 'ftp.gnu.org/gnu/')

// 5. The summary counts what was found.
check('the summary names the ftp sources', nonWebSummary(links), '3 FTP sources · 1 other scheme')
check('one source reads in the singular', nonWebSummary([{ url: 'ftp://a/', kind: 'ftp' }]), '1 FTP source')
check('nothing found reads empty', nonWebSummary([]), '')

console.log(failures === 0 ? '\nPASS: url kinds (ftp discovery and handling)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
