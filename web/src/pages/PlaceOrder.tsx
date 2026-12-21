import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Clock, Copy, Lock, Save, Send, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { CatalogItem, Order, OrderItem } from '../lib/types'
import { errMsg, istDateTime, istToday, money, prettyDate, shiftDate } from '../lib/format'
import { Alert, Button, Card, Field, Input, PageHeader, Select, Spinner, StatusBadge, Textarea } from '../components/ui'

export default function PlaceOrder() {
  const { customers, session } = useAuth()
  const [params] = useSearchParams()
  const [customerId, setCustomerId] = useState(params.get('customer') ?? customers[0]?.id ?? '')
  const [date, setDate] = useState(/^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : shiftDate(istToday(), 1))
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null)
  const [order, setOrder] = useState<Order | null>(null)
  const [qty, setQty] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState('')
  const [cutoff, setCutoff] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now())
  const [q, setQ] = useState('')
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false)

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])
  useEffect(() => { if (!customerId && customers[0]) setCustomerId(customers[0].id) }, [customers, customerId])

  async function load() {
    if (!customerId) return
    setErr(''); setOk('')
    const [cat, ord, co] = await Promise.all([
      supabase.rpc('my_catalog', { p_customer: customerId }),
      supabase.from('orders').select('*').eq('customer_id', customerId).eq('delivery_date', date).maybeSingle(),
      supabase.rpc('order_cutoff', { p_customer: customerId, p_delivery: date }),
    ])
    setCatalog((cat.data as CatalogItem[]) ?? []); setCutoff(co.data as string)
    const o = ord.data as Order | null; setOrder(o); setNotes(o?.customer_notes ?? '')
    if (o) {
      const { data: items } = await supabase.from('order_items').select('*').eq('order_id', o.id)
      setQty(Object.fromEntries(((items as OrderItem[]) ?? []).map((i) => [i.product_id, String(Number(i.quantity))])))
    } else setQty({})
  }
  useEffect(() => { load() }, [customerId, date]) // eslint-disable-line

  const beforeCutoff = cutoff ? now < new Date(cutoff).getTime() : false
  // A counter may place the order again after cancelling it itself, until the cutoff
  const reopenable = order?.status === 'cancelled' && !!order.cancelled_by && order.cancelled_by === session?.user.id
  const editable = beforeCutoff && (!order || ['draft', 'pending'].includes(order.status) || reopenable)
  const submitLabel = order?.status === 'pending' ? 'Update order' : order?.status === 'cancelled' ? 'Place order again' : 'Submit order'
  const lines = useMemo(() => (catalog ?? []).map((c) => ({ ...c, q: Number(qty[c.product_id] || 0) })).filter((l) => l.q > 0), [catalog, qty])
  const subtotal = lines.reduce((s, l) => s + l.q * Number(l.price), 0)
  const grouped = useMemo(() => {
    const m = new Map<string, CatalogItem[]>()
    for (const c of catalog ?? []) if (!q || `${c.name} ${c.sku}`.toLowerCase().includes(q.toLowerCase())) m.set(c.category, [...(m.get(c.category) ?? []), c])
    return [...m.entries()]
  }, [catalog, q])

  const remaining = cutoff ? new Date(cutoff).getTime() - now : 0
  const remainingText = remaining > 0 ? `${Math.floor(remaining / 3600000)}h ${Math.floor((remaining % 3600000) / 60000)}m left` : 'Cutoff passed'

  async function repeatLast() {
    const { data } = await supabase.from('orders').select('id,delivery_date').eq('customer_id', customerId).lt('delivery_date', date)
      .neq('status', 'cancelled').order('delivery_date', { ascending: false }).limit(1).maybeSingle()
    if (!data) { setErr('No earlier order to copy'); return }
    const { data: items } = await supabase.from('order_items').select('product_id,quantity').eq('order_id', data.id)
    const allowed = new Set((catalog ?? []).map((c) => c.product_id))
    setQty(Object.fromEntries((items ?? []).filter((i) => allowed.has(i.product_id)).map((i) => [i.product_id, String(Number(i.quantity))])))
    setOk(`Copied quantities from ${prettyDate(data.delivery_date)}. Review and submit.`)
  }

  async function save(status: 'draft' | 'pending') {
    setBusy(true); setErr(''); setOk('')
    try {
      for (const l of lines) if (l.min_qty && l.q < Number(l.min_qty)) throw new Error(`${l.name}: minimum quantity is ${l.min_qty}`)
      if (status === 'pending' && !lines.length) throw new Error('Add at least one product')
      let o = order
      if (!o) {
        const { data, error } = await supabase.from('orders').insert({ customer_id: customerId, delivery_date: date, status, customer_notes: notes || null }).select().single()
        if (error) throw error; o = data as Order
      } else {
        const { data, error } = await supabase.from('orders').update({ status, customer_notes: notes || null }).eq('id', o.id).select().single()
        if (error) throw error; o = data as Order
      }
      const keep = lines.map((l) => l.product_id)
      const { data: existing } = await supabase.from('order_items').select('product_id').eq('order_id', o.id)
      const toDelete = (existing ?? []).map((e) => e.product_id).filter((p) => !keep.includes(p))
      if (toDelete.length) { const { error } = await supabase.from('order_items').delete().eq('order_id', o.id).in('product_id', toDelete); if (error) throw error }
      if (lines.length) {
        const { error } = await supabase.from('order_items').upsert(lines.map((l) => ({ order_id: o!.id, product_id: l.product_id, quantity: l.q })), { onConflict: 'order_id,product_id' })
        if (error) throw error
      }
      await load()
      setOk(status === 'pending' ? `Order ${o.order_no} submitted for ${prettyDate(date)}. You can edit it until the cutoff.` : 'Draft saved')
    } catch (e) { setErr(errMsg(e)) } finally { setBusy(false) }
  }

  async function cancel() {
    if (!order || !confirm('Cancel this order? You can still place it again before the cutoff.')) return
    const { error } = await supabase.from('orders').update({ status: 'cancelled' }).eq('id', order.id)
    if (error) setErr(errMsg(error)); else load()
  }

  if (!customers.length) return <Alert kind="info">Your login is not linked to any active customer account yet. Please contact CRAEV.</Alert>
  return <>
    <PageHeader title="Place order" subtitle="Order for the next delivery. Prices shown are your agreed prices." />
    <div className="grid grid-cols-1 gap-4 pb-24 lg:grid-cols-[minmax(0,1fr)_320px] lg:pb-0">
      <div className="min-w-0 space-y-4">
        <Card>
          <div className="grid gap-3 sm:grid-cols-3">
            {customers.length > 1 && <Field label="Customer account"><Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
            <Field label="Delivery date"><Input type="date" value={date} min={istToday()} onChange={(e) => setDate(e.target.value)} /></Field>
            <div className="flex items-end">
              <div className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm ${beforeCutoff ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-700'}`}>
                {beforeCutoff ? <Clock size={16} /> : <Lock size={16} />}
                <div><div className="font-medium">{remainingText}</div><div className="text-xs">Cutoff {istDateTime(cutoff)}</div></div>
              </div>
            </div>
          </div>
        </Card>
        <div className="space-y-2"><Alert>{err}</Alert><Alert kind="success">{ok}</Alert>
          {order && editable && order.status === 'cancelled' && <Alert kind="info">You cancelled this order. You can still order for {prettyDate(date)} until the cutoff: check the quantities and tap Place order again.</Alert>}
          {order && !editable && <Alert kind="info">This order is {order.status.replace('_', ' ')} and can no longer be changed. Contact CRAEV for changes.</Alert>}</div>
        <Card title={<span className="flex items-center gap-2">Products {order && <StatusBadge status={order.status} />}</span>}
          actions={<>
            <div className="relative"><Search size={14} className="absolute left-2.5 top-2.5 text-stone-400" />
              <Input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className="w-44 py-1.5 pl-8" /></div>
            {editable && <Button size="sm" variant="secondary" onClick={repeatLast}><Copy size={14} />Repeat last order</Button>}
          </>}>
          {!catalog ? <Spinner /> : !catalog.length ? <p className="text-sm text-stone-500">No products are assigned to this account yet.</p> :
            <div className="space-y-5">{grouped.map(([cat, items]) => <div key={cat}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{cat}</h3>
              <div className="divide-y rounded-lg border">{items.map((c) => <div key={c.product_id} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{c.name}</div>
                  <div className="text-xs text-stone-500">{c.sku} · {money(c.price)} / {c.uom}{Number(c.min_qty) > 0 && ` · min ${c.min_qty}`}</div></div>
                <Input type="number" min="0" step="1" inputMode="numeric" disabled={!editable} value={qty[c.product_id] ?? ''} placeholder="0"
                  onChange={(e) => setQty({ ...qty, [c.product_id]: e.target.value })} className="w-20 text-right sm:w-24" />
                <div className="hidden w-24 text-right text-sm tabular-nums text-stone-600 sm:block">{Number(qty[c.product_id]) > 0 ? money(Number(qty[c.product_id]) * Number(c.price)) : ''}</div>
              </div>)}</div>
            </div>)}</div>}
        </Card>
      </div>
      {editable && lines.length > 0 && <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-stone-200 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] lg:hidden">
        <div className="min-w-0 flex-1"><div className="text-xs text-stone-500">{lines.length} items · incl. GST</div><div className="text-lg font-semibold tabular-nums">{money(subtotal)}</div></div>
        <Button disabled={busy} onClick={() => save('pending')}><Send size={15} />{submitLabel}</Button>
      </div>}
      <div className="min-w-0 lg:sticky lg:top-6 lg:self-start">
        <Card title="Order summary">
          <div className="space-y-1 text-sm">
            <div className="flex justify-between"><span>Items</span><span>{lines.length}</span></div>
            <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{money(subtotal)}</span></div>
            <p className="text-xs text-stone-500">Prices include GST</p>
            {order && <p className="pt-1 text-xs text-stone-500">Order no. {order.order_no}</p>}
          </div>
          <div className="mt-3"><Field label="Notes for CRAEV"><Textarea disabled={!editable} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div>
          {editable && <div className="mt-4 space-y-2">
            <Button className="w-full" disabled={busy} onClick={() => save('pending')}><Send size={15} />{submitLabel}</Button>
            {(!order || order.status === 'draft' || order.status === 'cancelled') && <Button className="w-full" variant="secondary" disabled={busy} onClick={() => save('draft')}><Save size={15} />Save draft</Button>}
            {order && order.status !== 'cancelled' && <Button className="w-full" variant="ghost" disabled={busy} onClick={cancel}>Cancel order</Button>}
          </div>}
        </Card>
      </div>
    </div>
  </>
}
