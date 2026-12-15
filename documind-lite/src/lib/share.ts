import type { WikiProfile } from '../types'

/**
 * A "published wiki" link has to work on a device that has never seen these documents, and the
 * vault lives in the browser that created it. So the pages travel in the URL fragment: the wiki
 * JSON is deflate-compressed and base64url-encoded. Fragments are never sent to a server, which
 * keeps the promise of the app — nothing leaves the machine that built it.
 */

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function deflate(text: string): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') return new TextEncoder().encode(text)
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function inflate(bytes: Uint8Array, compressed: boolean): Promise<string> {
  if (!compressed || typeof DecompressionStream === 'undefined') return new TextDecoder().decode(bytes)
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Response(stream).text()
}

/** Encode wiki pages for a shareable link. `c` marks a compressed payload. */
export async function encodeWikiSnapshot(profiles: WikiProfile[]): Promise<string> {
  const json = JSON.stringify(profiles)
  const bytes = await deflate(json)
  const compressed = bytes.length < json.length
  return (compressed ? 'c' : 'r') + toBase64Url(bytes)
}

/** Decode a snapshot payload back into wiki pages, or null when the input is unusable. */
export async function decodeWikiSnapshot(value: string): Promise<WikiProfile[] | null> {
  const payload = value.replace(/^#?w=/, '')
  if (!payload) return null
  const compressed = payload[0] === 'c'
  try {
    const text = await inflate(fromBase64Url(payload.slice(1)), compressed)
    const parsed = JSON.parse(text) as unknown
    if (!Array.isArray(parsed)) return null
    return parsed.filter(
      (entry): entry is WikiProfile =>
        Boolean(entry) && typeof entry === 'object' && typeof (entry as WikiProfile).name === 'string',
    )
  } catch {
    return null
  }
}

/** Read a snapshot out of the current URL fragment, if one is there. */
export async function wikiSnapshotFromLocation(): Promise<WikiProfile[] | null> {
  const hash = window.location.hash
  if (!hash.startsWith('#w=')) return null
  return decodeWikiSnapshot(hash)
}

/** The address of this app's published wiki, regardless of the tab the reader is on. */
export function publishedWikiUrl(): string {
  return `${window.location.origin}${window.location.pathname}?tab=wiki&view=published`
}

/**
 * A link that shows the wiki on any device: the pages travel in the fragment, so a browser with no
 * vault can still read them (read-only). Falls back to the plain published address when there is
 * nothing to carry or encoding fails.
 */
export async function buildLiveWikiUrl(profiles: WikiProfile[]): Promise<string> {
  const base = publishedWikiUrl()
  if (!profiles.length) return base
  try {
    return `${base}#w=${await encodeWikiSnapshot(profiles)}`
  } catch {
    return base
  }
}

/** Copy text to the clipboard, with the textarea fallback for browsers without the async API. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the selection fallback
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}
