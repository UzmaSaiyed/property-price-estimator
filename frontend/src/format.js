const CRORE = 1e7

const number = (value, digits) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** ₹ lakh below 1 crore, ₹ crore from 1 crore up. Input is in crore. */
export function formatPrice(crore) {
  if (crore < 1) {
    const lakh = Math.round(crore * 1000) / 10 // one decimal place
    if (lakh < 100) {
      return `₹${lakh.toLocaleString('en-IN', { maximumFractionDigits: 1 })} lakh`
    }
  }
  return `₹${number(crore, 2)} crore`
}

/** Rupees per square foot, rounded to the nearest ₹100. */
export function pricePerSqft(crore, areaSqft) {
  const rupees = Math.round((crore * CRORE) / areaSqft / 100) * 100
  return `₹${rupees.toLocaleString('en-IN')}`
}

export const formatArea = (sqft) => `${Math.round(sqft).toLocaleString('en-IN')} sq ft`

/** "Super Built-up Area" -> "super built-up" */
export const shortAreaType = (areaType) => areaType.replace(/ Area$/, '').toLowerCase()

export function formatFloor(floor, totalFloors) {
  const has = (v) => v !== null && v !== undefined && v !== ''
  if (has(floor)) {
    const name = Number(floor) === 0 ? 'Ground floor' : `Floor ${floor}`
    return has(totalFloors) ? `${name} of ${totalFloors}` : name
  }
  return has(totalFloors) ? `${totalFloors}-storey building` : ''
}
