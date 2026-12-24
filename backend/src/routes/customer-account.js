import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { supabase } from '../config/supabase.js'
import { AppError, databaseError } from '../lib/app-error.js'
import { asyncRoute } from '../lib/async-route.js'
import { imageExtension, imageUpload } from '../lib/image-upload.js'
import { pageRange, paginationSchema, uuidSchema } from '../lib/schemas.js'

const router = Router()
const sizeProfileSchema = z.object({
  tops: z.string().trim().max(20).default(''),
  bottoms: z.string().trim().max(20).default(''),
  shoes: z.string().trim().max(20).default(''),
  notes: z.string().trim().max(500).default(''),
}).strict()
const profilePatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  birthday: z.iso.date().nullable().optional(),
  size_profile: sizeProfileSchema.optional(),
}).strict().refine((profile) => Object.keys(profile).length > 0, 'At least one profile field is required.')
const addressSchema = z.object({
  label: z.string().trim().max(40).default(''),
  name: z.string().trim().min(1).max(120),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).nullable().optional(),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().max(100).nullable().optional(),
  postal_code: z.string().trim().min(1).max(30),
  country: z.string().trim().length(2).transform((country) => country.toUpperCase()),
  is_default: z.boolean().default(false),
}).strict()
const addressPatchSchema = addressSchema.partial()
  .refine((address) => Object.keys(address).length > 0, 'At least one address field is required.')
const returnRequestSchema = z.object({
  orderId: uuidSchema,
  orderItemId: uuidSchema,
  requestType: z.enum(['return', 'exchange']),
  quantity: z.number().int().min(1).max(20),
  reason: z.string().trim().min(10).max(2000),
}).strict()
const customerTrackingSchema = z.object({
  trackingNumber: z.string().trim().max(120).optional().default(''),
}).strict()
const reviewPatchSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).default(''),
}).strict()
const notificationPatchSchema = z.object({
  order_updates: z.boolean().optional(),
  promotions: z.boolean().optional(),
  newsletter: z.boolean().optional(),
}).strict().refine((preferences) => Object.keys(preferences).length > 0, 'Choose at least one preference.')
const supportMessageSchema = z.object({
  subject: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(5000),
}).strict()
const deleteAccountSchema = z.object({
  confirmation: z.literal('DELETE'),
}).strict()
const profileFields = 'id, name, phone, birthday, avatar_url, size_profile'

function ownDataError(error) {
  if (error) throw databaseError(error)
}

async function setDefaultAddress(userId, addressId) {
  const { error } = await supabase.rpc('set_default_customer_address', {
    p_user_id: userId,
    p_address_id: addressId,
  })
  ownDataError(error)
}

async function fetchAllUserRows(table, columns, userId) {
  const pageSize = 500
  const rows = []
  for (let page = 0; ; page += 1) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .range(page * pageSize, (page + 1) * pageSize - 1)
    ownDataError(error)
    rows.push(...(data ?? []))
    if (!data || data.length < pageSize) return rows
  }
}

router.get('/action-counts', asyncRoute(async (request, response) => {
  const [orders, returns] = await Promise.all([
    supabase.from('orders').select('id', { count: 'exact', head: true })
      .eq('user_id', request.user.id).in('status', ['pending', 'paid']),
    supabase.from('return_requests').select('id', { count: 'exact', head: true })
      .eq('user_id', request.user.id).eq('status', 'approved'),
  ])
  ownDataError(orders.error)
  ownDataError(returns.error)
  response.json({ data: { orders: orders.count ?? 0, returns: returns.count ?? 0 } })
}))

router.get('/profile', asyncRoute(async (request, response) => {
  const { data, error } = await supabase.from('profiles').select(profileFields)
    .eq('id', request.user.id).maybeSingle()
  ownDataError(error)
  if (!data) throw new AppError(404, 'PROFILE_NOT_FOUND', 'Your profile could not be found.')
  response.json({ data })
}))

router.patch('/profile', asyncRoute(async (request, response) => {
  const input = profilePatchSchema.parse(request.body)
  const { data, error } = await supabase.from('profiles').update(input)
    .eq('id', request.user.id).select(profileFields).maybeSingle()
  ownDataError(error)
  if (!data) throw new AppError(404, 'PROFILE_NOT_FOUND', 'Your profile could not be found.')
  response.json({ data })
}))

