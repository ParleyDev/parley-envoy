import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export type Theme = 'light' | 'dark' | 'system'
const Ctx = createContext<{ theme: Theme; resolved: 'light' | 'dark'; setTheme: (t: Theme) => void }>({ theme: 'system', resolved: 'dark', setTheme: () => {} })

const read = (): Theme => { try { return (localStorage.getItem('envoy.theme') as Theme) || 'system' } catch { return 'system' } }
const media = () => matchMedia('(prefers-color-scheme: dark)')

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, set] = useState<Theme>(read)
  const [systemDark, setSystemDark] = useState(() => media().matches)
  useEffect(() => {
    const m = media(); const on = () => setSystemDark(m.matches)
    m.addEventListener('change', on); return () => m.removeEventListener('change', on)
  }, [])
  const resolved = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
  useEffect(() => { document.documentElement.classList.toggle('dark', resolved === 'dark') }, [resolved])
  const setTheme = useCallback((t: Theme) => {
    try { localStorage.setItem('envoy.theme', t) } catch { /* private mode */ }
    // Cross-fade the whole page where the browser can.
    const doc = document as Document & { startViewTransition?: (cb: () => void) => void }
    if (doc.startViewTransition) doc.startViewTransition(() => set(t)); else set(t)
  }, [])
  return <Ctx.Provider value={{ theme, resolved, setTheme }}>{children}</Ctx.Provider>
}

export const useTheme = () => useContext(Ctx)
