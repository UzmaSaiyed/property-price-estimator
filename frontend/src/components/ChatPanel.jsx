import { useEffect, useRef, useState } from 'react'
import { ApiError, sendChat } from '../api.js'

const EXAMPLES = [
  { text: 'What’s this flat worth?', needsForm: true },
  { text: 'Compare a 2 BHK, 2 bath, 650 sq ft carpet flat in Andheri West and Powai' },
  { text: 'Show similar flats to a 3 BHK, 3 bath, 1,200 sq ft built-up flat in Juhu' },
]

const ERROR_TITLES = {
  rate_limit: 'Usage limit reached.',
  config: 'Assistant not set up.',
  busy: null, // the message says it all
}

// The model is asked for plain text; drop any stray markdown bold markers.
const plain = (text) => text.replace(/\*\*(.+?)\*\*/g, '$1')

/**
 * Chat with the Gemini assistant. Prices in replies come from the backend's tools.
 * formEstimate: the /predict payload of the estimate on screen (or null), so
 * "this flat" refers to it.
 */
export default function ChatPanel({ formEstimate }) {
  const [messages, setMessages] = useState([]) // [{ role: 'user' | 'assistant', content }]
  const [input, setInput] = useState('')
  const [status, setStatus] = useState('idle') // idle | loading | error
  const [error, setError] = useState(null) // { kind, message }
  const listRef = useRef(null)
  const inputRef = useRef(null)

  const loading = status === 'loading'
  const errorTitle = error && (error.kind in ERROR_TITLES ? ERROR_TITLES[error.kind] : 'Couldn’t get a reply.')

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, status])

  async function send(history) {
    setStatus('loading')
    setError(null)
    try {
      // The backend accepts up to 40 messages; older ones are dropped.
      const { reply } = await sendChat(history.slice(-40), formEstimate)
      setMessages([...history, { role: 'assistant', content: reply }])
      setStatus('idle')
    } catch (err) {
      setError(
        err instanceof ApiError
          ? { kind: err.kind, message: err.message }
          : { kind: 'server', message: 'Something went wrong. Please try again.' },
      )
      setStatus('error')
    }
  }

  function ask(text) {
    const content = text.trim()
    if (!content || loading) return
    // A failed question that is still last gets replaced, so history never has two user turns in a row.
    const base = status === 'error' && messages.at(-1)?.role === 'user' ? messages.slice(0, -1) : messages
    const history = [...base, { role: 'user', content }]
    setMessages(history)
    setInput('')
    send(history)
  }

  function onSubmit(event) {
    event.preventDefault()
    ask(input)
  }

  function onKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      ask(input)
    }
  }

  function clear() {
    setMessages([])
    setStatus('idle')
    setError(null)
    inputRef.current?.focus()
  }

  return (
    <aside className="panel chat-panel" aria-label="Assistant">
      <div className="chat-header">
        <div>
          <h2>Assistant</h2>
          <p className="muted small">Ask about Mumbai flat prices. Answers use our price model.</p>
        </div>
        {messages.length > 0 && (
          <button type="button" className="btn btn-secondary btn-small" onClick={clear} disabled={loading}>
            Clear
          </button>
        )}
      </div>

      <div className="chat-messages" ref={listRef} aria-live="polite" aria-busy={loading}>
        {messages.length === 0 && (
          <div className="chat-examples">
            <p className="muted small">Try asking:</p>
            {EXAMPLES.map(({ text, needsForm }) => {
              const disabled = loading || (needsForm && !formEstimate)
              return (
                <button
                  key={text}
                  type="button"
                  className="chat-example"
                  onClick={() => ask(text)}
                  disabled={disabled}
                  title={needsForm && !formEstimate ? 'Get an estimate with the form first' : undefined}
                >
                  {text}
                </button>
              )
            })}
          </div>
        )}

        {messages.map((message, index) => (
          <div key={index} className={`chat-bubble chat-${message.role}`}>
            <span className="visually-hidden">{message.role === 'user' ? 'You:' : 'Assistant:'}</span>
            {message.role === 'assistant' ? plain(message.content) : message.content}
          </div>
        ))}

        {loading && (
          <div className="chat-bubble chat-assistant chat-thinking" role="status">
            <span className="dots" aria-hidden="true"><span /><span /><span /></span>
            Thinking…
          </div>
        )}
      </div>

      {status === 'error' && error && (
        <div className="notice notice-error chat-error" role="alert">
          <span>
            {errorTitle && <><strong>{errorTitle}</strong>{' '}</>}
            {error.message}
          </span>
          {messages.at(-1)?.role === 'user' && (
            <button type="button" className="btn btn-secondary btn-small" onClick={() => send(messages)}>
              Retry
            </button>
          )}
        </div>
      )}

      <form className="chat-form" onSubmit={onSubmit}>
        <label htmlFor="chat-input" className="visually-hidden">Message the assistant</label>
        <textarea
          id="chat-input"
          ref={inputRef}
          rows={2}
          value={input}
          maxLength={4000}
          placeholder="Ask a question…"
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          disabled={loading}
        />
        <button type="submit" className="btn btn-primary" disabled={loading || !input.trim()}>
          Send
        </button>
      </form>
    </aside>
  )
}
