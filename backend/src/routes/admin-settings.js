import { Router } from 'express'
import { z } from 'zod'
import { env } from '../config/env.js'
import { supabase } from '../config/supabase.js'
import { AppError, databaseError } from '../lib/app-error.js'
import { asyncRoute } from '../lib/async-route.js'
import { writeAdminActivityLog } from '../lib/admin-activity-log.js'
import { pageMetadata, pageRange, paginationSchema, uuidSchema } from '../lib/schemas.js'

const router = Router()
const staffRoles = ['owner', 'manager', 'fulfilment', 'support']
const staffRoleSchema = z.enum(staffRoles)
const countryCodeSchema = z.string().regex(/^[A-Z]{2}$/, 'Use a two-letter uppercase country code.')
const urlOrEmptySchema = z.union([z.literal(''), z.string().url().max(2048)])
const settingsSchema = z.object({
  store: z.object({
    storeName: z.string().trim().min(1).max(120),
    contactEmail: z.union([z.literal(''), z.string().email().max(254)]),
    phone: z.string().trim().max(40),
    address: z.string().trim().max(500),
    logoUrl: urlOrEmptySchema,
    socialLinks: z.object({
      instagram: urlOrEmptySchema,
      facebook: urlOrEmptySchema,
      tiktok: urlOrEmptySchema,
    }).strict(),
    footerText: z.string().max(2000),
  }).strict(),
  shipping: z.object({
    countries: z.array(countryCodeSchema).min(1).max(100).refine((countries) => new Set(countries).size === countries.length, 'Countries must be unique.'),
    rates: z.array(z.object({
      country: countryCodeSchema,
      label: z.string().trim().min(1).max(80),
      rate: z.number().finite().nonnegative().max(100000),
    }).strict()).max(100),
    freeShippingThreshold: z.number().finite().nonnegative().max(1000000).nullable(),
    deliveryEstimate: z.object({
      minDays: z.number().int().min(0).max(365),
      maxDays: z.number().int().min(0).max(365),
    }).strict().refine((range) => range.maxDays >= range.minDays, 'The maximum delivery estimate must be at least the minimum.'),
  }).strict().superRefine((shipping, context) => {
    if (shipping.rates.some((rate) => !shipping.countries.includes(rate.country))) {
      context.addIssue({ code: 'custom', path: ['rates'], message: 'Shipping rates must use an enabled country.' })
    }
  }),
  tax: z.object({
    currency: z.string().regex(/^[A-Z]{3}$/, 'Currency must be a three-letter uppercase code.'),
    rules: z.array(z.object({
      country: countryCodeSchema,
      label: z.string().trim().min(1).max(80),
      rate: z.number().finite().min(0).max(100),
    }).strict()).max(100),
  }).strict(),
  maintenance: z.object({
    enabled: z.boolean(),
    message: z.string().trim().min(1).max(500),
  }).strict(),
}).strict()
const templateSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(20000),
}).strict()
const inviteSchema = z.object({
  email: z.string().trim().email().max(254),
  role: staffRoleSchema.exclude(['owner']),
}).strict()
const roleUpdateSchema = z.object({
  role: staffRoleSchema.optional(),
  status: z.enum(['active', 'invited', 'revoked']).optional(),
}).strict().refine((update) => Object.keys(update).length > 0, 'At least one team field is required.')
const activityQuerySchema = paginationSchema.extend({
  action: z.string().trim().min(1).max(100).optional(),
})

const templateIdSchema = z.string().regex(/^[a-z][a-z0-9_]{0,49}$/)

async function setProfileAdmin(userId, isAdmin) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ is_admin: isAdmin })
    .eq('id', userId)
    .select('id')
    .maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(409, 'PROFILE_NOT_FOUND', 'The invited user profile is not ready yet. Try again shortly.')
}

