import { Router } from 'express'
import { z } from 'zod'
import { supabase } from '../config/supabase.js'
import { AppError, databaseError } from '../lib/app-error.js'
import { asyncRoute } from '../lib/async-route.js'
import { pageMetadata, pageRange, uuidSchema } from '../lib/schemas.js'
import { requireAdminPermission } from '../middleware/admin-permissions.js'

const router = Router()
const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})
const searchPageSchema = pageSchema.extend({
  q: z.string().trim().min(1).max(120).optional(),
})
const orderStatuses = ['pending', 'paid', 'shipped', 'delivered', 'cancellation_pending', 'cancelled']
const returnStatuses = ['requested', 'approved', 'rejected', 'shipped', 'received', 'refunded', 'exchanged']
const variantStockSchema = z.record(z.string().trim().min(1).max(150), z.number().int().nonnegative())
const discountShape = {
  code: z.string().trim().min(1).max(64).transform((value) => value.toUpperCase()),
  discount_type: z.enum(['percent', 'fixed', 'free_shipping']),
  amount: z.number().finite().nonnegative().default(0),
  minimum_spend: z.number().finite().nonnegative().default(0),
  usage_limit: z.number().int().nonnegative().nullable().optional(),
  expires_at: z.string().datetime().nullable().optional(),
  active: z.boolean().default(true),
}
const discountObjectSchema = z.object(discountShape).strict()
const discountSchema = discountObjectSchema.superRefine((discount, context) => {
  if (discount.discount_type === 'percent' && discount.amount > 100) {
    context.addIssue({ code: 'custom', path: ['amount'], message: 'Percentage discounts cannot exceed 100.' })
  }
})
const discountUpdateSchema = discountObjectSchema.partial().refine(
  (discount) => Object.keys(discount).length > 0,
  'At least one discount field is required.',
)
const homepageDefaults = {
  hero_title: 'ONYX|WEAR',
  hero_tagline: 'Functional clothing for an|active lifestyle',
  hero_action: 'SHOP NOW',
  split_banner_title: 'NEW COLLECTION',
  promo_headline: 'FREE SHIPPING OVER $100',
  promo_action: 'SHOP NOW',
}
const homepageUpdateSchema = z.object({
  hero_title: z.string().trim().max(100).optional(),
  hero_tagline: z.string().trim().max(200).optional(),
  hero_action: z.string().trim().max(100).optional(),
  split_banner_title: z.string().trim().max(100).optional(),
  promo_headline: z.string().trim().max(140).optional(),
  promo_action: z.string().trim().max(100).optional(),
}).strict().refine((input) => Object.keys(input).length > 0, 'At least one homepage field is required.')

function permitted(permission, handler) {
  return [requireAdminPermission(permission), asyncRoute(handler)]
}

async function audit(request, action, entityType, entityId, details = {}) {
  const { error } = await supabase.from('admin_activity_log').insert({
    actor_id: request.user.id,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
  })
  if (error) throw databaseError(error)
}

function escapeLike(value) {
  return value.replace(/[%_\\]/g, '\\$&')
}

async function fetchAllRows(query, batchSize = 1000) {
  const rows = []
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await query.range(offset, offset + batchSize - 1)
    if (error) throw databaseError(error)
    rows.push(...(data ?? []))
    if (!data || data.length < batchSize) return rows
  }
}

async function listAuthUsers() {
  const users = []
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw databaseError(error)
    users.push(...(data.users ?? []))
    if (!data.users || data.users.length < 1000) return users
  }
}

async function customerDetails(userId) {
  const [authResult, profileResult] = await Promise.all([
    supabase.auth.admin.getUserById(userId),
    supabase.from('profiles').select('name').eq('id', userId).maybeSingle(),
  ])
  if (authResult.error) throw databaseError(authResult.error)
  if (profileResult.error) throw databaseError(profileResult.error)
  return {
    customer_email: authResult.data.user?.email ?? null,
    customer_name: profileResult.data?.name || authResult.data.user?.user_metadata?.name || null,
  }
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

function sendCsv(response, filename, columns, rows) {
  const csv = [
    columns.map(([, label]) => csvCell(label)).join(','),
    ...rows.map((row) => columns.map(([key]) => csvCell(row[key])).join(',')),
  ].join('\r\n')
  response
    .type('text/csv')
    .set('Content-Disposition', `attachment; filename="${filename}"`)
    .send(`\uFEFF${csv}`)
}

function utcStartOfDay(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

function getReportPeriod(query) {
  const periodSchema = z.object({
    from: z.string().date().optional(),
    to: z.string().date().optional(),
  })
  const input = periodSchema.parse(query)
  const to = input.to ? new Date(`${input.to}T23:59:59.999Z`) : new Date()
  const fromDate = input.from
    ? new Date(`${input.from}T00:00:00.000Z`)
    : new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate() - 29))
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(to.getTime()) || fromDate > to) {
    throw new AppError(400, 'INVALID_REPORT_PERIOD', 'The report start date must be on or before the end date.')
  }
  return { from: fromDate, to }
}

