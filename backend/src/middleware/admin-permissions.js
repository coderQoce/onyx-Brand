import { AppError } from '../lib/app-error.js'

const permissions = {
  dashboard: ['owner', 'manager', 'fulfilment', 'support'],
  catalog: ['owner', 'manager'],
  inventory: ['owner', 'manager', 'fulfilment'],
  orders: ['owner', 'manager', 'fulfilment', 'support'],
  returns: ['owner', 'manager', 'fulfilment', 'support'],
  customers: ['owner', 'manager', 'support'],
  reviews: ['owner', 'manager', 'support'],
  discounts: ['owner', 'manager'],
  newsletter: ['owner', 'manager'],
  content: ['owner', 'manager'],
  reports: ['owner', 'manager'],
  store_settings: ['owner', 'manager'],
  shipping_settings: ['owner', 'manager'],
  payment_settings: ['owner', 'manager'],
  email_templates: ['owner', 'manager'],
  team: ['owner'],
  maintenance: ['owner', 'manager'],
  activity_log: ['owner', 'manager'],
}

export function requireAdminPermission(permission) {
  const allowedRoles = permissions[permission]
  if (!allowedRoles) {
    throw new Error(`Unknown admin permission: ${permission}`)
  }

  return (request, _response, next) => {
    if (!request.adminRole || !allowedRoles.includes(request.adminRole)) {
      return next(new AppError(403, 'ADMIN_PERMISSION_REQUIRED', 'Your administrator role cannot access this section.'))
    }
    next()
  }
}
