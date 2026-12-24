import { useRef } from 'react'
import { homepageContent } from '../config/homepage'
import type { Product } from '../types/catalog'
import { Icon } from './Icon'
import { ProductCard } from './ProductCard'

interface ProductRailProps {
  id: string
  title: string
  products: Product[]
  isLoading: boolean
  error?: string
  onRetry?: () => void
}

export function ProductRail({
  id,
  title,
  products,
  isLoading,
  error,
  onRetry,
}: ProductRailProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const scroll = (direction: -1 | 1) => {
    const track = trackRef.current
    if (!track) return
    track.scrollBy({ left: direction * track.clientWidth * 0.78, behavior: 'smooth' })
  }

  return (
    <section className="content-shell section-space" id={id}>
      <div className="section-heading">
        <h2 className="display-heading">{title}</h2>
        <a className="pill-button pill-button--dark shop-action" href="/shop">{homepageContent.bestsellers.action}</a>
      </div>
      <div className="product-rail-wrap">
        <button
          aria-label={homepageContent.bestsellers.previous}
          className="rail-arrow rail-arrow--left"
          onClick={() => scroll(-1)}
          type="button"
        >
          <Icon name="arrowLeft" className="h-5 w-5" />
        </button>
        <div aria-live="polite" className="product-rail" ref={trackRef}>
          {isLoading &&
            Array.from({ length: 5 }, (_, index) => (
              <div aria-hidden="true" className="product-rail__item product-skeleton" key={index}>
                <div className="product-skeleton__image" />
                <div className="product-skeleton__line" />
                <div className="product-skeleton__line product-skeleton__line--short" />
              </div>
            ))}
          {!isLoading && error && (
            <div className="catalog-message" role="alert">
              <p>{error}</p>
              {onRetry && <button className="text-link" onClick={onRetry} type="button">TRY AGAIN</button>}
            </div>
          )}
          {!isLoading && !error && products.length === 0 && (
            <p className="catalog-message">{homepageContent.catalog.noProducts}</p>
          )}
          {!isLoading && !error && products.map((product) => (
            <div className="product-rail__item" key={product.id}>
              <ProductCard product={product} />
            </div>
          ))}
        </div>
        <button
          aria-label={homepageContent.bestsellers.next}
          className="rail-arrow rail-arrow--right"
          onClick={() => scroll(1)}
          type="button"
        >
          <Icon name="arrowRight" className="h-5 w-5" />
        </button>
      </div>
    </section>
  )
}
