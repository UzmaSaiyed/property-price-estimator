import { useEffect, useMemo, useState } from 'react'
import { ApiError, getOptions, predictPrice } from './api.js'
import { EMPTY_FORM, MORE_DETAIL_FIELDS, amenityDefaults, buildPayload, validate } from './form.js'
import PredictForm from './components/PredictForm.jsx'
import ResultCard from './components/ResultCard.jsx'
import SimilarFlats from './components/SimilarFlats.jsx'
import ChatPanel from './components/ChatPanel.jsx'

// Order used to focus the first field with an error.
const FIELD_ORDER = ['locality', 'bedrooms', 'bathrooms', 'area_sqft', 'area_type', 'property_age', 'facing', 'floor', 'total_floors']

const errorMessage = (error) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'

// Fetch the form choices; resolves to the next `options` state, never rejects.
const loadOptions = () =>
  getOptions().then(
    (data) => ({ status: 'ready', data, error: null }),
    (error) => ({ status: 'error', data: null, error: errorMessage(error) }),
  )

// Which typical amenities apply to a locality: its own if it is in the data
// (matched ignoring case), otherwise the city-wide ones. `key` says which set it is.
const CITY_WIDE = '__city__'
function typicalFor(data, locality) {
  const query = locality.trim().toLowerCase()
  const name = data.localities.find((l) => l.toLowerCase() === query)
  return name
    ? { key: name, amenities: data.typical_amenities[name] ?? data.city_typical_amenities }
    : { key: CITY_WIDE, amenities: data.city_typical_amenities }
}