async function getOrders({ from, to } = {}) {
  let query = supabase.from('orders').select('*, order_items(*)').order('created_at', { ascending: false })
  if (from) query = query.gte('created_at', from.toISOString())
  if (to) query = query.lte('created_at', to.toISOString())
  return fetchAllRows(query)
}

function completedOrders(orders) {
  return orders.filter((order) => ['paid', 'shipped', 'delivered'].includes(order.status))
}

function sumRevenue(orders) {
  return orders.reduce((sum, order) => sum + Number(order.total || 0), 0)
}

function grossProductProfit(orders) {
  let knownProfit = 0
  let missingCostItems = 0
  for (const order of completedOrders(orders)) {
    for (const item of order.order_items ?? []) {
      if (item.unit_cost == null || !Number.isFinite(Number(item.unit_cost))) {
        missingCostItems += Number(item.quantity || 0)
      } else {
        knownProfit += (Number(item.unit_price || 0) - Number(item.unit_cost)) * Number(item.quantity || 0)
      }
    }
  }
  return {
    value: missingCostItems ? null : Number(knownProfit.toFixed(2)),
    knownValue: Number(knownProfit.toFixed(2)),
    missingCostItems,
  }
}

function dailyRevenue(orders, from, to) {
  const days = new Map()
  for (let date = utcStartOfDay(from); date <= to; date = new Date(date.getTime() + 86400000)) {
    days.set(date.toISOString().slice(0, 10), 0)
  }
  for (const order of completedOrders(orders)) {
    const key = order.created_at.slice(0, 10)
    if (days.has(key)) days.set(key, days.get(key) + Number(order.total || 0))
  }
  return [...days].map(([date, amount]) => ({ date, amount: Number(amount.toFixed(2)) }))
}

function bestSellerRows(orders) {
  const products = new Map()
  for (const order of completedOrders(orders)) {
    for (const item of order.order_items ?? []) {
      const key = item.product_id ?? item.title
      const current = products.get(key) ?? {
        product_id: item.product_id,
        title: item.title,
        quantity: 0,
        revenue: 0,
      }
      current.quantity += Number(item.quantity || 0)
      current.revenue += Number(item.quantity || 0) * Number(item.unit_price || 0)
      products.set(key, current)
    }
  }
  return [...products.values()]
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
    .slice(0, 5)
    .map((item) => ({ ...item, revenue: Number(item.revenue.toFixed(2)) }))
}

function filterByQuery(rows, query, fields) {
  if (!query) return rows
  const needle = query.toLocaleLowerCase()
  return rows.filter((row) => fields.some((field) => {
    const value = typeof field === 'function' ? field(row) : row[field]
    return value !== null && value !== undefined && String(value).toLocaleLowerCase().includes(needle)
  }))
}

function pageRows(rows, page, limit) {
  const { from, to } = pageRange(page, limit)
  return {
    data: rows.slice(from, to + 1),
    pagination: pageMetadata(page, limit, rows.length),
  }
}

router.get('/dashboard', ...permitted('dashboard', async (_request, response) => {
  const now = new Date()
  const today = utcStartOfDay(now)
  const monday = utcStartOfDay(now)
  const weekday = monday.getUTCDay()
  monday.setUTCDate(monday.getUTCDate() - ((weekday + 6) % 7))
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const thirtyDaysAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29))
  const [orders, profiles, lowStockResult] = await Promise.all([
    getOrders(),
    supabase.from('profiles').select('id,created_at', { count: 'exact' }).gte('created_at', month.toISOString()),
    supabase.from('products').select('*').lte('stock', 5).order('stock').limit(10),
  ])
  if (profiles.error) throw databaseError(profiles.error)
  if (lowStockResult.error) throw databaseError(lowStockResult.error)

  const completed = completedOrders(orders)
  const recentOrders = await Promise.all(orders.slice(0, 10).map(async (order) => ({
    ...order,
    ...(await customerDetails(order.user_id)),
  })))
  const revenueToday = sumRevenue(completed.filter((order) => new Date(order.created_at) >= today))
  const revenueWeek = sumRevenue(completed.filter((order) => new Date(order.created_at) >= monday))
  const revenueMonth = sumRevenue(completed.filter((order) => new Date(order.created_at) >= month))
  response.json({
    data: {
      revenue: {
        today: Number(revenueToday.toFixed(2)),
        week: Number(revenueWeek.toFixed(2)),
        month: Number(revenueMonth.toFixed(2)),
      },
      orderCount: orders.length,
      newCustomers: profiles.count ?? (profiles.data ?? []).length,
      averageOrderValue: completed.length ? Number((sumRevenue(completed) / completed.length).toFixed(2)) : 0,
      grossProductProfit: {
        today: grossProductProfit(completed.filter((order) => new Date(order.created_at) >= today)),
        week: grossProductProfit(completed.filter((order) => new Date(order.created_at) >= monday)),
        month: grossProductProfit(completed.filter((order) => new Date(order.created_at) >= month)),
      },
      bestSellers: bestSellerRows(orders),
      lowStock: lowStockResult.data ?? [],
      recentOrders,
      dailyRevenue: dailyRevenue(orders.filter((order) => new Date(order.created_at) >= thirtyDaysAgo), thirtyDaysAgo, now),
    },
  })
}))

