import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { AppShell } from './components/AppShell'
import { Spinner } from './components/ui'
import { Login } from './pages/Login'
import { Dashboard } from './pages/Dashboard'
import { Daily } from './pages/Daily'
import { Subjects } from './pages/Subjects'
import { SubjectDetail } from './pages/SubjectDetail'
import { Timetable } from './pages/Timetable'
import { History } from './pages/History'
import { Planner } from './pages/Planner'
import { Audit } from './pages/Audit'
import { Backup } from './pages/Backup'
import { Profile } from './pages/Profile'
import { Semesters } from './pages/Semesters'
import { ScreenTime } from './pages/ScreenTime'
import { AdminOverview } from './pages/admin/AdminOverview'
import { AdminStudent } from './pages/admin/AdminStudent'
import { AdminMark } from './pages/admin/AdminMark'
import { AdminAudit } from './pages/admin/AdminAudit'
import './index.css'

function App() {
  const { user, loading } = useAuth()
  if (loading) return <div className="flex min-h-screen items-center justify-center"><Spinner /></div>

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={user ? <AppShell><Outlet /></AppShell> : <Navigate to="/login" replace />}>
        <Route index element={<Dashboard />} />
        <Route path="daily" element={<Daily />} />
        <Route path="subjects" element={<Subjects />} />
        <Route path="subjects/:id" element={<SubjectDetail />} />
        <Route path="timetable" element={<Timetable />} />
        <Route path="history" element={<History />} />
        <Route path="planner" element={<Planner />} />
        <Route path="audit" element={<Audit />} />
        <Route path="backup" element={<Backup />} />
        <Route path="profile" element={<Profile />} />
        <Route path="semesters" element={<Semesters />} />
        <Route path="screen-time" element={<ScreenTime />} />
        <Route path="admin" element={user?.is_admin ? <AdminOverview /> : <Navigate to="/" replace />} />
        <Route path="admin/students/:id" element={user?.is_admin ? <AdminStudent /> : <Navigate to="/" replace />} />
        <Route path="admin/mark" element={user?.is_admin ? <AdminMark /> : <Navigate to="/" replace />} />
        <Route path="admin/audit" element={user?.is_admin ? <AdminAudit /> : <Navigate to="/" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider><App /></AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