export default function App() {
  const [options, setOptions] = useState({ status: 'loading', data: null, error: null })
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [moreOpen, setMoreOpen] = useState(false)
  // Which locality's typical amenities are currently pre-ticked (null until options load).
  const [amenityDefaultsFor, setAmenityDefaultsFor] = useState(null)
  // payload is the request the current result was made from.
  const [prediction, setPrediction] = useState({ status: 'idle', result: null, payload: null, error: null })

  useEffect(() => {
    let cancelled = false
    loadOptions().then((state) => {
      if (!cancelled) onOptionsLoaded(state)
    })
    return () => {
      cancelled = true
    }
  }, [])

  function onOptionsLoaded(state) {
    setOptions(state)
    // The form is disabled until the options load, so no locality has been entered yet:
    // start with the city-wide typical amenities.
    if (state.data) {
      setAmenityDefaultsFor(CITY_WIDE)
      setForm((current) => ({ ...current, amenities: amenityDefaults(state.data.amenities, state.data.city_typical_amenities) }))
    }
  }

  function retryOptions() {
    setOptions({ status: 'loading', data: null, error: null })
    loadOptions().then(onOptionsLoaded)
  }

  const amenityLabels = useMemo(
    () => Object.fromEntries((options.data?.amenities ?? []).map(({ key, label }) => [key, label])),
    [options.data],
  )

  function clearError(name) {
    setErrors((current) => {
      if (!current[name]) return current
      const next = { ...current }
      delete next[name]
      return next
    })
    setFormError(null)
  }

  function onFieldChange(name, value) {
    setForm((current) => ({ ...current, [name]: value }))
    clearError(name)
    // Pre-tick the typical amenities when the locality changes to a different one.
    // Ticks the agent changed are kept while it stays the same locality.
    if (name === 'locality' && options.data) {
      const typical = typicalFor(options.data, value)
      if (typical.key !== amenityDefaultsFor) {
        setAmenityDefaultsFor(typical.key)
        setForm((current) => ({ ...current, amenities: amenityDefaults(options.data.amenities, typical.amenities) }))
        clearError('amenities')
      }
    }
    if (name === 'floor') clearError('total_floors')
    if (name === 'total_floors') clearError('floor')
  }

  function onAmenityChange(key, checked) {
    setForm((current) => ({ ...current, amenities: { ...current.amenities, [key]: checked } }))
    clearError('amenities')
  }

  function showErrors(fieldErrors, message) {
    setErrors(fieldErrors)
    setFormError(message)
    // Open "More details" if one of its fields has an error, so the agent can see it.
    if (MORE_DETAIL_FIELDS.some((field) => fieldErrors[field])) setMoreOpen(true)
    const first = FIELD_ORDER.find((field) => fieldErrors[field])
    if (first) setTimeout(() => document.getElementById(first)?.focus(), 0)
  }

  async function runPrediction(payload) {
    setPrediction((p) => ({ ...p, status: 'loading', error: null }))
    try {
      const result = await predictPrice(payload)
      setPrediction({ status: 'success', result, payload, error: null })
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'validation') {
        const { _form, ...fieldErrors } = error.fieldErrors
        showErrors(fieldErrors, _form || 'Please fix the highlighted fields.')
        setPrediction((p) => ({ ...p, status: p.result ? 'success' : 'idle' }))
      } else {
        setPrediction((p) => ({ ...p, status: 'error', error: errorMessage(error), failedPayload: payload }))
      }
    }
  }

  function onSubmit(event) {
    event.preventDefault()
    const found = validate(form)
    if (Object.keys(found).length) {
      showErrors(found, 'Please fix the highlighted fields.')
      return
    }
    setErrors({})
    setFormError(null)
    runPrediction(buildPayload(form))
  }

  const loading = prediction.status === 'loading'
  const { result } = prediction
  const stale = Boolean(result) && JSON.stringify(buildPayload(form)) !== JSON.stringify(prediction.payload)

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <img src="/favicon.svg" alt="" width="28" height="28" />
          <div>
            <h1>Mumbai Flat Price Estimator</h1>
            <p className="muted small">Estimated asking prices for residential flats</p>
          </div>
        </div>
      </header>

      {options.status === 'error' && (
        <div className="banner banner-error" role="alert">
          <span><strong>Couldn’t load the form.</strong> {options.error}</span>
          <button type="button" className="btn btn-secondary btn-small" onClick={retryOptions}>Retry</button>
        </div>
      )}

      <main className="layout">
        <div className="col-form">
          <PredictForm
            options={options.data}
            optionsFailed={options.status === 'error'}
            form={form}
            errors={errors}
            formError={formError}
            loading={loading}
            moreOpen={moreOpen}
            onMoreToggle={setMoreOpen}
            onFieldChange={onFieldChange}
            onAmenityChange={onAmenityChange}
            onSubmit={onSubmit}
          />
        </div>

        <div className="col-result">
          {prediction.status === 'error' && (
            <div className="banner banner-error" role="alert">
              <span><strong>Couldn’t get an estimate.</strong> {prediction.error}</span>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => runPrediction(prediction.failedPayload)}>
                Try again
              </button>
            </div>
          )}

          {result ? (
            <>
              <ResultCard
                result={result}
                payload={prediction.payload}
                amenityLabels={amenityLabels}
                stale={stale}
                updating={loading}
              />
              <SimilarFlats flats={result.similar_flats} locality={result.locality} />
            </>
          ) : loading ? (
            <section className="panel result-skeleton" aria-busy="true" aria-label="Loading estimate">
              <div className="skeleton line short" />
              <div className="skeleton line big" />
              <div className="skeleton line" />
              <div className="skeleton block" />
            </section>
          ) : (
            prediction.status !== 'error' && (
              <section className="panel empty-state">
                <h2>No estimate yet</h2>
                <p className="muted">
                  Enter the flat’s locality, bedrooms, bathrooms and area, then click <strong>Estimate price</strong>.
                  You’ll get the estimated asking price, a likely range and similar listings.
                </p>
              </section>
            )
          )}
        </div>

        <ChatPanel formEstimate={prediction.status === 'success' && !stale ? prediction.payload : null} />
      </main>
    </div>
  )
}
