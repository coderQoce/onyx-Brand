import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { homepageContent } from '../config/homepage'
import { Icon } from './Icon'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState, AppDispatch } from '../app/store'
import { removeFromCart, setQuantity } from '../app/cart'
import { Link } from 'react-router-dom'

interface CartDrawerProps {
  open: boolean
  onClose: () => void
}

export function CartDrawer({ open, onClose }: CartDrawerProps) {
  const copy = homepageContent.navigation
  const items = useSelector((state: RootState) => state.cart.items)
  const dispatch = useDispatch<AppDispatch>()
  const total = items.reduce((sum, item) => sum + Number(item.product.price) * (1 - Number(item.product.discount) / 100) * item.quantity, 0)

  useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', closeOnEscape)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div className="drawer-layer">
      <button
        aria-label={copy.closeCart}
        className="drawer-backdrop"
        onClick={onClose}
        type="button"
      />
      <section
        aria-labelledby="cart-drawer-title"
        aria-modal="true"
        className="cart-drawer"
        role="dialog"
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-5">
          <h2 className="font-display text-sm font-bold" id="cart-drawer-title">{copy.cartTitle}</h2>
          <button aria-label={copy.closeCart} className="icon-button" onClick={onClose} type="button">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        {items.length ? <div className="cart-drawer-content">
          {items.map((item) => <div className="cart-drawer-item" key={`${item.product.id}-${item.size}-${item.color}`}><img src={item.product.image_urls[0]} alt={item.product.title} /><div><strong>{item.product.title}</strong><p>{item.size} / {item.color}</p><p>${(Number(item.product.price) * (1 - Number(item.product.discount) / 100)).toFixed(2)}</p><div className="drawer-item-controls"><button aria-label="Decrease quantity" onClick={() => dispatch(setQuantity({ id: item.product.id, size: item.size, color: item.color, quantity: item.quantity - 1 }))}>−</button><span>{item.quantity}</span><button aria-label="Increase quantity" onClick={() => dispatch(setQuantity({ id: item.product.id, size: item.size, color: item.color, quantity: item.quantity + 1 }))}>+</button><button className="text-link" onClick={() => dispatch(removeFromCart({ id: item.product.id, size: item.size, color: item.color }))}>REMOVE</button></div></div></div>)}
          <div className="cart-drawer-total"><span>SUBTOTAL</span><strong>${total.toFixed(2)}</strong></div><Link className="pill-button pill-button--dark wide-button" to="/cart" onClick={onClose}>VIEW BAG & CHECKOUT</Link>
        </div> : <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
          <Icon name="bag" className="mb-5 h-8 w-8 text-neutral-500" />
          <p className="text-sm text-neutral-600">{copy.emptyCart}</p>
          <a className="pill-button pill-button--dark shop-action mt-7" href="/shop" onClick={onClose}>
            {homepageContent.hero.action}
          </a>
        </div>}
      </section>
    </div>,
    document.body,
  )
}
