import { useEffect, useState } from 'react'
import { homepageContent } from '../config/homepage'
import { Icon } from './Icon'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch, RootState } from '../app/store'
import { clearCartNotice } from '../app/cart'
import { SignOutButton } from './SignOutButton'
import { getAccessToken, getStoredValue } from '../auth/session'

interface SiteHeaderProps {
  cartCount: number
  onOpenCart: () => void
}

export function SiteHeader({ cartCount, onOpenCart }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const dispatch = useDispatch<AppDispatch>()
  const cartNotice = useSelector((state: RootState) => state.cart.notification)
  const copy = homepageContent.navigation
  const signedIn = Boolean(getAccessToken())
  const accountName = getStoredValue('onyx-user-name')

  useEffect(() => {
    if (!cartNotice) return
    const timer = window.setTimeout(() => dispatch(clearCartNotice()), 2600)
    return () => window.clearTimeout(timer)
  }, [cartNotice, dispatch])

  useEffect(() => {
    if (!menuOpen) return

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  return (
    <header className="site-header sticky top-0 z-40 h-[50px] border-b border-neutral-200 bg-white">
      <div className="flex h-full items-stretch">
        <button
          aria-expanded={menuOpen}
          aria-label={copy.openMenu}
          className="header-menu-button ml-3 inline-flex items-center justify-center lg:hidden"
          onClick={() => setMenuOpen((open) => !open)}
          type="button"
        >
          <Icon name={menuOpen ? 'close' : 'menu'} className="h-5 w-5" />
        </button>
        <a
          aria-label={copy.homeLink}
          className="wordmark flex shrink-0 items-center pl-4 text-[19px] font-extrabold leading-none tracking-[-0.1em] sm:pl-6 lg:pl-10"
          href="/"
        >
          ONYX
        </a>

        <nav aria-label="Main navigation" className="desktop-nav ml-8 hidden h-full lg:flex">
          <a className="header-link" href="/shop">{copy.catalog}</a>
          <a className="header-link" href="/our-story">{copy.about}</a>
          <a className="header-link" href="/#benefits">{copy.customers}</a>
          <a className="header-link" href="/#footer">{copy.contacts}</a>
        </nav>

        <div className="header-controls ml-auto flex h-full items-stretch">
          <form action="/search" className="header-search hidden items-center md:flex">
            <Icon name="search" className="h-[17px] w-[17px] shrink-0" />
            <input aria-label={copy.searchPlaceholder} name="q" placeholder={copy.searchPlaceholder} />
          </form>
          <div className="header-user-control hidden items-center sm:flex">
            <a aria-label={signedIn ? 'My account' : 'Sign in'} className="header-icon header-account-link flex items-center justify-center" href={signedIn ? '/account' : '/login'}>
              {signedIn && accountName ? <span aria-hidden="true" className="header-user-avatar">{accountName.trim().charAt(0).toUpperCase()}</span> : <Icon name="user" className="h-[19px] w-[19px]" />}
              <span className="hidden xl:inline">{signedIn ? accountName || 'MY ACCOUNT' : 'SIGN IN'}</span>
            </a>
            {signedIn && <SignOutButton className="header-signout-link" />}
          </div>
          <a
            aria-label={copy.openWishlist}
            className="header-icon hidden items-center justify-center sm:flex"
            href="/wishlist"
          >
            <Icon name="heart" className="h-[19px] w-[19px]" />
          </a>
          <button
            aria-label={`${copy.openCart}, ${cartCount} ${copy.cartCount}`}
            className="cart-header-button relative flex h-full w-[54px] items-center justify-center bg-ink text-white sm:w-16"
            onClick={onOpenCart}
            type="button"
          >
            <Icon name="bag" className="h-[21px] w-[21px]" />
            <span className="cart-count">{cartCount}</span>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav aria-label="Mobile navigation" className="mobile-menu lg:hidden">
          <a href="/shop" onClick={() => setMenuOpen(false)}>{copy.catalog}</a>
          <a href="/our-story" onClick={() => setMenuOpen(false)}>{copy.about}</a>
          <a href="/#benefits" onClick={() => setMenuOpen(false)}>{copy.customers}</a>
          <a href="/#footer" onClick={() => setMenuOpen(false)}>{copy.contacts}</a>
          <form action="/search" className="mobile-search">
            <Icon name="search" className="h-[17px] w-[17px]" />
            <input aria-label={copy.searchPlaceholder} name="q" placeholder={copy.searchPlaceholder} />
          </form>
          <a className="account-menu-link" href={signedIn ? '/account' : '/login'} onClick={() => setMenuOpen(false)}>{signedIn ? 'MY ACCOUNT' : 'SIGN IN'}</a>
          {!signedIn && <a className="account-menu-link" href="/register" onClick={() => setMenuOpen(false)}>CREATE ACCOUNT</a>}
          {signedIn && <SignOutButton onSignedOut={() => setMenuOpen(false)} />}
        </nav>
      )}
      {cartNotice && <div aria-live="polite" className="cart-success-toast" role="status"><Icon name="bag" className="h-4 w-4" /><span>{cartNotice.title} ADDED TO CART</span><a href="/cart">VIEW CART</a><button aria-label="Dismiss message" onClick={() => dispatch(clearCartNotice())} type="button"><Icon name="close" className="h-4 w-4" /></button></div>}
    </header>
  )
}
