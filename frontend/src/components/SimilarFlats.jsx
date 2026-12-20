import { formatArea, formatFloor, formatPrice, pricePerSqft, shortAreaType } from '../format.js'

// Some listings say "ON REQUEST" instead of the society's name.
const societyName = (society) => (!society || society.toUpperCase() === 'ON REQUEST' ? '—' : society)

export default function SimilarFlats({ flats, locality }) {
  const others = flats.filter((flat) => !flat.same_locality).length

  return (
    <section className="panel">
      <div className="panel-header">
        <h2>Similar listings</h2>
        <p className="muted small">
          Closest by size, bedrooms and area type
          {others === 0 ? ` in ${locality}.` : others === flats.length ? ', from other localities.' : `, ${locality} first.`}
        </p>
      </div>
      <div className="table-wrap">
        <table className="similar-table">
          <thead>
            <tr>
              <th scope="col">Society</th>
              <th scope="col">Config</th>
              <th scope="col">Area</th>
              <th scope="col">Floor</th>
              <th scope="col" className="num">Price</th>
              <th scope="col" className="num">Per sq ft</th>
            </tr>
          </thead>
          <tbody>
            {flats.map((flat, i) => (
              <tr key={i}>
                <td>
                  <div className="society">{societyName(flat.society)}</div>
                  <div className="muted small">
                    {flat.locality}
                    {!flat.same_locality && <span className="tag">Other locality</span>}
                  </div>
                </td>
                <td>
                  {flat.bedrooms} BHK
                  <div className="muted small">{flat.bathrooms} bath</div>
                </td>
                <td>
                  {formatArea(flat.area_sqft)}
                  <div className="muted small">{shortAreaType(flat.area_type)}</div>
                </td>
                <td>
                  <span className="narrow-only">Floor </span>
                  {formatFloor(flat.floor, flat.total_floors).replace('Floor ', '') || '—'}
                </td>
                <td className="num strong">{formatPrice(flat.price_crore)}</td>
                <td className="num">
                  {pricePerSqft(flat.price_crore, flat.area_sqft)}
                  <span className="narrow-only muted small"> /sq ft</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
