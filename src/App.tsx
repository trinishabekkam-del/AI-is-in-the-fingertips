import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'

const suggestions = [
  { icon: '🖼️', label: 'Create image' },
  { icon: '🎸', label: 'Create music' },
  { icon: '✨', label: 'Boost my day' },
  { icon: '📚', label: 'Help me learn' },
  { icon: '📄', label: 'Write anything' },
]

type ChatMessage = {
  id: string
  role: 'user' | 'model'
  text: string
}

function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [prompt, setPrompt] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim()

    if (!trimmed || isSending) {
      return
    }

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: trimmed,
    }

    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    setPrompt('')
    setError('')
    setIsSending(true)

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, text }) => ({ role, text })),
        }),
      })

      const data = (await response.json()) as { text?: string; error?: string }

      if (!response.ok) {
        throw new Error(data.error ?? 'Gemini did not respond.')
      }

      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: 'model',
          text: data.text?.trim() || 'I could not generate a response.',
        },
      ])
    } catch (sendError) {
      setError(
        sendError instanceof Error
          ? sendError.message
          : 'Something went wrong.',
      )
    } finally {
      setIsSending(false)
      textareaRef.current?.focus()
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void sendPrompt(prompt)
  }

  const handleSuggestion = (label: string) => {
    void sendPrompt(label)
  }

  return (
    <main className="chat-shell" aria-label="Gemini style chat">
      <header className="top-bar">
        <button className="icon-button menu-button" type="button" aria-label="Open menu">
          <span></span>
          <span></span>
          <span></span>
        </button>
        <div className="brand">Gemini</div>
        <button className="avatar" type="button" aria-label="Profile">
          p
        </button>
      </header>

      {messages.length === 0 ? (
        <section className="welcome" aria-labelledby="welcome-title">
          <p className="greeting">Hi</p>
          <h1 id="welcome-title">
            I'm ready to help you plan, study, bring ideas to life &amp; more.
          </h1>

          <div className="suggestions" aria-label="Prompt suggestions">
            {suggestions.map((item) => (
              <button
                className="suggestion-chip"
                type="button"
                key={item.label}
                onClick={() => handleSuggestion(item.label)}
                disabled={isSending}
              >
                <span aria-hidden="true">{item.icon}</span>
                {item.label}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="conversation" aria-live="polite">
          {messages.map((message) => (
            <article className={`message ${message.role}`} key={message.id}>
              {message.text}
            </article>
          ))}
          {isSending ? <article className="message model">Thinking...</article> : null}
          {error ? <p className="chat-error">{error}</p> : null}
        </section>
      )}

      <form className="prompt-box" aria-label="Ask Gemini prompt" onSubmit={handleSubmit}>
        <label className="prompt-label" htmlFor="prompt">
          Ask Gemini
        </label>
        <textarea
          id="prompt"
          ref={textareaRef}
          rows={1}
          aria-label="Ask Gemini"
          placeholder="Ask Gemini"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void sendPrompt(prompt)
            }
          }}
        />

        <div className="prompt-actions">
          <div className="left-actions">
            <button className="plain-action plus" type="button" aria-label="Add">
              +
            </button>
            <button className="plain-action tune" type="button" aria-label="Tools">
              <span></span>
              <span></span>
            </button>
          </div>

          <div className="right-actions">
            <button className="flash-button" type="button">
              Flash
            </button>
            <button className="round-action mic" type="button" aria-label="Voice input">
              <span></span>
            </button>
            <button
              className="round-action spark"
              type="submit"
              aria-label="Send prompt"
              disabled={isSending || !prompt.trim()}
            >
              ✦
            </button>
          </div>
        </div>
      </form>
    </main>
  )
}

export default App