router.get('/action-counts', ...permitted('dashboard', async (_request, response) => {
  const [orders, returns] = await Promise.all([
    supabase.from('orders').select('id', { count: 'exact', head: true }).in('status', ['pending', 'cancellation_pending']),
    supabase.from('return_requests').select('id', { count: 'exact', head: true }).eq('status', 'requested'),
  ])
  if (orders.error) throw databaseError(orders.error)
  if (returns.error) throw databaseError(returns.error)
  response.json({ data: { orders: orders.count ?? 0, returns: returns.count ?? 0 } })
}))

router.get('/inventory', ...permitted('inventory', async (request, response) => {
  const schema = searchPageSchema.extend({ threshold: z.coerce.number().int().min(0).max(100000).optional() })
  const { page, limit, q, threshold } = schema.parse(request.query)
  let query = supabase.from('products')
    .select('*', { count: 'exact' })
    .order('title')
  if (threshold !== undefined) query = query.lte('stock', threshold)
  if (q) query = query.ilike('title', `%${escapeLike(q)}%`)
  const { from, to } = pageRange(page, limit)
  const { data, error, count } = await query.range(from, to)
  if (error) throw databaseError(error)
  response.json({ data, pagination: pageMetadata(page, limit, count ?? 0) })
}))

router.patch('/inventory/:id', ...permitted('inventory', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const input = z.object({
    stock: z.number().int().nonnegative().optional(),
    variant_stock: variantStockSchema.optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, 'At least one stock field is required.').parse(request.body)
  const { data, error } = await supabase.from('products').update(input).eq('id', id).select('id,title,stock,variant_stock').maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
  await audit(request, 'inventory.updated', 'product', id, input)
  response.json({ data })
}))

router.post('/products/:id/duplicate', ...permitted('catalog', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { data: original, error: lookupError } = await supabase.from('products').select('*').eq('id', id).maybeSingle()
  if (lookupError) throw databaseError(lookupError)
  if (!original) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
  const { id: _id, created_at: _createdAt, ...copy } = original
  const { data, error } = await supabase.from('products').insert({
    ...copy,
    title: `${original.title} (Copy)`.slice(0, 200),
    stock: 0,
    variant_stock: {},
    is_published: false,
    is_featured: false,
    is_bestseller: false,
  }).select().single()
  if (error) throw databaseError(error)
  await audit(request, 'product.duplicated', 'product', data.id, { sourceProductId: id })
  response.status(201).json({ data })
}))

async function bulkUpdateProducts(request, response) {
  const input = z.object({
    ids: z.array(uuidSchema).min(1).max(100),
    action: z.enum(['publish', 'unpublish', 'feature', 'unfeature', 'delete']),
  }).strict().parse(request.body)
  if (input.action === 'delete') {
    const { data, error } = await supabase.from('products').delete().in('id', input.ids).select('id')
    if (error) throw databaseError(error)
    await Promise.all((data ?? []).map((product) => audit(request, 'product.deleted', 'product', product.id, { bulk: true })))
    response.json({ data: { updated: data?.length ?? 0 } })
    return
  }
  const values = {
    publish: { is_published: true },
    unpublish: { is_published: false },
    feature: { is_featured: true },
    unfeature: { is_featured: false },
  }[input.action]
  const { data, error } = await supabase.from('products').update(values).in('id', input.ids).select('id,title,is_published,is_featured')
  if (error) throw databaseError(error)
  await Promise.all((data ?? []).map((product) => audit(request, `product.${input.action}ed`, 'product', product.id)))
  response.json({ data: { updated: data?.length ?? 0 } })
}

router.patch('/products/bulk', ...permitted('catalog', bulkUpdateProducts))
router.post('/products/bulk', ...permitted('catalog', bulkUpdateProducts))

router.get('/orders', ...permitted('orders', async (request, response) => {
  const schema = searchPageSchema.extend({ status: z.enum(orderStatuses).optional() })
  const { page, limit, q, status } = schema.parse(request.query)
  let orders = await getOrders()
  if (status) orders = orders.filter((order) => order.status === status)
  const users = await listAuthUsers()
  const emailById = new Map(users.map((user) => [user.id, user.email ?? '']))
  const userIds = [...new Set(orders.map((order) => order.user_id))]
  const { data: profiles, error: profileError } = userIds.length
    ? await supabase.from('profiles').select('id,name').in('id', userIds)
    : { data: [], error: null }
  if (profileError) throw databaseError(profileError)
  const nameById = new Map((profiles ?? []).map((profile) => [profile.id, profile.name]))
  if (q) {
    orders = filterByQuery(orders, q, [
      'id', 'status', 'tracking_number', 'internal_note',
      (order) => order.shipping_address,
      (order) => emailById.get(order.user_id),
      (order) => nameById.get(order.user_id),
    ])
  }
  const result = pageRows(orders, page, limit)
  result.data = result.data.map((order) => ({
    ...order,
    customer_email: emailById.get(order.user_id) || null,
    customer_name: nameById.get(order.user_id) || null,
  }))
  response.json(result)
}))

