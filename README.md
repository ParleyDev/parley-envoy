# Envoy

An example bot for [Parley](https://runparley.com). Envoy is a small, readable moderation and community helper, with a web dashboard. You can run it as it is, or copy the parts you need into your own bot.

It uses every part of Parley's bot platform: slash, user and message commands, options, autocomplete, buttons, select menus, forms, private answers, "thinking…" answers, gateway events, the REST API and audit log reasons. The dashboard adds signing in with Parley (OAuth2) and editing a bot's own messages in place.

The bot needs no installs to run: Node's own `fetch`, `WebSocket` and `node:sqlite`, and TypeScript that Node runs directly. The dashboard is a React app, built once into static files that Envoy serves itself.

![The dashboard's overview: members, reports, moderation and saved replies over the last two weeks, and a live feed](docs/dashboard-overview.png)

## What it does

| Feature | Use it | What the code shows |
| --- | --- | --- |
| Moderation | `/warn`, `/warnings`, `/timeout`, `/kick`, `/ban` | Checking the person's permission and rank first, audit log reasons, Parley's own warnings, a button on a private answer |
| Reports | Right-click a message → Apps → **Report to mods** | A message command that opens a form, mod-log buttons that act and then update their own message |
| Quick info | Right-click a person → Apps → **Quick info** | A user command with a private, deferred answer |
| Welcomes | `/setup welcome:#channel`, then **Edit welcome message** | A gateway event (`GUILD_MEMBER_ADD`), a form pre-filled with the current text |
| Role menus | `/rolemenu title: role1: role2: … style: max: emojis:` | A select menu, or reaction roles (react to get a role, take the reaction off to give it back), optionally limited to one role (picking another swaps it) or up to a number. Roles with moderator powers are refused |
| Saved replies | `/tag`, `/tag-edit`, `/tag-delete` | Autocomplete from the bot's own data, a form opened straight from a command |
| Reminders | `/remind in:2h about:stretch` | Work on a timer that survives restarts, a Cancel button only its owner can use |
| Server info | `/serverinfo`, `/help` | "Thinking…" first, then filling in the answer |
| Dashboard | Your browser | Signing in with Parley, checking the person may manage the server, live updates |

## The dashboard

Sign in with your Parley account and pick a server you manage (Manage Server). From there:

- **Overview**: members joining and leaving, reports, moderator actions and saved replies used over 7, 14 or 30 days, a live feed of what Envoy does, and a checklist until setup is done.
- **Welcome**: switch welcomes on, pick the channel, write the message with a live preview, and send yourself a test.
- **Moderation**: the mod log channel, and the history of warnings, timeouts, kicks, bans and reports.
- **Reports**: delete the message, time its author out or dismiss it. The mod log entry in Parley updates too, and the first moderator to act wins, here or in Parley.
- **Saved replies**: write, rename and delete them, with how often each is used.
- **Role menus**: post a select menu or reaction roles (an emoji for each role, from the server's own emojis or any other), and choose how many of its roles each person can have: any number, just one, or up to a number. Change its title, roles, emojis or limit later and the message in Parley changes in place. Roles with moderator powers are refused, and roles above Envoy's own are flagged.
- **Reminders**: what's waiting, counting down, and cancel any.

It works on phones, follows your system's light or dark mode, and has a command palette: press **Ctrl K** (**⌘ K** on a Mac) to jump anywhere.

| Reports | Role menus |
| --- | --- |
| ![Reports, each with the message, who reported it and why, and buttons to act](docs/dashboard-reports.png) | ![Editing a role menu, with a preview of the message](docs/dashboard-role-menu.png) |

## Run it

You need **Node 22.18 or newer**.

1. **Create the app.** In Parley, open **User Settings → Applications**, type a name (Envoy, or anything you like) and click **Create**.
2. **Add a bot:** click **Create bot** and copy the token. It starts with `bot_`, and it's shown only once. **Reset token** gives you a new one.
3. **Switch on Server members** under **Privileged gateway intents**. Welcomes need it. To run without welcomes, set `ENVOY_NO_MEMBERS=1` instead.
4. **Invite it to your server** with the app's **Bot invite link**, or open this link with your app's Client ID filled in:
   ```
   https://app.runparley.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&scope=bot%20applications.commands&permissions=805399622
   ```
   That's View Channels, Send Messages, Embed Links, Add Reactions, Read Message History, Manage Messages (also for taking reactions off in reaction role menus), Kick, Ban, Moderate Members (timeouts) and Manage Roles.
5. **Move Envoy's role up.** In **Server Settings → Roles**, drag the Envoy role above the roles it should hand out, and above the people it should be able to moderate. A bot can only act on roles and members below its own role.
6. **Configure and start it:**
   ```sh
   git clone https://github.com/ParleyDev/parley-envoy && cd parley-envoy
   cp .env.example .env     # paste your token into ENVOY_TOKEN
   npm start
   ```
   It registers its commands, connects, and prints `Connected as Envoy`.
7. In your server, run **`/setup logs:#mod-log welcome:#welcome`**. Use a channel only moderators can see for the log.

### Switch on the dashboard

1. In your app's settings, add `http://localhost:3000/auth/callback` under **Redirect URIs** (or `https://<your address>/auth/callback` when it runs somewhere else).
2. Copy the **Client ID**, and the **Client secret** (shown once; **Reset secret** gives you a new one), into `.env` as `ENVOY_CLIENT_ID` and `ENVOY_CLIENT_SECRET`. Set `ENVOY_DASHBOARD_URL` to where people will open it.
3. Build it once, then start Envoy as before:
   ```sh
   npm run build
   npm start
   ```
   It prints `Dashboard on http://localhost:3000`. Open that and sign in with Parley.

The dashboard asks only for `identify` and `guilds`: who you are and which servers you're in. Put it behind HTTPS when it's on the internet, and set `ENVOY_DASHBOARD_URL` to the `https://` address so its cookies are only sent over HTTPS.

### With Docker

```sh
docker build -t parley-envoy .
docker run -d --name envoy --restart unless-stopped --env-file .env -v envoy-data:/data -p 3000:3000 parley-envoy
```

The image builds the dashboard for you. Leave out `-p 3000:3000` if you don't use it.

### Settings

| Variable | Default | |
| --- | --- | --- |
| `ENVOY_TOKEN` | (required) | The bot token |
| `PARLEY_URL` | `https://app.runparley.com` | Your Parley instance. Links in the mod log point here |
| `PARLEY_API` | `$PARLEY_URL/api/v1` | Only if your API is somewhere else |
| `PARLEY_GATEWAY` | `wss://…/ws` from `PARLEY_URL` | Only if your gateway is somewhere else |
| `ENVOY_DB` | `envoy.db` | Where Envoy keeps settings, tags, reminders and reports (SQLite) |
| `ENVOY_NO_MEMBERS` | (unset) | `1` to run without the Server Members intent (no welcomes) |
| `ENVOY_CLIENT_ID` | (unset) | The app's Client ID, for the dashboard |
| `ENVOY_CLIENT_SECRET` | (unset) | The app's Client secret. The dashboard is on when this is set |
| `ENVOY_DASHBOARD_URL` | `http://localhost:3000` | Where people open the dashboard. Sign-in comes back to `<this>/auth/callback` |
| `ENVOY_DASHBOARD_PORT` | `3000` | The port the dashboard listens on |

## How it fits together

```
src/
  index.ts           start here: check the token, register commands, connect, dispatch
  bot.ts             what a feature can declare, the dispatcher, shared helpers (mod log, rank check)
  store.ts           Envoy's own data in SQLite
  util.ts            durations, templates, names
  parley/            a tiny Parley client you can lift into your own bot
    rest.ts          REST calls with the bot token, rate limits waited out, audit log reasons
    gateway.ts       the WebSocket: intents, events, reconnecting and resuming
    interaction.ts   reply, defer, editReply, followUp, update, showModal, suggest
    permissions.ts   permission bits
    types.ts         the shapes Envoy reads
  features/          one file per feature: moderation, reports, info, welcome, roles, tags, reminders
  dashboard/         the web dashboard's server
    index.ts         signing in with Parley, the dashboard's API, live updates
    directory.ts     servers, roles, channels and members, cached; who may do what
    http.ts          a tiny router, cookies, static files and security headers on node:http
web/                 the dashboard itself: React, Vite, Tailwind, Radix, TanStack Query
  src/pages/         one file per page
  src/components/    the shell, the command palette and shared pieces
```

**The 3-second rule.** When someone uses a command, Parley sends `INTERACTION_CREATE` over the gateway. The bot must answer within 3 seconds at `/interactions/{id}/{token}/callback`. If the work takes longer, answer with `defer()` first: people see "thinking…". Then fill it in with `editReply()`. You can send more messages with `followUp()` for 15 minutes. Envoy's moderation commands defer because checking ranks takes a few API calls.

**custom_id carries state.** Buttons, menus and forms come back with the `custom_id` you gave them, up to 100 characters. Envoy uses `feature:arg:arg`, for example `report:42:delete`, and the dispatcher routes on the first part. When the state is too big for that, save it and put its id in the custom_id, as reports do.

**Signing in with Parley.** The dashboard sends people to Parley's `/oauth2/authorize` with the app's Client ID, the scopes `identify guilds`, a redirect URI and a random `state`. Parley asks them, then sends them back with a `code`. Envoy checks the `state`, swaps the code and the Client secret for a token at `POST /api/v1/oauth2/token`, and uses the token for `GET /users/@me` and `GET /guilds`. Everything else it does as the bot, after checking the person may: Parley doesn't hand an app someone's permissions, so `directory.ts` works them out from the server's roles, the same way Parley does.

**Live.** Every feature records what it does (`store.logActivity`). The dashboard streams that to open pages with server-sent events (`/api/guilds/:id/live`), so new reports and actions appear without reloading.

**Check who's asking.** Parley shows every command to everyone, so check permissions in the handler: `i.can(Permissions.KICK_MEMBERS)`. Parley also checks the *bot's* rank before it lets the bot act. Envoy also checks the *person's* rank (`rankProblem`), so nobody can use the bot on someone above them.

### Add a command

Write a feature, or add to one, and list it in `src/index.ts`:

```ts
import type { Context, Feature } from '../bot.ts'

export function dice(_ctx: Context): Feature {
  return {
    commands: [{
      name: 'roll',
      description: 'Roll a die.',
      options: [{ type: 4, name: 'sides', description: 'How many sides (default 6)' }],
      async run(i) {
        const sides = i.option<number>('sides') ?? 6
        await i.reply(`🎲 ${1 + Math.floor(Math.random() * sides)}`)
      },
    }],
  }
}
```

Commands are registered every time Envoy starts, replacing the app's previous list.

## Differences from Discord bots

Parley's bot API is close to Discord's, so most of what you know carries over. Here's what Envoy works around today:

- **No subcommands.** Option types 1 and 2 aren't supported, so Envoy uses `/tag`, `/tag-edit` and `/tag-delete` instead of `/tag show|edit|delete`.
- **No `default_member_permissions`.** Commands show for everyone, so check permissions in code.
- **The bot's role starts at the bottom of the role list.** Someone has to move it up before it can hand out roles.

## Develop

```sh
npm install      # TypeScript and Node's types, for checking only
npm run check    # type check (the bot and the dashboard)
npm test         # unit tests (node:test)
npm run dev      # restart on changes
npm run dev:web  # the dashboard with hot reload on http://localhost:5173 (run `npm run dev` too)
npm run build    # build the dashboard into web/dist
```

For `dev:web`, also add `http://localhost:5173/auth/callback` to the app's redirect URIs and set `ENVOY_DASHBOARD_URL=http://localhost:5173`.

The full API reference is at `/developers` on any Parley instance, and as OpenAPI at `/api/v1/openapi.json`.

## License

Apache-2.0
