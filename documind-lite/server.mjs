import http from 'node:http'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(root, 'dist')
const lmBase = process.env.LM_BASE_URL ?? 'http://127.0.0.1:1234'
/**
 * The OpenAI-compatible cloud API a user may switch to in Settings. The key is never written to a
 * file by this app: the browser holds it and sends it with each call, or it can be supplied here as
 * DEEPSEEK_API_KEY for a machine that prefers environment configuration.
 */
const deepseekBase = process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com'
const port = Number(process.env.PORT ?? 4175)
const host = process.env.HOST ?? '0.0.0.0'

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })

const proxyLm = async (req, res, url) => {
  const target = lmBase + url.pathname.slice('/api/llm'.length) + url.search
  const headers = { ...req.headers, host: new URL(target).host }
  delete headers.connection
  delete headers['transfer-encoding']

  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req)
  const upstream = await fetch(target, { method: req.method, headers, body })

  const outHeaders = {}
  upstream.headers.forEach((value, key) => {
    if (['connection', 'transfer-encoding', 'content-encoding', 'content-length'].includes(key)) return
    outHeaders[key] = value
  })
  res.writeHead(upstream.status, outHeaders)
  if (upstream.body) {
    for await (const chunk of upstream.body) res.write(chunk)
  }
  res.end()
}

/**
 * Proxy to DeepSeek, the one cloud provider the app can be pointed at. The upstream host is fixed
 * here rather than taken from the request, so this route cannot be used to reach anything else. The
 * key is forwarded from the caller, or read from the environment when the caller has none.
 */
const proxyDeepseek = async (req, res, url) => {
  const key =
    (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim() ||
    (process.env.DEEPSEEK_API_KEY ?? '').trim()
  if (!key) {
    res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: { message: 'No DeepSeek API key. Add one in Settings on this machine.' } }))
    return
  }
  const path = url.pathname.slice('/api/deepseek'.length) || '/v1/models'
  const target = deepseekBase.replace(/\/+$/, '') + path + url.search
  const headers = {
    'Content-Type': req.headers['content-type'] ?? 'application/json',
    Authorization: `Bearer ${key}`,
    Accept: 'application/json',
  }
  try {
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req)
    const upstream = await fetch(target, { method: req.method, headers, body, signal: AbortSignal.timeout(120_000) })
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Documind-Upstream': deepseekBase,
    })
    if (upstream.body) {
      for await (const chunk of upstream.body) res.write(chunk)
    }
    res.end()
  } catch (error) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: { message: `Could not reach ${deepseekBase}: ${error?.message ?? 'unknown error'}` } }))
  }
}

const serveFile = async (filePath, res, cacheControl) => {
  try {
    const data = await readFile(filePath)
    res.writeHead(200, {
      'Content-Type': mime[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': cacheControl,
    })
    res.end(data)
    return true
  } catch {
    return false
  }
}

/** Bytes of FTP output kept, so a huge directory cannot fill the page or the memory. */
const FTP_MAX_BYTES = 300_000
const FTP_TIMEOUT_MS = 30_000
/** Only FTP is proxied: file:// and http(s) are not, so this cannot read the local disk. */
const FTP_ONLY = /^ftps?:\/\//i

/**
 * Read an FTP/FTPS source on the app's behalf. Browsers removed FTP entirely, so this is the only
 * way a discovered archive can actually be opened. curl does the transfer; the URL is passed through
 * execFile (no shell) and after `--`, so it can never be read as an option.
 */
const readFtp = (target) =>
  new Promise((resolve) => {
    const listing = /\/$/.test(target) || !path.basename(target)
    const args = ['-s', '-m', '25', '--max-filesize', String(FTP_MAX_BYTES), '--connect-timeout', '10']
    if (listing) args.push('--list-only')
    args.push('--', target)
    execFile(
      'curl',
      args,
      { timeout: FTP_TIMEOUT_MS, maxBuffer: FTP_MAX_BYTES, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error && !stdout) {
          resolve({ ok: false, error: (stderr || error.message || 'the server did not answer').trim().slice(0, 400) })
          return
        }
        resolve({ ok: true, text: stdout ?? '', listing })
      },
    )
  })