router.get('/orders/:id', ...permitted('orders', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { data, error } = await supabase.from('orders').select('*,order_items(*)').eq('id', id).maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
  const customer = await customerDetails(data.user_id)
  response.json({ data: { ...data, ...customer } })
}))

router.patch('/orders/:id', ...permitted('orders', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const input = z.object({
    status: z.enum(['pending', 'paid', 'shipped', 'delivered']).optional(),
    tracking_number: z.string().trim().max(255).nullable().optional(),
    internal_note: z.string().max(5000).optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, 'At least one order field is required.').parse(request.body)
  const { data, error } = await supabase.from('orders').update(input).eq('id', id)
    .not('status', 'in', '(cancellation_pending,cancelled)').select('*,order_items(*)').maybeSingle()
  if (error) throw databaseError(error)
  if (!data) {
    const { data: existing, error: lookupError } = await supabase.from('orders').select('id,status').eq('id', id).maybeSingle()
    if (lookupError) throw databaseError(lookupError)
    if (!existing) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
    throw new AppError(409, 'ORDER_NOT_UPDATABLE', 'Cancelled orders cannot be changed.')
  }
  await audit(request, 'order.updated', 'order', id, input)
  response.json({ data: { ...data, ...(await customerDetails(data.user_id)) } })
}))

router.post('/orders/:id/cancel', ...permitted('orders', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const input = z.object({
    restock: z.boolean().default(false),
    manualRefundRecorded: z.boolean().default(false),
  }).strict().parse(request.body ?? {})
  const { data: existing, error: lookupError } = await supabase.from('orders').select('id,status').eq('id', id).maybeSingle()
  if (lookupError) throw databaseError(lookupError)
  if (!existing) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
  const { data, error } = await supabase.rpc('admin_cancel_order', {
    p_order_id: id,
    p_restock_stock: input.restock,
    p_manual_refund_recorded: input.manualRefundRecorded,
  })
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
  await audit(request, 'order.cancelled', 'order', id, {
    restock: input.restock,
    refundStatus: data.refund_status,
  })
  response.json({ data: { ...data, ...(await customerDetails(data.user_id)) } })
}))

async function markManualOrderRefund(request, response) {
  const id = uuidSchema.parse(request.params.id)
  const { note } = z.object({ note: z.string().trim().max(1000).optional() }).strict().parse(request.body ?? {})
  const { data: current, error: lookupError } = await supabase.from('orders').select('id,status,refund_status,internal_note').eq('id', id).maybeSingle()
  if (lookupError) throw databaseError(lookupError)
  if (!current) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
  if (!['paid', 'shipped', 'delivered', 'cancelled'].includes(current.status)) {
    throw new AppError(409, 'ORDER_NOT_REFUNDABLE', 'This order cannot be marked as manually refunded.')
  }
  const noteText = note ? `${current.internal_note}${current.internal_note ? '\n' : ''}Manual refund recorded: ${note}` : current.internal_note
  const { data, error } = await supabase.from('orders')
    .update({ refund_status: 'manual_complete', internal_note: noteText })
    .eq('id', id).select('*,order_items(*)').single()
  if (error) throw databaseError(error)
  await audit(request, 'order.manual_refund_recorded', 'order', id, { note: note ?? null })
  response.json({ data: { ...data, ...(await customerDetails(data.user_id)) } })
}

router.post('/orders/:id/refund', ...permitted('orders', markManualOrderRefund))
router.post('/orders/:id/manual-refund', ...permitted('orders', markManualOrderRefund))

router.get('/returns', ...permitted('returns', async (request, response) => {
  const schema = searchPageSchema.extend({ status: z.enum(returnStatuses).optional() })
  const { page, limit, q, status } = schema.parse(request.query)
  let returns = await fetchAllRows(supabase.from('return_requests')
    .select('*,order_items(title,product_id,quantity,size,color),orders(id,status,total,refund_status,created_at)')
    .order('created_at', { ascending: false }))
  if (status) returns = returns.filter((item) => item.status === status)
  if (q) {
    const users = await listAuthUsers()
    const emailById = new Map(users.map((user) => [user.id, user.email ?? '']))
    returns = filterByQuery(returns, q, ['id', 'order_id', 'status', 'reason', 'admin_note', (item) => emailById.get(item.user_id)])
    returns = returns.map((item) => ({ ...item, customer_email: emailById.get(item.user_id) || null }))
  } else {
    const users = await listAuthUsers()
    const emailById = new Map(users.map((user) => [user.id, user.email ?? '']))
    returns = returns.map((item) => ({ ...item, customer_email: emailById.get(item.user_id) || null }))
  }
  response.json(pageRows(returns, page, limit))
}))

router.get('/returns/:id', ...permitted('returns', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { data, error } = await supabase.from('return_requests')
    .select('*,order_items(*),orders(*,order_items(*))').eq('id', id).maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'RETURN_NOT_FOUND', 'Return request not found.')
  response.json({ data: { ...data, ...(await customerDetails(data.user_id)) } })
}))

