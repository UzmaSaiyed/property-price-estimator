/**
 * Reserved space for the chat assistant (not built yet).
 * The layout already gives it a column on wide screens; replace this
 * placeholder with the real panel later.
 */
export default function ChatPanel() {
  return (
    <aside className="chat-slot" aria-label="Assistant (coming soon)">
      <p className="chat-slot-title">Assistant</p>
      <p className="muted small">Coming soon: ask questions about an estimate.</p>
    </aside>
  )
}
