import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { supabase } from '../config/supabase.js'
import { AppError, databaseError } from '../lib/app-error.js'
import { asyncRoute } from '../lib/async-route.js'
import { imageExtension, imageUpload } from '../lib/image-upload.js'
import { pageMetadata, pageRange, paginationSchema, uuidSchema } from '../lib/schemas.js'
import { requireAdminPermission } from '../middleware/admin-permissions.js'

const router = Router()
const colorOptionSchema = z.union([
  z.string().trim().min(1).max(100),
  z.record(z.string(), z.unknown()),
])
const productSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    price: z.number().finite().nonnegative(),
    cost: z.number().finite().nonnegative().nullable().default(null),
    discount: z.number().finite().min(0).max(100).default(0),
    stock: z.number().int().nonnegative().default(0),
    category_id: uuidSchema,
    colors: z.array(colorOptionSchema).default([]),
    sizes: z.array(z.string().trim().min(1).max(50)).default([]),
    description: z.string().max(50000).default(''),
    image_urls: z.array(z.string().url().max(2048)).length(3),
    is_bestseller: z.boolean().default(false),
    is_published: z.boolean().optional(),
    is_featured: z.boolean().optional(),
    variant_stock: z.record(z.string(), z.number().int().nonnegative()).optional(),
  })
  .strict()
const productUpdateSchema = productSchema
  .partial()
  .refine((product) => Object.keys(product).length > 0, 'At least one product field is required.')
const categorySchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    group: z.enum(['tops', 'bottoms']),
  })
  .strict()
const categoryUpdateSchema = categorySchema
  .partial()
  .refine((category) => Object.keys(category).length > 0, 'At least one category field is required.')
const orderQuerySchema = paginationSchema.extend({
  status: z.enum(['pending', 'paid', 'shipped', 'delivered', 'cancellation_pending', 'cancelled']).optional(),
  q: z.string().trim().min(1).max(120).optional(),
})
const orderStatusSchema = z.object({
  status: z.enum(['pending', 'paid', 'shipped', 'delivered']),
})
const adminProductQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().min(1).max(120).optional(),
  published: z.enum(['all', 'published', 'draft']).default('all'),
})

router.use('/products', requireAdminPermission('catalog'))
router.use('/categories', requireAdminPermission('catalog'))
router.use('/orders', requireAdminPermission('orders'))
router.use('/images', requireAdminPermission('catalog'))

async function audit(request, action, entityType, entityId, details = {}) {
  const { error } = await supabase.from('admin_activity_log').insert({
    actor_id: request.user.id,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
  })
  if (error) {
    throw databaseError(error)
  }
}

router.get(
  '/products',
  asyncRoute(async (request, response) => {
    const { page, limit, q, published } = adminProductQuerySchema.parse(request.query)
    const { from, to } = pageRange(page, limit)
    let query = supabase
      .from('products')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
    if (q) query = query.ilike('title', `%${q.replace(/[%_\\]/g, '\\$&')}%`)
    if (published === 'published') query = query.eq('is_published', true)
    if (published === 'draft') query = query.eq('is_published', false)
    const { data, error, count } = await query.range(from, to)

    if (error) {
      throw databaseError(error)
    }

    response.json({
      data,
      pagination: pageMetadata(page, limit, count ?? 0),
    })
  }),
)

router.post(
  '/products',
  asyncRoute(async (request, response) => {
    const product = productSchema.parse(request.body)
    const { data, error } = await supabase.from('products').insert(product).select().single()

    if (error) {
      throw databaseError(error)
    }

    await audit(request, 'product.created', 'product', data.id, { title: data.title })
    response.status(201).json({ data })
  }),
)

router.patch(
  '/products/:productId',
  asyncRoute(async (request, response) => {
    const productId = uuidSchema.parse(request.params.productId)
    const product = productUpdateSchema.parse(request.body)
    const { data, error } = await supabase
      .from('products')
      .update(product)
      .eq('id', productId)
      .select()
      .maybeSingle()

    if (error) {
      throw databaseError(error)
    }
    if (!data) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
    }

    await audit(request, 'product.updated', 'product', data.id, { fields: Object.keys(product) })
    response.json({ data })
  }),
)

router.delete(
  '/products/:productId',
  asyncRoute(async (request, response) => {
    const productId = uuidSchema.parse(request.params.productId)
    const { data, error } = await supabase
      .from('products')
      .delete()
      .eq('id', productId)
      .select('id')
      .maybeSingle()

    if (error) {
      throw databaseError(error)
    }
    if (!data) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.')
    }

    await audit(request, 'product.deleted', 'product', data.id)
    response.status(204).end()
  }),
)

