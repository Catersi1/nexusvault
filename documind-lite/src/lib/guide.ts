import { CHANGELOG } from './changelog'
import { FEATURE_AREAS, featureCount, offlineFeatureCount } from './features'
import { buildPdf, downloadPdf, type PdfSection } from './pdf'

/**
 * The feature guide PDF. Built from the same list the Settings tab renders, so the document cannot
 * describe features the app does not have, or miss ones it does. The date and time it was made are
 * printed on the first page, because a guide without a date is a rumour.
 */
export interface GuideFacts {
  /** When this was generated, ISO. */
  generatedAt: string
  docs: number
  characters: number
  entities: number
  located: number
  provider: string
  /** True when the selected provider sends document text off this machine. */
  cloud?: boolean
  model: string
  appOrigin: string
}

/** Local names stay on this machine. Anything else, including Grok, does not. */
function providerLeavesTheMachine(facts: GuideFacts): boolean {
  if (facts.cloud != null) return facts.cloud
  if (/\(local\)/.test(facts.provider)) return false
  return facts.provider !== 'Ollama' && facts.provider !== 'LM Studio'
}

/** "14 December 2026 at 7:43:16 PM" — unambiguous, and includes the time as asked. */
export function stamp(iso: string): string {
  const date = new Date(iso)
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return `${day} at ${time} (${zone})`
}

export function guideSections(facts: GuideFacts): PdfSection[] {
  const sections: PdfSection[] = []

  sections.push({
    heading: 'How to read this',
    lines: [
      `Generated: ${stamp(facts.generatedAt)}`,
      `Where it came from: ${facts.appOrigin}`,
      'Every feature below is marked with its network story: "offline" means it works with the connection switched off, "opt-in" means it only reaches out when you ask.',
      `${featureCount()} features in ${FEATURE_AREAS.length} areas. ${offlineFeatureCount()} of them need no network at all.`,
    ],
  })

  sections.push({
    heading: 'Your vault right now',
    lines: [
      `Documents: ${facts.docs}`,
      `Characters read: ${facts.characters.toLocaleString()}`,
      `Entities the documents name: ${facts.entities}`,
      `Places on the map: ${facts.located}`,
      `AI provider selected: ${facts.provider}${facts.model ? ` (model: ${facts.model})` : ' (no model chosen)'}`,
    ],
  })

  sections.push({
    heading: 'The tabs',
    lines: FEATURE_AREAS.map((area) => `- ${area.area} [${area.tab}]: ${area.summary}`),
  })

  sections.push({
    heading: 'Every feature, by area',
    lines: FEATURE_AREAS.flatMap((area) => [
      `${area.area} (${area.features.length})`,
      ...area.features.map(
        (feature) => `- ${feature.name} — ${feature.what} [${feature.needsNetwork === 'no' ? 'offline' : 'opt-in'}]`,
      ),
      '',
    ]),
  })

  sections.push({
    heading: 'What changed',
    lines: CHANGELOG.flatMap((entry) => [`${entry.date} — ${entry.title}`, ...entry.items.map((item) => `- ${item}`), '']),
  })

  sections.push({
    heading: 'Privacy, in plain words',
    lines: [
      'Files are read and OCR runs on this machine, with language data bundled into the app.',
      'Documents and the project live in this browser\'s vault, tied to this address. There is no account and nothing is uploaded to the people who made this app.',
      providerLeavesTheMachine(facts)
        ? `The AI provider selected is ${facts.provider.replace(/ API$/, '')}, a cloud service: the text you send for extraction, summary or translation leaves this machine. Switch to Ollama or LM Studio for anything that must stay here.`
        : 'The AI provider selected runs on this machine, so document text does not leave it. A cloud provider can be selected instead, for computers that cannot run a capable local model.',
      'Online research and geocoding are opt-in per action, and the app says so wherever they are offered.',
      'Place lookup uses a list of 1,251 notable places bundled into the app.',
    ],
  })

  return sections
}

export function buildFeatureGuidePdf(facts: GuideFacts): Uint8Array {
  return buildPdf({
    title: 'DocuMind Lite — Feature Guide',
    subtitle: `Every feature, every tab, and what changed. Made ${stamp(facts.generatedAt)}.`,
    footer: 'DocuMind Lite',
    sections: guideSections(facts),
  })
}

/** The name a downloaded guide is saved under, with the date in it so two files never collide. */
export function guideFileName(iso: string): string {
  return `documind-feature-guide-${iso.slice(0, 10)}.pdf`
}

/** Save the feature guide, which includes every dated change, and return the file name. */
export function downloadChangeGuide(facts: GuideFacts): string {
  const name = guideFileName(facts.generatedAt)
  downloadPdf(name, buildFeatureGuidePdf(facts))
  return name
}
