import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { post } from '../lib/api'

type IconName = 'home' | 'day' | 'subjects' | 'history' | 'semesters' | 'profile' | 'planner' | 'audit' | 'backup' | 'admin' | 'menu'

function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    home: <><path d="M3 10.8 12 3l9 7.8" /><path d="M5.5 9.5V21h13V9.5" /></>,
    day: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18" /></>,
    subjects: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></>,
    history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    semesters: <><path d="M4 5h16v14H4z" /><path d="M4 10h16M9 5v14" /></>,
    profile: <><circle cx="12" cy="8" r="4" /><path d="M4.5 21c1.2-4 4-6 7.5-6s6.3 2 7.5 6" /></>,
    planner: <><path d="M12 3v18M3 12h18" /><circle cx="12" cy="12" r="9" /></>,
    audit: <><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h6M9 16h6M14 3v5h5" /></>,
    backup: <><path d="M12 3v12M8 11l4 4 4-4" /><path d="M4 17v3h16v-3" /></>,
    admin: <><path d="m12 3 2.6 5.5 6 .8-4.4 4.2 1.1 6L12 16.8 6.7 19.5l1.1-6L3.4 9.3l6-.8L12 3Z" /></>,
    menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {paths[name]}
    </svg>
  )
}

const primary: Array<{ to: string; label: string; icon: IconName }> = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/daily', label: 'Day', icon: 'day' },
  { to: '/subjects', label: 'Subjects', icon: 'subjects' },
  { to: '/history', label: 'History', icon: 'history' },
]

const secondary: Array<{ to: string; label: string; icon: IconName }> = [
  { to: '/semesters', label: 'Semesters', icon: 'semesters' },
  { to: '/profile', label: 'My profile', icon: 'profile' },
  { to: '/planner', label: 'Exam planner', icon: 'planner' },
  { to: '/audit', label: 'Cancellation audit', icon: 'audit' },
  { to: '/backup', label: 'Backup & data', icon: 'backup' },
  { to: '/screen-time', label: 'Screen time', icon: 'history' },
]

const adminLink = { to: '/admin', label: 'Admin', icon: 'admin' as IconName }

function logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-lg font-black text-black">A</div>
      <div>
        <p className="text-sm font-bold leading-none">Attendwise</p>
        <p className="mt-0.5 text-[10px] uppercase tracking-widest muted">Attendance, clarified</p>
      </div>
    </div>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, setUser } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const links = user?.is_admin ? [...secondary, adminLink] : secondary
  const inMenu = links.some((item) => location.pathname.startsWith(item.to))

  useEffect(() => {
    const saved = localStorage.getItem('attendwise.route')
    if (saved && saved !== '/' && location.pathname === '/') navigate(saved, { replace: true })
    // Restore only on first mount; later navigation is saved below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    localStorage.setItem('attendwise.route', `${location.pathname}${location.search}`)
  }, [location.pathname, location.search])

  async function logout() {
    await post('/auth/logout', {}).catch(() => {})
    setUser(null)
    navigate('/login', { replace: true })
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
      isActive ? 'bg-accent/10 text-accent' : 'muted hover:bg-panel2 hover:text-slate-200'
    }`

  return (
    <div className="min-h-screen bg-ink">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-panel px-4 py-6 lg:flex">
        {logo()}
        <nav className="mt-8 space-y-1">
          {[...primary, ...links].map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className={linkClass}>
              <Icon name={item.icon} />{item.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto border-t border-line pt-4">
          <p className="truncate text-sm font-medium">{user?.name}</p>
          <p className="truncate text-xs muted">{user?.email}</p>
          <button className="btn btn-ghost mt-3 w-full text-sm" onClick={logout}>Log out</button>
        </div>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-ink/95 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => navigate('/')}>{logo()}</button>
          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-panel2 text-xs font-semibold text-accent">
            {(user?.name ?? 'S').slice(0, 1).toUpperCase()}
          </div>
        </header>
        <main className="mx-auto w-full max-w-5xl px-4 pb-28 pt-5 lg:pb-10 lg:pt-8">{children}</main>
      </div>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-panel/95 backdrop-blur lg:hidden">
        {primary.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `relative flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${isActive ? 'text-accent' : 'muted'}`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && <span className="absolute top-0 h-0.5 w-8 rounded-b bg-accent" />}
                <Icon name={item.icon} className="h-[22px] w-[22px]" />
                {item.label}
              </>
            )}
          </NavLink>
        ))}
        <button
          onClick={() => setMenuOpen(true)}
          className={`relative flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${inMenu ? 'text-accent' : 'muted'}`}
        >
          {inMenu && <span className="absolute top-0 h-0.5 w-8 rounded-b bg-accent" />}
          <Icon name="menu" className="h-[22px] w-[22px]" />
          Menu
        </button>
      </nav>

      {menuOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/70 lg:hidden" onClick={() => setMenuOpen(false)}>
          <div className="w-full border-t border-line bg-panel pb-[max(env(safe-area-inset-bottom),1rem)]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <p className="text-base font-semibold">Menu</p>
              <button aria-label="Close menu" className="rounded-lg p-1.5 text-muted hover:text-slate-200" onClick={() => setMenuOpen(false)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <div className="divide-y divide-line px-5">
              {links.map((item) => (
                <NavLink key={item.to} to={item.to} onClick={() => setMenuOpen(false)} className="flex items-center justify-between py-3.5 text-sm">
                  <span>{item.label}</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" className="h-4 w-4 muted" aria-hidden="true">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </NavLink>
              ))}
            </div>
            <button className="w-full border-t border-line px-5 py-4 text-left text-sm text-muted" onClick={logout}>Log out</button>
          </div>
        </div>
      )}
    </div>
  )
}
