import { Router } from 'express'
import { z } from 'zod'
import { supabase } from '../config/supabase.js'
import { AppError, databaseError } from '../lib/app-error.js'
import { asyncRoute } from '../lib/async-route.js'
import { pageMetadata, pageRange, paginationSchema, uuidSchema } from '../lib/schemas.js'
import { readStorefrontSettings, requireStoreOpen } from '../lib/storefront-settings.js'

const router = Router()
const categoryQuerySchema = z.object({
  group: z.enum(['tops', 'bottoms']).optional(),
})
const productQuerySchema = paginationSchema.extend({
  categoryId: uuidSchema.optional(),
  q: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
})
const newsletterSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
})

router.get('/storefront-settings', asyncRoute(async (_request, response) => {
  const settings = await readStorefrontSettings()
  response.json({ data: {
    store: settings.store,
    currency: settings.tax?.currency ?? 'USD',
    maintenance: settings.maintenance ?? { enabled: false, message: '' },
  } })
}))

router.use(requireStoreOpen)
const homepageDefaults = {
  hero_title: 'ONYX|WEAR',
  hero_tagline: 'Functional clothing for an|active lifestyle',
  hero_action: 'SHOP NOW',
  split_banner_title: 'NEW COLLECTION',
  promo_headline: 'FREE SHIPPING OVER $100',
  promo_action: 'SHOP NOW',
}

router.get(
  '/homepage-content',
  asyncRoute(async (_request, response) => {
    const { data, error } = await supabase.from('homepage_content').select('section,content')
    if (error) throw databaseError(error)
    const contentBySection = Object.fromEntries((data ?? []).map(({ section, content }) => [section, content ?? {}]))
    const sectionContent = (section) => {
      const value = contentBySection[section]
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
    }
    const content = {
      ...homepageDefaults,
      ...Object.fromEntries(Object.entries(sectionContent('hero')).filter(([key]) => key in homepageDefaults)),
      ...Object.fromEntries(Object.entries(sectionContent('split')).filter(([key]) => key in homepageDefaults)),
      ...Object.fromEntries(Object.entries(sectionContent('promo')).filter(([key]) => key in homepageDefaults)),
    }
    response.json({ data: Object.fromEntries(
      Object.keys(homepageDefaults).map((key) => [key, typeof content[key] === 'string' && content[key] ? content[key] : homepageDefaults[key]]),
    ) })
  }),
)

router.get(
  '/categories',
  asyncRoute(async (request, response) => {
    const { group } = categoryQuerySchema.parse(request.query)
    let query = supabase.from('categories').select('id, name, group, created_at').order('name')

    if (group) {
      query = query.eq('group', group)
    }

    const { data, error } = await query
    if (error) {
      throw databaseError(error)
    }

    response.json({ data })
  }),
)

async function listProducts(request, response, { bestsellersOnly = false, newestOnly = false } = {}) {
  const filters = productQuerySchema.parse(request.query)
  const { from, to } = pageRange(filters.page, filters.limit)
  let query = supabase.from('products').select('*', { count: 'exact' }).eq('is_published', true)

  if (filters.categoryId) {
    query = query.eq('category_id', filters.categoryId)
  }
  if (filters.q) {
    const keyword = filters.q.replace(/[%_\\]/g, '\\$&')
    query = query.ilike('title', `%${keyword}%`)
  }
  if (bestsellersOnly) {
    query = query.eq('is_bestseller', true)
  }

  const sort = newestOnly ? 'newest' : filters.sort
  if (sort === 'price_asc' || sort === 'price_desc') {
    query = query.order('price', { ascending: sort === 'price_asc' })
  } else {
    query = query.order('created_at', { ascending: false })
  }

  const { data, error, count } = await query.range(from, to)
  if (error) {
    throw databaseError(error)
  }

  response.json({
    data,
    pagination: pageMetadata(filters.page, filters.limit, count ?? 0),
  })
}

router.get(
  '/products',
  asyncRoute(async (request, response) => listProducts(request, response)),
)
router.get(
  '/products/newest',
  asyncRoute(async (request, response) => listProducts(request, response, { newestOnly: true })),
)
router.get(
  '/products/bestsellers',
  asyncRoute(async (request, response) =>
    listProducts(request, response, { bestsellersOnly: true }),
  ),
)

router.get(
  '/products/:productId',
  asyncRoute(async (request, response) => {
    const productId = uuidSchema.parse(request.params.productId)
    const [{ data: product, error: productError }, { data: reviews, error: reviewsError }] =
      await Promise.all([
        supabase.from('products').select('*').eq('id', productId).eq('is_published', true).maybeSingle(),
        supabase
          .from('reviews')
          .select('id, product_id, user_id, rating, comment, created_at')
          .eq('product_id', productId)
          .eq('moderation_status', 'approved')
          .order('created_at', { ascending: false }),
      ])

    if (productError) {
      throw databaseError(productError)
    }
    if (reviewsError) {
      throw databaseError(reviewsError)
    }
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
    }

    const totalRating = reviews.reduce((sum, review) => sum + review.rating, 0)
    response.json({
      data: {
        ...product,
        reviews,
        reviewCount: reviews.length,
        averageRating: reviews.length ? Number((totalRating / reviews.length).toFixed(2)) : 0,
      },
    })
  }),
)

router.post(
  '/newsletter',
  asyncRoute(async (request, response) => {
    const subscriber = newsletterSchema.parse(request.body)
    const { error } = await supabase.from('newsletter_subscribers').insert(subscriber)

    if (error) {
      throw databaseError(error)
    }

    response.status(201).json({ data: { subscribed: true } })
  }),
)

export default router