router.post('/profile/avatar', imageUpload.single('image'), asyncRoute(async (request, response) => {
  if (!request.file) throw new AppError(400, 'IMAGE_REQUIRED', 'Choose a JPG or PNG profile picture.')
  const extension = imageExtension(request.file.buffer, request.file.mimetype)
  if (!extension) throw new AppError(415, 'INVALID_IMAGE_CONTENT', 'The uploaded file is not a valid JPG or PNG image.')

  const { data: currentProfile, error: profileError } = await supabase.from('profiles')
    .select('avatar_storage_path').eq('id', request.user.id).maybeSingle()
  ownDataError(profileError)
  if (!currentProfile) throw new AppError(404, 'PROFILE_NOT_FOUND', 'Your profile could not be found.')

  const path = `${request.user.id}/${randomUUID()}.${extension}`
  const { data: uploaded, error: uploadError } = await supabase.storage.from('profile-avatars')
    .upload(path, request.file.buffer, {
      cacheControl: '3600',
      contentType: request.file.mimetype,
      upsert: false,
    })
  if (uploadError) {
    throw new AppError(502, 'AVATAR_UPLOAD_FAILED', 'Your profile picture could not be stored.', { cause: uploadError })
  }

  const { data: publicData } = supabase.storage.from('profile-avatars').getPublicUrl(uploaded.path)
  const { data, error } = await supabase.from('profiles')
    .update({ avatar_url: publicData.publicUrl, avatar_storage_path: uploaded.path })
    .eq('id', request.user.id).select(profileFields).maybeSingle()
  if (error || !data) {
    const { error: cleanupError } = await supabase.storage.from('profile-avatars').remove([uploaded.path])
    if (cleanupError) {
      throw new AppError(502, 'AVATAR_PROFILE_SAVE_FAILED', 'The picture uploaded, but the profile could not be updated or the upload cleaned up.', { cause: cleanupError })
    }
    if (error) ownDataError(error)
    throw new AppError(404, 'PROFILE_NOT_FOUND', 'Your profile could not be found.')
  }

  if (currentProfile.avatar_storage_path) {
    const { error: removeError } = await supabase.storage.from('profile-avatars')
      .remove([currentProfile.avatar_storage_path])
    if (removeError) {
      throw new AppError(502, 'OLD_AVATAR_CLEANUP_FAILED', 'Your new picture is saved, but the previous picture could not be removed.', { cause: removeError })
    }
  }

  response.status(201).json({ data })
}))

router.get('/addresses', asyncRoute(async (request, response) => {
  const { data, error } = await supabase.from('customer_addresses').select('*')
    .eq('user_id', request.user.id)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false })
  ownDataError(error)
  response.json({ data })
}))

router.post('/addresses', asyncRoute(async (request, response) => {
  const input = addressSchema.parse(request.body)
  const { count, error: countError } = await supabase.from('customer_addresses')
    .select('id', { count: 'exact', head: true }).eq('user_id', request.user.id)
  ownDataError(countError)
  const shouldBeDefault = input.is_default || count === 0
  const { data, error } = await supabase.from('customer_addresses')
    .insert({ ...input, is_default: false, user_id: request.user.id })
    .select().single()
  ownDataError(error)

  if (shouldBeDefault) {
    const { error: defaultError } = await supabase.rpc('set_default_customer_address', {
      p_user_id: request.user.id,
      p_address_id: data.id,
    })
    if (defaultError) {
      const { error: cleanupError } = await supabase.from('customer_addresses')
        .delete().eq('id', data.id).eq('user_id', request.user.id)
      if (cleanupError) {
        throw new AppError(502, 'ADDRESS_DEFAULT_FAILED', 'The address was saved but could not be made default or removed.', { cause: cleanupError })
      }
      ownDataError(defaultError)
    }
    data.is_default = true
  }
  response.status(201).json({ data })
}))

