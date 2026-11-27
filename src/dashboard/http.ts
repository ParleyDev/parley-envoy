/**
 * Just enough web server for the dashboard, on Node's own `http`: a router, JSON in and out, cookies, the built web app
 * as static files, and security headers. No framework, so it's all here to read.
 */
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'

export class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export interface Req {
  raw: IncomingMessage
  res: ServerResponse
  method: string
  path: string
  query: URLSearchParams
  params: Record<string, string>
  cookies: Record<string, string>
  /** The request's JSON body (up to 64 KB). */
  body<T = Record<string, unknown>>(): Promise<T>
}

/** What a handler returns: JSON (status 200), nothing (204), or it answers `res` itself and returns `undefined`. */
type Handler = (req: Req) => Promise<unknown>

export class Router {
  private readonly routes: { method: string; pattern: RegExp; keys: string[]; handler: Handler }[] = []

  /** `path` may hold `:name` parts, e.g. `/api/guilds/:id/tags/:name`. */
  on(method: string, path: string, handler: Handler) {
    const keys: string[] = []
    const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_, k: string) => { keys.push(k); return '([^/]+)' })}$`)
    this.routes.push({ method, pattern, keys, handler })
    return this
  }

  match(method: string, path: string) {
    let allowed = false
    for (const r of this.routes) {
      const m = r.pattern.exec(path)
      if (!m) continue
      if (r.method !== method) { allowed = true; continue }
      const params: Record<string, string> = {}
      try { r.keys.forEach((k, n) => { params[k] = decodeURIComponent(m[n + 1]!) }) }
      catch { throw new HttpError(400, 'Bad request') }
      return { handler: r.handler, params }
    }
    return allowed ? 'method' as const : null
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of (header ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at <= 0) continue
    // Another site on the same domain may set cookies that aren't encoded: keep them as they are.
    const value = part.slice(at + 1).trim()
    try { out[part.slice(0, at).trim()] = decodeURIComponent(value) } catch { out[part.slice(0, at).trim()] = value }
  }
  return out
}

export function setCookie(res: ServerResponse, name: string, value: string, opts: { maxAge: number; secure: boolean; path?: string }) {
  const cookie = `${name}=${encodeURIComponent(value)}; Path=${opts.path ?? '/'}; Max-Age=${opts.maxAge}; HttpOnly; SameSite=Lax${opts.secure ? '; Secure' : ''}`
  const prev = res.getHeader('Set-Cookie')
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [String(prev)] : []), cookie])
}

export function readBody<T>(req: IncomingMessage, limit = 64 * 1024): Promise<T> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > limit) { reject(new HttpError(413, 'That request is too big.')); req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text) return resolve({} as T)
      let data: unknown
      try { data = JSON.parse(text) } catch { return reject(new HttpError(400, 'The request body must be JSON.')) }
      // Every endpoint takes an object.
      if (typeof data !== 'object' || data === null || Array.isArray(data)) return reject(new HttpError(400, 'The request body must be a JSON object.'))
      resolve(data as T)
    })
    req.on('error', reject)
  })
}

export function sendJson(res: ServerResponse, status: number, data: unknown) {
  const body = JSON.stringify(data)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

/** Headers for every response: no framing, no sniffing, and scripts only from here. */
export function securityHeaders(res: ServerResponse, parleyUrl: string) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${parleyUrl} https:`,
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    `form-action 'self' ${parleyUrl}`,
  ].join('; '))
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp', '.json': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
}

/**
 * Serve the built web app: real files as they are (hashed /assets/ files cached for a year), and index.html for every
 * other path so the app's own router can show the page.
 */
export async function serveStatic(rootDir: string, path: string, res: ServerResponse) {
  const root = resolve(rootDir)
  let decoded: string
  try { decoded = decodeURIComponent(path) } catch { throw new HttpError(400, 'Bad request') }
  const safe = normalize(decoded).replace(/^([/\\])+/, '')
  let file = join(root, safe)
  if (!file.startsWith(root + sep) && file !== root) throw new HttpError(404, 'Not found')
  let info = await stat(file).catch(() => null)
  if (!info?.isFile()) {
    if (extname(safe) && !safe.endsWith('.html')) throw new HttpError(404, 'Not found')
    file = join(root, 'index.html')
    info = await stat(file).catch(() => null)
    if (!info) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('The dashboard has not been built yet. Run: npm run build')
      return
    }
  }
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': safe.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  // The file can vanish between stat and open (a rebuild): end the response instead of crashing.
  createReadStream(file).on('error', () => res.destroy()).pipe(res)
}
