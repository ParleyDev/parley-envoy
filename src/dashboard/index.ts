/**
 * The web dashboard: sign in with Parley (OAuth2), pick a server you manage, and change Envoy's settings, tags and role
 * menus, handle reports, and watch what Envoy does live.
 *
 * Shows: the OAuth2 authorization code flow (identify and guilds scopes); acting as the bot for what the person asks,
 * after checking they may; server-sent events for live updates. It's a Feature, so it starts with the bot and hears
 * gateway events (to forget stale roles and channels).
 *
 * The web app itself is in web/ (React); `npm run build` puts it in web/dist, which this serves.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { UserError, type Context, type Feature } from '../bot.ts'
import type { DashboardConfig } from '../config.ts'
import { handleReport, markLogHandled, type ReportAction } from '../features/reports.ts'
import { deleteRoleMenu, editRoleMenu, MAX_MENU_ROLES, postRoleMenu, roleProblem, type MenuInput } from '../features/roles.ts'
import { DEFAULT_WELCOME, sendWelcome } from '../features/welcome.ts'
import { has, Permissions } from '../parley/permissions.ts'
import { ApiError, refusal } from '../parley/rest.ts'
import type { Guild, User } from '../parley/types.ts'
import type { Activity, Session, Settings } from '../store.ts'
import { absoluteUrl, clip, tagName } from '../util.ts'
import { Directory } from './directory.ts'
import { HttpError, parseCookies, readBody, Router, securityHeaders, sendJson, serveStatic, setCookie, type Req } from './http.ts'

const SESSION = 'envoy_session'
const SIGN_IN = 'envoy_signin'
const WEEK = 7 * 86_400
const SCOPES = 'identify guilds'
/** The `state` on links that add Envoy to a server, so the callback knows it isn't a sign-in. */
const ADDED = 'added'
const ID = /^[0-9a-f-]{36}$/i
/** What Envoy asks for when it's added to a server (see the README). */
export const INVITE_PERMISSIONS = '805399622'

/** Where to go after signing in: only a path on this site, not //host or /\host (browsers read both as another site). */
export const safeNext = (next: string) => /^\/(?![/\\])[\w\-./?=&%]*$/.test(next)

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

/**
 * The Parley token kept with a session is encrypted with a key made from the session cookie, which only the browser
 * holds (the database keeps a different hash of it). A copy of the database can't be used to act as anyone.
 */
const keyOf = (cookie: string) => createHash('sha256').update(`envoy-token:${cookie}`).digest()
function seal(text: string, cookie: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', keyOf(cookie), iv)
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.')
}
function unseal(sealed: string, cookie: string): string | null {
  try {
    const [iv, tag, body] = sealed.split('.').map((x) => Buffer.from(x, 'base64url'))
    const d = createDecipheriv('aes-256-gcm', keyOf(cookie), iv!)
    d.setAuthTag(tag!)
    return Buffer.concat([d.update(body!), d.final()]).toString('utf8')
  } catch { return null }
}
/** Sign-ins on their way through Parley at once, at most (each is kept up to 10 minutes). */
const MAX_PENDING = 5_000
const token = () => randomBytes(32).toString('base64url')

export function dashboard(ctx: Context): Feature {
  const config = ctx.config.dashboard
  if (!config) return {}
  const dir = new Directory(ctx)
  const forget = async (d: { guild_id?: string; id?: string } | undefined) => dir.invalidate(d?.guild_id ?? d?.id)
  return {
    start: () => listen(ctx, config, dir),
    events: Object.fromEntries(['GUILD_UPDATE', 'GUILD_CREATE', 'GUILD_DELETE', 'GUILD_ROLE_CREATE', 'GUILD_ROLE_UPDATE', 'GUILD_ROLE_DELETE',
      'CHANNEL_CREATE', 'CHANNEL_UPDATE', 'CHANNEL_DELETE', 'GUILD_MEMBER_ADD', 'GUILD_MEMBER_UPDATE', 'GUILD_MEMBER_REMOVE'].map((t) => [t, forget])),
  }
}

