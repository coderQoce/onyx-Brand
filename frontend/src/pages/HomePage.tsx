import { useCallback, useState } from 'react'
import { CartDrawer } from '../components/CartDrawer'
import { Icon } from '../components/Icon'
import { NewsletterSignup } from '../components/NewsletterSignup'
import { ProductCard } from '../components/ProductCard'
import { ProductRail } from '../components/ProductRail'
import { SiteFooter } from '../components/SiteFooter'
import { SiteHeader } from '../components/SiteHeader'
import { homepageContent, demoCategories, demoProducts } from '../config/homepage'
import {
  useGetBestsellersQuery,
  useGetCategoriesQuery,
  useGetNewestProductsQuery,
} from '../services/api'
import { useGetPublicHomepageContentQuery } from '../services/admin-operations-api'
import type { Category, CategoryGroup, Product } from '../types/catalog'
import { useSelector } from 'react-redux'
import type { RootState } from '../app/store'

const demoMode = import.meta.env.VITE_USE_DEMO_CATALOG === 'true'

function getErrorMessage(error: unknown) {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data = error.data
    if (typeof data === 'object' && data !== null && 'error' in data) {
      const apiError = data.error
      if (typeof apiError === 'object' && apiError !== null && 'message' in apiError) {
        if (typeof apiError.message === 'string') return apiError.message
      }
    }
  }
  return homepageContent.catalog.productsError
}

function CategoryLinks({
  group,
  categories,
  isLoading,
  error,
}: {
  group: CategoryGroup
  categories: Category[]
  isLoading: boolean
  error?: string
}) {
  const filteredCategories = categories.filter((category) => category.group === group)

  if (isLoading) {
    return <p className="collection-category-status">{homepageContent.catalog.loading}</p>
  }
  if (error) {
    return <p className="collection-category-status" role="alert">{homepageContent.catalog.categoriesUnavailable}</p>
  }
  if (filteredCategories.length === 0) {
    return <p className="collection-category-status">{homepageContent.catalog.comingSoon}</p>
  }

  return (
    <ul className={`collection-category-list ${group === 'bottoms' ? 'text-right' : ''}`}>
      {filteredCategories.map((category) => (
        <li key={category.id}>
          <a href={`/shop?category=${encodeURIComponent(category.id)}`}>{category.name}</a>
        </li>
      ))}
    </ul>
  )
}

