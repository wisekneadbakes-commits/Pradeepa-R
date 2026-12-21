import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Alert, Button, Field, Input } from '../components/ui'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setInfo(''); setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.toLowerCase(), password })
    setBusy(false)
    if (error) setErr(error.message)
  }
  async function forgot() {
    setErr(''); setInfo('')
    if (!email) { setErr('Enter your email first'); return }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` })
    if (error) setErr(/rate limit/i.test(error.message) ? 'Too many reset emails were sent. Please wait an hour, or ask your admin to reset your password.' : error.message); else setInfo('Password reset link sent if the account exists.')
  }

  return <div className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-4">
    <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-stone-200 bg-white p-7 shadow-lg">
      <div className="text-center">
        <div className="mx-auto mb-2 grid h-12 w-12 place-items-center rounded-xl bg-brand-500 text-xl font-bold text-white">C</div>
        <h1 className="text-lg font-semibold">CRAEV OrderHub</h1>
        <p className="text-sm text-stone-500">Sign in with your authorised account</p>
      </div>
      <Alert>{err}</Alert>
      <Alert kind="success">{info}</Alert>
      <Field label="Email"><Input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value.trim())} /></Field>
      <Field label="Password"><Input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      <Button className="w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      <button type="button" onClick={forgot} className="w-full text-center text-xs text-brand-700 hover:underline">Forgot password?</button>
    </form>
  </div>
}
