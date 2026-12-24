import { supabase } from '../config/supabase.js'
import { AppError, databaseError } from '../lib/app-error.js'
import { asyncRoute } from '../lib/async-route.js'

export const requireAuth = asyncRoute(async (request, _response, next) => {
  const authorization = request.get('authorization') ?? ''
  const match = /^Bearer\s+(\S+)$/i.exec(authorization)

  if (!match) {
    throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'A bearer access token is required.')
  }

  const { data, error } = await supabase.auth.getUser(match[1])

  if (error) {
    if (error.status === 401 || error.status === 403) {
      throw new AppError(401, 'INVALID_ACCESS_TOKEN', 'The access token is invalid or expired.')
    }
    throw new AppError(503, 'AUTH_SERVICE_UNAVAILABLE', 'Authentication could not be verified.', {
      cause: error,
    })
  }

  if (!data.user) {
    throw new AppError(401, 'INVALID_ACCESS_TOKEN', 'The access token is invalid or expired.')
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('is_blocked')
    .eq('id', data.user.id)
    .maybeSingle()
  if (profileError) {
    throw databaseError(profileError)
  }
  if (profile?.is_blocked) {
    throw new AppError(403, 'ACCOUNT_BLOCKED', 'This account has been blocked. Contact ONYX support for help.')
  }

  request.user = data.user
  request.profile = profile
  next()
})

export const requireAdmin = asyncRoute(async (request, _response, next) => {
  const { data: member, error: memberError } = await supabase
    .from('staff_members')
    .select('role, status')
    .eq('user_id', request.user.id)
    .maybeSingle()
  if (memberError) {
    throw databaseError(memberError)
  }

  if (!member || member.status !== 'active' || !['owner', 'manager', 'fulfilment', 'support'].includes(member.role)) {
    throw new AppError(403, 'ADMIN_REQUIRED', 'Administrator access is required.')
  }

  request.adminRole = member.role
  next()
})
