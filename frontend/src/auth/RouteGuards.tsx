import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useGetMeQuery } from '../services/api'
import { getAccessToken } from './session'

function AuthLoading() {
  return <main aria-live="polite" className="auth-route-loading"><p className="eyebrow">ONYX / ACCOUNT</p><p>Checking your session…</p></main>
}

export function RequireSignedIn() {
  const location = useLocation()
  const token = getAccessToken()
  const query = useGetMeQuery(undefined, { skip: !token })
  if (!token) return <Navigate replace to={`/login?returnTo=${encodeURIComponent(`${location.pathname}${location.search}`)}`} />
  if (query.isLoading || query.isFetching) return <AuthLoading />
  if (query.isError || !query.data?.data.user) return <Navigate replace to={`/login?returnTo=${encodeURIComponent(`${location.pathname}${location.search}`)}`} />
  return <Outlet />
}

export function RequireAdmin() {
  const location = useLocation()
  const token = getAccessToken()
  const query = useGetMeQuery(undefined, { skip: !token })
  if (!token) return <Navigate replace to={`/login?returnTo=${encodeURIComponent(`${location.pathname}${location.search}`)}`} />
  if (query.isLoading || query.isFetching) return <AuthLoading />
  if (query.isError || !query.data?.data.user) return <Navigate replace to={`/login?returnTo=${encodeURIComponent(`${location.pathname}${location.search}`)}`} />
  if (!query.data.data.user.profile?.is_admin) return <Navigate replace to="/account" />
  return <Outlet />
}
