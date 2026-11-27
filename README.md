# Envoy

An example bot for [Parley](https://runparley.com). Envoy is a small, readable moderation and community helper. You can run it as it is, or copy the parts you need into your own bot.

It uses every part of Parley's bot platform: slash, user and message commands, options, autocomplete, buttons, select menus, forms, private answers, "thinking…" answers, gateway events, the REST API and audit log reasons.

It needs no installs to run: Node's own `fetch`, `WebSocket` and `node:sqlite`, and TypeScript that Node runs directly.

## What it does

| Feature | Use it | What the code shows |
| --- | --- | --- |
| Moderation | `/warn`, `/warnings`, `/timeout`, `/kick`, `/ban` | Checking the person's permission and rank first, audit log reasons, Parley's own warnings, a button on a private answer |
| Reports | Right-click a message → Apps → **Report to mods** | A message command that opens a form, mod-log buttons that act and then update their own message |
| Quick info | Right-click a person → Apps → **Quick info** | A user command with a private, deferred answer |
| Welcomes | `/setup welcome:#channel`, then **Edit welcome message** | A gateway event (`GUILD_MEMBER_ADD`), a form pre-filled with the current text |
| Role menus | `/rolemenu title: role1: role2: …` | A select menu people use to give themselves roles, refusing roles with moderator powers |
| Saved replies | `/tag`, `/tag-edit`, `/tag-delete` | Autocomplete from the bot's own data, a form opened straight from a command |
| Reminders | `/remind in:2h about:stretch` | Work on a timer that survives restarts, a Cancel button only its owner can use |
| Server info | `/serverinfo`, `/help` | "Thinking…" first, then filling in the answer |

## Run it

You need **Node 22.18 or newer**.

1. **Create the app.** In Parley, open **User Settings → Applications**, type a name (Envoy, or anything you like) and click **Create**.
2. **Add a bot:** click **Create bot** and copy the token. It starts with `bot_`, and it's shown only once. **Reset token** gives you a new one.
3. **Switch on Server members** under **Privileged gateway intents**. Welcomes need it. To run without welcomes, set `ENVOY_NO_MEMBERS=1` instead.
4. **Invite it to your server** with the app's **Bot invite link**, or open this link with your app's Client ID filled in:
   ```
   https://app.runparley.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&scope=bot%20applications.commands&permissions=805399558
   ```
   That's View Channels, Send Messages, Embed Links, Read Message History, Manage Messages, Kick, Ban, Moderate Members (timeouts) and Manage Roles.
5. **Move Envoy's role up.** In **Server Settings → Roles**, drag the Envoy role above the roles it should hand out, and above the people it should be able to moderate. A bot can only act on roles and members below its own role.
6. **Configure and start it:**
   ```sh
   git clone https://github.com/ParleyDev/parley-envoy && cd parley-envoy
   cp .env.example .env     # paste your token into ENVOY_TOKEN
   npm start
   ```
   It registers its commands, connects, and prints `Connected as Envoy`.
7. In your server, run **`/setup logs:#mod-log welcome:#welcome`**. Use a channel only moderators can see for the log.

### With Docker

```sh
docker build -t parley-envoy .
docker run -d --name envoy --restart unless-stopped --env-file .env -v envoy-data:/data parley-envoy
```

### Settings

| Variable | Default | |
| --- | --- | --- |
| `ENVOY_TOKEN` | (required) | The bot token |
| `PARLEY_URL` | `https://app.runparley.com` | Your Parley instance. Links in the mod log point here |
| `PARLEY_API` | `$PARLEY_URL/api/v1` | Only if your API is somewhere else |
| `PARLEY_GATEWAY` | `wss://…/ws` from `PARLEY_URL` | Only if your gateway is somewhere else |
| `ENVOY_DB` | `envoy.db` | Where Envoy keeps settings, tags, reminders and reports (SQLite) |
| `ENVOY_NO_MEMBERS` | (unset) | `1` to run without the Server Members intent (no welcomes) |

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
```

**The 3-second rule.** When someone uses a command, Parley sends `INTERACTION_CREATE` over the gateway. The bot must answer within 3 seconds at `/interactions/{id}/{token}/callback`. If the work takes longer, answer with `defer()` first: people see "thinking…". Then fill it in with `editReply()`. You can send more messages with `followUp()` for 15 minutes. Envoy's moderation commands defer because checking ranks takes a few API calls.

**custom_id carries state.** Buttons, menus and forms come back with the `custom_id` you gave them, up to 100 characters. Envoy uses `feature:arg:arg`, for example `report:42:delete`, and the dispatcher routes on the first part. When the state is too big for that, save it and put its id in the custom_id, as reports do.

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
- **A button on a private answer can't update that answer.** `update()` sends a new private answer instead (`src/parley/interaction.ts`).
- **Bots can only change the text of their messages through `PATCH /channels/…/messages/…`.** Embeds and buttons can't be changed that way. To change them, update the message from one of its own buttons, as the reports do.
- **The bot's role starts at the bottom of the role list.** Someone has to move it up before it can hand out roles.

## Develop

```sh
npm install      # TypeScript and Node's types, for checking only
npm run check    # type check
npm test         # unit tests (node:test)
npm run dev      # restart on changes
```

The full API reference is at `/developers` on any Parley instance, and as OpenAPI at `/api/v1/openapi.json`.

## License

Apache-2.0