router.patch('/addresses/:addressId', asyncRoute(async (request, response) => {
  const addressId = uuidSchema.parse(request.params.addressId)
  const input = addressPatchSchema.parse(request.body)
  const { is_default: makeDefault, ...fields } = input

  if (Object.keys(fields).length > 0) {
    const { data, error } = await supabase.from('customer_addresses').update({
      ...fields,
      updated_at: new Date().toISOString(),
    })
      .eq('id', addressId).eq('user_id', request.user.id).select().maybeSingle()
    ownDataError(error)
    if (!data) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Address not found.')
  }

  if (makeDefault === true) {
    await setDefaultAddress(request.user.id, addressId)
  } else if (makeDefault === false) {
    const { data, error } = await supabase.from('customer_addresses').update({
      is_default: false,
      updated_at: new Date().toISOString(),
    })
      .eq('id', addressId).eq('user_id', request.user.id).select().maybeSingle()
    ownDataError(error)
    if (!data) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Address not found.')
  }

  const { data, error } = await supabase.from('customer_addresses').select('*')
    .eq('id', addressId).eq('user_id', request.user.id).maybeSingle()
  ownDataError(error)
  if (!data) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Address not found.')
  response.json({ data })
}))

router.delete('/addresses/:addressId', asyncRoute(async (request, response) => {
  const addressId = uuidSchema.parse(request.params.addressId)
  const { data: address, error: lookupError } = await supabase.from('customer_addresses')
    .select('id,is_default').eq('id', addressId).eq('user_id', request.user.id).maybeSingle()
  ownDataError(lookupError)
  if (!address) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Address not found.')

  const { error } = await supabase.from('customer_addresses').delete()
    .eq('id', addressId).eq('user_id', request.user.id)
  ownDataError(error)

  if (address.is_default) {
    const { data: nextAddress, error: nextError } = await supabase.from('customer_addresses')
      .select('id').eq('user_id', request.user.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    ownDataError(nextError)
    if (nextAddress) await setDefaultAddress(request.user.id, nextAddress.id)
  }
  response.status(204).end()
}))

router.get('/wishlist', asyncRoute(async (request, response) => {
  const { data, error } = await supabase.from('wishlist_items')
    .select('product_id, created_at, products(*)')
    .eq('user_id', request.user.id)
    .order('created_at', { ascending: false })
  ownDataError(error)
  response.json({ data: (data ?? []).map((item) => item.products).filter(Boolean) })
}))

router.post('/wishlist/:productId', asyncRoute(async (request, response) => {
  const productId = uuidSchema.parse(request.params.productId)
  const { data: product, error: productError } = await supabase.from('products')
    .select('id').eq('id', productId).maybeSingle()
  ownDataError(productError)
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')

  const { error } = await supabase.from('wishlist_items')
    .upsert({ user_id: request.user.id, product_id: productId }, {
      onConflict: 'user_id,product_id',
      ignoreDuplicates: true,
    })
  ownDataError(error)
  response.status(204).end()
}))

router.delete('/wishlist/:productId', asyncRoute(async (request, response) => {
  const productId = uuidSchema.parse(request.params.productId)
  const { error } = await supabase.from('wishlist_items').delete()
    .eq('user_id', request.user.id).eq('product_id', productId)
  ownDataError(error)
  response.status(204).end()
}))

router.get('/returns', asyncRoute(async (request, response) => {
  const { page, limit } = paginationSchema.parse(request.query)
  const { from, to } = pageRange(page, limit)
  const { data, error, count } = await supabase.from('return_requests')
    .select('*, order_items(title, product_id, quantity, size, color)', { count: 'exact' })
    .eq('user_id', request.user.id)
    .order('created_at', { ascending: false })
    .range(from, to)
  ownDataError(error)
  response.json({
    data,
    pagination: {
      page,
      limit,
      total: count ?? 0,
      totalPages: Math.ceil((count ?? 0) / limit),
    },
  })
}))

router.post('/returns', asyncRoute(async (request, response) => {
  const input = returnRequestSchema.parse(request.body)
  const { data: order, error: orderError } = await supabase.from('orders')
    .select('id,status').eq('id', input.orderId).eq('user_id', request.user.id).maybeSingle()
  ownDataError(orderError)
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
  if (!['shipped', 'delivered'].includes(order.status)) {
    throw new AppError(409, 'RETURN_NOT_AVAILABLE', 'Returns and exchanges are available after an order ships.')
  }

  const { data: orderItem, error: itemError } = await supabase.from('order_items')
    .select('id,order_id,quantity').eq('id', input.orderItemId).eq('order_id', order.id).maybeSingle()
  ownDataError(itemError)
  if (!orderItem) throw new AppError(404, 'ORDER_ITEM_NOT_FOUND', 'That item is not part of this order.')
  if (input.quantity > orderItem.quantity) {
    throw new AppError(400, 'INVALID_RETURN_QUANTITY', 'The requested quantity exceeds the quantity purchased.')
  }

  const { data, error } = await supabase.from('return_requests').insert({
    user_id: request.user.id,
    order_id: order.id,
    order_item_id: orderItem.id,
    request_type: input.requestType,
    quantity: input.quantity,
    reason: input.reason,
  }).select('*, order_items(title, product_id, quantity, size, color)').single()
  if (error?.code === '23505') {
    throw new AppError(409, 'RETURN_ALREADY_REQUESTED', 'A return or exchange is already open for this item.')
  }
  ownDataError(error)
  response.status(201).json({ data })
}))

router.patch('/returns/:returnId/shipped', asyncRoute(async (request, response) => {
  const returnId = uuidSchema.parse(request.params.returnId)
  const { trackingNumber } = customerTrackingSchema.parse(request.body)
  const { data, error } = await supabase.from('return_requests')
    .update({
      status: 'shipped',
      customer_tracking_number: trackingNumber || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', returnId).eq('user_id', request.user.id).eq('status', 'approved')
    .select('*, order_items(title, product_id, quantity, size, color)').maybeSingle()
  ownDataError(error)
  if (!data) {
    const { data: existing, error: lookupError } = await supabase.from('return_requests')
      .select('id').eq('id', returnId).eq('user_id', request.user.id).maybeSingle()
    ownDataError(lookupError)
    if (!existing) throw new AppError(404, 'RETURN_NOT_FOUND', 'Return request not found.')
    throw new AppError(409, 'RETURN_NOT_APPROVED', 'Only an approved request can be marked as shipped.')
  }
  response.json({ data })
}))

router.get('/reviews', asyncRoute(async (request, response) => {
  const { data, error } = await supabase.from('reviews')
    .select('id, product_id, rating, comment, created_at, updated_at, products(id, title, image_urls)')
    .eq('user_id', request.user.id)
    .order('updated_at', { ascending: false })
  ownDataError(error)
  response.json({ data })
}))

router.patch('/reviews/:reviewId', asyncRoute(async (request, response) => {
  const reviewId = uuidSchema.parse(request.params.reviewId)
  const input = reviewPatchSchema.parse(request.body)
  const { data: review, error: reviewError } = await supabase.from('reviews')
    .select('id,product_id').eq('id', reviewId).eq('user_id', request.user.id).maybeSingle()
  ownDataError(reviewError)
  if (!review) throw new AppError(404, 'REVIEW_NOT_FOUND', 'Review not found.')

  const { data: orders, error: ordersError } = await supabase.from('orders')
    .select('id').eq('user_id', request.user.id).in('status', ['paid', 'shipped', 'delivered'])
  ownDataError(ordersError)
  const orderIds = (orders ?? []).map(({ id }) => id)
  if (!orderIds.length) throw new AppError(403, 'PURCHASE_REQUIRED', 'A paid purchase is required to edit this review.')
  const { data: purchase, error: purchaseError } = await supabase.from('order_items')
    .select('id').eq('product_id', review.product_id).in('order_id', orderIds).limit(1).maybeSingle()
  ownDataError(purchaseError)
  if (!purchase) throw new AppError(403, 'PURCHASE_REQUIRED', 'A paid purchase is required to edit this review.')

  const { data, error } = await supabase.from('reviews').update({
    ...input,
    updated_at: new Date().toISOString(),
  }).eq('id', reviewId).eq('user_id', request.user.id)
    .select('id, product_id, user_id, rating, comment, created_at, updated_at').single()
  ownDataError(error)
  response.json({ data })
}))

router.get('/notifications', asyncRoute(async (request, response) => {
  const { data, error } = await supabase.from('notification_preferences')
    .select('user_id, order_updates, promotions, newsletter, updated_at')
    .eq('user_id', request.user.id).maybeSingle()
  ownDataError(error)
  if (data) {
    response.json({ data })
    return
  }
  const { error: insertError } = await supabase.from('notification_preferences')
    .upsert({ user_id: request.user.id }, { onConflict: 'user_id', ignoreDuplicates: true })
  ownDataError(insertError)
  const { data: created, error: readError } = await supabase.from('notification_preferences')
    .select('user_id, order_updates, promotions, newsletter, updated_at')
    .eq('user_id', request.user.id).single()
  ownDataError(readError)
  response.json({ data: created })
}))

router.patch('/notifications', asyncRoute(async (request, response) => {
  const input = notificationPatchSchema.parse(request.body)
  const { data, error } = await supabase.from('notification_preferences')
    .upsert({ user_id: request.user.id, ...input, updated_at: new Date().toISOString() }, {
      onConflict: 'user_id',
    })
    .select('user_id, order_updates, promotions, newsletter, updated_at').single()
  ownDataError(error)
  response.json({ data })
}))

router.get('/support/messages', asyncRoute(async (request, response) => {
  const { data, error } = await supabase.from('support_messages')
    .select('id, subject, message, status, admin_reply, created_at, updated_at')
    .eq('user_id', request.user.id)
    .order('created_at', { ascending: false })
  ownDataError(error)
  response.json({ data })
}))

router.post('/support/messages', asyncRoute(async (request, response) => {
  const input = supportMessageSchema.parse(request.body)
  const { data, error } = await supabase.from('support_messages')
    .insert({ ...input, user_id: request.user.id })
    .select('id, subject, message, status, admin_reply, created_at, updated_at').single()
  ownDataError(error)
  response.status(201).json({ data })
}))

router.get('/privacy/export', asyncRoute(async (request, response) => {
  const userId = request.user.id
  const { data: profile, error: profileError } = await supabase.from('profiles')
    .select(profileFields).eq('id', userId).maybeSingle()
  ownDataError(profileError)
  const { data: preferences, error: preferenceError } = await supabase.from('notification_preferences')
    .select('order_updates, promotions, newsletter, updated_at').eq('user_id', userId).maybeSingle()
  ownDataError(preferenceError)

  const [addresses, wishlist, orders, returns, reviews, messages] = await Promise.all([
    fetchAllUserRows('customer_addresses', '*', userId),
    fetchAllUserRows('wishlist_items', 'product_id, created_at', userId),
    fetchAllUserRows('orders', '*, order_items(*)', userId),
    fetchAllUserRows('return_requests', '*', userId),
    fetchAllUserRows('reviews', '*', userId),
    fetchAllUserRows('support_messages', 'id, subject, message, status, admin_reply, created_at, updated_at', userId),
  ])

  response.json({
    data: {
      exported_at: new Date().toISOString(),
      user: { id: userId, email: request.user.email ?? null },
      profile,
      addresses,
      wishlist,
      orders,
      returns,
      reviews,
      notification_preferences: preferences,
      support_messages: messages,
    },
  })
}))

router.delete('/privacy/account', asyncRoute(async (request, response) => {
  deleteAccountSchema.parse(request.body)
  const userId = request.user.id
  const { data: profile, error: profileError } = await supabase.from('profiles')
    .select('avatar_storage_path').eq('id', userId).maybeSingle()
  ownDataError(profileError)
  if (profile?.avatar_storage_path) {
    const { error: storageError } = await supabase.storage.from('profile-avatars')
      .remove([profile.avatar_storage_path])
    if (storageError) {
      throw new AppError(502, 'ACCOUNT_DATA_CLEANUP_FAILED', 'Your profile picture could not be removed. The account was not deleted.', { cause: storageError })
    }
  }

  const { error } = await supabase.auth.admin.deleteUser(userId)
  if (error) {
    throw new AppError(502, 'ACCOUNT_DELETE_FAILED', 'Your account could not be deleted. Please try again.', { cause: error })
  }
  response.status(204).end()
}))

export default router
