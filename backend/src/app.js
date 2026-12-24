import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import { env } from './config/env.js'
import { requireAdmin, requireAuth } from './middleware/auth.js'
import { errorHandler, notFoundHandler } from './middleware/error-handler.js'
import adminRoutes from './routes/admin.js'
import adminOperationsRoutes from './routes/admin-operations.js'
import adminSettingsRoutes from './routes/admin-settings.js'
import customerRoutes from './routes/customer.js'
import customerAccountRoutes from './routes/customer-account.js'
import publicRoutes from './routes/public.js'
import checkoutRoutes from './routes/checkout.js'
import authRoutes from './routes/auth.js'

export const app = express()

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please try again later.',
    },
  },
})
const newsletterLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many newsletter sign-up attempts. Please try again later.',
    },
  },
})

app.use(helmet())
app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, origin === env.FRONTEND_URL)
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  }),
)
app.post('/api/webhook', express.raw({ type: 'application/json', limit: '1mb' }))
app.use(express.json({ limit: '1mb' }))
app.use('/api', apiLimiter)

app.get('/health', (_request, response) => {
  response.json({ status: 'ok', service: 'onyx-api' })
})

app.use('/api/auth', authRoutes)
app.use('/api', checkoutRoutes)

app.use('/api/newsletter', newsletterLimiter)
app.use('/api/admin-settings', adminSettingsRoutes, notFoundHandler)
app.use('/api/admin', requireAuth, requireAdmin, adminOperationsRoutes, adminRoutes, notFoundHandler)
app.use('/api/account', requireAuth, customerAccountRoutes, notFoundHandler)
app.use('/api', publicRoutes)
app.use('/api', customerRoutes)
app.use(notFoundHandler)
app.use(errorHandler)
