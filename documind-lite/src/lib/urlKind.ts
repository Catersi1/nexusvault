/**
 * What kind of address something is. A browser cannot open `ftp://` at all (Chrome, Firefox and
 * Safari all removed FTP), so an FTP source has to be recognised as FTP and handled by the app's own
 * local helper instead of being rendered as a web link that silently does nothing.
 */
export type UrlKind = 'web' | 'ftp' | 'file' | 'feed' | 'mail' | 'other'

export function classifyUrl(url: string): UrlKind {
  const value = (url ?? '').trim()
  if (!value) return 'other'
  const scheme = value.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase()
  if (!scheme) return 'web'
  if (scheme === 'http' || scheme === 'https') return 'web'
  if (scheme === 'ftp' || scheme === 'ftps') return 'ftp'
  if (scheme === 'file') return 'file'
  if (scheme === 'mailto') return 'mail'
  if (scheme === 'feed' || scheme === 'rss' || scheme === 'atom') return 'feed'
  return 'other'
}

export function isFtpUrl(url: string): boolean {
  return classifyUrl(url) === 'ftp'
}

/** A plain-language warning for a scheme a browser will not follow. */
export function schemeNote(url: string): string {
  const kind = classifyUrl(url)
  if (kind === 'ftp') {
    return 'FTP addresses are not opened by browsers any more. Use “Open with the local helper” (it reads the source through the app’s own server), or copy the address for Finder or an FTP client.'
  }
  if (kind === 'file') return 'Local file paths cannot be opened from a web page.'
  if (kind === 'other') return 'This address uses a scheme a browser cannot open.'
  return ''
}

/** The address the local helper reads, so a discovered FTP source can actually be opened. */
export function ftpProxyUrl(url: string): string {
  return `/api/ftp?url=${encodeURIComponent(url.trim())}`
}

/** Host and path, for a row that has to show what an FTP source is before opening it. */
export function ftpTargetLabel(url: string): string {
  const value = url.trim().replace(/^ftps?:\/\//i, '')
  const host = value.split('/')[0]
  const path = value.slice(host.length)
  return path && path !== '/' ? `${host}${path}` : `${host} (root listing)`
}

const SCHEME_LINK_RE =
  /\b(?:ftp|ftps|file|gopher|sftp|smb|tftp):\/\/[^\s"'<>()\[\]{}|\\^`]+/gi

/**
 * Non-web sources mentioned in text the app has fetched. A page that says "data at
 * ftp://ftp.ncbi.nlm.nih.gov/genomes/" is telling us where a real archive lives, so it is reported
 * rather than dropped.
 */
export function findNonWebLinks(text: string): { url: string; kind: UrlKind }[] {
  if (!text) return []
  const found = new Map<string, UrlKind>()
  for (const match of text.matchAll(SCHEME_LINK_RE)) {
    // Trailing sentence punctuation is not part of the address.
    const url = match[0].replace(/[.,;:!?]+$/, '')
    if (!url) continue
    const kind = classifyUrl(url)
    if (kind === 'web') continue
    if (!found.has(url)) found.set(url, kind)
  }
  return [...found.entries()].map(([url, kind]) => ({ url, kind }))
}

/** A short description of the discovered sources, for the line above them. */
export function nonWebSummary(links: { url: string; kind: UrlKind }[]): string {
  const ftp = links.filter((link) => link.kind === 'ftp').length
  const other = links.length - ftp
  const parts = [ftp ? `${ftp} FTP source${ftp === 1 ? '' : 's'}` : '', other ? `${other} other scheme` : ''].filter(
    Boolean,
  )
  return parts.join(' · ')
}
