import { Router } from 'express'
import Stripe from 'stripe'
import { z } from 'zod'
import { env } from '../config/env.js'
import { supabase } from '../config/supabase.js'
import { AppError, databaseError } from '../lib/app-error.js'
import { asyncRoute } from '../lib/async-route.js'
import { calculateLinePrice } from '../lib/pricing.js'
import { isVariantStockAvailable } from '../lib/variant-stock.js'
import { orderCompletionArguments } from '../lib/checkout-event.js'
import { readStorefrontSettings, requireStoreOpen } from '../lib/storefront-settings.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()
const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null
const inputSchema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(20), size: z.string().trim().min(1).max(50), color: z.string().trim().min(1).max(100) })).min(1).max(30),
  shippingAddress: z.object({ name: z.string().trim().min(1).max(120), line1: z.string().trim().min(1).max(200), line2: z.string().trim().max(200).optional(), city: z.string().trim().min(1).max(100), state: z.string().trim().max(100).optional(), postal_code: z.string().trim().min(1).max(30), country: z.string().length(2).transform((value) => value.toUpperCase()) }),
})

function requireStripe() {
  if (!stripe) throw new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Payments are not configured yet.')
}

router.post('/checkout-session', requireAuth, requireStoreOpen, asyncRoute(async (request, response) => {
  requireStripe()
  const input = inputSchema.parse(request.body)
  const storeSettings = await readStorefrontSettings()
  const shippingSettings = storeSettings.shipping
  const currency = String(storeSettings.tax?.currency || env.CURRENCY).toLowerCase()
  const ids = [...new Set(input.items.map((item) => item.productId))]
  const { data: products, error } = await supabase.from('products').select('id,title,price,cost,discount,stock,sizes,colors,image_urls,is_published,variant_stock').in('id', ids)
  if (error) throw databaseError(error)
  const byId = new Map((products ?? []).map((product) => [product.id, product]))
  const quantities = new Map()
  const variantQuantities = new Map()
  for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity)
  for (const item of input.items) {
    const key = JSON.stringify([item.productId, item.size, item.color])
    variantQuantities.set(key, (variantQuantities.get(key) ?? 0) + item.quantity)
  }
  for (const [id, quantity] of quantities) {
    const product = byId.get(id)
    if (!product || product.is_published !== true) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'A cart product is no longer available.')
    if (product.stock < quantity) throw new AppError(409, 'OUT_OF_STOCK', `${product.title} does not have enough stock.`)
  }
  for (const [key, quantity] of variantQuantities) {
    const [productId, size, color] = JSON.parse(key)
    const product = byId.get(productId)
    if (!product.sizes.includes(size) || !product.colors.includes(color)) throw new AppError(400, 'INVALID_VARIANT', `Choose a valid size and colour for ${product.title}.`)
    if (!isVariantStockAvailable(product.variant_stock, size, color, quantity)) {
      throw new AppError(409, 'OUT_OF_STOCK', `${product.title} does not have enough stock in the selected size and colour.`)
    }
  }
  const items = input.items.map((item) => {
    const product = byId.get(item.productId)
    const linePrice = calculateLinePrice(Number(product.price), Number(product.discount), item.quantity)
    return { product_id: product.id, title: product.title, unit_price: Math.round(Number(product.price) * (1 - Number(product.discount) / 100) * 100) / 100, unit_cost: product.cost == null ? null : Number(product.cost), quantity: item.quantity, size: item.size, color: item.color, linePrice, image: product.image_urls?.[0] }
  })
  const countries = (shippingSettings?.countries?.length ? shippingSettings.countries : env.SHIPPING_COUNTRIES.split(',')).map((country) => country.trim().toUpperCase()).filter(Boolean)
  if (!countries.includes(input.shippingAddress.country)) throw new AppError(400, 'SHIPPING_COUNTRY_UNAVAILABLE', 'Shipping is not available to that country.')
  const subtotal = items.reduce((sum, item) => sum + item.linePrice, 0) / 100
  const qualifiesForFreeShipping = shippingSettings?.freeShippingThreshold != null && subtotal >= Number(shippingSettings.freeShippingThreshold)
  const configuredRates = (shippingSettings?.rates ?? []).filter((rate) => rate.country === input.shippingAddress.country)
  const shippingRates = qualifiesForFreeShipping
    ? [{ display_name: 'Free shipping', fixed_amount: { amount: 0, currency }, type: 'fixed_amount' }]
    : configuredRates.length
      ? configuredRates.map((rate) => ({ display_name: rate.label, fixed_amount: { amount: Math.round(Number(rate.rate) * 100), currency }, type: 'fixed_amount' }))
      : [{ display_name: 'Standard shipping', fixed_amount: { amount: 0, currency }, type: 'fixed_amount' }]
  const session = await stripe.checkout.sessions.create({
    mode: 'payment', customer_email: request.user.email, allow_promotion_codes: true,
    billing_address_collection: 'auto', shipping_address_collection: { allowed_countries: countries },
    shipping_options: shippingRates.map((shipping_rate_data) => ({ shipping_rate_data })),
    line_items: items.map((item) => ({ quantity: item.quantity, price_data: { currency, unit_amount: Math.round(item.linePrice / item.quantity), product_data: { name: `${item.title} — ${item.size} / ${item.color}`, metadata: { product_id: item.product_id, title: item.title, size: item.size, color: item.color, unit_price: String(item.unit_price), unit_cost: item.unit_cost == null ? '' : String(item.unit_cost) }, ...(item.image ? { images: [item.image] } : {}) } } })),
    success_url: `${env.FRONTEND_URL}/order-success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.FRONTEND_URL}/cart?cancelled=1`,
    metadata: { user_id: request.user.id },
  })
  response.status(201).json({ data: { id: session.id, url: session.url } })
}))