async function updateReturnStatus(request, response, status) {
  const id = uuidSchema.parse(request.params.id)
  const { admin_note } = z.object({ admin_note: z.string().trim().max(2000).optional() }).strict().parse(request.body ?? {})
  const { data: current, error: lookupError } = await supabase.from('return_requests').select('id,status').eq('id', id).maybeSingle()
  if (lookupError) throw databaseError(lookupError)
  if (!current) throw new AppError(404, 'RETURN_NOT_FOUND', 'Return request not found.')
  if (current.status !== 'requested') throw new AppError(409, 'RETURN_NOT_REVIEWABLE', 'Only requested returns can be approved or rejected.')
  const { data, error } = await supabase.from('return_requests').update({
    status,
    ...(admin_note === undefined ? {} : { admin_note }),
    updated_at: new Date().toISOString(),
  }).eq('id', id).select('*').single()
  if (error) throw databaseError(error)
  await audit(request, `return.${status}`, 'return', id, { admin_note: admin_note ?? null })
  response.json({ data })
}

router.post('/returns/:id/approve', ...permitted('returns', async (request, response) => updateReturnStatus(request, response, 'approved')))
router.post('/returns/:id/reject', ...permitted('returns', async (request, response) => updateReturnStatus(request, response, 'rejected')))

router.patch('/returns/:id', ...permitted('returns', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const input = z.object({
    status: z.enum(['approved', 'rejected', 'shipped', 'received', 'refunded', 'exchanged']),
    admin_note: z.string().trim().max(2000).optional(),
    restock: z.boolean().default(false),
  }).strict().parse(request.body)
  if (input.status === 'received') {
    const { data, error } = await supabase.rpc('admin_receive_return', {
      p_return_id: id,
      p_restock_stock: input.restock,
    })
    if (error) throw databaseError(error)
    if (!data) throw new AppError(404, 'RETURN_NOT_FOUND', 'Return request not found.')
    if (input.admin_note !== undefined) {
      const { error: noteError } = await supabase.from('return_requests').update({ admin_note: input.admin_note }).eq('id', id)
      if (noteError) throw databaseError(noteError)
      data.admin_note = input.admin_note
    }
    await audit(request, 'return.received', 'return', id, { restock: input.restock, admin_note: input.admin_note ?? null })
    response.json({ data })
    return
  }
  const { data: current, error: lookupError } = await supabase.from('return_requests')
    .select('id,status,order_id').eq('id', id).maybeSingle()
  if (lookupError) throw databaseError(lookupError)
  if (!current) throw new AppError(404, 'RETURN_NOT_FOUND', 'Return request not found.')
  const transitions = {
    requested: ['approved', 'rejected'],
    approved: ['shipped', 'refunded', 'exchanged'],
    shipped: ['refunded', 'exchanged'],
    received: ['refunded', 'exchanged'],
  }
  if (!transitions[current.status]?.includes(input.status)) {
    throw new AppError(409, 'RETURN_NOT_UPDATABLE', 'This return cannot transition to the requested status.')
  }
  const { data, error } = await supabase.from('return_requests').update({
    status: input.status,
    ...(input.admin_note === undefined ? {} : { admin_note: input.admin_note }),
    updated_at: new Date().toISOString(),
  }).eq('id', id).select('*').single()
  if (error) throw databaseError(error)
  if (input.status === 'refunded') {
    const { error: refundError } = await supabase.from('orders')
      .update({ refund_status: 'manual_complete' }).eq('id', current.order_id)
    if (refundError) throw databaseError(refundError)
  }
  await audit(request, `return.${input.status}`, 'return', id, { restock: input.restock, admin_note: input.admin_note ?? null })
  response.json({ data })
}))

router.post('/returns/:id/receive', ...permitted('returns', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const input = z.object({ restock: z.boolean().default(false) }).strict().parse(request.body ?? {})
  const { data, error } = await supabase.rpc('admin_receive_return', {
    p_return_id: id,
    p_restock_stock: input.restock,
  })
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'RETURN_NOT_FOUND', 'Return request not found.')
  await audit(request, 'return.received', 'return', id, { restock: input.restock })
  response.json({ data })
}))

router.post('/returns/:id/manual-refund', ...permitted('returns', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { note } = z.object({ note: z.string().trim().max(1000).optional() }).strict().parse(request.body ?? {})
  const { data: current, error: lookupError } = await supabase.from('return_requests')
    .select('id,order_id,status,admin_note').eq('id', id).maybeSingle()
  if (lookupError) throw databaseError(lookupError)
  if (!current) throw new AppError(404, 'RETURN_NOT_FOUND', 'Return request not found.')
  if (!['received', 'refunded'].includes(current.status)) throw new AppError(409, 'RETURN_NOT_REFUNDABLE', 'Receive the return before recording a manual refund.')
  const { data: returnData, error: returnError } = await supabase.from('return_requests').update({
    status: 'refunded',
    admin_note: note ? `${current.admin_note}${current.admin_note ? '\n' : ''}Manual refund recorded: ${note}` : current.admin_note,
    updated_at: new Date().toISOString(),
  }).eq('id', id).select('*').single()
  if (returnError) throw databaseError(returnError)
  const { data: order, error } = await supabase.from('orders')
    .update({ refund_status: 'manual_complete' }).eq('id', current.order_id)
    .select('id,refund_status').single()
  if (error) throw databaseError(error)
  await audit(request, 'return.manual_refund_recorded', 'return', id, { orderId: current.order_id, note: note ?? null })
  response.json({ data: { return: returnData, order } })
}))

