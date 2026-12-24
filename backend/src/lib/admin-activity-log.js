import { supabase } from '../config/supabase.js'
import { databaseError } from './app-error.js'

export async function writeAdminActivityLog({
  actorId = null,
  action,
  entityType,
  entityId = null,
  details = {},
}) {
  const { error } = await supabase.from('admin_activity_log').insert({
    actor_id: actorId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
  })

  if (error) throw databaseError(error)
}
