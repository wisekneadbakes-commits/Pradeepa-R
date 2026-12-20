import { useEffect, useMemo, useState } from 'react'
import { Download, Lock, Plus, Unlock, CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { STATUS_LABEL, type CatalogItem, type Customer, type Order, type OrderItem, type OrderStatus } from '../lib/types'
import { errMsg, istDateTime, istToday, money, prettyDate, qty, shiftDate } from '../lib/format'
import { exportCsv, exportXlsx } from '../lib/export'
import { DateRange } from '../components/DateRange'
import { Alert, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, StatusBadge, Table, Td, Textarea } from '../components/ui'

export default function Orders() {
  const { profile } = useAuth(); const isAdmin = profile?.role === 'super_admin'
  const [range, setRange] = useState({ from: istToday(), to: istToday() })
  const [rows, setRows] = useState<Order[] | null>(null)
  const [status, setStatus] = useState(''); const [q, setQ] = useState('')
  const [open, setOpen] = useState<Order | null>(null); const [creating, setCreating] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [lockDate, setLockDate] = useState(shiftDate(istToday(), 1))

  const load = () => supabase.from('orders').select('*, customers(name,customer_code,customer_type,route,delivery_address)')
    .gte('delivery_date', range.from).lte('delivery_date', range.to).order('delivery_date', { ascending: false }).order('created_at', { ascending: false })
    .then(({ data }) => setRows((data as Order[]) ?? []))
  useEffect(() => { load() }, [range]) // eslint-disable-line

  const filtered = useMemo(() => (rows ?? []).filter((o) => (!status || o.status === status) &&
    (!q || `${o.order_no} ${o.customers?.name} ${o.customers?.customer_code}`.toLowerCase().includes(q.toLowerCase()))), [rows, status, q])
  const total = filtered.reduce((s, o) => s + Number(o.total), 0)

  async function rpc(fn: string, args: Record<string, unknown>, ok: string) {
    const { error } = await supabase.rpc(fn, args)
    setMsg(error ? { kind: 'error', text: errMsg(error) } : { kind: 'success', text: ok }); load()
  }

  const exportRows = () => filtered.map((o) => ({ 'Order no': o.order_no, 'Delivery date': o.delivery_date, Customer: o.customers?.name,
    Code: o.customers?.customer_code, Status: STATUS_LABEL[o.status], Subtotal: Number(o.subtotal), GST: Number(o.tax_total), Total: Number(o.total),
    Submitted: istDateTime(o.submitted_at), 'Invoice ref': o.invoice_ref ?? '' }))

  async function exportDetailed() {
    const ids = filtered.map((o) => o.id); if (!ids.length) return
    const { data } = await supabase.from('order_items').select('*, products(name,sku,uom), orders!inner(order_no,delivery_date,customers(name,customer_code))').in('order_id', ids)
    type R = OrderItem & { orders: { order_no: string; delivery_date: string; customers: { name: string; customer_code: string } } }
    exportXlsx(`orders_${range.from}_${range.to}`, { Orders: exportRows(), Lines: ((data as R[]) ?? []).map((i) => ({ 'Order no': i.orders.order_no,
      'Delivery date': i.orders.delivery_date, Customer: i.orders.customers.name, SKU: i.products?.sku, Product: i.products?.name, UOM: i.products?.uom,
      Qty: Number(i.quantity), Rate: Number(i.unit_price), 'GST %': Number(i.gst_rate), Amount: Number(i.line_total) })) })
  }

  return <>
    <PageHeader title="Orders" subtitle={`${filtered.length} orders · ${money(total)}`} actions={<>
      <Button variant="secondary" onClick={() => exportCsv(`orders_${range.from}_${range.to}`, exportRows())}><Download size={15} />CSV</Button>
      <Button variant="secondary" onClick={exportDetailed}><Download size={15} />Excel</Button>
      {isAdmin && <Button onClick={() => setCreating(true)}><Plus size={16} />New order</Button>}
    </>} />
    {msg && <div className="mb-3"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
    {isAdmin && <Card className="mb-4"><div className="flex flex-wrap items-end gap-2">
      <Field label="Lock all pending/confirmed orders for delivery date"><Input type="date" value={lockDate} onChange={(e) => setLockDate(e.target.value)} className="w-auto" /></Field>
      <Button variant="secondary" onClick={() => confirm(`Lock all orders for ${prettyDate(lockDate)}?`) && rpc('lock_orders_for_date', { p_date: lockDate }, `Orders for ${prettyDate(lockDate)} locked`)}><Lock size={15} />Lock orders</Button>
      <p className="text-xs text-stone-500">Orders also lock automatically at cutoff.</p>
    </div></Card>}
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <DateRange value={range} onChange={setRange} />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto"><option value="">All statuses</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Input placeholder="Search order no or customer…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
      </div>
      {!rows ? <Spinner /> : <Table head={['Order no', 'Delivery', 'Customer', 'Status', 'Total', 'Submitted', '']} empty={!filtered.length}>
        {filtered.map((o) => <tr key={o.id} className="hover:bg-stone-50">
          <Td className="font-mono text-xs"><button className="text-brand-700 hover:underline" onClick={() => setOpen(o)}>{o.order_no}</button></Td>
          <Td>{prettyDate(o.delivery_date)}</Td><Td>{o.customers?.name}</Td><Td><StatusBadge status={o.status} /></Td>
          <Td className="tabular-nums">{money(o.total)}</Td><Td>{istDateTime(o.submitted_at)}</Td>
          <Td className="space-x-1">{isAdmin && <>
            {o.status === 'pending' && <Button size="sm" variant="ghost" onClick={() => rpc('set_order_status', { p_order: o.id, p_status: 'confirmed' }, 'Order confirmed')}><CheckCircle2 size={14} />Confirm</Button>}
            {['locked', 'confirmed'].includes(o.status) && <Button size="sm" variant="ghost" onClick={() => rpc('reopen_order', { p_order: o.id }, 'Order reopened')}><Unlock size={14} />Reopen</Button>}
          </>}</Td>
        </tr>)}
      </Table>}
    </Card>
    {open && <OrderModal order={open} isAdmin={isAdmin} onClose={() => { setOpen(null); load() }} />}
    {creating && <NewOrderModal onClose={() => { setCreating(false); load() }} />}
  </>
}

function OrderModal({ order, isAdmin, onClose }: { order: Order; isAdmin: boolean; onClose: () => void }) {
  const [o, setO] = useState(order); const [items, setItems] = useState<OrderItem[]>([])
  const [draft, setDraft] = useState<Record<string, string>>({}); const [err, setErr] = useState('')
  const [inv, setInv] = useState(order.invoice_ref ?? ''); const [notes, setNotes] = useState(order.internal_notes ?? '')
  const load = async () => {
    const [{ data: it }, { data: od }] = await Promise.all([supabase.from('order_items').select('*, products(name,sku,uom)').eq('order_id', order.id).order('created_at'),
      supabase.from('orders').select('*, customers(name,customer_code,customer_type,route,delivery_address)').eq('id', order.id).single()])
    setItems((it as OrderItem[]) ?? []); if (od) setO(od as Order)
  }
  useEffect(() => { load() }, []) // eslint-disable-line
  async function saveQty(i: OrderItem) {
    const v = Number(draft[i.id]); setErr('')
    const { error } = v > 0 ? await supabase.from('order_items').update({ quantity: v }).eq('id', i.id) : await supabase.from('order_items').delete().eq('id', i.id)
    if (error) setErr(errMsg(error)); else { setDraft((d) => { const n = { ...d }; delete n[i.id]; return n }); load() }
  }
  async function setStatus(s: OrderStatus) { const { error } = await supabase.rpc('set_order_status', { p_order: o.id, p_status: s }); if (error) setErr(errMsg(error)); else load() }
  async function saveMeta() { const { error } = await supabase.from('orders').update({ invoice_ref: inv || null, internal_notes: notes || null }).eq('id', o.id); if (error) setErr(errMsg(error)); else load() }
  return <Modal open onClose={onClose} title={`Order ${o.order_no}`} wide>
    <div className="mb-3 flex flex-wrap items-center gap-3 text-sm"><b>{o.customers?.name}</b><span>Delivery {prettyDate(o.delivery_date)}</span><StatusBadge status={o.status} />
      {isAdmin && <Select value={o.status} onChange={(e) => setStatus(e.target.value as OrderStatus)} className="w-auto py-1">
        {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</div>
    <Alert>{err}</Alert>
    {o.customer_notes && <p className="mb-2 rounded bg-amber-50 p-2 text-sm">Customer note: {o.customer_notes}</p>}
    <Table head={['SKU', 'Product', 'Qty', 'Rate', 'GST', 'Amount', 'Packed', 'Dispatched']}>
      {items.map((i) => <tr key={i.id}><Td className="font-mono text-xs">{i.products?.sku}</Td><Td>{i.products?.name}</Td>
        <Td>{isAdmin ? <div className="flex gap-1"><Input type="number" min="0" className="w-20 py-1" value={draft[i.id] ?? String(Number(i.quantity))}
          onChange={(e) => setDraft({ ...draft, [i.id]: e.target.value })} />{draft[i.id] !== undefined && <Button size="sm" onClick={() => saveQty(i)}>Save</Button>}</div>
          : `${qty(i.quantity)} ${i.products?.uom}`}</Td>
        <Td>{money(i.unit_price)}</Td><Td>{Number(i.gst_rate)}%</Td><Td className="tabular-nums">{money(i.line_total)}</Td>
        <Td>{i.packed_qty != null ? qty(i.packed_qty) : '—'}</Td><Td>{i.dispatched_qty != null ? qty(i.dispatched_qty) : '—'}</Td></tr>)}
    </Table>
    <div className="mt-3 text-right text-sm">Subtotal {money(o.subtotal)} · GST {money(o.tax_total)} · <b>Total {money(o.total)}</b></div>
    {isAdmin && <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <Field label="Invoice reference"><Input value={inv} onChange={(e) => setInv(e.target.value)} /></Field>
      <Field label="Internal notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div className="sm:col-span-2 flex justify-end"><Button variant="secondary" onClick={saveMeta}>Save</Button></div></div>}
    {!isAdmin && o.invoice_ref && <p className="mt-2 text-sm">Invoice ref: {o.invoice_ref}</p>}
    <p className="mt-3 text-xs text-stone-500">Submitted {istDateTime(o.submitted_at)} · Locked {istDateTime(o.locked_at)} · Dispatch {prettyDate(o.dispatch_date)} {o.dispatch_remarks && `· ${o.dispatch_remarks}`}</p>
  </Modal>
}

function NewOrderModal({ onClose }: { onClose: () => void }) {
  const [customers, setCustomers] = useState<Customer[]>([]); const [cid, setCid] = useState('')
  const [date, setDate] = useState(shiftDate(istToday(), 1)); const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [qv, setQv] = useState<Record<string, string>>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  useEffect(() => { supabase.from('customers').select('*').eq('is_active', true).order('name').then(({ data }) => setCustomers((data as Customer[]) ?? [])) }, [])
  useEffect(() => { if (cid) supabase.rpc('my_catalog', { p_customer: cid }).then(({ data }) => { setCatalog((data as CatalogItem[]) ?? []); setQv({}) }) }, [cid])
  async function save() {
    setBusy(true); setErr('')
    try {
      const lines = Object.entries(qv).filter(([, v]) => Number(v) > 0)
      if (!lines.length) throw new Error('Enter at least one quantity')
      const { data: o, error } = await supabase.from('orders').insert({ customer_id: cid, delivery_date: date, status: 'confirmed', confirmed_at: new Date().toISOString() }).select().single()
      if (error) throw error
      const { error: e2 } = await supabase.from('order_items').insert(lines.map(([p, v]) => ({ order_id: o.id, product_id: p, quantity: Number(v) })))
      if (e2) throw e2
      onClose()
    } catch (e) { setErr(errMsg(e)) } finally { setBusy(false) }
  }
  return <Modal open onClose={onClose} title="New order (on behalf of customer)" wide>
    <div className="mb-3 grid gap-3 sm:grid-cols-2">
      <Field label="Customer"><Select value={cid} onChange={(e) => setCid(e.target.value)}><option value="">Select…</option>
        {customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.customer_code})</option>)}</Select></Field>
      <Field label="Delivery date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
    </div>
    <Alert>{err}</Alert>
    {cid && <div className="max-h-[45vh] overflow-y-auto"><Table head={['Product', 'Price', 'Qty']} empty={!catalog.length}>
      {catalog.map((c) => <tr key={c.product_id}><Td>{c.name} <span className="text-xs text-stone-500">{c.sku}</span></Td><Td>{money(c.price)}</Td>
        <Td><Input type="number" min="0" className="w-24 py-1" value={qv[c.product_id] ?? ''} onChange={(e) => setQv({ ...qv, [c.product_id]: e.target.value })} /></Td></tr>)}
    </Table></div>}
    <div className="mt-3 flex justify-end"><Button disabled={!cid || busy} onClick={save}>Create order</Button></div>
  </Modal>
}
