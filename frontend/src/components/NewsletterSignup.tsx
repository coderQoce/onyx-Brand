import { useState, type FormEvent } from 'react'
import { homepageContent } from '../config/homepage'
import { useSubscribeNewsletterMutation } from '../services/api'

interface NewsletterSignupProps {
  demoMode: boolean
}

function apiErrorMessage(error: unknown) {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data = error.data
    if (typeof data === 'object' && data !== null && 'error' in data) {
      const apiError = data.error
      if (typeof apiError === 'object' && apiError !== null && 'message' in apiError) {
        if (typeof apiError.message === 'string') return apiError.message
      }
    }
  }
  return homepageContent.newsletter.failure
}

export function NewsletterSignup({ demoMode }: NewsletterSignupProps) {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState<{ text: string; success: boolean } | null>(null)
  const [subscribe, { isLoading }] = useSubscribeNewsletterMutation()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage(null)

    if (demoMode) {
      setMessage({ text: homepageContent.newsletter.previewMessage, success: false })
      return
    }

    try {
      await subscribe({ email }).unwrap()
      setEmail('')
      setMessage({ text: homepageContent.newsletter.success, success: true })
    } catch (error) {
      setMessage({ text: apiErrorMessage(error), success: false })
    }
  }

  return (
    <section className="newsletter-section" id="newsletter">
      <div className="content-shell">
        <h2 className="display-heading">{homepageContent.newsletter.title}</h2>
        <p className="newsletter-description">{homepageContent.newsletter.description}</p>
        <form className="newsletter-form" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="newsletter-email">{homepageContent.newsletter.emailLabel}</label>
          <input
            autoComplete="email"
            id="newsletter-email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder={homepageContent.newsletter.placeholder}
            required
            type="email"
            value={email}
          />
          <button className="pill-button pill-button--dark" disabled={isLoading} type="submit">
            {isLoading ? homepageContent.newsletter.sending : homepageContent.newsletter.action}
          </button>
        </form>
        {message && (
          <p className={`newsletter-message ${message.success ? 'is-success' : 'is-error'}`} role="status">
            {message.text}
          </p>
        )}
      </div>
    </section>
  )
}
