// Talks to the FastAPI backend. The URL comes from VITE_API_URL in frontend/.env.
export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

const TIMEOUT_MS = 15000

export class ApiError extends Error {
  /**
   * kind: 'offline' | 'validation' | 'server' | 'config'
   * fieldErrors: { fieldName: message } for validation errors
   */
  constructor(kind, message, fieldErrors = {}) {
    super(message)
    this.kind = kind
    this.fieldErrors = fieldErrors
  }
}

async function request(path, options = {}) {
  if (!API_URL) {
    throw new ApiError('config', 'The API address is not set. Add VITE_API_URL to frontend/.env and restart the dev server.')
  }

  let response
  try {
    response = await fetch(API_URL + path, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    // Network failure, refused connection, CORS rejection or timeout.
    throw new ApiError('offline', `Can't reach the pricing service at ${API_URL}. Check that the backend is running.`)
  }

  if (response.status === 422) {
    const body = await response.json().catch(() => ({}))
    throw new ApiError('validation', 'Some details need fixing.', parseValidationErrors(body.detail))
  }
  if (!response.ok) {
    throw new ApiError('server', `The pricing service ran into a problem (error ${response.status}). Try again in a moment.`)
  }
  return response.json()
}

// FastAPI 422 detail: [{ loc: ['body', 'area_sqft'], msg: '...' }, ...]
function parseValidationErrors(detail) {
  const errors = {}
  if (!Array.isArray(detail)) return { _form: 'The details were rejected by the pricing service.' }
  for (const item of detail) {
    const field = item.loc?.[1] ?? '_form'
    const key = field === 'amenities' ? 'amenities' : String(field)
    const message = String(item.msg || 'Invalid value').replace(/^Value error, /, '')
    if (!errors[key]) errors[key] = message.charAt(0).toUpperCase() + message.slice(1)
  }
  return errors
}

export const getOptions = () => request('/options')

export const predictPrice = (payload) =>
  request('/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