router.get('/customers', ...permitted('customers', async (request, response) => {
  const { page, limit, q } = searchPageSchema.parse(request.query)
  const [profiles, users, orders] = await Promise.all([
    fetchAllRows(supabase.from('profiles').select('id,name,phone,birthday,is_blocked,created_at').order('created_at', { ascending: false })),
    listAuthUsers(),
    fetchAllRows(supabase.from('orders').select('id,user_id,total,status')),
  ])
  const userById = new Map(users.map((user) => [user.id, user]))
  const orderStats = new Map()
  for (const order of orders) {
    const stats = orderStats.get(order.user_id) ?? { orderCount: 0, totalSpent: 0 }
    stats.orderCount += 1
    if (['paid', 'shipped', 'delivered'].includes(order.status)) stats.totalSpent += Number(order.total || 0)
    orderStats.set(order.user_id, stats)
  }
  let customers = profiles.map((profile) => {
    const user = userById.get(profile.id)
    const stats = orderStats.get(profile.id) ?? { orderCount: 0, totalSpent: 0 }
    return {
      ...profile,
      email: user?.email ?? null,
      orderCount: stats.orderCount,
      order_count: stats.orderCount,
      totalSpent: Number(stats.totalSpent.toFixed(2)),
      total_spent: Number(stats.totalSpent.toFixed(2)),
    }
  })
  customers = filterByQuery(customers, q, ['id', 'name', 'email', 'phone'])
  response.json(pageRows(customers, page, limit))
}))

router.get('/customers/:id', ...permitted('customers', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle()
  if (profileError) throw databaseError(profileError)
  if (!profile) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.')
  const [authResult, orders, returns, reviews] = await Promise.all([
    supabase.auth.admin.getUserById(id),
    fetchAllRows(supabase.from('orders').select('*,order_items(*)').eq('user_id', id).order('created_at', { ascending: false })),
    fetchAllRows(supabase.from('return_requests').select('*,order_items(title,product_id)').eq('user_id', id).order('created_at', { ascending: false })),
    fetchAllRows(supabase.from('reviews').select('id,product_id,rating,comment,moderation_status,created_at').eq('user_id', id).order('created_at', { ascending: false })),
  ])
  if (authResult.error) throw databaseError(authResult.error)
  const completed = completedOrders(orders)
  response.json({
    data: {
      ...profile,
      email: authResult.data.user?.email ?? null,
      orderCount: orders.length,
      order_count: orders.length,
      totalSpent: Number(sumRevenue(completed).toFixed(2)),
      total_spent: Number(sumRevenue(completed).toFixed(2)),
      orders: orders.map((order) => ({
        ...order,
        customer_email: authResult.data.user?.email ?? null,
        customer_name: profile.name || null,
      })),
      returns,
      reviews,
    },
  })
}))

router.post('/customers/:id/block', ...permitted('customers', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { reason } = z.object({ reason: z.string().trim().max(1000).optional() }).strict().parse(request.body ?? {})
  const { data, error } = await supabase.from('profiles').update({ is_blocked: true }).eq('id', id)
    .select('id,name,is_blocked').maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.')
  await audit(request, 'customer.blocked', 'customer', id, { reason: reason ?? null })
  response.json({ data })
}))

router.patch('/customers/:id/block', ...permitted('customers', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { blocked, reason } = z.object({
    blocked: z.boolean(),
    reason: z.string().trim().max(1000).optional(),
  }).strict().parse(request.body)
  const { data, error } = await supabase.from('profiles').update({ is_blocked: blocked }).eq('id', id)
    .select('id,name,is_blocked').maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.')
  await audit(request, blocked ? 'customer.blocked' : 'customer.unblocked', 'customer', id, { reason: reason ?? null })
  response.json({ data: { ...data, blocked: data.is_blocked } })
}))

router.post('/customers/:id/unblock', ...permitted('customers', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  z.object({}).strict().parse(request.body ?? {})
  const { data, error } = await supabase.from('profiles').update({ is_blocked: false }).eq('id', id)
    .select('id,name,is_blocked').maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.')
  await audit(request, 'customer.unblocked', 'customer', id)
  response.json({ data: { ...data, blocked: data.is_blocked } })
}))

