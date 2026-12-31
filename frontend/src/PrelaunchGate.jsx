import { Suspense, lazy, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import PrelaunchScreen from './components/PrelaunchScreen.jsx'

const AppShell = lazy(() => import('./AppShell.jsx'))

const API_BASE = (
  import.meta.env.VITE_API_URL ||
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://localhost:5000'
    : 'https://ineveryunivers-books-api.onrender.com')
).replace(/\/$/, '')

function isAdminPath(pathname) {
  return pathname === '/sprahnikone141614' ||
    pathname.startsWith('/sprahnikone141614/') ||
    pathname === '/account' ||
    pathname === '/moderation'
}

export default function PrelaunchGate() {
  const location = useLocation()
  const [state, setState] = useState({ status: 'loading', site: null })

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/site-settings/public`, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const data = await response.json()
        const site = data?.site || null
        const target = site?.countdown_target_at
          ? new Date(site.countdown_target_at).getTime()
          : NaN
        const prelaunch = Boolean(
          site?.countdown_enabled &&
          Number.isFinite(target) &&
          target > Date.now()
        )
        if (active) setState({ status: 'ready', site: prelaunch ? site : null })
      } catch {
        if (active) setState({ status: 'error', site: null })
      }
    }
    load()
    return () => { active = false }
  }, [])

  if (isAdminPath(location.pathname)) {
    return <Suspense fallback={null}><AppShell /></Suspense>
  }

  if (state.status === 'loading') {
    return <div className="iu-prelaunch-loading" role="status">Načítáme vesmír…</div>
  }

  if (state.status === 'error') {
    return (
      <div className="iu-prelaunch-loading" role="alert">
        Nepodařilo se načíst stav webu. Zkus stránku obnovit.
        <button type="button" onClick={() => window.location.reload()}>Obnovit</button>
      </div>
    )
  }

  if (state.site) return <PrelaunchScreen site={state.site} />

  return <Suspense fallback={null}><AppShell /></Suspense>
}