function ProductGrid({
  products,
  isLoading,
  error,
  onRetry,
}: {
  products: Product[]
  isLoading: boolean
  error?: string
  onRetry?: () => void
}) {
  if (isLoading) {
    return (
      <div aria-label={homepageContent.catalog.loadingArrivals} aria-live="polite" className="new-arrivals-grid">
        {Array.from({ length: 8 }, (_, index) => (
          <div aria-hidden="true" className="product-skeleton" key={index}>
            <div className="product-skeleton__image" />
            <div className="product-skeleton__line" />
            <div className="product-skeleton__line product-skeleton__line--short" />
          </div>
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <div className="catalog-message" role="alert">
        <p>{error}</p>
        {onRetry && <button className="text-link" onClick={onRetry} type="button">{homepageContent.catalog.retry}</button>}
      </div>
    )
  }

  if (products.length === 0) {
    return <p className="catalog-message">{homepageContent.catalog.noProducts}</p>
  }

  return (
    <div className="new-arrivals-grid">
      {products.slice(0, 8).map((product) => <ProductCard key={product.id} product={product} />)}
    </div>
  )
}

function BenefitsStrip() {
  return (
    <section aria-label="ONYX customer benefits" className="benefits-strip content-shell" id="benefits">
      {homepageContent.benefits.map((benefit) => (
        <div className="benefit-cell" key={benefit.label}>
          <Icon name={benefit.icon} className="h-6 w-6" />
          <span>{benefit.label}</span>
        </div>
      ))}
    </section>
  )
}

export function HomePage() {
  const cartCount = useSelector((state: RootState) => state.cart.items.reduce((sum, item) => sum + item.quantity, 0))
  const [cartOpen, setCartOpen] = useState(false)
  const closeCart = useCallback(() => setCartOpen(false), [])
  const categoriesQuery = useGetCategoriesQuery(undefined, { skip: demoMode })
  const bestsellersQuery = useGetBestsellersQuery({ page: 1, limit: 8 }, { skip: demoMode })
  const arrivalsQuery = useGetNewestProductsQuery({ page: 1, limit: 8 }, { skip: demoMode })
  const contentQuery = useGetPublicHomepageContentQuery(undefined, { skip: demoMode })
  const dynamicContent = contentQuery.data?.data
  const heroTitle = dynamicContent?.hero_title ? dynamicContent.hero_title.split('|').map((line) => line.trim()).slice(0, 2) : homepageContent.hero.title
  const heroTagline = dynamicContent?.hero_tagline ? dynamicContent.hero_tagline.split('|').map((line) => line.trim()).slice(0, 2) : homepageContent.hero.tagline
  const collectionTitle = dynamicContent?.split_banner_title || homepageContent.collection.title
  const promoHeadline = dynamicContent?.promo_headline || homepageContent.promo.headline
  const heroAction = dynamicContent?.hero_action || homepageContent.hero.action
  const promoAction = dynamicContent?.promo_action || homepageContent.promo.action

  const categories = demoMode ? demoCategories : (categoriesQuery.data ?? [])
  const bestsellers = demoMode
    ? demoProducts.filter((product) => product.is_bestseller)
    : (bestsellersQuery.data?.data ?? [])
  const arrivals = demoMode ? demoProducts : (arrivalsQuery.data?.data ?? [])
  const categoryError = !demoMode && categoriesQuery.isError
    ? getErrorMessage(categoriesQuery.error)
    : undefined
  const bestsellerError = !demoMode && bestsellersQuery.isError
    ? getErrorMessage(bestsellersQuery.error)
    : undefined
  const arrivalsError = !demoMode && arrivalsQuery.isError
    ? getErrorMessage(arrivalsQuery.error)
    : undefined

  return (
    <>
      <SiteHeader cartCount={cartCount} onOpenCart={() => setCartOpen(true)} />
      <main>
        <section aria-labelledby="hero-title" className="hero">
          <img
            alt={homepageContent.hero.imageAlt}
            className="hero__image"
            src={homepageContent.hero.image}
          />
          <div className="hero__inner">
            <div className="hero__copy">
              <h1 className="hero__title" id="hero-title">
                <span>{heroTitle[0]}</span>
                {heroTitle[1] && <span>{heroTitle[1]}</span>}
              </h1>
              <p className="hero__tagline">
                {heroTagline[0]}{heroTagline[1] && <><br />{heroTagline[1]}</>}
              </p>
            </div>
            <a className="pill-button pill-button--dark shop-action hero__action" href="/shop">
              {heroAction}
            </a>
          </div>
        </section>

        <section aria-label={collectionTitle} className="collection-banner">
          <div className="collection-panels">
            <div className="collection-panel">
              <img alt={homepageContent.collection.imageAlt} src={homepageContent.collection.leftImage} />
              <div className="collection-categories collection-categories--left">
                <p>{homepageContent.collection.topsLabel}</p>
                <CategoryLinks
                  categories={categories}
                  error={categoryError}
                  group="tops"
                  isLoading={!demoMode && categoriesQuery.isLoading}
                />
              </div>
            </div>
            <div className="collection-panel">
              <img alt={homepageContent.collection.imageAlt} src={homepageContent.collection.rightImage} />
              <div className="collection-categories collection-categories--right">
                <p>{homepageContent.collection.bottomsLabel}</p>
                <CategoryLinks
                  categories={categories}
                  error={categoryError}
                  group="bottoms"
                  isLoading={!demoMode && categoriesQuery.isLoading}
                />
              </div>
            </div>
          </div>
          <div className="collection-title">
            <h2>{collectionTitle}</h2>
            <p>{homepageContent.collection.year}</p>
          </div>
        </section>

        <ProductRail
          error={bestsellerError}
          id="bestsellers"
          isLoading={!demoMode && bestsellersQuery.isLoading}
          onRetry={!demoMode ? bestsellersQuery.refetch : undefined}
          products={bestsellers}
          title={homepageContent.bestsellers.title}
        />

        <section className="content-shell section-space" id="new-arrivals">
          <div className="section-heading">
            <h2 className="display-heading">{homepageContent.arrivals.title}</h2>
            <a className="pill-button pill-button--dark shop-action" href="/shop">{homepageContent.arrivals.action}</a>
          </div>
          <ProductGrid
            error={arrivalsError}
            isLoading={!demoMode && arrivalsQuery.isLoading}
            onRetry={!demoMode ? arrivalsQuery.refetch : undefined}
            products={arrivals}
          />
        </section>

        <section aria-label={promoHeadline} className="promo-banner">
          <div className="promo-banner__image">
            <img alt={homepageContent.promo.imageAlt} src={homepageContent.promo.image} />
          </div>
          <div className="promo-banner__inner content-shell">
            <h2>{promoHeadline}</h2>
            <a className="pill-button pill-button--dark shop-action" href="/shop">{promoAction}</a>
          </div>
        </section>

        <section className="about-section content-shell section-space" id="about">
          <img
            alt={homepageContent.about.imageAlt}
            className="about-image"
            loading="lazy"
            src={homepageContent.about.image}
          />
          <div className="about-copy">
            <h2 className="display-heading">{homepageContent.about.eyebrow}</h2>
            {homepageContent.about.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            <a className="pill-button pill-button--outline about-action" href="/our-story">{homepageContent.about.action}</a>
            <div className="about-metrics">
              {homepageContent.about.metrics.map((metric) => (
                <div key={metric.label}>
                  <strong>{metric.value}</strong>
                  <span>{metric.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <BenefitsStrip />
        <NewsletterSignup demoMode={demoMode} />
      </main>
      <SiteFooter />
      <CartDrawer onClose={closeCart} open={cartOpen} />
    </>
  )
}
