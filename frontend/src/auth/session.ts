export interface SessionTokens {
  access_token: string
  refresh_token?: string
  expires_at?: number
}

const keys = ['onyx-access-token', 'onyx-refresh-token', 'onyx-is-admin', 'onyx-admin-role', 'onyx-user-name']

export function getAccessToken() {
  return localStorage.getItem('onyx-access-token') || sessionStorage.getItem('onyx-access-token')
}

export function getRefreshToken() {
  return localStorage.getItem('onyx-refresh-token') || sessionStorage.getItem('onyx-refresh-token')
}

export function hasSession() {
  return Boolean(getAccessToken())
}

export function getStoredValue(key: string) {
  return localStorage.getItem(key) || sessionStorage.getItem(key)
}

export function updateStoredUserName(name: string) {
  const storage = localStorage.getItem('onyx-access-token') ? localStorage : sessionStorage
  storage.setItem('onyx-user-name', name)
}

export function isStoredAdmin() {
  return getStoredValue('onyx-is-admin') === 'true'
}

export function saveSession(session: SessionTokens, options: { remember: boolean; isAdmin?: boolean; adminRole?: string; name?: string }) {
  clearSession()
  const storage = options.remember ? localStorage : sessionStorage
  storage.setItem('onyx-access-token', session.access_token)
  if (session.refresh_token) storage.setItem('onyx-refresh-token', session.refresh_token)
  if (options.isAdmin) storage.setItem('onyx-is-admin', 'true')
  if (options.adminRole) storage.setItem('onyx-admin-role', options.adminRole)
  if (options.name) storage.setItem('onyx-user-name', options.name)
}

export function clearSession() {
  for (const key of keys) {
    localStorage.removeItem(key)
    sessionStorage.removeItem(key)
  }
}

export function updateSessionTokens(session: SessionTokens) {
  const storage = localStorage.getItem('onyx-access-token') ? localStorage : sessionStorage
  storage.setItem('onyx-access-token', session.access_token)
  if (session.refresh_token) storage.setItem('onyx-refresh-token', session.refresh_token)
}
