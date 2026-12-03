import { useEffect, useState } from 'react'
import { useIsyEvents } from './hooks'
import { ToastProvider } from './components/ui'
import DevicesPage from './pages/Devices'
import ProgramsPage from './pages/Programs'
import VariablesPage from './pages/Variables'
import SystemPage from './pages/System'

const pages = {
  devices: { label: 'Devices & Scenes', component: DevicesPage, icon: 'M9 21h6M10 17h4M12 3a6 6 0 0 0-3.5 10.9V17h7v-3.1A6 6 0 0 0 12 3Z' },
  programs: { label: 'Programs', component: ProgramsPage, icon: 'M4 6h10M4 12h16M4 18h7M17 4l3 2-3 2' },
  variables: { label: 'Variables', component: VariablesPage, icon: 'M7 4c-2 3-2 13 0 16M17 4c2 3 2 13 0 16M9.5 9l5 6M14.5 9l-5 6' },
  system: { label: 'System', component: SystemPage, icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4Z' },
} as const
type PageKey = keyof typeof pages

const currentPage = (): PageKey => {
  const key = window.location.hash.replace('#/', '').split('?')[0] as PageKey
  return key in pages ? key : 'devices'
}

export default function App() {
  const [page, setPage] = useState<PageKey>(currentPage)
  const [connected, setConnected] = useState<boolean>()
  const [status, setStatus] = useState<'idle' | 'busy' | 'safeMode'>('idle')

  useEffect(() => {
    const onHash = () => setPage(currentPage())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // The server's version: if it differs from this page's build, the app was updated under an open tab.
  const [serverVersion, setServerVersion] = useState<string>()
  const checkVersion = () =>
    fetch('/api/health').then((r) => r.json()).then((h) => setServerVersion(h.version)).catch(() => {})
  useEffect(() => {
    void checkVersion()
  }, [])

  useIsyEvents((e) => {
    if (e.kind === 'connection') {
      setConnected(e.connected)
      if (e.connected) void checkVersion() // the server may have been restarted with a new build
    }
    if (e.kind === 'systemStatus') setStatus(e.status)
  })

  const Page = pages[page].component
  return (
    <ToastProvider>
      <div className="shell">
        <nav className="sidebar">
          <div className="brand">
            <img src="/icon.svg" alt="" width={26} height={26} />
            <span>ISY Controller</span>
          </div>
          {(Object.keys(pages) as PageKey[]).map((key) => (
            <a key={key} href={`#/${key}`} className={`nav-item ${page === key ? 'active' : ''}`}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                <path d={pages[key].icon} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {pages[key].label}
            </a>
          ))}
          <div className="sidebar-footer">
            <div className={`live ${connected ? 'on' : connected === false ? 'off' : ''}`}>
              <span className="dot" />
              {connected ? 'Live' : connected === false ? 'Reconnecting…' : 'Connecting…'}
            </div>
            {status !== 'idle' && <div className="busy-badge">{status === 'busy' ? 'ISY busy' : 'Safe mode'}</div>}
            <div className="version" title={`Page built ${new Date(__BUILD_TIME__).toLocaleString()}`}>
              ISY Controller v{__APP_VERSION__}
            </div>
          </div>
        </nav>
        <main className="content">
          {serverVersion && serverVersion !== __APP_VERSION__ && (
            <div className="update-banner">
              Version {serverVersion} is installed (this page is {__APP_VERSION__}).
              <button className="btn btn-sm btn-primary" onClick={() => window.location.reload()}>Reload</button>
            </div>
          )}
          <Page />
        </main>
      </div>
    </ToastProvider>
  )
}
