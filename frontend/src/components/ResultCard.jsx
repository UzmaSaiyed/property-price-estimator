import { useEffect, useState } from 'react'
import { formatArea, formatPrice, pricePerSqft, shortAreaType } from '../format.js'
import { clientSummary } from '../summary.js'

function RangeBar({ low, estimate, high }) {
  const position = ((estimate - low) / (high - low)) * 100
  return (
    <div className="range">
      <div className="range-track" role="img" aria-label={`Likely range ${formatPrice(low)} to ${formatPrice(high)}, estimate ${formatPrice(estimate)}`}>
        <div className="range-marker" style={{ left: `${position}%` }} />
      </div>
      <div className="range-labels">
        <div>
          <span className="range-value">{formatPrice(low)}</span>
          <span className="muted small">Low</span>
        </div>
        <div className="right">
          <span className="range-value">{formatPrice(high)}</span>
          <span className="muted small">High</span>
        </div>
      </div>
    </div>
  )
}

function lowConfidenceMessage(result) {
  if (result.locality_listings === 0) {
    return `“${result.locality}” isn’t in our listing data, so this estimate doesn’t account for its location. Treat it as a rough guide.`
  }
  return `We only have ${result.locality_listings} listing${result.locality_listings === 1 ? '' : 's'} from ${result.locality}, so the estimate leans on city-wide prices. Treat it as a rough guide.`
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text)
    return
  }
  // Fallback for browsers or pages without the Clipboard API.
  const area = document.createElement('textarea')
  area.value = text
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  const ok = document.execCommand('copy')
  area.remove()
  if (!ok) throw new Error('copy failed')
}

export default function ResultCard({ result, payload, amenityLabels, stale, updating }) {
  const [copyState, setCopyState] = useState('idle') // idle | copied | failed

  useEffect(() => {
    if (copyState === 'idle') return
    const timer = setTimeout(() => setCopyState('idle'), 2500)
    return () => clearTimeout(timer)
  }, [copyState])

  async function onCopy() {
    try {
      await copyText(clientSummary(payload, result, amenityLabels))
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  const { low_crore, high_crore } = result.price_range
  const assumed = result.assumed_amenities.length
  const totalAmenities = Object.keys(amenityLabels).length

  return (
    <section className={`panel result-card${updating ? ' is-updating' : ''}`} aria-live="polite" aria-busy={updating}>
      {stale && !updating && (
        <p className="notice notice-info">The form has changed since this estimate. Click “Estimate price” to update it.</p>
      )}

      <p className="eyebrow">Estimated asking price, based on late-2025 listings</p>
      <p className="price">{formatPrice(result.price_crore)}</p>
      <p className="muted">
        {payload.bedrooms} BHK in {result.locality} · {formatArea(payload.area_sqft)} {shortAreaType(payload.area_type)}
      </p>

      {result.low_confidence && (
        <div className="notice notice-warn" role="note">
          <strong>Low confidence.</strong> {lowConfidenceMessage(result)}
        </div>
      )}

      <div className="stats">
        <div className="stat">
          <span className="stat-label">Price per sq ft</span>
          <span className="stat-value">{pricePerSqft(result.price_crore, payload.area_sqft)}</span>
          <span className="muted small">on {shortAreaType(payload.area_type)} area</span>
        </div>
        <div className="stat stat-wide">
          <span className="stat-label">Likely range</span>
          <RangeBar low={low_crore} estimate={result.price_crore} high={high_crore} />
        </div>
      </div>

      <div className="result-footer">
        <p className="muted small">
          {assumed === totalAmenities
            ? 'No amenities selected, so all are assumed absent.'
            : assumed === 1
              ? 'The 1 amenity not selected is assumed absent.'
              : assumed > 1 && `The ${assumed} amenities not selected are assumed absent.`}
        </p>
        <button type="button" className="btn btn-secondary" onClick={onCopy}>
          {copyState === 'copied' ? '✓ Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy client summary'}
        </button>
      </div>
    </section>
  )
}
