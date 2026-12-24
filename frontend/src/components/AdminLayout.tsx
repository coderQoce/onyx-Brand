import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { getStoredValue } from '../auth/session'
import { SignOutButton } from './SignOutButton'
import { useGetAdminActionCountsQuery } from '../services/admin-operations-api'
import './AdminLayout.css'

type AdminRole = 'owner' | 'manager' | 'fulfilment' | 'support'

interface AdminOutletContext {
  role: AdminRole
  searchTerm: string
}

export function useAdminOutletContext() {
  return useOutletContext<AdminOutletContext>()
}

const sections: { label: string; path: string; key: string; roles: AdminRole[] }[] = [
  { label: 'Dashboard', path: '/admin', key: 'dashboard', roles: ['owner', 'manager', 'fulfilment', 'support'] },
  { label: 'Products', path: '/admin/products', key: 'products', roles: ['owner', 'manager'] },
  { label: 'Categories', path: '/admin/categories', key: 'categories', roles: ['owner', 'manager'] },
  { label: 'Inventory', path: '/admin/inventory', key: 'inventory', roles: ['owner', 'manager', 'fulfilment'] },
  { label: 'Orders', path: '/admin/orders', key: 'orders', roles: ['owner', 'manager', 'fulfilment', 'support'] },
  { label: 'Returns', path: '/admin/returns', key: 'returns', roles: ['owner', 'manager', 'fulfilment', 'support'] },
  { label: 'Customers', path: '/admin/customers', key: 'customers', roles: ['owner', 'manager', 'support'] },
  { label: 'Reviews', path: '/admin/reviews', key: 'reviews', roles: ['owner', 'manager', 'support'] },
  { label: 'Discounts', path: '/admin/discounts', key: 'discounts', roles: ['owner', 'manager'] },
  { label: 'Newsletter', path: '/admin/newsletter', key: 'newsletter', roles: ['owner', 'manager'] },
  { label: 'Content', path: '/admin/content', key: 'content', roles: ['owner', 'manager'] },
  { label: 'Reports', path: '/admin/reports', key: 'reports', roles: ['owner', 'manager'] },
  { label: 'Settings', path: '/admin/settings', key: 'settings', roles: ['owner', 'manager'] },
]

const titles: Record<string, string> = Object.fromEntries(sections.map(({ path, label }) => [path, label.toUpperCase()]))
const firstPathByRole: Record<AdminRole, string> = {
  owner: '/admin',
  manager: '/admin',
  fulfilment: '/admin',
  support: '/admin',
}

function readRole(): AdminRole {
  const role = getStoredValue('onyx-admin-role')
  return role === 'manager' || role === 'fulfilment' || role === 'support' ? role : 'owner'
}

export function AdminLayout() {
  const location = useLocation()
  const role = readRole()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const counts = useGetAdminActionCountsQuery()
  const visibleSections = sections.filter((section) => section.roles.includes(role))
  const exactTitle = titles[location.pathname]
  const title = location.pathname === '/admin/profile'
    ? 'ADMIN PROFILE'
    : exactTitle ?? sections.find(({ path }) => location.pathname.startsWith(`${path}/`))?.label.toUpperCase() ?? 'ADMIN'
  const allowedPath = location.pathname === '/admin/profile' || visibleSections.some(({ path, key }) =>
    location.pathname === path || (key !== 'dashboard' && location.pathname.startsWith(`${path}/`)),
  )

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!mobileOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [mobileOpen])

  if (!allowedPath) return <Navigate replace to={firstPathByRole[role]} />

  const navigation = (
    <>
      <Link aria-label="ONYX admin dashboard" className="admin-sidebar-brand" to="/admin">
        <span className="admin-sidebar-monogram">O</span>
        <span className="admin-sidebar-wordmark">ONYX <small>ADMIN</small></span>
      </Link>
      <p className="eyebrow admin-sidebar-role">{role.toUpperCase()} ACCESS</p>
      <nav aria-label="Admin navigation" className="admin-sidebar-nav">
        {visibleSections.map(({ label, path, key }) => {
          const count = key === 'orders' ? counts.data?.data.orders ?? 0
            : key === 'returns' ? counts.data?.data.returns ?? 0
              : 0
          return (
            <NavLink
              aria-label={collapsed ? label : undefined}
              className={({ isActive }) => `admin-nav-link${isActive ? ' is-active' : ''}`}
              end={key === 'dashboard'}
              key={path}
              title={collapsed ? label : undefined}
              to={path}
            >
              <span aria-hidden="true" className="admin-nav-icon">{label.slice(0, 1)}</span>
              <span className="admin-nav-label">{label}</span>
              {count > 0 && <span className="admin-nav-badge">{count}</span>}
            </NavLink>
          )
        })}
      </nav>
      <div className="admin-sidebar-bottom">
        <Link className="admin-nav-link admin-store-link" to="/">VIEW STORE <span aria-hidden="true">↗</span></Link>
        <SignOutButton className="admin-sidebar-signout" />
      </div>
    </>
  )

  return (
    <div className={`admin-layout${collapsed ? ' admin-layout--collapsed' : ''}`}>
      <aside aria-label="Admin sidebar" className="admin-sidebar">
        {navigation}
        <button
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand admin navigation' : 'Collapse admin navigation'}
          className="admin-collapse-button"
          onClick={() => setCollapsed((value) => !value)}
          type="button"
        >{collapsed ? '→' : '← COLLAPSE'}</button>
      </aside>
      <main className="admin-main">
        <header className="admin-topbar">
          <button
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close admin navigation' : 'Open admin navigation'}
            className="admin-mobile-menu"
            onClick={() => setMobileOpen((value) => !value)}
            type="button"
          >{mobileOpen ? 'CLOSE' : 'MENU'}</button>
          <h1 className="display-heading">{title}</h1>
          <label className="admin-search">
            <span className="sr-only">Search admin data</span>
            <input
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="SEARCH"
              type="search"
              value={searchTerm}
            />
          </label>
          <Link className="admin-topbar-user" to="/admin/profile">
            <span className="admin-topbar-avatar">{(getStoredValue('onyx-user-name') || 'A').slice(0, 1).toUpperCase()}</span>
            <span>{getStoredValue('onyx-user-name') || 'ADMIN'}</span>
          </Link>
        </header>
        {counts.isError && <p className="admin-inline-error" role="status">Action counts could not be loaded. Refresh to update the order badges.</p>}
        <div className="admin-main-content">
          <Outlet context={{ role, searchTerm } satisfies AdminOutletContext} />
        </div>
      </main>
      {mobileOpen && (
        <div className="admin-drawer-backdrop" onClick={() => setMobileOpen(false)}>
          <aside
            aria-label="Admin navigation drawer"
            aria-modal="true"
            className="admin-mobile-drawer"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <button aria-label="Close admin navigation" className="admin-drawer-close" onClick={() => setMobileOpen(false)} type="button">CLOSE</button>
            {navigation}
          </aside>
        </div>
      )}
    </div>
  )
}