router.get('/reviews', ...permitted('reviews', async (request, response) => {
  const schema = searchPageSchema.extend({ status: z.enum(['pending', 'approved', 'hidden']).optional() })
  const { page, limit, q, status } = schema.parse(request.query)
  let reviews = await fetchAllRows(supabase.from('reviews')
    .select('*,products(id,title,image_urls)').order('created_at', { ascending: false }))
  if (status) reviews = reviews.filter((review) => review.moderation_status === status)
  reviews = filterByQuery(reviews, q, ['comment', 'admin_reply', 'product_id'])
  const pageData = pageRows(reviews, page, limit)
  const reviewRows = await Promise.all(pageData.data.map(async (review) => {
    const customer = await customerDetails(review.user_id)
    return {
      ...review,
      status: review.moderation_status,
      product_title: review.products?.title ?? null,
      customer_name: customer.customer_name,
    }
  }))
  response.json({ ...pageData, data: reviewRows })
}))

router.get('/reviews/:id', ...permitted('reviews', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { data, error } = await supabase.from('reviews')
    .select('*,products(id,title,image_urls)').eq('id', id).maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'REVIEW_NOT_FOUND', 'Review not found.')
  response.json({ data: {
    ...data,
    status: data.moderation_status,
    product_title: data.products?.title ?? null,
    customer_name: (await customerDetails(data.user_id)).customer_name,
  } })
}))

router.patch('/reviews/:id', ...permitted('reviews', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const input = z.object({
    status: z.enum(['pending', 'approved', 'hidden']).optional(),
    moderation_status: z.enum(['pending', 'approved', 'hidden']).optional(),
    admin_reply: z.string().trim().max(2000).optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, 'At least one moderation field is required.').parse(request.body)
  const moderationStatus = input.moderation_status ?? input.status
  const { status: _status, ...inputFields } = input
  if (moderationStatus) inputFields.moderation_status = moderationStatus
  const update = {
    ...inputFields,
    ...(moderationStatus ? { moderated_at: new Date().toISOString(), moderated_by: request.user.id } : {}),
    updated_at: new Date().toISOString(),
  }
  const { data, error } = await supabase.from('reviews').update(update).eq('id', id)
    .select('*,products(id,title,image_urls)').maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'REVIEW_NOT_FOUND', 'Review not found.')
  await audit(request, 'review.moderated', 'review', id, input)
  response.json({ data: {
    ...data,
    status: data.moderation_status,
    product_title: data.products?.title ?? null,
    customer_name: (await customerDetails(data.user_id)).customer_name,
  } })
}))

router.get('/discounts', ...permitted('discounts', async (request, response) => {
  const { page, limit, q } = searchPageSchema.parse(request.query)
  let query = supabase.from('discount_codes').select('*', { count: 'exact' }).order('created_at', { ascending: false })
  if (q) query = query.ilike('code', `%${escapeLike(q.toUpperCase())}%`)
  const { from, to } = pageRange(page, limit)
  const { data, error, count } = await query.range(from, to)
  if (error) throw databaseError(error)
  response.json({ data, pagination: pageMetadata(page, limit, count ?? 0) })
}))

router.post('/discounts', ...permitted('discounts', async (request, response) => {
  const input = discountSchema.parse(request.body)
  const { data, error } = await supabase.from('discount_codes').insert(input).select().single()
  if (error) throw databaseError(error)
  await audit(request, 'discount.created', 'discount', data.id, { code: data.code })
  response.status(201).json({ data })
}))

router.get('/discounts/:id', ...permitted('discounts', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { data, error } = await supabase.from('discount_codes').select('*').eq('id', id).maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'DISCOUNT_NOT_FOUND', 'Discount code not found.')
  response.json({ data })
}))

router.patch('/discounts/:id', ...permitted('discounts', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const input = discountUpdateSchema.parse(request.body)
  const { data: current, error: lookupError } = await supabase.from('discount_codes')
    .select('code,discount_type,amount,minimum_spend,usage_limit,expires_at,active').eq('id', id).maybeSingle()
  if (lookupError) throw databaseError(lookupError)
  if (!current) throw new AppError(404, 'DISCOUNT_NOT_FOUND', 'Discount code not found.')
  discountSchema.parse({ ...current, ...input })
  const { data, error } = await supabase.from('discount_codes')
    .update({ ...input, updated_at: new Date().toISOString() }).eq('id', id).select().maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'DISCOUNT_NOT_FOUND', 'Discount code not found.')
  await audit(request, 'discount.updated', 'discount', id, { fields: Object.keys(input) })
  response.json({ data })
}))

router.delete('/discounts/:id', ...permitted('discounts', async (request, response) => {
  const id = uuidSchema.parse(request.params.id)
  const { data, error } = await supabase.from('discount_codes').delete().eq('id', id).select('id,code').maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'DISCOUNT_NOT_FOUND', 'Discount code not found.')
  await audit(request, 'discount.deleted', 'discount', id, { code: data.code })
  response.status(204).end()
}))

router.get('/newsletter', ...permitted('newsletter', async (request, response) => {
  const { page, limit, q } = searchPageSchema.parse(request.query)
  let query = supabase.from('newsletter_subscribers').select('id,email,created_at', { count: 'exact' }).order('created_at', { ascending: false })
  if (q) query = query.ilike('email', `%${escapeLike(q)}%`)
  const { from, to } = pageRange(page, limit)
  const { data, error, count } = await query.range(from, to)
  if (error) throw databaseError(error)
  response.json({ data, pagination: pageMetadata(page, limit, count ?? 0) })
}))

