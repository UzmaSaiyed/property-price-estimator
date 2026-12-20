// Talks to the FastAPI backend. The URL comes from VITE_API_URL, read at build time
// (frontend/.env locally, an environment variable on the host).
export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

// 90 s covers a free-tier backend waking up from sleep, and /chat, which the backend
// allows up to 45 s (several tool calls and a switch to the fallback model).
const TIMEOUT_MS = 90000

export class ApiError extends Error {
  /**
   * kind: 'offline' | 'validation' | 'server' | 'config' | 'rate_limit' | 'busy'
   * fieldErrors: { fieldName: message } for validation errors
   */
  constructor(kind, message, fieldErrors = {}) {
    super(message)
    this.kind = kind
    this.fieldErrors = fieldErrors
  }
}

async function request(path, { timeout = TIMEOUT_MS, ...options } = {}) {
  if (!API_URL) {
    throw new ApiError('config', 'The API address is not set. Set VITE_API_URL (in frontend/.env locally) and rebuild or restart the dev server.')
  }

  let response
  try {
    response = await fetch(API_URL + path, { ...options, signal: AbortSignal.timeout(timeout) })
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw new ApiError('offline', 'The request took too long. Try again in a moment.')
    }
    // Network failure, refused connection or CORS rejection.
    throw new ApiError('offline', `Can't reach the pricing service at ${API_URL}. Check that the backend is running.`)
  }

  // /chat errors: { detail: { code, message } }
  if (!response.ok && response.status !== 422) {
    const detail = (await response.json().catch(() => ({}))).detail
    if (detail && typeof detail === 'object' && !Array.isArray(detail) && detail.code) {
      throw chatError(response.status, detail)
    }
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

function chatError(status, { code, message }) {
  if (code === 'chat_limit') {
    return new ApiError('rate_limit', message || 'Too many messages. Wait a minute and try again.')
  }
  if (status === 429 || code === 'rate_limited') {
    return new ApiError('rate_limit', 'The assistant has hit its usage limit (Gemini free tier). Wait a minute and try again.')
  }
  if (code === 'busy') {
    return new ApiError('busy', message || 'The assistant is busy, please try again in a minute.')
  }
  if (code === 'missing_key') {
    return new ApiError('config', "The assistant isn't set up: add GEMINI_API_KEY to the project's .env file and restart the backend.")
  }
  if (code === 'bad_key') {
    return new ApiError('config', 'The Gemini API key was rejected. Check GEMINI_API_KEY in the project\'s .env file and restart the backend.')
  }
  return new ApiError('server', message || `The assistant ran into a problem (error ${status}). Try again in a moment.`)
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

/** messages: [{ role: 'user' | 'assistant', content }]; formEstimate: the /predict payload on screen, or null. */
export const sendChat = (messages, formEstimate) =>
  request('/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, form_estimate: formEstimate ?? null }),
  })
