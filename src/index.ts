/**
 * Envoy: an example Parley bot. Start here.
 *
 *   1. Check the token and find out who we are (REST).
 *   2. Register the commands every feature declares (REST, replaces the app's global commands).
 *   3. Connect to the gateway and hand interactions and events to the features.
 */
import { Dispatcher, type Command, type Context, type Feature } from './bot.ts'
import { loadConfig } from './config.ts'
import { dashboard } from './dashboard/index.ts'
import { info } from './features/info.ts'
import { moderation } from './features/moderation.ts'
import { reminders } from './features/reminders.ts'
import { reports } from './features/reports.ts'
import { roles } from './features/roles.ts'
import { tags } from './features/tags.ts'
import { welcome } from './features/welcome.ts'
import { Gateway, Intents } from './parley/gateway.ts'
import { ApiError, Rest } from './parley/rest.ts'
import type { InteractionPayload, User } from './parley/types.ts'
import { Store } from './store.ts'

const config = loadConfig()
const rest = new Rest(config.api, config.token)

let me: User
let appId: string
try {
  me = await rest.get<User>('/users/@me')
  // What this token is: its app and its user.
  const token = await rest.get<{ application: { id: string; name: string } }>('/oauth2/@me')
  appId = token.application.id
} catch (err) {
  if (err instanceof ApiError && err.status === 401) console.error('Parley refused the token. Copy it again from User Settings → Applications → your app → Bot.')
  else console.error(`Couldn't reach Parley at ${config.api}:`, (err as Error).message)
  process.exit(1)
}

const store = new Store(config.dbPath)
const ctx: Context = { config, rest, store, me, appId }

let all: Command[] = []
const features: Feature[] = [
  moderation(ctx),
  reports(ctx),
  welcome(ctx),
  roles(ctx),
  tags(ctx),
  reminders(ctx),
  info(ctx, () => all),
  dashboard(ctx),
]
all = features.flatMap((f) => f.commands ?? [])
const dispatcher = new Dispatcher(ctx, features)

await rest.put(`/applications/${appId}/commands`, dispatcher.definitions())
console.log(`Registered ${all.length} commands for ${me.display_name}.`)

// Members joining needs Server Members, a privileged intent: switch it on in the app's Bot settings, or leave
// ENVOY_NO_MEMBERS=1 to run without welcomes.
const wantsMembers = process.env.ENVOY_NO_MEMBERS !== '1'
// Reactions (not privileged) drive reaction roles.
const intents = Intents.GUILDS | Intents.GUILD_MODERATION | Intents.GUILD_MESSAGE_REACTIONS | (wantsMembers ? Intents.GUILD_MEMBERS : 0)

const events = new Map<string, ((d: any) => Promise<unknown>)[]>()
for (const f of features) for (const [type, handler] of Object.entries(f.events ?? {})) events.set(type, [...(events.get(type) ?? []), handler])

let started = false
const gateway = new Gateway(config.gateway, config.token, intents, (type, data) => {
  if (type === 'READY') {
    console.log(`Connected as ${me.display_name}, in ${data.guilds?.length ?? 0} server(s).`)
    if (!started) { started = true; for (const f of features) f.start?.() }
    return
  }
  if (type === 'INTERACTION_CREATE') { void dispatcher.handle(data as InteractionPayload); return }
  for (const handler of events.get(type) ?? []) {
    handler(data).catch((err) => console.error(`[${type}]`, err))
  }
})
gateway.connect()

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log('Shutting down.')
    gateway.close()
    store.close()
    process.exit(0)
  })
}
