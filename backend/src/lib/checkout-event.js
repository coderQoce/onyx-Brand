export function orderCompletionArguments(event) {
  if (event?.type !== 'checkout.session.completed') return null
  const session = event.data?.object
  if (!session?.id || !session.metadata?.user_id || session.amount_total == null) {
    throw new TypeError('The completed checkout session is missing required payment details.')
  }
  let shippingAddress
  let items
  try {
    shippingAddress = session.shipping_details
      ? { name: session.shipping_details.name, ...session.shipping_details.address }
      : JSON.parse(session.metadata.shipping_address)
    items = JSON.parse(session.metadata.items)
  } catch {
    throw new TypeError('The completed checkout session contains invalid order metadata.')
  }
  if (!shippingAddress || typeof shippingAddress !== 'object' || !Array.isArray(items) || items.length === 0) {
    throw new TypeError('The completed checkout session contains invalid order metadata.')
  }
  return {
    p_session_id: session.id,
    p_user_id: session.metadata.user_id,
    p_total: (Number(session.amount_total) / 100).toFixed(2),
    p_shipping_address: shippingAddress,
    p_items: items,
  }
}
