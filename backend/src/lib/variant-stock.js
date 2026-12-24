export function isVariantStockAvailable(variantStock, size, color, quantity) {
  if (variantStock == null) {
    return true
  }

  if (Array.isArray(variantStock) || typeof variantStock !== 'object') {
    return false
  }
  if (Object.keys(variantStock).length === 0) {
    return true
  }

  const stock = variantStock[`${size}::${color}`]
  return Number.isInteger(stock) && stock >= quantity
}
