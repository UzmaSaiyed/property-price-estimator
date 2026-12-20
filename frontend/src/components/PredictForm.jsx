import LocalityCombobox from './LocalityCombobox.jsx'

const COUNTS = Array.from({ length: 10 }, (_, i) => i + 1)

function Field({ id, label, required, error, children }) {
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>
        {label}
        {required && <span className="required" aria-hidden="true"> *</span>}
      </label>
      {children}
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  )
}

export default function PredictForm({ options, optionsFailed, form, errors, formError, loading, moreOpen, onMoreToggle, onFieldChange, onAmenityChange, onSubmit }) {
  const ready = Boolean(options)

  const tickedCount = Object.values(form.amenities).filter(Boolean).length
  const bind = (name) => ({
    id: name,
    name,
    value: form[name],
    disabled: !ready,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
    onChange: (event) => onFieldChange(name, event.target.value),
  })

  return (
    <form className="panel form-panel" onSubmit={onSubmit} noValidate>
      <div className="panel-header">
        <h2>Flat details</h2>
        <p className="muted">Fields marked * are required.</p>
      </div>

      <Field id="locality" label="Locality" required error={errors.locality}>
        <LocalityCombobox
          id="locality"
          localities={options?.localities ?? []}
          value={form.locality}
          error={errors.locality}
          disabled={!ready}
          unavailable={optionsFailed}
          onChange={(value) => onFieldChange('locality', value)}
        />
      </Field>

      <div className="field-row">
        <Field id="bedrooms" label="Bedrooms" required error={errors.bedrooms}>
          <select {...bind('bedrooms')}>
            <option value="">Select</option>
            {COUNTS.map((n) => <option key={n} value={n}>{n} BHK</option>)}
          </select>
        </Field>
        <Field id="bathrooms" label="Bathrooms" required error={errors.bathrooms}>
          <select {...bind('bathrooms')}>
            <option value="">Select</option>
            {COUNTS.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </Field>
      </div>

      <div className="field-row">
        <Field id="area_sqft" label="Area (sq ft)" required error={errors.area_sqft}>
          <input {...bind('area_sqft')} type="number" inputMode="numeric" min="100" max="20000" placeholder="e.g. 850" />
        </Field>
        <Field id="area_type" label="Area type" required error={errors.area_type}>
          <select {...bind('area_type')}>
            <option value="">Select</option>
            {options?.area_types.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </Field>
      </div>

      <details className="more-details" open={moreOpen} onToggle={(event) => onMoreToggle(event.currentTarget.open)}>
        <summary>
          More details
          <span className="muted small"> · optional, improves the estimate</span>
        </summary>

        <div className="more-body">
          <div className="field-row">
            <Field id="property_age" label="Property age" error={errors.property_age}>
              <select {...bind('property_age')}>
                <option value="">Not specified</option>
                {options?.property_ages.map((age) => <option key={age} value={age}>{age}</option>)}
              </select>
            </Field>
            <Field id="facing" label="Facing" error={errors.facing}>
              <select {...bind('facing')}>
                <option value="">Not specified</option>
                {options?.facings.map((facing) => <option key={facing} value={facing}>{facing}</option>)}
              </select>
            </Field>
          </div>

          <div className="field-row">
            <Field id="floor" label="Floor" error={errors.floor}>
              <input {...bind('floor')} type="number" inputMode="numeric" min="0" max="150" placeholder="0 = ground" />
            </Field>
            <Field id="total_floors" label="Total floors" error={errors.total_floors}>
              <input {...bind('total_floors')} type="number" inputMode="numeric" min="1" max="150" placeholder="e.g. 20" />
            </Field>
          </div>

          <fieldset className="amenities">
            <legend>
              Amenities
              <span className="muted small"> · {tickedCount ? `${tickedCount} selected` : 'unticked ones count as absent'}</span>
            </legend>
            <div className="amenity-grid">
              {options?.amenities.map(({ key, label }) => (
                <label key={key} className="checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(form.amenities[key])}
                    onChange={(event) => onAmenityChange(key, event.target.checked)}
                  />
                  {label}
                </label>
              ))}
            </div>
            {errors.amenities && <p className="field-error">{errors.amenities}</p>}
          </fieldset>
        </div>
      </details>

      {formError && <p className="form-error" role="alert">{formError}</p>}

      <button type="submit" className="btn btn-primary btn-block" disabled={!ready || loading}>
        {loading ? <><span className="spinner" aria-hidden="true" /> Estimating…</> : 'Estimate price'}
      </button>
    </form>
  )
}
