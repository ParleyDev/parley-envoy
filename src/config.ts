/** Settings come from the environment (or a `.env` file next to package.json). See `.env.example`. */
export interface Config {
  /** The bot's token: User Settings → Applications → your app → Bot. Starts with `bot_`. */
  token: string
  /** The Parley web address people use, e.g. https://app.runparley.com. Links in log messages point here. */
  url: string
  /** The REST API, normally `<url>/api/v1`. */
  api: string
  /** The gateway WebSocket, normally `wss://…/ws`. */
  gateway: string
  /** Where Envoy keeps its own data (SQLite). */
  dbPath: string
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const token = env.ENVOY_TOKEN?.trim()
  if (!token) throw new Error('Set ENVOY_TOKEN to your bot token (User Settings → Applications → your app → Bot).')
  const url = (env.PARLEY_URL?.trim() || 'https://app.runparley.com').replace(/\/+$/, '')
  return {
    token,
    url,
    api: env.PARLEY_API?.trim() || `${url}/api/v1`,
    gateway: env.PARLEY_GATEWAY?.trim() || `${url.replace(/^http/, 'ws')}/ws`,
    dbPath: env.ENVOY_DB?.trim() || 'envoy.db',
  }
}
