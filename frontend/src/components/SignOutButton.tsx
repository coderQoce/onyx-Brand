import { useDispatch } from 'react-redux'
import type { AppDispatch } from '../app/store'
import { api } from '../services/api'
import { clearSession } from '../auth/session'
import { clearCart, clearWishlist } from '../app/cart'

export function SignOutButton({ className = 'account-menu-link', onSignedOut }: { className?: string; onSignedOut?: () => void }) {
  const dispatch = useDispatch<AppDispatch>()
  return <button className={className} onClick={() => {
    clearSession()
    dispatch(clearWishlist())
    dispatch(clearCart())
    dispatch(api.util.resetApiState())
    onSignedOut?.()
    window.location.assign('/')
  }} type="button">SIGN OUT</button>
}
