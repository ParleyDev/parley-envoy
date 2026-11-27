/** Data hooks (TanStack Query) and the live feed that keeps them fresh. */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, ApiError, type Activity, type GuildDetail, type GuildSummary, type List, type People, type Reminder, type Report, type RoleMenu, type SessionInfo, type Settings, type Tag } from './api'

export const keys = {
  session: ['session'] as const,
  guilds: ['guilds'] as const,
  guild: (id: string) => ['guild', id] as const,
  activity: (id: string, kinds = '') => ['guild', id, 'activity', kinds] as const,
  stats: (id: string, days: number) => ['guild', id, 'stats', days] as const,
  reports: (id: string, status: string) => ['guild', id, 'reports', status] as const,
  tags: (id: string) => ['guild', id, 'tags'] as const,
  reminders: (id: string) => ['guild', id, 'reminders'] as const,
  menus: (id: string) => ['guild', id, 'rolemenus'] as const,
}

export const useSession = () => useQuery({ queryKey: keys.session, queryFn: () => api<SessionInfo>('/api/session'), staleTime: 60_000 })
export const useGuilds = (enabled = true) => useQuery({ queryKey: keys.guilds, queryFn: () => api<GuildSummary[]>('/api/guilds'), enabled })
export const useGuild = (id: string) => useQuery({ queryKey: keys.guild(id), queryFn: () => api<GuildDetail>(`/api/guilds/${id}`) })
export const useActivity = (id: string, kinds = '') =>
  useQuery({ queryKey: keys.activity(id, kinds), queryFn: () => api<List<Activity>>(`/api/guilds/${id}/activity?limit=60${kinds ? `&kinds=${kinds}` : ''}`) })
export const useStats = (id: string, days: number) =>
  useQuery({ queryKey: keys.stats(id, days), queryFn: () => api<{ days: { day: string; counts: Record<string, number> }[] }>(`/api/guilds/${id}/stats?days=${days}`), placeholderData: (prev) => prev })
export const useReports = (id: string, status: string) => useQuery({ queryKey: keys.reports(id, status), queryFn: () => api<List<Report>>(`/api/guilds/${id}/reports?status=${status}`) })
export const useTags = (id: string) => useQuery({ queryKey: keys.tags(id), queryFn: () => api<List<Tag>>(`/api/guilds/${id}/tags`), enabled: !!id })
export const useReminders = (id: string) => useQuery({ queryKey: keys.reminders(id), queryFn: () => api<List<Reminder>>(`/api/guilds/${id}/reminders`), refetchInterval: 30_000 })
export const useMenus = (id: string) => useQuery({ queryKey: keys.menus(id), queryFn: () => api<List<RoleMenu> & { max_roles: number }>(`/api/guilds/${id}/rolemenus`) })

const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : 'Something went wrong.')

export function useSaveSettings(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: Partial<Omit<Settings, 'default_welcome'>>) => api<Settings>(`/api/guilds/${id}/settings`, { method: 'PATCH', body: patch }),
    onSuccess: (settings) => qc.setQueryData<GuildDetail>(keys.guild(id), (g) => g && { ...g, settings }),
    onError: fail,
  })
}

/** A mutation that refreshes the server and the given lists afterwards, and says what went wrong. */
export function useAction<V, R = unknown>(id: string, fn: (v: V) => Promise<R>, refresh: (readonly unknown[])[] = [], done?: (r: R, v: V) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => { done?.(r, v); for (const k of [keys.guild(id), ...refresh]) void qc.invalidateQueries({ queryKey: k }) },
    onError: fail,
  })
}

const RELATED: Record<string, (id: string) => (readonly unknown[])[]> = {
  report: (id) => [['guild', id, 'reports']],
  'report-handled': (id) => [['guild', id, 'reports']],
  tag: (id) => [keys.tags(id)],
  remind: (id) => [keys.reminders(id)],
  reminded: (id) => [keys.reminders(id)],
  rolemenu: (id) => [keys.menus(id)],
  settings: (id) => [keys.guild(id)],
  join: (id) => [keys.guild(id)],
  leave: (id) => [keys.guild(id)],
}

function addToFeeds(qc: QueryClient, id: string, a: Activity, people: People) {
  for (const [key, data] of qc.getQueriesData<List<Activity>>({ queryKey: ['guild', id, 'activity'] })) {
    const kinds = String(key[3] ?? '')
    if (!data || (kinds && !kinds.split(',').includes(a.kind)) || data.items.some((x) => x.id === a.id)) continue
    qc.setQueryData<List<Activity>>(key, { items: [a, ...data.items].slice(0, 200), people: { ...data.people, ...people } })
  }
}

/** Follow the server's activity as it happens (server-sent events); returns whether it's connected. */
export function useLive(id: string, onReport?: (a: Activity, people: People) => void) {
  const qc = useQueryClient()
  const [connected, setConnected] = useState(false)
  useEffect(() => {
    const es = new EventSource(`/api/guilds/${id}/live`)
    es.onopen = () => setConnected(true)
    es.onerror = () => setConnected(false)
    es.addEventListener('activity', (e) => {
      const { activity, people, open_reports } = JSON.parse((e as MessageEvent).data) as { activity: Activity; people: People; open_reports: number }
      addToFeeds(qc, id, activity, people)
      qc.setQueryData<GuildDetail>(keys.guild(id), (g) => g && { ...g, counts: { ...g.counts, open_reports } })
      for (const k of RELATED[activity.kind]?.(id) ?? []) void qc.invalidateQueries({ queryKey: k })
      void qc.invalidateQueries({ queryKey: ['guild', id, 'stats'] })
      if (activity.kind === 'report') onReport?.(activity, people)
    })
    return () => { es.close(); setConnected(false) }
  }, [id, qc, onReport])
  return connected
}