router.get('/newsletter/export.csv', ...permitted('newsletter', async (_request, response) => {
  const subscribers = await fetchAllRows(supabase.from('newsletter_subscribers')
    .select('email,created_at').order('created_at', { ascending: false }))
  sendCsv(response, 'onyx-newsletter-subscribers.csv', [
    ['email', 'Email'],
    ['created_at', 'Subscribed at'],
  ], subscribers)
}))

router.get('/content/homepage', ...permitted('content', async (_request, response) => {
  const { data, error } = await supabase.from('homepage_content').select('section,content,updated_at,updated_by').order('section')
  if (error) throw databaseError(error)
  const fields = Object.fromEntries((data ?? []).flatMap(({ content }) => Object.entries(content ?? {})))
  response.json({
    data: Object.fromEntries(Object.keys(homepageDefaults).map((field) => [
      field,
      typeof fields[field] === 'string' ? fields[field] : homepageDefaults[field],
    ])),
  })
}))

router.patch('/content/homepage', ...permitted('content', async (request, response) => {
  const fields = homepageUpdateSchema.parse(request.body)
  const sectionFields = {
    hero: ['hero_title', 'hero_tagline', 'hero_action'],
    split: ['split_banner_title'],
    promo: ['promo_headline', 'promo_action'],
  }
  const rows = Object.entries(sectionFields).flatMap(([section, keys]) => {
    const content = Object.fromEntries(keys.filter((key) => fields[key] !== undefined).map((key) => [key, fields[key]]))
    return Object.keys(content).length ? [{
    section,
    content,
    updated_at: new Date().toISOString(),
    updated_by: request.user.id,
    }] : []
  })
  const { error } = await supabase.from('homepage_content')
    .upsert(rows, { onConflict: 'section' }).select('section,content,updated_at,updated_by')
  if (error) throw databaseError(error)
  await audit(request, 'homepage_content.updated', 'homepage_content', null, { fields: Object.keys(fields) })
  const { data, error: readError } = await supabase.from('homepage_content').select('section,content')
  if (readError) throw databaseError(readError)
  const saved = Object.fromEntries((data ?? []).flatMap(({ content }) => Object.entries(content ?? {})))
  response.json({
    data: Object.fromEntries(Object.keys(homepageDefaults).map((field) => [
      field,
      typeof saved[field] === 'string' ? saved[field] : homepageDefaults[field],
    ])),
  })
}))

async function createReport(query) {
  const { from, to } = getReportPeriod(query)
  const [orders, newCustomerResult] = await Promise.all([
    getOrders({ from, to }),
    supabase.from('profiles').select('id', { count: 'exact', head: true })
      .gte('created_at', from.toISOString()).lte('created_at', to.toISOString()),
  ])
  if (newCustomerResult.error) throw databaseError(newCustomerResult.error)
  const completed = completedOrders(orders)
  const daily = dailyRevenue(orders, from, to)
  const statusCounts = Object.fromEntries(orderStatuses.map((status) => [
    status,
    orders.filter((order) => order.status === status).length,
  ]))
  return {
    period: { from: from.toISOString(), to: to.toISOString() },
    revenue: Number(sumRevenue(completed).toFixed(2)),
    orders: orders.length,
    orderCount: orders.length,
    newCustomers: newCustomerResult.count ?? 0,
    averageOrderValue: completed.length ? Number((sumRevenue(completed) / completed.length).toFixed(2)) : 0,
    grossProductProfit: grossProductProfit(completed),
    statusCounts,
    dailyRevenue: daily,
    bestSellers: bestSellerRows(orders),
    topProducts: bestSellerRows(orders).map(({ title, quantity, revenue }) => ({ title, quantity, revenue })),
  }
}

router.get('/reports', ...permitted('reports', async (request, response) => {
  response.json({ data: await createReport(request.query) })
}))

router.get('/reports/export.csv', ...permitted('reports', async (request, response) => {
  const report = await createReport(request.query)
  sendCsv(response, 'onyx-sales-report.csv', [
    ['metric', 'Metric'],
    ['value', 'Value'],
    ['note', 'Note'],
  ], [
    { metric: 'Revenue', value: report.revenue, note: 'Completed order totals, including customer shipping.' },
    { metric: 'Gross product profit', value: report.grossProductProfit.value ?? '', note: report.grossProductProfit.missingCostItems ? `${report.grossProductProfit.missingCostItems} sold items have no recorded unit cost; known profit before fees and tax is ${report.grossProductProfit.knownValue}.` : 'Product revenue minus recorded unit costs; before fees and tax.' },
    { metric: 'Orders', value: report.orders, note: '' },
    ...report.dailyRevenue.map((entry) => ({ metric: `Revenue ${entry.date}`, value: entry.amount, note: 'Daily completed order totals.' })),
  ])
}))

export default router
