import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Download } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { CUSTOMER_TYPE_LABEL, type Customer, type CustomerType } from '../lib/types'
import { errMsg } from '../lib/format'
import { exportXlsx } from '../lib/export'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea } from '../components/ui'

export const emptyCustomer: Partial<Customer> = { customer_type: 'company_counter', is_active: true }

export function CustomerForm({ initial, onSaved }: { initial: Partial<Customer>; onSaved: (c: Customer) => void }) {
  const [f, setF] = useState<Partial<Customer>>(initial)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const set = (k: keyof Customer) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value || null })
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const payload = {
      customer_code: f.customer_code?.trim(), name: f.name?.trim(), customer_type: f.customer_type,
      contact_person: f.contact_person, mobile: f.mobile, email: f.email, billing_address: f.billing_address,
      delivery_address: f.delivery_address, gstin: f.gstin ? f.gstin.toUpperCase().trim() : null,
      payment_terms: f.payment_terms, route: f.route, cutoff_time_override: f.cutoff_time_override || null,
      is_active: f.is_active ?? true,
    }
    const q = f.id ? supabase.from('customers').update(payload).eq('id', f.id) : supabase.from('customers').insert(payload)
    const { data, error } = await q.select().single()
    setBusy(false)
    if (error) setErr(errMsg(error)); else onSaved(data as Customer)
  }
  return <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
    <div className="sm:col-span-2"><Alert>{err}</Alert></div>
    <Field label="Customer code *"><Input required value={f.customer_code ?? ''} onChange={set('customer_code')} /></Field>
    <Field label="Customer name *"><Input required value={f.name ?? ''} onChange={set('name')} /></Field>
    <Field label="Customer type *"><Select value={f.customer_type} onChange={(e) => setF({ ...f, customer_type: e.target.value as CustomerType })}>
      {Object.entries(CUSTOMER_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
    <Field label="Contact person"><Input value={f.contact_person ?? ''} onChange={set('contact_person')} /></Field>
    <Field label="Mobile"><Input value={f.mobile ?? ''} onChange={set('mobile')} pattern="[0-9+ -]{8,15}" /></Field>
    <Field label="Email"><Input type="email" value={f.email ?? ''} onChange={set('email')} /></Field>
    <Field label="Billing address"><Textarea value={f.billing_address ?? ''} onChange={set('billing_address')} /></Field>
    <Field label="Delivery address"><Textarea value={f.delivery_address ?? ''} onChange={set('delivery_address')} /></Field>
    <Field label="GSTIN (optional)" hint="15 characters, e.g. 29ABCDE1234F1Z5"><Input value={f.gstin ?? ''} onChange={set('gstin')} maxLength={15} /></Field>
    <Field label="Payment terms"><Input value={f.payment_terms ?? ''} onChange={set('payment_terms')} placeholder="e.g. 15 days credit" /></Field>
    <Field label="Route / zone"><Input value={f.route ?? ''} onChange={set('route')} /></Field>
    <Field label="Cutoff override (optional)" hint="Leave blank to use the company cutoff"><Input type="time" value={f.cutoff_time_override?.slice(0, 5) ?? ''} onChange={set('cutoff_time_override')} /></Field>
    <Field label="Status"><Select value={f.is_active ? '1' : '0'} onChange={(e) => setF({ ...f, is_active: e.target.value === '1' })}>
      <option value="1">Active</option><option value="0">Inactive</option></Select></Field>
    <div className="flex justify-end sm:col-span-2"><Button disabled={busy}>{busy ? 'Saving…' : 'Save customer'}</Button></div>
  </form>
}

export default function Customers() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'super_admin'
  const [rows, setRows] = useState<Customer[] | null>(null)
  const [q, setQ] = useState(''); const [type, setType] = useState(''); const [status, setStatus] = useState('active')
  const [editing, setEditing] = useState<Partial<Customer> | null>(null)

  const load = () => supabase.from('customers').select('*').order('name').then(({ data }) => setRows((data as Customer[]) ?? []))
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => (rows ?? []).filter((c) =>
    (!q || `${c.name} ${c.customer_code} ${c.contact_person ?? ''} ${c.mobile ?? ''}`.toLowerCase().includes(q.toLowerCase())) &&
    (!type || c.customer_type === type) &&
    (status === 'all' || (status === 'active') === c.is_active)), [rows, q, type, status])

  return <>
    <PageHeader title="Customers" subtitle={`${rows?.filter((r) => r.is_active).length ?? 0} active customers / counters`} actions={<>
      <Button variant="secondary" onClick={() => exportXlsx('customers', { Customers: filtered.map((c) => ({
        Code: c.customer_code, Name: c.name, Type: CUSTOMER_TYPE_LABEL[c.customer_type], Contact: c.contact_person, Mobile: c.mobile,
        Email: c.email, GSTIN: c.gstin, 'Payment terms': c.payment_terms, Route: c.route, 'Delivery address': c.delivery_address,
        Status: c.is_active ? 'Active' : 'Inactive' })) })}><Download size={15} />Excel</Button>
      {isAdmin && <Button onClick={() => setEditing(emptyCustomer)}><Plus size={16} />Add customer</Button>}
    </>} />
    <Card>
      <div className="mb-3 flex flex-wrap gap-2">
        <Input placeholder="Search name, code, contact, mobile…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={type} onChange={(e) => setType(e.target.value)} className="w-auto"><option value="">All types</option>
          {Object.entries(CUSTOMER_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
          <option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></Select>
      </div>
      {!rows ? <Spinner /> : <Table head={['Code', 'Name', 'Type', 'Contact', 'Mobile', 'Payment terms', 'Status', '']} empty={!filtered.length}>
        {filtered.map((c) => <tr key={c.id} className="hover:bg-stone-50">
          <Td className="font-mono text-xs">{c.customer_code}</Td>
          <Td><Link to={`/customers/${c.id}`} className="font-medium text-brand-700 hover:underline">{c.name}</Link></Td>
          <Td>{CUSTOMER_TYPE_LABEL[c.customer_type]}</Td><Td>{c.contact_person}</Td><Td>{c.mobile}</Td><Td>{c.payment_terms}</Td>
          <Td>{c.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}</Td>
          <Td>{isAdmin && <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>Edit</Button>}</Td>
        </tr>)}
      </Table>}
    </Card>
    <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit customer' : 'Add customer'} wide>
      {editing && <CustomerForm initial={editing} onSaved={() => { setEditing(null); load() }} />}
    </Modal>
  </>
}
