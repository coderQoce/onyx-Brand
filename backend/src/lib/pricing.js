export function calculateLinePrice(price, discount, quantity) {
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(discount) || discount < 0 || discount > 100 || !Number.isInteger(quantity) || quantity < 1) {
    throw new TypeError('Invalid product price, discount, or quantity.')
  }
  return Math.round(price * (1 - discount / 100) * 100) * quantity
}