router.post('/webhook', asyncRoute(async (request, response) => {
  requireStripe()
  if (!env.STRIPE_WEBHOOK_SECRET) throw new AppError(503, 'WEBHOOK_UNAVAILABLE', 'Stripe webhook is not configured.')
  let event
  try { event = stripe.webhooks.constructEvent(request.body, request.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET) }
  catch { throw new AppError(400, 'INVALID_WEBHOOK_SIGNATURE', 'Stripe signature verification failed.') }
  let completion = null
  if (event.type === 'checkout.session.completed') {
    const session = await stripe.checkout.sessions.retrieve(event.data.object.id, { expand: ['line_items.data.price.product'] })
    const items = session.line_items?.data?.map((line) => ({ product_id: line.price.product.metadata.product_id, title: line.price.product.metadata.title, unit_price: line.price.product.metadata.unit_price, unit_cost: line.price.product.metadata.unit_cost || null, quantity: line.quantity, size: line.price.product.metadata.size, color: line.price.product.metadata.color }))
    completion = orderCompletionArguments({ ...event, data: { object: { ...session, metadata: { ...session.metadata, items: JSON.stringify(items) } } } })
  }
  if (completion) {
    const { error } = await supabase.rpc('complete_paid_order', completion)
    if (error) throw new AppError(409, 'ORDER_COMPLETION_FAILED', 'The paid order could not be recorded. Please retry webhook delivery.', { cause: error })
  }
  response.json({ received: true })
}))

router.get('/verify-payment/:sessionId', requireAuth, asyncRoute(async (request, response) => {
  requireStripe()
  const sessionId = z.string().min(10).max(255).parse(request.params.sessionId)
  const session = await stripe.checkout.sessions.retrieve(sessionId)
  if (session.metadata?.user_id !== request.user.id) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.')
  const { data, error } = await supabase.from('orders').select('*, order_items(*)').eq('stripe_session_id', sessionId).eq('user_id', request.user.id).maybeSingle()
  if (error) throw databaseError(error)
  response.json({ data: { paid: session.payment_status === 'paid' && Boolean(data), order: data ?? null } })
}))

export default router
