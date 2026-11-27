/**
 * The gateway: a WebSocket that streams events (new messages, members joining, commands being used…).
 *
 * Connect to `/ws?token=<bot token>&intents=<bits>`. Every event is JSON `{ t, d, s, i }`: its type, its data, a
 * sequence number and the server instance that sent it. The first is READY. If the connection drops, reconnect with
 * `seq` and `instance` set to the last ones seen and the server replays what you missed (RESUMED) when it still can,
 * or starts afresh with a new READY when it can't. The server pings every 30 seconds; the WebSocket answers by itself.
 */

/** Which events to receive. Members, presences and message content are privileged: switch them on for the app. */
export const Intents = {
  GUILDS: 1 << 0,
  GUILD_MEMBERS: 1 << 1,
  GUILD_MODERATION: 1 << 2,
  GUILD_EXPRESSIONS: 1 << 3,
  GUILD_VOICE_STATES: 1 << 7,
  GUILD_PRESENCES: 1 << 8,
  GUILD_MESSAGES: 1 << 9,
  GUILD_MESSAGE_REACTIONS: 1 << 10,
  GUILD_MESSAGE_TYPING: 1 << 11,
  DIRECT_MESSAGES: 1 << 12,
  DIRECT_MESSAGE_REACTIONS: 1 << 13,
  DIRECT_MESSAGE_TYPING: 1 << 14,
  MESSAGE_CONTENT: 1 << 15,
  GUILD_SCHEDULED_EVENTS: 1 << 16,
} as const

export type EventHandler = (type: string, data: any) => void

export class Gateway {
  private ws?: WebSocket
  private seq?: number
  private instance?: string
  private retryIn = 1000
  private stopped = false
  /** Failed attempts since the last READY, to explain a gateway that keeps refusing us. */
  private failures = 0
  private readonly url: string
  private readonly token: string
  private readonly intents: number
  private readonly onEvent: EventHandler

  constructor(url: string, token: string, intents: number, onEvent: EventHandler) {
    this.url = url
    this.token = token
    this.intents = intents
    this.onEvent = onEvent
  }

  connect() {
    const q = new URLSearchParams({ token: this.token, intents: String(this.intents) })
    if (this.seq !== undefined && this.instance) {
      q.set('seq', String(this.seq))
      q.set('instance', this.instance)
    }
    const ws = new WebSocket(`${this.url}?${q}`)
    this.ws = ws
    ws.onmessage = (e) => {
      let ev: { t: string; d: unknown; s?: number; i?: string }
      try { ev = JSON.parse(String(e.data)) } catch { return }
      if (typeof ev.s === 'number') this.seq = ev.s
      if (ev.i) this.instance = ev.i
      if (ev.t === 'READY' || ev.t === 'RESUMED') { this.retryIn = 1000; this.failures = 0 }
      try { this.onEvent(ev.t, ev.d) } catch (err) { console.error(`[gateway] ${ev.t} handler failed:`, err) }
    }
    let ended = false
    const lost = (why: string) => {
      if (ended || this.stopped) return
      ended = true
      // Back off (1 s, 2 s, 4 s… up to a minute) with a little jitter, then resume.
      const wait = this.retryIn + Math.floor(Math.random() * 500)
      console.warn(`[gateway] ${why}; reconnecting in ${Math.round(wait / 1000)} s`)
      this.retryIn = Math.min(this.retryIn * 2, 60_000)
      // Refused before getting anywhere, again and again: usually a privileged intent that isn't switched on.
      if (++this.failures === 3) console.warn('[gateway] the gateway keeps refusing the connection. Check that the privileged intents asked for are switched on for the app (User Settings → Applications → your app → Privileged gateway intents).')
      setTimeout(() => this.connect(), wait)
    }
    ws.onclose = (e) => lost(`disconnected (${e.code}${e.reason ? `: ${e.reason}` : ''})`)
    // A refused connection (Parley answers the handshake with an error, e.g. a privileged intent that isn't switched
    // on) fires only `error` in Node, never `close`: without this, nothing reconnects and Envoy quietly exits.
    ws.onerror = () => { if (ws.readyState !== WebSocket.OPEN) lost("couldn't connect") }
  }

  close() {
    this.stopped = true
    this.ws?.close()
  }
}
