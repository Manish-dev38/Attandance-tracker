import { useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { post } from '../lib/api'

const primary = [
  { to: '/', label: 'Home', icon: '⌂' },
  { to: '/daily', label: 'Day', icon: '▦' },
  { to: '/subjects', label: 'Subjects', icon: '▤' },
  { to: '/history', label: 'History', icon: '◷' },
]

const adminLink = { to: '/admin', label: 'Admin', icon: '★', hint: 'All students & bulk marking' }

const secondary = [
  { to: '/semesters', label: 'Semesters', icon: '▣', hint: 'Timetables & lab blocks' },
  { to: '/profile', label: 'My profile', icon: '◉', hint: 'Roll number & account' },
  { to: '/planner', label: 'Exam planner', icon: '◇', hint: 'Leave simulator' },
  { to: '/timetable', label: 'Timetable', icon: '▥', hint: 'Periods & holidays' },
  { to: '/audit', label: 'Cancellation audit', icon: '◉', hint: 'Automatic closures' },
  { to: '/backup', label: 'Backup & data', icon: '⇅', hint: 'Drive, CSV, restore' },
]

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
  const [moreOpen, setMoreOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const links = user?.is_admin ? [...secondary, adminLink] : secondary
  const inMore = links.some((item) => location.pathname.startsWith(item.to))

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
              <span className="w-5 text-center text-base">{item.icon}</span>{item.label}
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

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-panel/95 px-1 pt-1 backdrop-blur lg:hidden">
        {primary.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) =>
            `flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-xs font-medium ${isActive ? 'text-accent' : 'muted'}`
          }>
            <span className="text-lg leading-none">{item.icon}</span>{item.label}
          </NavLink>
        ))}
        <button onClick={() => setMoreOpen(true)} className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-xs font-medium ${inMore ? 'text-accent' : 'muted'}`}>
          <span className="text-lg leading-none">⋯</span>More
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/70 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div className="w-full rounded-t-3xl border border-line bg-panel p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
            <p className="mb-3 font-semibold">More</p>
            <div className="space-y-1">
              {links.map((item) => (
                <NavLink key={item.to} to={item.to} onClick={() => setMoreOpen(false)} className={linkClass}>
                  <span className="w-5 text-center text-base">{item.icon}</span>
                  <span><span className="block">{item.label}</span><span className="block text-xs muted">{item.hint}</span></span>
                </NavLink>
              ))}
            </div>
            <button className="btn btn-ghost mt-4 w-full" onClick={logout}>Log out</button>
          </div>
        </div>
      )}
    </div>
  )
}
