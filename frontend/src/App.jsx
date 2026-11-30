import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { getToken } from './api/client'
import Layout from './components/Layout'
import { PageSpinner } from './components/Spinner'
import Login from './pages/Login'
import Overview from './pages/Overview'
import ModelDetail from './pages/ModelDetail'
import Compare from './pages/Compare'
import NewModel from './pages/NewModel'
import Incidents from './pages/Incidents'
import Alerts from './pages/Alerts'
import AiChat from './pages/AiChat'
import AiTeam from './pages/AiTeam'
import SettingsPage from './pages/Settings'
import TvMode from './pages/TvMode'

function Protected({ children }) {
  const { user, loading } = useAuth()
  const loc = useLocation()
  if (!getToken()) return <Navigate to="/login" state={{ from: loc.pathname }} replace />
  if (loading || !user) return <div className="h-screen"><PageSpinner /></div>
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/tv" element={<Protected><TvMode /></Protected>} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route index element={<Overview />} />
        <Route path="models/new" element={<NewModel />} />
        <Route path="models/:slug" element={<ModelDetail />} />
        <Route path="models/:slug/compare" element={<Compare />} />
        <Route path="incidents" element={<Incidents />} />
        <Route path="alerts" element={<Alerts />} />
        <Route path="ai" element={<AiChat />} />
        <Route path="ai/team" element={<AiTeam />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
