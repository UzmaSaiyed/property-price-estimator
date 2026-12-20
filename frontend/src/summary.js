import { formatArea, formatFloor, formatPrice, pricePerSqft, shortAreaType } from './format.js'

/** Short plain-text summary an agent can paste into a message to a client. */
export function clientSummary(payload, result, amenityLabels) {
  const p = payload
  const lines = [`${p.bedrooms} BHK flat in ${result.locality}, Mumbai`]

  lines.push(`• ${formatArea(p.area_sqft)} ${shortAreaType(p.area_type)} area · ${p.bathrooms} bathroom${p.bathrooms > 1 ? 's' : ''}`)

  const extras = [
    formatFloor(p.floor, p.total_floors),
    p.facing && `${p.facing} facing`,
    p.property_age && (p.property_age === 'Under Construction' ? 'Under construction' : p.property_age.replace(' Year Old', ' years old')),
  ].filter(Boolean)
  if (extras.length) lines.push(`• ${extras.join(' · ')}`)

  const amenities = Object.keys(p.amenities || {})
    .filter((key) => p.amenities[key])
    .map((key) => amenityLabels[key] || key)
  if (amenities.length) lines.push(`• Amenities: ${amenities.join(', ')}`)

  const { low_crore, high_crore } = result.price_range
  lines.push(
    '',
    `Estimated asking price: ${formatPrice(result.price_crore)} (about ${pricePerSqft(result.price_crore, p.area_sqft)} per sq ft)`,
    `Likely range: ${formatPrice(low_crore)} – ${formatPrice(high_crore)}`,
  )

  if (result.low_confidence) {
    lines.push('', 'Note: there is limited listing data for this locality, so treat this as a rough guide.')
  }
  if (result.size_warning) lines.push('', `Note: ${result.size_warning}`)
  lines.push('', 'Estimated asking price, based on late-2025 listings. Not a formal valuation.')

  return lines.join('\n')
}