function listen(ctx: Context, config: DashboardConfig, dir: Directory) {
  const { store, rest } = ctx
  const secure = config.publicUrl.startsWith('https://')
  const redirectUri = `${config.publicUrl}/auth/callback`
  // Adding Envoy comes back to the dashboard (state ADDED): Parley appends the server it went to as guild_id.
  const inviteUrl = (guildId?: string) => `${ctx.config.url}/oauth2/authorize?${new URLSearchParams({
    client_id: config.clientId, scope: 'bot applications.commands', permissions: INVITE_PERMISSIONS, ...(guildId ? { guild_id: guildId } : {}),
    response_type: 'code', redirect_uri: redirectUri, state: ADDED,
  })}`
  /** Parley's image paths (`/api/images/…`) are relative to Parley, not to the dashboard. */
  const media = (url: string | null | undefined) => absoluteUrl(ctx.config.url, url)
  /** Sign-ins on their way through Parley: state → where to go after. */
  const pending = new Map<string, { next: string; at: number }>()

  const sessionOf = (req: Req): Session | undefined => {
    const id = req.cookies[SESSION]
    const s = id ? store.session(sha(id)) : undefined
    const tokenText = s && unseal(s.token, id!)
    return s && tokenText ? { ...s, token: tokenText } : undefined
  }
  const signedIn = (req: Req): Session => {
    const s = sessionOf(req)
    if (!s) throw new HttpError(401, 'Sign in first.')
    return s
  }

  /** The server, if Envoy is in it and the signed-in person may manage it (Manage Server). */
  async function manage(req: Req) {
    const s = signedIn(req)
    const gid = req.params.id
    if (!(await dir.isIn(gid))) throw new HttpError(404, "Envoy isn't in that server.")
    const perms = await dir.permissions(gid, s.user_id)
    if (!perms || !has(perms, Permissions.MANAGE_GUILD)) throw new HttpError(403, 'You need the Manage Server permission there.')
    /** What they may do in one channel, with its overrides (as Parley works it out). */
    const inChannel = async (channelId: string, ...need: bigint[]) => {
      const p = await dir.channelPermissions(gid, channelId, s.user_id)
      if (!p || !need.every((x) => has(p, x))) throw new HttpError(403, "You don't have the permissions for that in that channel.")
    }
    return { s, gid, perms, can: (p: bigint) => has(perms, p), inChannel }
  }

  const people = (gid: string, ids: Iterable<string | null | undefined>) => dir.people(gid, ids)
  const withDefaults = (s: Settings) => ({ ...s, welcome_message: s.welcome_message ?? DEFAULT_WELCOME, default_welcome: DEFAULT_WELCOME })

  const router = new Router()

  // --- signing in
  router.on('GET', '/auth/login', async (req) => {
    const next = req.query.get('next') ?? '/servers'
    const state = token()
    for (const [k, v] of pending) { if (Date.now() - v.at <= 600_000 && pending.size < MAX_PENDING) break; pending.delete(k) }
    pending.set(state, { next: safeNext(next) ? next : '/servers', at: Date.now() })
    setCookie(req.res, SIGN_IN, state, { maxAge: 600, secure, path: '/auth' })
    redirect(req.res, `${ctx.config.url}/oauth2/authorize?${new URLSearchParams({ client_id: config.clientId, response_type: 'code', scope: SCOPES, redirect_uri: redirectUri, state })}`)
  })

  router.on('GET', '/auth/callback', async (req) => {
    const state = req.query.get('state') ?? ''
    // Back from adding Envoy to a server: nothing to sign in, the code is for the bot scope. Show that server.
    if (state === ADDED) {
      dir.invalidate()
      const gid = req.query.get('guild_id') ?? ''
      return redirect(req.res, !req.query.get('error') && ID.test(gid) ? `/servers/${gid}` : '/servers')
    }
    const want = pending.get(state)
    pending.delete(state)
    setCookie(req.res, SIGN_IN, '', { maxAge: 0, secure, path: '/auth' })
    if (!want || req.cookies[SIGN_IN] !== state) return redirect(req.res, '/?error=expired')
    const code = req.query.get('code')
    if (!code) return redirect(req.res, '/?error=denied')
    // Swap the code for a token with the app's secret, then find out who this is.
    const res = await fetch(`${ctx.config.api}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: redirectUri }),
    })
    if (!res.ok) { console.warn('[dashboard] sign-in failed:', res.status, await res.text()); return redirect(req.res, '/?error=signin') }
    const { access_token } = await res.json() as { access_token: string }
    const user = await rest.get<User>('/users/@me', { auth: `Bearer ${access_token}` })
    const id = token()
    store.saveSession(sha(id), { user_id: user.id, user: { id: user.id, username: user.username, display_name: user.display_name, avatar_url: user.avatar_url ?? null }, token: seal(access_token, id), expires_at: Date.now() + WEEK * 1000 })
    setCookie(req.res, SESSION, id, { maxAge: WEEK, secure })
    redirect(req.res, want.next)
  })

  router.on('POST', '/auth/logout', async (req) => {
    const id = req.cookies[SESSION]
    if (id) store.deleteSession(sha(id))
    setCookie(req.res, SESSION, '', { maxAge: 0, secure })
    return null
  })

  // --- who and where
  router.on('GET', '/api/session', async (req) => {
    const s = sessionOf(req)
    return { user: s ? { ...s.user, avatar_url: media(s.user.avatar_url) } : null, bot: { id: ctx.me.id, name: ctx.me.display_name, avatar_url: media(ctx.me.avatar_url) }, invite_url: inviteUrl(), parley_url: ctx.config.url }
  })

  router.on('GET', '/api/guilds', async (req) => {
    const s = signedIn(req)
    let mine: Guild[]
    try { mine = await rest.get<Guild[]>('/guilds', { auth: `Bearer ${s.token}` }) }
    catch (err) {
      // The person revoked Envoy's access in Parley: sign them out.
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) { store.deleteSession(sha(req.cookies[SESSION])); throw new HttpError(401, 'Sign in again.') }
      throw err
    }
    const envoy = new Set((await dir.botGuilds()).map((g) => g.id))
    const out = await Promise.all(mine.map(async (g) => {
      const here = envoy.has(g.id)
      const perms = here ? await dir.permissions(g.id, s.user_id).catch(() => null) : null
      return {
        id: g.id, name: g.name, icon_url: media(g.icon_url), owner: g.owner_id === s.user_id, envoy: here,
        manageable: here ? !!perms && has(perms, Permissions.MANAGE_GUILD) : g.owner_id === s.user_id ? true : null,
        invite_url: here ? null : inviteUrl(g.id),
      }
    }))
    return out.sort((a, b) => Number(b.envoy && b.manageable) - Number(a.envoy && a.manageable) || Number(b.envoy) - Number(a.envoy) || a.name.localeCompare(b.name))
  })

  // --- one server
  router.on('GET', '/api/guilds/:id', async (req) => {
    const { gid, perms, can } = await manage(req)
    const [guild, roles, channels, members, botTop, emojis] = await Promise.all([dir.guild(gid), dir.roles(gid), dir.channels(gid), dir.members(gid), dir.topPosition(gid, ctx.me.id),
      ctx.rest.get<{ id: string; name: string; animated: boolean; url: string }[]>(`/guilds/${gid}/emojis`).catch(() => [])])
    const settings = store.settings(gid)
    const botRole = roles.find((r) => r.managed_app_id && members.find((m) => m.user_id === ctx.me.id)?.roles.includes(r.id))
    const menus = store.roleMenus(gid)
    const menuRoles = new Set(menus.flatMap((m) => m.roles))
    const blocked = roles.filter((r) => menuRoles.has(r.id) && r.position >= botTop).map((r) => r.id)
    return {
      guild: { id: guild.id, name: guild.name, icon_url: media(guild.icon_url), owner_id: guild.owner_id, member_count: members.length },
      settings: withDefaults(settings),
      channels: channels.filter((c) => c.kind === 'text' || c.kind === 'announcement').map((c) => ({ id: c.id, name: c.name, kind: c.kind, position: (c as { position?: number }).position ?? 0, parent_id: (c as { parent_id?: string | null }).parent_id ?? null })),
      categories: channels.filter((c) => c.kind === 'category').map((c) => ({ id: c.id, name: c.name })),
      roles: roles.filter((r) => r.id !== gid).sort((a, b) => b.position - a.position).map((r) => ({
        id: r.id, name: r.name, color: (r as { color?: string | null }).color ?? null, position: r.position,
        managed: !!r.managed_app_id, problem: roleProblem(gid, r)?.replace(/\*\*/g, '') ?? null, above_bot: r.position >= botTop,
      })),
      bot: { id: ctx.me.id, name: ctx.me.display_name, avatar_url: media(ctx.me.avatar_url), role_id: botRole?.id ?? null, top_position: botTop },
      me: { permissions: perms, manage_messages: can(Permissions.MANAGE_MESSAGES), moderate: can(Permissions.MODERATE_MEMBERS), manage_roles: can(Permissions.MANAGE_ROLES) },
      counts: { open_reports: store.openReports(gid), tags: store.allTags(gid).length, reminders: store.guildReminders(gid).length, role_menus: menus.length },
      blocked_roles: blocked,
      // For reaction role menus: the server's own emojis, with the token a reaction uses.
      emojis: emojis.map((e) => ({ id: e.id, name: e.name, token: `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`, url: media(e.url) })),
      invite_url: inviteUrl(gid),
      parley_url: `${ctx.config.url}/channels/${gid}`,
    }
  })

  router.on('PATCH', '/api/guilds/:id/settings', async (req) => {
    const { s, gid, inChannel } = await manage(req)
    const body = await req.body<Partial<Settings>>()
    const channels = new Set((await dir.channels(gid)).map((c) => c.id))
    const patch: Partial<Settings> = {}
    for (const key of ['log_channel', 'welcome_channel'] as const) {
      if (!(key in body)) continue
      const v = body[key]
      if (v !== null && (typeof v !== 'string' || !channels.has(v))) throw new HttpError(400, "That channel isn't in this server.")
      if (v) await inChannel(v, Permissions.VIEW_CHANNEL)
      patch[key] = v
    }
    if ('welcome_message' in body) {
      const text = String(body.welcome_message ?? '').trim()
      if (text.length > 1000) throw new HttpError(400, 'Keep the welcome message under 1000 characters.')
      patch.welcome_message = text && text !== DEFAULT_WELCOME ? text : null
    }
    const next = store.updateSettings(gid, patch)
    const what = [patch.log_channel !== undefined && (patch.log_channel ? 'mod log' : 'mod log off'), patch.welcome_channel !== undefined && (patch.welcome_channel ? 'welcome channel' : 'welcomes off'), 'welcome_message' in patch && 'welcome message'].filter(Boolean)
    if (what.length) store.logActivity(gid, 'settings', { actor: s.user_id, detail: `${what.join(', ')} (dashboard)` })
    return withDefaults(next)
  })

  router.on('POST', '/api/guilds/:id/welcome/test', async (req) => {
    const { s, gid, inChannel } = await manage(req)
    const where = store.settings(gid).welcome_channel
    if (where) await inChannel(where, Permissions.VIEW_CHANNEL, Permissions.SEND_MESSAGES)
    if (!(await sendWelcome(ctx, gid, s.user_id, s.user.display_name))) throw new HttpError(400, 'Pick a welcome channel first.')
    return null
  })

  router.on('GET', '/api/guilds/:id/activity', async (req) => {
    const { gid } = await manage(req)
    const kinds = req.query.get('kinds')?.split(',').filter(Boolean)
    const limit = Math.min(Math.max(Math.trunc(Number(req.query.get('limit'))) || 50, 1), 200)
    const items = store.activity(gid, { kinds, before: Number(req.query.get('before')) || undefined, limit })
    return { items, people: await people(gid, items.flatMap((a) => [a.actor_id, a.target_id])) }
  })

  router.on('GET', '/api/guilds/:id/stats', async (req) => {
    const { gid } = await manage(req)
    const days = Math.min(Math.max(Number(req.query.get('days')) || 14, 1), 90)
    return { days: store.activityByDay(gid, days) }
  })

  // --- reports
  router.on('GET', '/api/guilds/:id/reports', async (req) => {
    const { gid } = await manage(req)
    const status = (['open', 'handled', 'all'] as const).find((x) => x === req.query.get('status')) ?? 'all'
    const items = store.reports(gid, status).map((r) => ({ ...r, link: `${ctx.config.url}/channels/${gid}/${r.channel_id}?message=${r.message_id}` }))
    const channels = new Map((await dir.channels(gid)).map((c) => [c.id, c.name]))
    return { items: items.map((r) => ({ ...r, channel_name: channels.get(r.channel_id) ?? null })), people: await people(gid, items.flatMap((r) => [r.author_id, r.reporter_id, r.handled_by])) }
  })

  router.on('POST', '/api/guilds/:id/reports/:rid/:action', async (req) => {
    const { s, gid, can } = await manage(req)
    // What they may do where the reported message is (channel overrides count), or in the server if it's gone.
    const report = store.report(Number(req.params.rid))
    const here = report?.guild_id === gid ? await dir.channelPermissions(gid, report.channel_id, s.user_id).catch(() => null) : null
    const allowed = here === null ? can : (p: bigint) => has(here, p)
    const { outcome, color } = await handleReport(ctx, gid, Number(req.params.rid), req.params.action as ReportAction, { id: s.user_id, name: s.user.display_name }, allowed)
    await markLogHandled(ctx, Number(req.params.rid), s.user_id, outcome, color)
    return store.report(Number(req.params.rid))
  })

  // --- tags
  router.on('GET', '/api/guilds/:id/tags', async (req) => {
    const { gid } = await manage(req)
    const items = store.allTags(gid)
    return { items, people: await people(gid, items.map((t) => t.author_id)) }
  })

  router.on('PUT', '/api/guilds/:id/tags/:name', async (req) => {
    const { s, gid } = await manage(req)
    const body = await req.body<{ content?: string; rename?: string }>()
    const name = tagName(req.params.name)
    if (!name) throw new HttpError(400, 'Tag names are up to 32 letters, digits, - or _.')
    const content = String(body.content ?? '').trim()
    if (!content || content.length > 2000) throw new HttpError(400, 'A tag needs some text, up to 2000 characters.')
    let final = name
    if (body.rename !== undefined && body.rename !== name) {
      const next = tagName(String(body.rename))
      if (!next) throw new HttpError(400, 'Tag names are up to 32 letters, digits, - or _.')
      if (store.tag(gid, name) ? !store.renameTag(gid, name, next) : !!store.tag(gid, next)) throw new HttpError(409, `There's already a tag called "${next}".`)
      final = next
    }
    store.saveTag(gid, final, content, s.user_id)
    return store.tag(gid, final)
  })

  router.on('DELETE', '/api/guilds/:id/tags/:name', async (req) => {
    const { gid } = await manage(req)
    if (!store.deleteTag(gid, req.params.name)) throw new HttpError(404, 'No such tag.')
    return null
  })

  // --- reminders
  router.on('GET', '/api/guilds/:id/reminders', async (req) => {
    const { gid } = await manage(req)
    const items = store.guildReminders(gid)
    const channels = new Map((await dir.channels(gid)).map((c) => [c.id, c.name]))
    return { items: items.map((r) => ({ ...r, channel_name: channels.get(r.channel_id) ?? null })), people: await people(gid, items.map((r) => r.user_id)) }
  })

  router.on('DELETE', '/api/guilds/:id/reminders/:rid', async (req) => {
    const { gid } = await manage(req)
    const r = store.reminder(Number(req.params.rid))
    if (!r || r.guild_id !== gid) throw new HttpError(404, 'That reminder has gone off already.')
    store.deleteReminder(r.id)
    return null
  })

  // --- role menus
  router.on('GET', '/api/guilds/:id/rolemenus', async (req) => {
    const { gid } = await manage(req)
    const items = store.roleMenus(gid)
    const channels = new Map((await dir.channels(gid)).map((c) => [c.id, c.name]))
    return { items: items.map((m) => ({ ...m, channel_name: channels.get(m.channel_id) ?? null, link: `${ctx.config.url}/channels/${gid}/${m.channel_id}?message=${m.message_id}` })), max_roles: MAX_MENU_ROLES, people: await people(gid, items.map((m) => m.created_by)) }
  })

  const menuInput = async (req: Req) => {
    const b = await req.body<Partial<MenuInput> & { channel_id?: string }>()
    if (!Array.isArray(b.roles) || b.roles.some((r) => typeof r !== 'string')) throw new HttpError(400, 'Pick some roles.')
    if (b.emojis !== undefined && (!Array.isArray(b.emojis) || b.emojis.some((e) => typeof e !== 'string'))) throw new HttpError(400, 'Emojis must be a list.')
    if (b.kind !== undefined && b.kind !== 'select' && b.kind !== 'reactions') throw new HttpError(400, 'A menu is a select menu or reactions.')
    return { channel_id: b.channel_id, title: String(b.title ?? ''), description: String(b.description ?? ''), roles: b.roles as string[], kind: b.kind, max: b.max === undefined || b.max === null ? undefined : Number(b.max), emojis: b.emojis as string[] | undefined }
  }

  router.on('POST', '/api/guilds/:id/rolemenus', async (req) => {
    const { s, gid, can, inChannel } = await manage(req)
    if (!can(Permissions.MANAGE_ROLES)) throw new HttpError(403, 'You need the Manage Roles permission for role menus.')
    const input = await menuInput(req)
    if (typeof input.channel_id !== 'string' || !(await dir.channels(gid)).some((c) => c.id === input.channel_id)) throw new HttpError(400, 'Pick a channel to post it in.')
    await inChannel(input.channel_id, Permissions.VIEW_CHANNEL, Permissions.SEND_MESSAGES)
    const { id } = await postRoleMenu(ctx, gid, input.channel_id, input, s.user_id)
    return store.roleMenu(id)
  })

  router.on('PATCH', '/api/guilds/:id/rolemenus/:mid', async (req) => {
    const { s, gid, can, inChannel } = await manage(req)
    if (!can(Permissions.MANAGE_ROLES)) throw new HttpError(403, 'You need the Manage Roles permission for role menus.')
    const menu = store.roleMenu(Number(req.params.mid))
    if (menu?.guild_id === gid) await inChannel(menu.channel_id, Permissions.VIEW_CHANNEL)
    await editRoleMenu(ctx, gid, Number(req.params.mid), await menuInput(req), s.user_id)
    return store.roleMenu(Number(req.params.mid))
  })

  router.on('DELETE', '/api/guilds/:id/rolemenus/:mid', async (req) => {
    const { gid, can, inChannel } = await manage(req)
    if (!can(Permissions.MANAGE_ROLES)) throw new HttpError(403, 'You need the Manage Roles permission for role menus.')
    const menu = store.roleMenu(Number(req.params.mid))
    if (menu?.guild_id === gid) await inChannel(menu.channel_id, Permissions.VIEW_CHANNEL)
    await deleteRoleMenu(ctx, gid, Number(req.params.mid))
    return null
  })

  // --- live: what Envoy does in this server, as it happens (server-sent events)
  router.on('GET', '/api/guilds/:id/live', async (req) => {
    const { gid } = await manage(req)
    const res = req.res
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    res.write('retry: 3000\n\n')
    const send = async (a: Activity) => {
      if (a.guild_id !== gid) return
      const who = await people(gid, [a.actor_id, a.target_id]).catch(() => ({}))
      res.write(`event: activity\ndata: ${JSON.stringify({ activity: a, people: who, open_reports: store.openReports(gid) })}\n\n`)
    }
    const listener = (a: Activity) => void send(a).catch(() => {})
    store.events.on('activity', listener)
    // Stop as soon as they sign out or lose Manage Server: check again every 15 seconds.
    const beat = setInterval(() => {
      manage(req).then(() => res.write(': still here\n\n'), () => res.end())
    }, 15_000)
    req.raw.on('close', () => { clearInterval(beat); store.events.off('activity', listener) })
    return undefined
  })

  const server = createServer((raw, res) => void handle(raw, res).catch((err) => {
    // Never let one request take the bot down.
    console.error('[dashboard]', err)
    if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong on Envoy’s side.' }); else res.end()
  }))

  async function handle(raw: IncomingMessage, res: ServerResponse) {
    const method = raw.method ?? 'GET'
    securityHeaders(res, ctx.config.url)
    let url = new URL('http://envoy/')
    try {
      try { url = new URL(raw.url ?? '/', 'http://envoy') } catch { throw new HttpError(400, 'Bad request') }
      if (!raw.url?.startsWith('/')) throw new HttpError(400, 'Bad request')
      const req: Req = { raw, res, method, path: url.pathname, query: url.searchParams, params: {}, cookies: parseCookies(raw.headers.cookie), body: () => readBody(raw) }
      const api = req.path.startsWith('/api/') || req.path.startsWith('/auth/')
      if (!api) {
        if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, 'Method not allowed')
        return await serveStatic(config.webRoot, url.pathname, res)
      }
      // Changes only from this site's own pages: a cross-site form can't set this header.
      if (method !== 'GET' && raw.headers['x-envoy'] !== '1') throw new HttpError(403, 'Missing the X-Envoy header.')
      const hit = router.match(method, url.pathname)
      if (hit === 'method') throw new HttpError(405, 'Method not allowed')
      if (!hit) throw new HttpError(404, 'Not found')
      req.params = hit.params
      const out = await hit.handler(req)
      if (out === undefined) return
      if (out === null) { res.writeHead(204); res.end(); return }
      sendJson(res, 200, out)
    } catch (err) {
      if (res.headersSent) { res.end(); return }
      if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message })
      if (err instanceof UserError) return sendJson(res, 400, { error: err.message.replace(/\*\*/g, '') })
      if (err instanceof ApiError) {
        const status = err.status === 403 ? 403 : err.status === 404 ? 404 : 502
        if (err.status === 403) console.warn('[dashboard]', method, url.pathname, 'refused by Parley:', err.code ?? '', err.message)
        const message = err.status === 403 ? refusal(err, 'Envoy') : `Parley said: ${clip(err.message, 200)}`
        return sendJson(res, status, { error: message })
      }
      console.error('[dashboard]', method, url.pathname, err)
      sendJson(res, 500, { error: 'Something went wrong on Envoy’s side.' })
    }
  }
  server.listen(config.port, () => console.log(`Dashboard on ${config.publicUrl} (port ${config.port}).`))
}

function redirect(res: ServerResponse, to: string) {
  res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' })
  res.end()
}
