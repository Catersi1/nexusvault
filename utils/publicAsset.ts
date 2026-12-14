/** A file in `public/`, prefixed with the Vite base so GitHub Pages (`/nexusvault/`) resolves it. */
export function publicAsset(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${path.replace(/^\/+/, '')}`;
}
