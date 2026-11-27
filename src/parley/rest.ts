/** A small client for Parley's REST API: bot authentication, JSON in and out, and waiting out rate limits. */

export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export interface RequestOptions {
  /** Shown in the server's audit log next to what the bot did (sent as X-Audit-Log-Reason). */
  reason?: string
  /**
   * Interaction callbacks carry their own token in the URL and need no Authorization header (false). A string is sent
   * as the Authorization header instead of the bot's, e.g. `Bearer <token>` to act for a signed-in person.
   */
  auth?: boolean | string
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export class Rest {
  private readonly api: string
  private readonly token: string
  constructor(api: string, token: string) {
    this.api = api.replace(/\/+$/, '')
    this.token = token
  }

  async request<T = unknown>(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const headers: Record<string, string> = {}
      if (typeof opts.auth === 'string') headers.Authorization = opts.auth
      else if (opts.auth !== false) headers.Authorization = `Bot ${this.token}`
      if (body !== undefined) headers['Content-Type'] = 'application/json'
      if (opts.reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(opts.reason.slice(0, 512))
      const res = await fetch(this.api + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
      // Every limited response says how long to wait. Try again a few times before giving up.
      if (res.status === 429 && attempt < 3) {
        const wait = Number(res.headers.get('Retry-After')) || 1
        await sleep(wait * 1000)
        continue
      }
      const text = await res.text()
      let data: unknown
      try { data = text ? JSON.parse(text) : undefined } catch { data = undefined }
      if (!res.ok) {
        const err = data as { error?: string; code?: string } | undefined
        throw new ApiError(res.status, err?.error || text || res.statusText, err?.code)
      }
      return data as T
    }
  }

  get<T = unknown>(path: string, opts?: RequestOptions) { return this.request<T>('GET', path, undefined, opts) }
  post<T = unknown>(path: string, body?: unknown, opts?: RequestOptions) { return this.request<T>('POST', path, body ?? {}, opts) }
  put<T = unknown>(path: string, body?: unknown, opts?: RequestOptions) { return this.request<T>('PUT', path, body ?? {}, opts) }
  patch<T = unknown>(path: string, body: unknown, opts?: RequestOptions) { return this.request<T>('PATCH', path, body, opts) }
  delete<T = unknown>(path: string, opts?: RequestOptions) { return this.request<T>('DELETE', path, undefined, opts) }
}

/**
 * Why Parley refused (a 403), in words for a person: Parley's own reason when it gave one, else the usual cause.
 * `who` is how the bot is named in the sentence ("I" in chat, "Envoy" on the dashboard).
 */
export function refusal(err: ApiError, who: 'I' | 'Envoy'): string {
  const my = who === 'I' ? 'My' : 'Its'
  if (err.code === 'rules_required') return `${who === 'I' ? "I haven't" : "Envoy hasn't"} accepted this server's rules, and the server requires that before anyone can post. Turn off the rules requirement, or update Parley (newer versions let bots through).`
  const generic = !err.message || /^(forbidden|missing permissions?)$/i.test(err.message.trim())
  const usual = `${my} role may need that permission, or to sit higher (Server Settings → Roles).`
  return generic ? `Parley didn't let ${who === 'I' ? 'me' : 'Envoy'} do that. ${usual}` : `Parley didn't let ${who === 'I' ? 'me' : 'Envoy'} do that: ${err.message.replace(/\.?$/, '.')}`
}
