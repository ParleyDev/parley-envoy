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
  /** The web dashboard, when ENVOY_CLIENT_SECRET is set; otherwise null. */
  dashboard: DashboardConfig | null
}

export interface DashboardConfig {
  port: number
  /** Where people open the dashboard, e.g. https://envoy.example.com. Sign-in comes back to `<publicUrl>/auth/callback`. */
  publicUrl: string
  /** The app's Client ID and Client Secret (User Settings → Applications → your app → OAuth2). */
  clientId: string
  clientSecret: string
  /** The built web app (web/dist). */
  webRoot: string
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
    dashboard: dashboardConfig(env),
  }
}

function dashboardConfig(env: NodeJS.ProcessEnv): DashboardConfig | null {
  const clientSecret = env.ENVOY_CLIENT_SECRET?.trim()
  if (!clientSecret) return null
  const clientId = env.ENVOY_CLIENT_ID?.trim()
  if (!clientId) throw new Error('Set ENVOY_CLIENT_ID too (User Settings → Applications → your app → OAuth2), or unset ENVOY_CLIENT_SECRET to run without the dashboard.')
  const port = Number(env.ENVOY_DASHBOARD_PORT?.trim() || 3000)
  const publicUrl = (env.ENVOY_DASHBOARD_URL?.trim() || `http://localhost:${port}`).replace(/\/+$/, '')
  return { port, publicUrl, clientId, clientSecret, webRoot: env.ENVOY_WEB_ROOT?.trim() || new URL('../web/dist', import.meta.url).pathname }
}
