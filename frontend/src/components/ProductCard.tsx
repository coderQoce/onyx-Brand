import { useSelector, useDispatch } from 'react-redux'
import type { RootState, AppDispatch } from '../app/store'
import { addToCart, toggleWishlist } from '../app/cart'
import { homepageContent } from '../config/homepage'
import type { Product } from '../types/catalog'
import { Icon } from './Icon'

interface ProductCardProps {
  product: Product
}

function formatPrice(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: homepageContent.currency,
    maximumFractionDigits: 0,
  }).format(value)
}

export function ProductCard({ product }: ProductCardProps) {
  const dispatch = useDispatch<AppDispatch>()
  const wishlisted = useSelector((state: RootState) => state.cart.wishlist.some((item) => item.id === product.id))
  const firstImage = product.image_urls[0]
  const secondImage = product.image_urls[1] ?? firstImage
  const originalPrice = Number(product.price)
  const discount = Number(product.discount)
  const currentPrice = originalPrice * (1 - discount / 100)
  const firstColor = product.colors[0]
  const color = typeof firstColor === 'string'
    ? firstColor
    : firstColor && typeof firstColor === 'object'
      ? String((firstColor as Record<string, unknown>).name ?? '')
      : ''

  function addProductToCart() {
    const size = product.sizes[0]
    if (!size || !color) return
    dispatch(addToCart({ product, quantity: 1, size, color }))
  }

  return (
    <article className="product-card group">
      <div className="product-card__media">
        <a aria-label={`${homepageContent.catalog.viewProduct}: ${product.title}`} href={`/products/${product.id}`}>
          <img
            alt={product.title}
            className="product-card__image product-card__image--primary"
            loading="lazy"
            src={firstImage}
          />
          <img
            alt=""
            aria-hidden="true"
            className="product-card__image product-card__image--alternate"
            loading="lazy"
            src={secondImage}
          />
        </a>
        {discount > 0 && (
          <span className="product-discount">{`-${discount}%`}</span>
        )}
        <button
          aria-label={`${wishlisted ? homepageContent.catalog.removeFromWishlist : homepageContent.catalog.addToWishlist}: ${product.title}`}
          aria-pressed={wishlisted}
          className={`product-wishlist ${wishlisted ? 'is-active' : ''}`}
          onClick={() => dispatch(toggleWishlist(product))}
          type="button"
        >
          <Icon name="heart" className="h-[19px] w-[19px]" />
        </button>
        <button
          aria-label={`Add ${product.title} to cart${product.sizes[0] && color ? ` in size ${product.sizes[0]}, ${color}` : ''}`}
          className="product-cart-button"
          disabled={!product.sizes[0] || !color || product.stock < 1}
          onClick={addProductToCart}
          type="button"
        >
          <Icon name="bag" className="h-[18px] w-[18px]" />
        </button>
      </div>
      <div className="flex items-start justify-between gap-3 pt-3">
        <a className="product-card__title" href={`/products/${product.id}`}>{product.title}</a>
        <div className="product-card__prices">
          {discount > 0 && <span className="product-card__old-price">{formatPrice(originalPrice)}</span>}
          <span>{formatPrice(currentPrice)}</span>
        </div>
      </div>
    </article>
  )
}
