import { supabase } from '../config/supabase.js'
import { env } from '../config/env.js'
import { AppError, databaseError } from './app-error.js'

export const defaultStorefrontSettings = {
  store: { storeName: 'ONYX', contactEmail: '', phone: '', address: '', logoUrl: '', socialLinks: { instagram: '', facebook: '', tiktok: '' }, footerText: '' },
  shipping: { countries: env.SHIPPING_COUNTRIES.split(',').map((country) => country.trim().toUpperCase()).filter(Boolean), rates: [], freeShippingThreshold: null, deliveryEstimate: { minDays: 3, maxDays: 7 } },
  tax: { currency: env.CURRENCY.toUpperCase(), rules: [] },
  maintenance: { enabled: false, message: 'We will be back shortly.' },
}

export async function readStorefrontSettings() {
  const { data, error } = await supabase.from('admin_settings').select('config').eq('id', true).maybeSingle()
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return defaultStorefrontSettings
    throw databaseError(error)
  }
  return data?.config ?? defaultStorefrontSettings
}

export async function requireStoreOpen(_request, _response, next) {
  try {
    const settings = await readStorefrontSettings()
    if (settings.maintenance?.enabled) {
      throw new AppError(503, 'STORE_MAINTENANCE', settings.maintenance.message || 'The ONYX store is temporarily unavailable.')
    }
    next()
  } catch (error) {
    next(error)
  }
}