router.get(
  '/categories',
  asyncRoute(async (_request, response) => {
    const { data, error } = await supabase
      .from('categories')
      .select('id, name, group, created_at')
      .order('name')

    if (error) {
      throw databaseError(error)
    }

    response.json({ data })
  }),
)

router.post(
  '/categories',
  asyncRoute(async (request, response) => {
    const category = categorySchema.parse(request.body)
    const { data, error } = await supabase.from('categories').insert(category).select().single()

    if (error) {
      throw databaseError(error)
    }

    await audit(request, 'category.created', 'category', data.id, { name: data.name })
    response.status(201).json({ data })
  }),
)

router.patch(
  '/categories/:categoryId',
  asyncRoute(async (request, response) => {
    const categoryId = uuidSchema.parse(request.params.categoryId)
    const category = categoryUpdateSchema.parse(request.body)
    const { data, error } = await supabase
      .from('categories')
      .update(category)
      .eq('id', categoryId)
      .select()
      .maybeSingle()

    if (error) {
      throw databaseError(error)
    }
    if (!data) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.')
    }

    await audit(request, 'category.updated', 'category', data.id, { fields: Object.keys(category) })
    response.json({ data })
  }),
)

router.delete(
  '/categories/:categoryId',
  asyncRoute(async (request, response) => {
    const categoryId = uuidSchema.parse(request.params.categoryId)
    const { data, error } = await supabase
      .from('categories')
      .delete()
      .eq('id', categoryId)
      .select('id')
      .maybeSingle()

    if (error) {
      throw databaseError(error)
    }
    if (!data) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.')
    }

    await audit(request, 'category.deleted', 'category', data.id)
    response.status(204).end()
  }),
)

router.get(
  '/orders',
  asyncRoute(async (request, response) => {
    const { page, limit, status } = orderQuerySchema.parse(request.query)
    const { from, to } = pageRange(page, limit)
    let query = supabase
      .from('orders')
      .select('*, order_items(*)', { count: 'exact' })
      .order('created_at', { ascending: false })

    if (status) {
      query = query.eq('status', status)
    }

    const { data, error, count } = await query.range(from, to)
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
  asyncRoute(async (request, response) => {
    const orderId = uuidSchema.parse(request.params.orderId)
    const { data, error } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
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

router.patch(
  '/orders/:orderId/status',
  asyncRoute(async (request, response) => {
    const orderId = uuidSchema.parse(request.params.orderId)
    const { status } = orderStatusSchema.parse(request.body)
    const { data, error } = await supabase
      .from('orders')
      .update({ status })
      .eq('id', orderId)
      .not('status', 'in', '(cancellation_pending,cancelled)')
      .select()
      .maybeSingle()

    if (error) {
      throw databaseError(error)
    }
    if (!data) {
      const { data: existing, error: lookupError } = await supabase
        .from('orders')
        .select('id,status')
        .eq('id', orderId)
        .maybeSingle()
      if (lookupError) {
        throw databaseError(lookupError)
      }
      if (!existing) {
        throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.')
      }
      throw new AppError(409, 'ORDER_NOT_UPDATABLE', 'An order being cancelled or already cancelled cannot be changed or fulfilled.')
    }

    await audit(request, 'order.status_updated', 'order', data.id, { status })
    response.json({ data })
  }),
)

router.post(
  '/images',
  imageUpload.single('image'),
  asyncRoute(async (request, response) => {
    const file = request.file
    if (!file) {
      throw new AppError(400, 'IMAGE_REQUIRED', 'Choose a JPG or PNG image to upload.')
    }

    const extension = imageExtension(file.buffer, file.mimetype)
    if (!extension) {
      throw new AppError(415, 'INVALID_IMAGE_CONTENT', 'The uploaded file is not a valid JPG or PNG image.')
    }

    const path = `${randomUUID()}.${extension}`
    const { data, error } = await supabase.storage
      .from('product-images')
      .upload(path, file.buffer, {
        cacheControl: '3600',
        contentType: file.mimetype,
        upsert: false,
      })

    if (error) {
      throw new AppError(502, 'IMAGE_UPLOAD_FAILED', 'The image could not be stored.', {
        cause: error,
      })
    }

    const { data: publicData } = supabase.storage.from('product-images').getPublicUrl(data.path)
    await audit(request, 'product.image_uploaded', 'product_image', null, { path: data.path })
    response.status(201).json({
      data: {
        path: data.path,
        url: publicData.publicUrl,
      },
    })
  }),
)

export default router
