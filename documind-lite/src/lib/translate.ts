import { ollamaChat, type ServerMode } from './ollama'

const SYSTEM_TRANSLATE = `You translate document text from Tagalog/Filipino to English.

Return only the English translation. Do not include explanations, notes, headers, or the source text.

Keep names, dates, amounts, account numbers, and identifiers faithful to the source. Preserve the meaning and tone. Do not invent facts. If a sentence is already English, translate it naturally only when needed.`

const CHUNK_CHARS = 2600

const TAGALOG_WORDS = new Set([
  'ang',
  'ng',
  'sa',
  'mga',
  'ay',
  'ako',
  'ikaw',
  'kami',
  'tayo',
  'sila',
  'sina',
  'man',
  'na',
  'po',
  'opo',
  'ba',
  'ngunit',
  'pero',
  'dahil',
  'kapag',
  'kung',
  'ayon',
  'hindi',
  'oo',
  'wala',
  'may',
  'roon',
  'dito',
  'doon',
  'marami',
  'mataas',
  'mababa',
  'dokumento',
  'kay',
  'saan',
  'kailan',
  'ano',
  'sino',
  'paano',
  'bukas',
  'kanina',
  'ngayon',
  'araw',
  'tao',
  'pulis',
  'kopon',
  'pera',
  'bahay',
  'kain',
  'gumawa',
  'napaka',
  'magandang',
  'tawag',
  'pangalan',
  'mismo',
  'tunay',
  'mahirap',
  'isingit',
  'salamat',
  'paalam',
  'buhay',
  'lagi',
  'kasalukuyan',
  'nakita',
  'kilala',
  'dumating',
  'nagpasya',
  'isenyo',
  'natapos',
  'susi',
  'tawag',
])

const ENGLISH_WORDS = new Set([
  'the',
  'and',
  'to',
  'of',
  'in',
  'is',
  'it',
  'this',
  'that',
  'with',
  'for',
  'on',
  'as',
  'was',
  'are',
  'be',
  'by',
  'from',
  'at',
  'or',
  'an',
  'not',
  'have',
  'has',
  'had',
  'but',
  'they',
  'he',
  'she',
  'we',
  'you',
  'your',
  'our',
  'their',
  'there',
  'here',
  'which',
  'who',
  'whom',
  'what',
  'when',
  'where',
  'why',
  'how',
  'document',
  'date',
  'total',
  'invoice',
])

export function looksTagalog(text: string): boolean {
  const words = (text.toLowerCase().match(/[a-z]+/g) ?? [])
  if (words.length < 25) return false
  let tagalog = 0
  let english = 0
  for (const word of words) {
    if (TAGALOG_WORDS.has(word)) tagalog += 1
    if (ENGLISH_WORDS.has(word)) english += 1
  }
  return tagalog >= 4 && tagalog > english * 1.5
}

function splitChunks(text: string, size: number): string[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  if (trimmed.length <= size) return [trimmed]

  const chunks: string[] = []
  let start = 0
  while (start < trimmed.length) {
    let end = Math.min(start + size, trimmed.length)
    if (end < trimmed.length) {
      const sentenceBreak = Math.max(
        trimmed.lastIndexOf('. ', end - 1),
        trimmed.lastIndexOf('! ', end - 1),
        trimmed.lastIndexOf('? ', end - 1),
      )
      const spaceBreak = trimmed.lastIndexOf(' ', end - 1)
      const next = Math.max(sentenceBreak + 1, spaceBreak + 1)
      if (next > start) end = next
    }
    const chunk = trimmed.slice(start, end).trim()
    if (chunk) chunks.push(chunk)
    start = end
  }
  return chunks
}

export async function translateText(
  text: string,
  settings: { baseUrl: string; model: string; useAI: boolean; mode: ServerMode },
  onProgress?: (done: number, total: number) => void,
): Promise<string> {
  if (!settings.useAI || !settings.model) {
    throw new Error('Enable local AI and choose a model first.')
  }
  const chunks = splitChunks(text, CHUNK_CHARS)
  if (chunks.length === 0) return ''

  const parts: string[] = []
  for (let index = 0; index < chunks.length; index += 1) {
    onProgress?.(index, chunks.length)
    const part = await ollamaChat(settings.baseUrl, settings.model, SYSTEM_TRANSLATE, chunks[index], {
      mode: settings.mode,
    })
    parts.push(part.trim())
  }
  onProgress?.(chunks.length, chunks.length)
  return parts.filter(Boolean).join('\n\n')
}