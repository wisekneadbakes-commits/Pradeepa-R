import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { Alert, Button, Card, Field, Input } from '../components/ui'

export default function ResetPassword() {
  const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const nav = useNavigate()
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (pw.length < 8) { setErr('Use at least 8 characters'); return }
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) setErr(error.message); else nav('/')
  }
  return <div className="mx-auto mt-20 max-w-sm"><Card title="Set a new password">
    <form onSubmit={submit} className="space-y-3"><Alert>{err}</Alert>
      <Field label="New password"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Button>Save password</Button></form></Card></div>
}
