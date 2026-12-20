import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import type { CompanySettings } from '../lib/types'
import { errMsg } from '../lib/format'
import { Alert, Button, Card, Field, Input, PageHeader, Select, Spinner, Textarea } from '../components/ui'

export default function SettingsPage() {
  const [s, setS] = useState<CompanySettings | null>(null); const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  useEffect(() => { supabase.from('company_settings').select('*').single().then(({ data }) => setS(data as CompanySettings)) }, [])
  async function save(e: FormEvent) {
    e.preventDefault(); if (!s) return
    const { error } = await supabase.from('company_settings').update({ company_name: s.company_name, address: s.address, gstin: s.gstin, fssai: s.fssai, pan: s.pan, phone: s.phone, email: s.email,
      cutoff_time: s.cutoff_time, cutoff_day_offset: s.cutoff_day_offset, auto_lock_at_cutoff: s.auto_lock_at_cutoff, order_no_prefix: s.order_no_prefix }).eq('id', true)
    setMsg(error ? { kind: 'error', text: errMsg(error) } : { kind: 'success', text: 'Settings saved' })
  }
  if (!s) return <Spinner />
  const set = (k: keyof CompanySettings) => (e: { target: { value: string } }) => setS({ ...s, [k]: e.target.value })
  return <>
    <PageHeader title="Settings" subtitle="Company details and order cutoff" />
    <form onSubmit={save} className="grid gap-4 lg:grid-cols-2">
      <Card title="Order cutoff (IST)"><div className="space-y-3">
        <Field label="Cutoff time"><Input type="time" value={s.cutoff_time.slice(0, 5)} onChange={set('cutoff_time')} /></Field>
        <Field label="Cutoff day" hint="Orders for a delivery date close at the cutoff time on this day">
          <Select value={s.cutoff_day_offset} onChange={(e) => setS({ ...s, cutoff_day_offset: Number(e.target.value) })}>
            <option value={0}>Same day as delivery</option><option value={1}>1 day before delivery</option><option value={2}>2 days before delivery</option></Select></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.auto_lock_at_cutoff} onChange={(e) => setS({ ...s, auto_lock_at_cutoff: e.target.checked })} />
          Lock orders automatically at cutoff (checked every 5 minutes)</label>
        <p className="text-xs text-stone-500">Individual customers can have their own cutoff time on their customer record.</p>
      </div></Card>
      <Card title="Company"><div className="space-y-3">
        <Field label="Company name"><Input value={s.company_name} onChange={set('company_name')} /></Field>
        <Field label="Address"><Textarea value={s.address ?? ''} onChange={set('address')} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="GSTIN"><Input value={s.gstin ?? ''} onChange={set('gstin')} /></Field><Field label="PAN"><Input value={s.pan ?? ''} onChange={set('pan')} /></Field>
          <Field label="FSSAI licence no."><Input value={s.fssai ?? ''} onChange={set('fssai')} /></Field><Field label="Phone"><Input value={s.phone ?? ''} onChange={set('phone')} /></Field>
          <Field label="Email"><Input value={s.email ?? ''} onChange={set('email')} /></Field><Field label="Order number prefix"><Input value={s.order_no_prefix} onChange={set('order_no_prefix')} /></Field>
        </div></div></Card>
      <div className="lg:col-span-2 flex items-center justify-end gap-3">{msg && <Alert kind={msg.kind}>{msg.text}</Alert>}<Button>Save settings</Button></div>
    </form>
  </>
}
