import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateLinePrice } from '../src/lib/pricing.js'
import { orderCompletionArguments } from '../src/lib/checkout-event.js'
import { isVariantStockAvailable } from '../src/lib/variant-stock.js'

test('prices line items from database values with a percentage discount', () => {
  assert.equal(calculateLinePrice(42, 10, 2), 7560)
  assert.equal(calculateLinePrice(19.99, 0, 1), 1999)
})

test('pricing rejects invalid quantities and discounts', () => {
  assert.throws(() => calculateLinePrice(20, 0, 0), TypeError)
  assert.throws(() => calculateLinePrice(20, 101, 1), TypeError)
})

test('variant stock supports legacy products and enforces configured size-colour quantities', () => {
  assert.equal(isVariantStockAvailable({}, 'M', 'Black', 2), true)
  assert.equal(isVariantStockAvailable({ 'M::Black': 2 }, 'M', 'Black', 2), true)
  assert.equal(isVariantStockAvailable({ 'M::Black': 1 }, 'M', 'Black', 2), false)
  assert.equal(isVariantStockAvailable({ 'M::Black': 2 }, 'L', 'Black', 1), false)
  assert.equal(isVariantStockAvailable([], 'M', 'Black', 1), false)
})

test('completed Stripe events become an idempotent database RPC payload', () => {
  const args = orderCompletionArguments({ type: 'checkout.session.completed', data: { object: {
    id: 'cs_test_123', amount_total: 8400,
    metadata: { user_id: 'user-1', shipping_address: '{"country":"US"}', items: '[{"product_id":"product-1","quantity":2}]' },
  } } })
  assert.deepEqual(args, {
    p_session_id: 'cs_test_123', p_user_id: 'user-1', p_total: '84.00',
    p_shipping_address: { country: 'US' }, p_items: [{ product_id: 'product-1', quantity: 2 }],
  })
  assert.equal(orderCompletionArguments({ type: 'payment_intent.created' }), null)
})

test('webhook rejects malformed order metadata', () => {
  assert.throws(() => orderCompletionArguments({ type: 'checkout.session.completed', data: { object: {
    id: 'cs_test_456', amount_total: 1, metadata: { user_id: 'user-1', items: 'bad', shipping_address: '{}' },
  } } }), /invalid order metadata/)
})