const requireStaff = asyncRoute(async (request, _response, next) => {
  const authorization = request.get('authorization') ?? ''
  const match = /^Bearer\s+(\S+)$/i.exec(authorization)
  if (!match) {
    throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'A bearer access token is required.')
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(match[1])
  if (authError) {
    if (authError.status === 401 || authError.status === 403) {
      throw new AppError(401, 'INVALID_ACCESS_TOKEN', 'The access token is invalid or expired.')
    }
    throw new AppError(503, 'AUTH_SERVICE_UNAVAILABLE', 'Authentication could not be verified.', { cause: authError })
  }
  if (!authData.user) {
    throw new AppError(401, 'INVALID_ACCESS_TOKEN', 'The access token is invalid or expired.')
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('is_admin,is_blocked')
    .eq('id', authData.user.id)
    .maybeSingle()
  if (profileError) throw databaseError(profileError)
  if (profile?.is_blocked) {
    throw new AppError(403, 'ACCOUNT_BLOCKED', 'This account has been blocked. Contact ONYX support for help.')
  }

  const { data: member, error: memberError } = await supabase
    .from('staff_members')
    .select('role, status')
    .eq('user_id', authData.user.id)
    .maybeSingle()
  if (memberError) throw databaseError(memberError)

  if (!member && profile?.is_admin) {
    throw new AppError(403, 'STAFF_MEMBERSHIP_REQUIRED', 'An active administrator team membership is required.')
  }
  if (!member || member.status !== 'active' || !staffRoles.includes(member.role)) {
    throw new AppError(403, 'STAFF_ACCESS_REQUIRED', 'Administrator team access is required.')
  }

  request.staffUser = authData.user
  request.staffRole = member.role
  next()
})

const requireManager = asyncRoute(async (request, _response, next) => {
  if (request.staffRole !== 'owner' && request.staffRole !== 'manager') {
    throw new AppError(403, 'MANAGER_ACCESS_REQUIRED', 'Owner or manager access is required to change settings.')
  }
  next()
})

const requireOwner = asyncRoute(async (request, _response, next) => {
  if (request.staffRole !== 'owner') {
    throw new AppError(403, 'OWNER_ACCESS_REQUIRED', 'Owner access is required to manage team members.')
  }
  next()
})

router.use(requireStaff)

router.get('/settings', requireManager, asyncRoute(async (_request, response) => {
  const { data, error } = await supabase.from('admin_settings').select('config, updated_at').eq('id', true).single()
  if (error) throw databaseError(error)
  response.json({
    data: {
      settings: data.config,
      updatedAt: data.updated_at,
      integrations: { stripeConfigured: Boolean(env.STRIPE_SECRET_KEY) },
    },
  })
}))

router.patch('/settings', requireManager, asyncRoute(async (request, response) => {
  const settings = settingsSchema.parse(request.body)
  const { data, error } = await supabase
    .from('admin_settings')
    .update({ config: settings, updated_by: request.staffUser.id, updated_at: new Date().toISOString() })
    .eq('id', true)
    .select('config, updated_at')
    .single()
  if (error) throw databaseError(error)

  await writeAdminActivityLog({
    actorId: request.staffUser.id,
    action: 'settings.updated',
    entityType: 'admin_settings',
    entityId: 'store',
    details: { sections: Object.keys(settings) },
  })
  response.json({ data: { settings: data.config, updatedAt: data.updated_at } })
}))

router.get('/email-templates', requireManager, asyncRoute(async (_request, response) => {
  const { data, error } = await supabase
    .from('admin_email_templates')
    .select('id, subject, body, updated_at')
    .order('id')
  if (error) throw databaseError(error)
  response.json({
    data,
    notice: 'Templates are saved for reference; sending requires external Supabase/email delivery setup.',
  })
}))

router.put('/email-templates/:templateId', requireManager, asyncRoute(async (request, response) => {
  const id = templateIdSchema.parse(request.params.templateId)
  const template = templateSchema.parse(request.body)
  const { data, error } = await supabase
    .from('admin_email_templates')
    .update({ ...template, updated_by: request.staffUser.id, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id, subject, body, updated_at')
    .maybeSingle()
  if (error) throw databaseError(error)
  if (!data) throw new AppError(404, 'EMAIL_TEMPLATE_NOT_FOUND', 'Email template not found.')

  await writeAdminActivityLog({
    actorId: request.staffUser.id,
    action: 'settings.email_template_updated',
    entityType: 'admin_email_template',
    entityId: id,
  })
  response.json({ data })
}))

router.get('/team', requireOwner, asyncRoute(async (_request, response) => {
  const { data, error } = await supabase
    .from('staff_members')
    .select('user_id, email, role, status, invited_by, invited_at, created_at')
    .order('created_at')
  if (error) throw databaseError(error)
  response.json({ data })
}))

router.post('/team/invitations', requireOwner, asyncRoute(async (request, response) => {
  const { email, role } = inviteSchema.parse(request.body)
  const { data: invitation, error: invitationError } = await supabase.auth.admin.inviteUserByEmail(email, {
    redirectTo: env.FRONTEND_URL,
  })
  if (invitationError || !invitation.user) {
    throw new AppError(502, 'TEAM_INVITATION_FAILED', 'The invitation could not be sent. Check Supabase Auth email configuration and try again.', {
      cause: invitationError,
    })
  }

  const normalizedEmail = (invitation.user.email ?? email).toLowerCase()
  const { data, error } = await supabase
    .from('staff_members')
    .upsert({
      user_id: invitation.user.id,
      email: normalizedEmail,
      role,
      status: 'invited',
      invited_by: request.staffUser.id,
      invited_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
    .select('user_id, email, role, status, invited_by, invited_at, created_at')
    .single()
  if (error) throw databaseError(error)
  try {
    await setProfileAdmin(data.user_id, true)
  } catch (profileError) {
    await supabase.from('staff_members').update({ status: 'revoked' }).eq('user_id', data.user_id)
    throw profileError
  }

  await writeAdminActivityLog({
    actorId: request.staffUser.id,
    action: 'team.invited',
    entityType: 'staff_member',
    entityId: data.user_id,
    details: { email: data.email, role: data.role },
  })
  response.status(201).json({ data, message: 'Invitation sent using Supabase Auth email.' })
}))

router.patch('/team/:userId', requireOwner, asyncRoute(async (request, response) => {
  const userId = uuidSchema.parse(request.params.userId)
  const updates = roleUpdateSchema.parse(request.body)
  const { data: current, error: currentError } = await supabase
    .from('staff_members')
    .select('user_id, email, role, status')
    .eq('user_id', userId)
    .maybeSingle()
  if (currentError) throw databaseError(currentError)
  if (!current) throw new AppError(404, 'TEAM_MEMBER_NOT_FOUND', 'Team member not found.')

  const nextRole = updates.role ?? current.role
  const nextStatus = updates.status ?? current.status
  if (current.role === 'owner' && current.status === 'active' && (nextRole !== 'owner' || nextStatus !== 'active')) {
    const { count, error } = await supabase
      .from('staff_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('role', 'owner')
      .eq('status', 'active')
    if (error) throw databaseError(error)
    if ((count ?? 0) <= 1) throw new AppError(409, 'LAST_OWNER', 'The last owner cannot be removed or demoted.')
  }

  const { data, error } = await supabase
    .from('staff_members')
    .update(updates)
    .eq('user_id', userId)
    .select('user_id, email, role, status, invited_by, invited_at, created_at')
    .single()
  if (error) throw databaseError(error)
  await setProfileAdmin(userId, data.status !== 'revoked')

  await writeAdminActivityLog({
    actorId: request.staffUser.id,
    action: 'team.role_updated',
    entityType: 'staff_member',
    entityId: userId,
    details: {
      email: current.email,
      previousRole: current.role,
      role: data.role,
      previousStatus: current.status,
      status: data.status,
    },
  })
  response.json({ data })
}))

router.delete('/team/:userId', requireOwner, asyncRoute(async (request, response) => {
  const userId = uuidSchema.parse(request.params.userId)
  const { data: current, error: currentError } = await supabase
    .from('staff_members')
    .select('user_id, email, role, status')
    .eq('user_id', userId)
    .maybeSingle()
  if (currentError) throw databaseError(currentError)
  if (!current) throw new AppError(404, 'TEAM_MEMBER_NOT_FOUND', 'Team member not found.')

  if (current.role === 'owner' && current.status === 'active') {
    const { count, error } = await supabase
      .from('staff_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('role', 'owner')
      .eq('status', 'active')
    if (error) throw databaseError(error)
    if ((count ?? 0) <= 1) throw new AppError(409, 'LAST_OWNER', 'The last owner cannot be removed.')
  }

  const { error } = await supabase.from('staff_members').update({ status: 'revoked' }).eq('user_id', userId)
  if (error) throw databaseError(error)
  await setProfileAdmin(userId, false)
  await writeAdminActivityLog({
    actorId: request.staffUser.id,
    action: 'team.member_revoked',
    entityType: 'staff_member',
    entityId: userId,
    details: { email: current.email, role: current.role, previousStatus: current.status, status: 'revoked' },
  })
  response.status(204).end()
}))

router.get('/activity', requireManager, asyncRoute(async (request, response) => {
  const { page, limit, action } = activityQuerySchema.parse(request.query)
  const { from, to } = pageRange(page, limit)
  let query = supabase
    .from('admin_activity_log')
    .select('id, actor_id, action, entity_type, entity_id, details, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
  if (action) query = query.eq('action', action)

  const { data, error, count } = await query.range(from, to)
  if (error) throw databaseError(error)
  response.json({
    data,
    pagination: pageMetadata(page, limit, count ?? 0),
  })
}))

export default router
