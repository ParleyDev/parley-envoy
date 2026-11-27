/** Small helpers with no Parley in them (and so easy to test: see test/util.test.ts). */

const UNITS: Record<string, number> = {
  s: 1_000, sec: 1_000, secs: 1_000, second: 1_000, seconds: 1_000,
  m: 60_000, min: 60_000, mins: 60_000, minute: 60_000, minutes: 60_000,
  h: 3_600_000, hr: 3_600_000, hrs: 3_600_000, hour: 3_600_000, hours: 3_600_000,
  d: 86_400_000, day: 86_400_000, days: 86_400_000,
  w: 604_800_000, week: 604_800_000, weeks: 604_800_000,
}

/** "90m", "1h 30m", "2 days", "1d12h" → milliseconds; null if it doesn't read as a duration. */
export function parseDuration(text: string): number | null {
  const s = text.trim().toLowerCase()
  if (!s) return null
  const re = /(\d+(?:\.\d+)?)\s*([a-z]+)\s*,?\s*(?:and\s+)?/gy
  let total = 0
  let m: RegExpExecArray | null
  let end = 0
  while ((m = re.exec(s))) {
    const unit = UNITS[m[2]]
    if (unit === undefined) return null
    total += Number(m[1]) * unit
    end = re.lastIndex
  }
  return end === s.length && total > 0 ? Math.round(total) : null
}

/** 5400000 → "1 hour 30 minutes". */
export function formatDuration(ms: number): string {
  const parts: string[] = []
  let left = Math.round(ms / 1000)
  for (const [name, secs] of [['week', 604_800], ['day', 86_400], ['hour', 3_600], ['minute', 60], ['second', 1]] as const) {
    const n = Math.floor(left / secs)
    if (n > 0) { parts.push(`${n} ${name}${n === 1 ? '' : 's'}`); left -= n * secs }
    if (parts.length === 2) break
  }
  return parts.join(' ') || '0 seconds'
}

/** Cut text to `max` characters, ending with … when cut. */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

/** A date as "25 Nov 2026". */
export function day(iso: string | number | Date): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** Fill a welcome message's {user}, {name} and {server}. */
export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key.toLowerCase()] ?? whole)
}

/** Tag names: 1–32 lower-case letters, digits, - or _. */
export function tagName(raw: string): string | null {
  const name = raw.trim().toLowerCase().replace(/\s+/g, '-')
  return /^[a-z0-9_-]{1,32}$/.test(name) ? name : null
}

/** A Parley media URL made absolute: Parley hands out paths like `/api/images/…`, which only work on its own site. */
export function absoluteUrl(base: string, url: string | null | undefined): string | null {
  if (!url) return null
  try { return new URL(url, `${base}/`).toString() } catch { return null }
}
