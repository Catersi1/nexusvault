import type { PyramidMember } from '../types'
import { significanceTiers, type EntityProfile } from './connections'

/** A short name for a rung when the user has not written one. */
export function defaultTierLabel(index: number, total: number): string {
  if (index === 0) return 'Apex'
  if (total > 1 && index === total - 1) return 'Base'
  if (index === 1) return 'Inner circle'
  if (index === 2) return 'Middle'
  return `Rung ${index + 1}`
}

/** The document ranking, as members the user can then drag. */
export function membersFromProfiles(profiles: EntityProfile[]): PyramidMember[][] {
  return significanceTiers(profiles).map((tier) =>
    tier.map((profile) => ({
      key: profile.key,
      name: profile.name,
      kind: profile.kind,
    })),
  )
}

/**
 * Move a name onto another rung, and optionally before a neighbour.
 * `toIndex` is the position in the rung before the move. An empty trailing rung stays, so a rung
 * the user added remains a place to drop.
 */
export function moveMember(
  tiers: PyramidMember[][],
  key: string,
  toTier: number,
  toIndex?: number,
): PyramidMember[][] {
  const member = tiers.flat().find((item) => item.key === key)
  if (!member || toTier < 0) return tiers
  const fromTier = tiers.findIndex((tier) => tier.some((item) => item.key === key))
  const fromIndex = fromTier < 0 ? -1 : tiers[fromTier].findIndex((item) => item.key === key)
  const next = tiers.map((tier) => tier.filter((item) => item.key !== key))
  while (next.length <= toTier) next.push([])
  let index = toIndex == null ? next[toTier].length : toIndex
  if (fromTier === toTier && fromIndex >= 0 && fromIndex < index) index -= 1
  index = Math.max(0, Math.min(index, next[toTier].length))
  next[toTier] = [...next[toTier].slice(0, index), member, ...next[toTier].slice(index)]
  return next
}

/** Add a name. Returns null when that name is already on the pyramid. */
export function addMember(
  tiers: PyramidMember[][],
  member: PyramidMember,
  tierIndex: number,
): PyramidMember[][] | null {
  if (!member.key || tiers.some((tier) => tier.some((item) => item.key === member.key))) return null
  const next = tiers.length === 0 ? [[]] : tiers.map((tier) => [...tier])
  const index = Math.max(0, Math.min(tierIndex, next.length - 1))
  next[index] = [...next[index], member]
  return next
}

export function removeMember(tiers: PyramidMember[][], key: string): PyramidMember[][] {
  const next = tiers.map((tier) => tier.filter((item) => item.key !== key))
  return next.length === 0 ? [[]] : next
}

export function addTier(tiers: PyramidMember[][]): PyramidMember[][] {
  return [...tiers.map((tier) => [...tier]), []]
}

/** Drop an empty rung. A rung that still holds names is left alone, and the apex always stays. */
export function removeTier(tiers: PyramidMember[][], index: number): PyramidMember[][] {
  if (tiers.length <= 1) return tiers
  if ((tiers[index]?.length ?? 0) > 0) return tiers
  return tiers.filter((_, tierIndex) => tierIndex !== index)
}

export function retitleTiers(labels: string[] | undefined, tiers: PyramidMember[][], index: number, label: string): string[] {
  const next = tiers.map((_, tierIndex) => labels?.[tierIndex] ?? defaultTierLabel(tierIndex, tiers.length))
  next[index] = label
  return next
}
