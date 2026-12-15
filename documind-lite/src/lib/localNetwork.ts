import { defaultProviderUrl } from './providers'

export type AddressSpace = 'local' | 'loopback'

export interface PageLocation {
  origin: string
  hostname: string
  protocol: string
  search: string
}

/** Loopback is this machine. Local is the LAN, including an address like 192.168.4.20. */
export function hostAddressSpace(hostname: string): AddressSpace | undefined {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') return 'loopback'
  if (host.endsWith('.local')) return 'local'
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return 'local'
  return undefined
}

/**
 * A public https page may call an http address on the LAN once the browser grants local-network
 * access. Naming the address space is what lets that call through mixed-content blocking.
 * A page that is already on the LAN does not need it.
 */
export function localNetworkInit(
  targetUrl: string,
  page: Pick<PageLocation, 'protocol' | 'hostname'>,
): { targetAddressSpace?: AddressSpace } {
  if (page.protocol !== 'https:') return {}
  if (hostAddressSpace(page.hostname)) return {}
  let target: URL
  try {
    target = new URL(targetUrl)
  } catch {
    return {}
  }
  if (target.protocol !== 'http:') return {}
  const space = hostAddressSpace(target.hostname)
  if (!space) return {}
  return { targetAddressSpace: space }
}

/**
 * Which LM Studio address this page should use.
 * The published site used to swap a home address for /api/llm on the public host. That host is not
 * on the home network, so the call could never arrive. Keep a saved LAN address, and turn that
 * public-host proxy back into the LAN default. ?ai=proxy still forces the same-origin proxy for a
 * server that really is in front of LM Studio.
 */
export function lmStudioBaseForPage(storedBase: string, page: Pick<PageLocation, 'origin' | 'hostname' | 'search'>): string {
  const origin = page.origin.replace(/\/+$/, '')
  const params = new URLSearchParams(page.search.replace(/^\?/, ''))
  if (params.get('ai') === 'proxy') return `${origin}/api/llm`
  const current = storedBase.replace(/\/+$/, '')
  const proxy = `${origin}/api/llm`
  const onPublicPage = !hostAddressSpace(page.hostname)
  if (onPublicPage && (!current || current === proxy)) return defaultProviderUrl('openai')
  if (!current) return defaultProviderUrl('openai')
  return storedBase
}
