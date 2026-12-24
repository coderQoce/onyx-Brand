import { Router } from 'express'
import Stripe from 'stripe'
import { z } from 'zod'
import { env } from '../config/env.js'
import { supabase } from '../config/supabase.js'
import { AppError, databaseError } from '../lib/app-error.js'
import { asyncRoute } from '../lib/async-route.js'
import { pageMetadata, pageRange, paginationSchema, uuidSchema } from '../lib/schemas.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()
const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null
const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).default(''),
})
const orderQuerySchema = paginationSchema

router.get(
  '/orders',
  requireAuth,
  asyncRoute(async (request, response) => {
    const { page, limit } = orderQuerySchema.parse(request.query)
    const { from, to } = pageRange(page, limit)
    const { data, error, count } = await supabase
      .from('orders')
      .select('*, order_items(*)', { count: 'exact' })
      .eq('user_id', request.user.id)
      .order('created_at', { ascending: false })
      .range(from, to)

    if (error) {
      throw databaseError(error)
    }

    response.json({
      data,
      pagination: pageMetadata(page, limit, count ?? 0),
    })
  }),
)

router.get(
  '/orders/:orderId',
  requireAuth,
  asyncRoute(async (request, response) => {
    const orderId = uuidSchema.parse(request.params.orderId)
    const { data, error } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .eq('user_id', request.user.id)
      .maybeSingle()

    if (error) {
      throw databaseError(error)
    }
    if (!data) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
    }

    response.json({ data })
  }),
)

router.post(
  '/orders/:orderId/cancel',
  requireAuth,
  asyncRoute(async (request, response) => {
    const orderId = uuidSchema.parse(request.params.orderId)
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .eq('user_id', request.user.id)
      .maybeSingle()

    if (orderError) {
      throw databaseError(orderError)
    }
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
    }
    if (order.status === 'cancelled') {
      response.json({ data: order })
      return
    }
    if (!['pending', 'paid', 'cancellation_pending'].includes(order.status)) {
      throw new AppError(409, 'ORDER_CANNOT_BE_CANCELLED', 'Only orders that have not shipped can be cancelled.')
    }
    if (!stripe) {
      throw new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Cancellation refunds are not configured yet.')
    }

    const { data: claims, error: claimError } = await supabase.rpc('claim_customer_order_cancellation', {
      p_order_id: orderId,
      p_user_id: request.user.id,
    })
    if (claimError) {
      throw databaseError(claimError)
    }
    if (!claims?.length) {
      const { data: currentOrder, error: currentError } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('id', orderId)
        .eq('user_id', request.user.id)
        .maybeSingle()
      if (currentError) {
        throw databaseError(currentError)
      }
      if (currentOrder?.status === 'cancelled') {
        response.json({ data: currentOrder })
        return
      }
      throw new AppError(409, 'ORDER_CANNOT_BE_CANCELLED', 'This order can no longer be cancelled.')
    }

    const checkoutSession = await stripe.checkout.sessions.retrieve(claims[0].stripe_session_id)
    const restockStock = ['paid', 'no_payment_required'].includes(checkoutSession.payment_status)
    if (checkoutSession.payment_status === 'paid') {
      const paymentIntentId = typeof checkoutSession.payment_intent === 'string'
        ? checkoutSession.payment_intent
        : checkoutSession.payment_intent?.id
      if (!paymentIntentId) {
        throw new AppError(502, 'REFUND_UNAVAILABLE', 'The payment could not be refunded automatically. Please contact support.')
      }
      if (checkoutSession.amount_total === null) {
        throw new AppError(502, 'REFUND_UNAVAILABLE', 'The payment amount could not be confirmed. Please contact support.')
      }
      const refund = await stripe.refunds.create(
        {
          payment_intent: paymentIntentId,
          amount: checkoutSession.amount_total,
          reason: 'requested_by_customer',
        },
        { idempotencyKey: `onyx-order-cancel-${orderId}` },
      )
      if (!['pending', 'succeeded'].includes(refund.status)) {
        throw new AppError(502, 'REFUND_FAILED', 'The payment provider could not initiate the full refund. Please contact support.')
      }
    } else if (checkoutSession.payment_status === 'unpaid' && checkoutSession.status === 'open') {
      await stripe.checkout.sessions.expire(checkoutSession.id)
    } else if (checkoutSession.payment_status === 'unpaid') {
      throw new AppError(409, 'PAYMENT_PROCESSING', 'Payment is still processing. Try cancelling again shortly.')
    } else if (checkoutSession.payment_status !== 'no_payment_required') {
      throw new AppError(409, 'PAYMENT_PROCESSING', 'Payment is still processing. Try cancelling again shortly.')
    }

    const { data: cancellationCompleted, error: cancelError } = await supabase.rpc(
      'complete_customer_order_cancellation',
      {
        p_order_id: orderId,
        p_user_id: request.user.id,
        p_restock_stock: restockStock,
      },
    )
    if (cancelError) {
      throw databaseError(cancelError)
    }
    if (!cancellationCompleted) {
      throw new AppError(409, 'ORDER_CANCELLATION_FAILED', 'The refund was processed but the order status could not be updated. Please contact support.')
    }

    const { data: cancelledOrder, error: cancelledOrderError } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .eq('user_id', request.user.id)
      .single()
    if (cancelledOrderError) {
      throw databaseError(cancelledOrderError)
    }
    response.json({ data: cancelledOrder })
  }),
)

router.post(
  '/products/:productId/reviews',
  requireAuth,
  asyncRoute(async (request, response) => {
    const productId = uuidSchema.parse(request.params.productId)
    const review = reviewSchema.parse(request.body)

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id')
      .eq('id', productId)
      .maybeSingle()

    if (productError) {
      throw databaseError(productError)
    }
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
    }

    const { data: orders, error: ordersError } = await supabase
      .from('orders')
      .select('id')
      .eq('user_id', request.user.id)
      .in('status', ['paid', 'shipped', 'delivered'])

    if (ordersError) {
      throw databaseError(ordersError)
    }
    const orderIds = (orders ?? []).map(({ id }) => id)

    if (orderIds.length === 0) {
      throw new AppError(403, 'PURCHASE_REQUIRED', 'A paid order containing this product is required.')
    }

    const { data: purchasedItem, error: itemsError } = await supabase
      .from('order_items')
      .select('id')
      .eq('product_id', productId)
      .in('order_id', orderIds)
      .limit(1)
      .maybeSingle()

    if (itemsError) {
      throw databaseError(itemsError)
    }
    if (!purchasedItem) {
      throw new AppError(403, 'PURCHASE_REQUIRED', 'A paid order containing this product is required.')
    }

    const { data, error } = await supabase
      .from('reviews')
      .insert({
        product_id: productId,
        user_id: request.user.id,
        ...review,
      })
      .select('id, product_id, user_id, rating, comment, created_at')
      .single()

    if (error) {
      throw databaseError(error)
    }

    response.status(201).json({ data })
  }),
)

export default router
