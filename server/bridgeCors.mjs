/** Browser origins allowed to call the local Neo4j bridge. */
export function isAllowedBridgeOrigin(origin) {
  if (!origin) return true;
  try {
    const url = new URL(origin);
    const host = url.hostname;
    const loopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    return (url.protocol === 'http:' || url.protocol === 'https:') && loopback;
  } catch {
    return false;
  }
}
