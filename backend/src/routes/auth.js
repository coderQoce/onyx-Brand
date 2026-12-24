import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { env } from '../config/env.js'
import { supabase } from '../config/supabase.js'
import { AppError, databaseError } from '../lib/app-error.js'
import { asyncRoute } from '../lib/async-route.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()
const credentials = z.object({ email: z.string().trim().email().max(254), password: z.string().min(8).max(128) })
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'LOGIN_RATE_LIMITED', message: 'Too many sign-in attempts. Please wait 15 minutes and try again.' } },
})
const resetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RESET_RATE_LIMITED', message: 'Too many reset requests. Please wait and try again.' } },
})
const resetSchema = z.object({ tokenHash: z.string().min(20).max(512), password: z.string().min(8).max(128) })
const refreshSchema = z.object({ refreshToken: z.string().min(20).max(4096) })
const passwordChangeSchema = z.object({ currentPassword: z.string().min(8).max(128), newPassword: z.string().min(8).max(128) })
const emailChangeSchema = z.object({ email: z.string().trim().email().max(254), currentPassword: z.string().min(8).max(128) })

// Auth clients are intentionally short lived. Supabase stores the latest user
// session on a client instance, so never use this client for database access.
function createAuthClient() {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  })
}

async function profileForUser(userId) {
  const [{ data: profile, error: profileError }, { data: member, error: memberError }] = await Promise.all([
    supabase.from('profiles').select('name,is_admin,is_blocked').eq('id', userId).maybeSingle(),
    supabase.from('staff_members').select('role,status').eq('user_id', userId).maybeSingle(),
  ])
  if (profileError) throw databaseError(profileError)
  if (memberError) throw databaseError(memberError)
  const role = member?.status === 'active' ? member.role : null
  return { ...profile, is_admin: Boolean(role), staff_role: role }
}

router.post('/register', asyncRoute(async (request, response) => {
  const input = credentials.extend({ name: z.string().trim().min(1).max(120) }).parse(request.body)
  const authClient = createAuthClient()
  const { data, error } = await authClient.auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { name: input.name }, emailRedirectTo: `${env.FRONTEND_URL}/login?verified=1` },
  })
  if (error) throw new AppError(400, 'REGISTRATION_FAILED', error.message)
  response.status(201).json({ data: { user: data.user, session: data.session } })
}))

router.post('/login', loginLimiter, asyncRoute(async (request, response) => {
  const input = credentials.parse(request.body)
  const authClient = createAuthClient()
  const { data, error } = await authClient.auth.signInWithPassword(input)
  if (error || !data.session) {
    if (error) console.warn('[auth] Sign-in rejected by Supabase', { code: error.code ?? 'unknown', status: error.status ?? null })
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
  }
  const profile = await profileForUser(data.user.id)
  if (profile?.is_blocked) {
    throw new AppError(403, 'ACCOUNT_BLOCKED', 'This account has been blocked. Contact ONYX support for help.')
  }
  response.json({ data: { user: { ...data.user, profile }, session: data.session } })
}))

router.post('/refresh', asyncRoute(async (request, response) => {
  const { refreshToken } = refreshSchema.parse(request.body)
  const authClient = createAuthClient()
  const { data, error } = await authClient.auth.refreshSession({ refresh_token: refreshToken })
  if (error || !data.session) throw new AppError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.')
  const profile = await profileForUser(data.user.id)
  response.json({ data: { user: { ...data.user, profile }, session: data.session } })
}))

router.post('/forgot-password', resetLimiter, asyncRoute(async (request, response) => {
  const { email } = z.object({ email: z.string().trim().email().max(254) }).parse(request.body)
  try {
    const { error } = await createAuthClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${env.FRONTEND_URL}/reset-password`,
    })
    if (error) console.warn('[auth] Password reset request failed', { code: error.code ?? 'unknown', status: error.status ?? null })
  } catch (error) {
    console.warn('[auth] Password reset request failed', { name: error instanceof Error ? error.name : 'unknown' })
  }
  response.json({ data: { message: 'If an account exists for that email, a password reset link is on its way.' } })
}))

router.post('/reset-password', resetLimiter, asyncRoute(async (request, response) => {
  const { tokenHash, password } = resetSchema.parse(request.body)
  const authClient = createAuthClient()
  const { data, error } = await authClient.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
  if (error || !data.user || !data.session) throw new AppError(400, 'RESET_LINK_INVALID', 'This reset link is invalid or has expired. Request another link and try again.')
  const { error: updateError } = await authClient.auth.updateUser({ password })
  if (updateError) throw new AppError(400, 'PASSWORD_RESET_FAILED', 'The password could not be updated. Request a new reset link and try again.')
  response.json({ data: { changed: true } })
}))

router.get('/me', requireAuth, asyncRoute(async (request, response) => {
  const profile = await profileForUser(request.user.id)
  response.json({ data: { user: { ...request.user, profile } } })
}))

router.post('/password', requireAuth, asyncRoute(async (request, response) => {
  const { currentPassword, newPassword } = passwordChangeSchema.parse(request.body)
  if (currentPassword === newPassword) throw new AppError(400, 'PASSWORD_UNCHANGED', 'Choose a new password that is different from your current password.')
  const authClient = createAuthClient()
  const { data: signedIn, error: signInError } = await authClient.auth.signInWithPassword({ email: request.user.email, password: currentPassword })
  if (signInError || !signedIn.session) throw new AppError(400, 'CURRENT_PASSWORD_INCORRECT', 'Your current password is incorrect.')
  const { error } = await authClient.auth.updateUser({ password: newPassword })
  if (error) throw new AppError(400, 'PASSWORD_CHANGE_FAILED', 'The password could not be changed. Please try again.')
  response.json({ data: { changed: true } })
}))

router.post('/email', requireAuth, asyncRoute(async (request, response) => {
  const { email, currentPassword } = emailChangeSchema.parse(request.body)
  const authClient = createAuthClient()
  const { data: signedIn, error: signInError } = await authClient.auth.signInWithPassword({ email: request.user.email, password: currentPassword })
  if (signInError || !signedIn.session) throw new AppError(400, 'CURRENT_PASSWORD_INCORRECT', 'Your current password is incorrect.')
  const { error } = await authClient.auth.updateUser({ email })
  if (error) throw new AppError(400, 'EMAIL_CHANGE_FAILED', 'The email address could not be changed. Check the address and try again.')
  response.json({ data: { confirmationRequired: true, message: 'Check your current and new email inboxes to confirm the change.' } })
}))

export default router
