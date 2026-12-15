/**
 * Small helpers that were being re-implemented per file. Keeping them here means the Library and
 * Settings can never disagree about how big a file is, or about what counts as a duplicate.
 */

/** A file size in the one style the whole app uses: one decimal, B below a kilobyte. */
export const fmtBytes = (n: number): string => {
  if (n < 1024) return `${n} B`
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1048576).toFixed(1)} MB`
}

/**
 * Drop repeats, comparing a trimmed, lower-cased string form. The first occurrence wins and keeps its
 * original spelling, so "Tulsa" stays "Tulsa" even when "tulsa" appears later.
 */
export const dedupe = <T,>(items: T[]): T[] => {
  const seen = new Set<string>()
  return items.filter((item) => {
    const key = String(item).trim().toLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}
