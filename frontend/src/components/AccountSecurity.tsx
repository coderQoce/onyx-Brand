import { useState } from 'react'
import { useChangeEmailMutation, useChangePasswordMutation } from '../services/api'

function getError(reason: unknown, fallback: string) {
  if (typeof reason === 'object' && reason && 'data' in reason) {
    const message = (reason as { data?: { error?: { message?: unknown } } }).data?.error?.message
    if (typeof message === 'string') return message
  }
  return fallback
}

export function AccountSecurity() {
  const [changePassword, passwordState] = useChangePasswordMutation()
  const [changeEmail, emailState] = useChangeEmailMutation()
  const [passwordMessage, setPasswordMessage] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [emailMessage, setEmailMessage] = useState('')
  const [emailError, setEmailError] = useState('')

  return <section className="account-security-grid" aria-label="Sign-in and security settings">
    <form className="account-security-card" onSubmit={async (event) => {
      event.preventDefault(); setPasswordMessage(''); setPasswordError('')
      const formElement = event.currentTarget
      const form = new FormData(formElement)
      const currentPassword = String(form.get('currentPassword') ?? '')
      const newPassword = String(form.get('newPassword') ?? '')
      try {
        await changePassword({ currentPassword, newPassword }).unwrap()
        setPasswordMessage('Your password has been updated.')
        formElement.reset()
      } catch (reason) { setPasswordError(getError(reason, 'Password could not be updated. Please try again.')) }
    }}>
      <p className="eyebrow">SECURITY</p><h2 className="display-heading">CHANGE PASSWORD</h2>
      <label>Current password<input autoComplete="current-password" minLength={8} name="currentPassword" required type="password" /></label>
      <label>New password<input autoComplete="new-password" minLength={8} name="newPassword" required type="password" /></label>
      {passwordError && <p className="form-error" role="alert">{passwordError}</p>}{passwordMessage && <p className="auth-success" role="status">{passwordMessage}</p>}
      <button className="pill-button pill-button--dark" disabled={passwordState.isLoading}>{passwordState.isLoading ? 'SAVING…' : 'UPDATE PASSWORD'}</button>
    </form>
    <form className="account-security-card" onSubmit={async (event) => {
      event.preventDefault(); setEmailMessage(''); setEmailError('')
      const formElement = event.currentTarget
      const form = new FormData(formElement)
      try {
        const result = await changeEmail({ email: String(form.get('email') ?? ''), currentPassword: String(form.get('currentPassword') ?? '') }).unwrap()
        setEmailMessage(result.data.message)
        formElement.reset()
      } catch (reason) { setEmailError(getError(reason, 'Email could not be changed. Please try again.')) }
    }}>
      <p className="eyebrow">ACCOUNT DETAILS</p><h2 className="display-heading">CHANGE EMAIL</h2>
      <label>New email address<input autoComplete="email" name="email" required type="email" /></label>
      <label>Confirm with current password<input autoComplete="current-password" minLength={8} name="currentPassword" required type="password" /></label>
      {emailError && <p className="form-error" role="alert">{emailError}</p>}{emailMessage && <p className="auth-success" role="status">{emailMessage}</p>}
      <button className="pill-button pill-button--outline" disabled={emailState.isLoading}>{emailState.isLoading ? 'SENDING…' : 'REQUEST EMAIL CHANGE'}</button>
    </form>
  </section>
}