const proxyFtp = async (res, url) => {
  const target = (url.searchParams.get('url') ?? '').trim()
  if (!target) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Missing url parameter. Add ?url=ftp://host/path')
    return
  }
  if (!FTP_ONLY.test(target)) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Only ftp:// and ftps:// addresses are read here.')
    return
  }
  const result = await readFtp(target)
  if (!result.ok) {
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(result.error)
    return
  }
  const lines = result.text.split(/\r?\n/).filter((line) => line.trim())
  const body = result.listing
    ? `${target}\nDirectory listing — ${lines.length} entr${lines.length === 1 ? 'y' : 'ies'}\n\n${lines.join('\n')}`
    : result.text
  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Documind-Source': target,
    'X-Documind-Kind': result.listing ? 'listing' : 'file',
    'X-Documind-Truncated': result.text.length >= FTP_MAX_BYTES ? 'yes' : 'no',
  })
  res.end(body.slice(0, FTP_MAX_BYTES))
}

/**
 * A read-only fetch, for sources that answer anonymous callers but send no CORS header. The host
 * allow-list is the whole guard: no user-supplied host is ever contacted, only the handful of public
 * research sources named here, and only over https.
 */
const FETCH_ALLOW_HOSTS = new Set([
  'efts.sec.gov',
  'www.sec.gov',
  'export.arxiv.org',
  'arxiv.org',
  'www.wikidata.org',
  'query.wikidata.org',
  'en.wikipedia.org',
  'wikidata.org',
  'nominatim.openstreetmap.org',
  'overpass-api.de',
  'dbpedia.org',
])
const FETCH_MAX_BYTES = 1_500_000
const FETCH_TIMEOUT_MS = 25_000
const FETCH_UA = 'DocuMindLite/1.0 (local research, single user; contact: local app)'

const proxyFetch = async (res, url) => {
  const text = (type, status, body) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
    res.end(body)
  }
  const target = (url.searchParams.get('url') ?? '').trim()
  if (!target) {
    text('text/plain; charset=utf-8', 400, 'Missing url parameter. Add ?url=https://host/path')
    return
  }
  let parsed
  try {
    parsed = new URL(target)
  } catch {
    text('text/plain; charset=utf-8', 400, 'That is not a complete address.')
    return
  }
  if (parsed.protocol !== 'https:') {
    text('text/plain; charset=utf-8', 400, 'Only https:// addresses are read through this route.')
    return
  }
  if (!FETCH_ALLOW_HOSTS.has(parsed.hostname)) {
    text(
      'text/plain; charset=utf-8',
      400,
      `That host is not read through this route. Allowed: ${[...FETCH_ALLOW_HOSTS].join(', ')}`,
    )
    return
  }
  try {
    const upstream = await fetch(parsed, {
      headers: { 'User-Agent': FETCH_UA, Accept: 'application/json, application/xml, text/xml, text/html;q=0.8, */*;q=0.5' },
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    const buffer = Buffer.from(await upstream.arrayBuffer())
    const body = buffer.subarray(0, FETCH_MAX_BYTES)
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Documind-Source': parsed.href,
      'X-Documind-Truncated': buffer.length > FETCH_MAX_BYTES ? 'yes' : 'no',
    })
    res.end(body)
  } catch (error) {
    text('text/plain; charset=utf-8', 502, `Could not read that address: ${error?.message ?? 'unknown error'}`)
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)

    if (url.pathname === '/api/fetch') {
      await proxyFetch(res, url)
      return
    }

    if (url.pathname === '/api/deepseek' || url.pathname.startsWith('/api/deepseek/')) {
      await proxyDeepseek(req, res, url)
      return
    }

    if (url.pathname === '/api/ftp') {
      await proxyFtp(res, url)
      return
    }

    if (url.pathname === '/api/llm' || url.pathname.startsWith('/api/llm/')) {
      await proxyLm(req, res, url)
      return
    }

    const relative = decodeURIComponent(url.pathname)
    const filePath = path.resolve(dist, `.${relative === '/' ? '/index.html' : relative}`)
    if (!filePath.startsWith(dist)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Forbidden')
      return
    }

    // Hashed bundles and OCR data can be cached forever; the HTML shell, the service worker and
    // the manifest must always revalidate, or a deploy never reaches the browser.
    const immutable =
      relative.startsWith('/assets/') ||
      relative.startsWith('/tesseract/') ||
      relative.startsWith('/tessdata/') ||
      relative.startsWith('/icon') ||
      relative === '/apple-touch-icon.png'
    const cacheControl = immutable ? 'public, max-age=31536000, immutable' : 'no-cache'

    if (await serveFile(filePath, res, cacheControl)) return

    // SPA fallback, but never cache the HTML shell so deploys show up immediately.
    await serveFile(path.join(dist, 'index.html'), res, 'no-cache')
  } catch (error) {
    console.error(error)
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Internal server error')
  }
})

server.listen(port, host, () => {
  console.log(`DocuMind serving at http://${host}:${port}`)
  console.log(`LM Studio proxy: ${lmBase}`)
})