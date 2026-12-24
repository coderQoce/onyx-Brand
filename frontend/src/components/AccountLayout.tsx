import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { NavLink, Link } from 'react-router-dom'
import { useSelector } from 'react-redux'
import type { RootState } from '../app/store'
import { useGetAccountActionCountsQuery } from '../services/api'
import { getStoredValue } from '../auth/session'
import { CartDrawer } from './CartDrawer'
import { SignOutButton } from './SignOutButton'
import { SiteFooter } from './SiteFooter'
import { SiteHeader } from './SiteHeader'
import './AccountLayout.css'

const AccountToastContext = createContext<(message: string) => void>(() => {})

export function useAccountToast() {
  return useContext(AccountToastContext)
}

const links: { label: string; to: string; end?: boolean; count?: 'orders' | 'returns' }[] = [
  { label: 'Overview', to: '/account', end: true },
  { label: 'Orders', to: '/account/orders', count: 'orders' },
  { label: 'Returns', to: '/account/returns', count: 'returns' },
  { label: 'Wishlist', to: '/account/wishlist' },
  { label: 'Addresses', to: '/account/addresses' },
  { label: 'Reviews', to: '/account/reviews' },
  { label: 'Profile', to: '/account/profile' },
  { label: 'Size profile', to: '/account/size-profile' },
  { label: 'Notifications', to: '/account/notifications' },
  { label: 'Support', to: '/account/support' },
  { label: 'Privacy', to: '/account/privacy' },
]

function AccountNavigation({
  orderCount,
  returnCount,
  onNavigate,
}: {
  orderCount: number
  returnCount: number
  onNavigate?: () => void
}) {
  return (
    <>
      <p className="eyebrow account-sidebar-label">ONYX / YOUR SPACE</p>
      <nav aria-label="Account navigation" className="account-sidebar-nav">
        {links.map((link) => {
          const count = link.count === 'orders' ? orderCount : link.count === 'returns' ? returnCount : 0
          return (
            <NavLink
              aria-label={count > 0 ? `${link.label}, ${count} need action` : link.label}
              className={({ isActive }) => `account-nav-link${isActive ? ' is-active' : ''}`}
              end={link.end ?? false}
              key={link.to}
              onClick={onNavigate}
              to={link.to}
            >
              <span>{link.label}</span>
              {count > 0 && <span aria-hidden="true" className="account-nav-badge">{count}</span>}
            </NavLink>
          )
        })}
      </nav>
      <div className="account-sidebar-bottom">
        <SignOutButton className="account-sidebar-signout" onSignedOut={onNavigate} />
      </div>
    </>
  )
}

export function AccountLayout({ title, children }: { title: string; children: ReactNode }) {
  const [cartOpen, setCartOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [toast, setToast] = useState('')
  const cartCount = useSelector((state: RootState) => state.cart.items.reduce((sum, item) => sum + item.quantity, 0))
  const actionCounts = useGetAccountActionCountsQuery()
  const name = getStoredValue('onyx-user-name')?.trim() || 'MY ACCOUNT'

  useEffect(() => {
    if (!mobileOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [mobileOpen])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 3200)
    return () => window.clearTimeout(timeout)
  }, [toast])

  return (
    <AccountToastContext.Provider value={setToast}>
      <SiteHeader cartCount={cartCount} onOpenCart={() => setCartOpen(true)} />
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
      <div className="account-area">
        <aside aria-label="Account sidebar" className="account-sidebar">
          <AccountNavigation
            orderCount={actionCounts.data?.data.orders ?? 0}
            returnCount={actionCounts.data?.data.returns ?? 0}
          />
        </aside>
        <main className="account-area-main">
          <header className="account-area-topbar">
            <button
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Close account navigation' : 'Open account navigation'}
              className="account-menu-toggle"
              onClick={() => setMobileOpen((open) => !open)}
              type="button"
            >
              {mobileOpen ? 'CLOSE' : 'MENU'}
            </button>
            <h1 className="display-heading">{title}</h1>
            <Link aria-label={`Account profile for ${name}`} className="account-topbar-user" to="/account/profile">
              <span className="account-topbar-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
              <span>{name}</span>
            </Link>
          </header>
          {actionCounts.isError && (
            <p className="account-info-notice" role="status">
              Account action counts could not be loaded. Refresh to update the order and return badges.
            </p>
          )}
          <div className="account-area-content">{children}</div>
        </main>
      </div>
      {mobileOpen && (
        <div className="account-drawer-backdrop" onClick={() => setMobileOpen(false)}>
          <aside
            aria-label="Account navigation drawer"
            aria-modal="true"
            className="account-mobile-drawer"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <button
              aria-label="Close account navigation"
              className="account-drawer-close"
              onClick={() => setMobileOpen(false)}
              type="button"
            >
              CLOSE
            </button>
            <AccountNavigation
              orderCount={actionCounts.data?.data.orders ?? 0}
              returnCount={actionCounts.data?.data.returns ?? 0}
              onNavigate={() => setMobileOpen(false)}
            />
          </aside>
        </div>
      )}
      {toast && <div aria-live="polite" className="account-toast" role="status">{toast}</div>}
      <SiteFooter />
    </AccountToastContext.Provider>
  )
}
