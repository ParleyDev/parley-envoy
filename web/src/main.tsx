import './index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Compass, Lock, ServerOff } from 'lucide-react'
import { motion } from 'motion/react'
import { StrictMode, useCallback, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Link, Outlet, RouterProvider, useLocation, useNavigate, useOutletContext, useParams } from 'react-router'
import { toast, Toaster } from 'sonner'
import { Logo } from './components/bits'
import { Palette } from './components/palette'
import { Shell } from './components/shell'
import { Button } from './components/ui/button'
import { EmptyState, Skeleton } from './components/ui/misc'
import { TipProvider } from './components/ui/overlay'
import { ApiError, type Activity, type GuildDetail, type People } from './lib/api'
import { useGuild, useLive, useSession } from './lib/queries'
import { ThemeProvider, useTheme } from './lib/theme'
import { Landing } from './pages/landing'
import { Servers } from './pages/servers'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: true, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 } },
})

/** Pages past the landing need a signed-in person: send everyone else through Parley's sign-in. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isLoading } = useSession()
  const location = useLocation()
  useEffect(() => {
    if (data && !data.user) window.location.assign(`/auth/login?next=${encodeURIComponent(location.pathname + location.search)}`)
  }, [data, location])
  if (isLoading || !data?.user) return <div className="grid min-h-dvh place-items-center"><Logo className="animate-pulse" /></div>
  return <>{children}</>
}

function GuildError({ error }: { error: unknown }) {
  const status = error instanceof ApiError ? error.status : 500
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <EmptyState icon={status === 403 ? <Lock /> : <ServerOff />} title={status === 403 ? 'You can’t manage this server' : status === 404 ? 'Envoy isn’t in that server' : 'Couldn’t load this server'}
        action={<Button asChild variant="brand"><Link to="/servers">Pick another server</Link></Button>}>
        {(error as Error).message}
      </EmptyState>
    </div>
  )
}

/** Pages that need the server's details get them; the rest of the shell shows skeletons meanwhile. */
type Page = (props: { g: GuildDetail; live: boolean }) => ReactNode
export interface GuildOutlet { g: GuildDetail; live: boolean }

function GuildLayout() {
  const { id = '' } = useParams()
  const { data: g, error, isLoading } = useGuild(id)
  const [palette, setPalette] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const onReport = useCallback((a: Activity, people: People) => {
    toast.error('New report', { description: `${people[a.actor_id ?? '']?.name ?? 'Someone'} reported ${people[a.target_id ?? '']?.name ?? 'a message'}`, action: { label: 'Review', onClick: () => navigate(`/servers/${id}/reports`) } })
  }, [id, navigate])
  const live = useLive(id, onReport)
  if (error) return <GuildError error={error} />
  if (isLoading || !g) {
    return (
      <div className="flex min-h-dvh">
        <div className="hidden w-64 space-y-4 border-r p-4 lg:block"><Skeleton className="h-8 w-28" /><Skeleton className="h-14" />{Array.from({ length: 7 }, (_, k) => <Skeleton key={k} className="h-9" />)}</div>
        <div className="flex-1 space-y-4 p-8"><Skeleton className="h-10 w-64" /><div className="grid gap-4 sm:grid-cols-4">{Array.from({ length: 4 }, (_, k) => <Skeleton key={k} className="h-36 rounded-2xl" />)}</div><Skeleton className="h-80 rounded-2xl" /></div>
      </div>
    )
  }
  return (
    <Shell guild={g} onSearch={() => setPalette(true)}>
      <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}>
        <Outlet context={{ g, live } satisfies GuildOutlet} />
      </motion.div>
      <Palette open={palette} onOpenChange={setPalette} guildId={id} />
    </Shell>
  )
}

function page(P: Page) {
  return function Wrapped() { const ctx = useOutletContext<GuildOutlet>(); return <P g={ctx.g} live={ctx.live} /> }
}

function NotFound() {
  return <div className="grid min-h-dvh place-items-center"><EmptyState icon={<Compass />} title="Nothing here" action={<Button asChild variant="brand"><Link to="/">Go home</Link></Button>}>That page doesn’t exist.</EmptyState></div>
}

const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  { path: '/servers', element: <RequireAuth><Servers /></RequireAuth> },
  {
    path: '/servers/:id',
    element: <RequireAuth><GuildLayout /></RequireAuth>,
    children: [
      { index: true, lazy: async () => ({ Component: page((await import('./pages/overview')).Overview) }) },
      { path: 'welcome', lazy: async () => ({ Component: page((await import('./pages/welcome')).Welcome) }) },
      { path: 'moderation', lazy: async () => ({ Component: page((await import('./pages/moderation')).Moderation) }) },
      { path: 'reports', lazy: async () => ({ Component: page((await import('./pages/reports')).Reports) }) },
      { path: 'tags', lazy: async () => ({ Component: page((await import('./pages/tags')).Tags) }) },
      { path: 'role-menus', lazy: async () => ({ Component: page((await import('./pages/rolemenus')).RoleMenus) }) },
      { path: 'reminders', lazy: async () => ({ Component: page((await import('./pages/reminders')).Reminders) }) },
    ],
  },
  { path: '*', element: <NotFound /> },
])

function ThemedToaster() {
  const { resolved } = useTheme()
  return <Toaster theme={resolved} position="bottom-right" richColors closeButton toastOptions={{ className: '!rounded-xl !font-sans' }} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TipProvider>
          <RouterProvider router={router} />
          <ThemedToaster />
        </TipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
