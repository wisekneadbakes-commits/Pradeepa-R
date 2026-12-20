import { useEffect, useState } from 'react'
import { Download, Printer, PackageCheck, Truck, CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Order, OrderItem, OrderStatus } from '../lib/types'
import { errMsg, istToday, prettyDate, qty } from '../lib/format'
import { exportXlsx } from '../lib/export'
import { Alert, Button, Card, Field, Input, Kpi, Modal, PageHeader, Select, Spinner, StatusBadge, Table, Td, Textarea } from '../components/ui'

type Line = OrderItem & { products: { name: string; sku: string; uom: string } }

export default function Dispatch() {
  const [date, setDate] = useState(istToday())
  const [orders, setOrders] = useState<Order[] | null>(null); const [items, setItems] = useState<Line[]>([])
  const [route, setRoute] = useState(''); const [st, setSt] = useState(''); const [q, setQ] = useState('')
  const [open, setOpen] = useState<Order | null>(null); const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)

  const load = async () => {
    const { data } = await supabase.from('orders').select('*, customers(name,customer_code,customer_type,route,delivery_address)')
      .eq('delivery_date', date).not('status', 'in', '(draft,cancelled)').order('created_at')
    const os = (data as Order[]) ?? []; setOrders(os)
    if (os.length) { const { data: it } = await supabase.from('order_items').select('*, products(name,sku,uom)').in('order_id', os.map((o) => o.id)); setItems((it as Line[]) ?? []) } else setItems([])
  }
  useEffect(() => { load() }, [date]) // eslint-disable-line

  const routes = [...new Set((orders ?? []).map((o) => o.customers?.route).filter(Boolean))] as string[]
  const shown = (orders ?? []).filter((o) => (!route || o.customers?.route === route) && (!st || o.status === st) && (!q || `${o.customers?.name} ${o.order_no}`.toLowerCase().includes(q.toLowerCase())))
  const count = (s: OrderStatus[]) => (orders ?? []).filter((o) => s.includes(o.status)).length

  async function move(o: Order, s: OrderStatus, remarks?: string, dDate?: string) {
    const { error } = await supabase.rpc('set_order_status', { p_order: o.id, p_status: s, p_remarks: remarks ?? null, p_dispatch_date: dDate ?? null })
    setMsg(error ? { kind: 'error', text: errMsg(error) } : { kind: 'success', text: `${o.customers?.name}: ${s}` }); load()
  }

  function exportPacking() {
    exportXlsx(`packing_${date}`, {
      'Packing list': shown.flatMap((o) => items.filter((i) => i.order_id === o.id).map((i) => ({ Route: o.customers?.route ?? '', Customer: o.customers?.name,
        'Order no': o.order_no, SKU: i.products.sku, Product: i.products.name, UOM: i.products.uom, 'Order qty': Number(i.quantity),
        Packed: i.packed_qty != null ? Number(i.packed_qty) : '', Dispatched: i.dispatched_qty != null ? Number(i.dispatched_qty) : '' }))),
      Summary: shown.map((o) => ({ Route: o.customers?.route ?? '', Customer: o.customers?.name, 'Order no': o.order_no, Status: o.status,
        Lines: items.filter((i) => i.order_id === o.id).length, 'Dispatch date': o.dispatch_date ?? '', Remarks: o.dispatch_remarks ?? '' })),
    })
  }

  return <>
    <PageHeader title="Dispatch" subtitle={`Customer-wise packing for delivery on ${prettyDate(date)}`} actions={<>
      <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-auto" />
      <Button variant="secondary" onClick={() => window.print()}><Printer size={15} />Print all</Button>
      <Button variant="secondary" onClick={exportPacking}><Download size={15} />Excel</Button>
    </>} />
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      <Kpi label="To pack" value={count(['confirmed', 'locked', 'in_production', 'ready', 'pending'])} tone="amber" />
      <Kpi label="Packed" value={count(['packed'])} tone="blue" /><Kpi label="Dispatched" value={count(['dispatched'])} tone="blue" />
      <Kpi label="Delivered" value={count(['delivered'])} tone="green" />
    </div>
    {msg && <div className="mb-3"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
    <Card>
      <div className="mb-3 flex flex-wrap gap-2">
        <Input placeholder="Search customer…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={route} onChange={(e) => setRoute(e.target.value)} className="w-auto"><option value="">All routes</option>{routes.map((r) => <option key={r}>{r}</option>)}</Select>
        <Select value={st} onChange={(e) => setSt(e.target.value)} className="w-auto"><option value="">All statuses</option>
          {['locked', 'in_production', 'ready', 'packed', 'dispatched', 'delivered'].map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</Select>
      </div>
      {!orders ? <Spinner /> : <Table head={['Customer', 'Route', 'Order no', 'Lines', 'Total qty', 'Status', 'Actions']} empty={!shown.length}>
        {shown.map((o) => { const its = items.filter((i) => i.order_id === o.id)
          return <tr key={o.id} className="hover:bg-stone-50">
            <Td><button className="font-medium text-brand-700 hover:underline" onClick={() => setOpen(o)}>{o.customers?.name}</button></Td>
            <Td>{o.customers?.route ?? '—'}</Td><Td className="font-mono text-xs">{o.order_no}</Td><Td>{its.length}</Td>
            <Td className="tabular-nums">{qty(its.reduce((s, i) => s + Number(i.quantity), 0))}</Td><Td><StatusBadge status={o.status} /></Td>
            <Td className="space-x-1">
              {['locked', 'in_production', 'ready'].includes(o.status) && <Button size="sm" variant="secondary" onClick={() => move(o, 'packed')}><PackageCheck size={14} />Packed</Button>}
              {o.status === 'packed' && <Button size="sm" variant="secondary" onClick={() => setOpen(o)}><Truck size={14} />Dispatch</Button>}
              {o.status === 'dispatched' && <Button size="sm" onClick={() => move(o, 'delivered')}><CheckCircle2 size={14} />Delivered</Button>}
            </Td>
          </tr> })}
      </Table>}
    </Card>
    {/* Printable packing slips */}
    <div className="hidden print:block">{shown.map((o) => <div key={o.id} className="break-after-page p-4">
      <h2 className="text-lg font-bold">{o.customers?.name}</h2><p className="text-sm">{o.customers?.delivery_address}</p>
      <p className="mb-2 text-sm">Order {o.order_no} · Delivery {prettyDate(o.delivery_date)}</p>
      <table className="w-full border text-sm"><thead><tr><th className="border p-1 text-left">Product</th><th className="border p-1">Qty</th><th className="border p-1">Packed ✓</th></tr></thead>
        <tbody>{items.filter((i) => i.order_id === o.id).map((i) => <tr key={i.id}><td className="border p-1">{i.products.name}</td><td className="border p-1 text-center">{qty(i.quantity)} {i.products.uom}</td><td className="border p-1"></td></tr>)}</tbody></table>
    </div>)}</div>
    {open && <PackModal order={open} lines={items.filter((i) => i.order_id === open.id)} onClose={() => { setOpen(null); load() }} onMove={move} />}
  </>
}

function PackModal({ order, lines, onClose, onMove }: { order: Order; lines: Line[]; onClose: () => void; onMove: (o: Order, s: OrderStatus, r?: string, d?: string) => Promise<void> }) {
  const [packed, setPacked] = useState<Record<string, string>>(Object.fromEntries(lines.map((l) => [l.id, String(Number(l.packed_qty ?? l.quantity))])))
  const [remarks, setRemarks] = useState(order.dispatch_remarks ?? ''); const [dDate, setDDate] = useState(order.dispatch_date ?? istToday()); const [err, setErr] = useState('')
  async function saveQtys(dispatched: boolean) {
    for (const l of lines) {
      const v = Number(packed[l.id])
      const { error } = await supabase.rpc('record_item_dispatch', { p_item: l.id, p_packed: v, p_dispatched: dispatched ? v : null })
      if (error) { setErr(errMsg(error)); return false }
    }
    return true
  }
  return <Modal open onClose={onClose} title={`Packing list · ${order.customers?.name}`} wide>
    <p className="mb-2 text-sm text-stone-600">{order.customers?.delivery_address} · Order {order.order_no} · <StatusBadge status={order.status} /></p>
    <Alert>{err}</Alert>
    <Table head={['SKU', 'Product', 'Ordered', 'Packed qty', 'Short']}>
      {lines.map((l) => <tr key={l.id}><Td className="font-mono text-xs">{l.products.sku}</Td><Td>{l.products.name}</Td><Td>{qty(l.quantity)} {l.products.uom}</Td>
        <Td><Input type="number" min="0" className="w-24 py-1" value={packed[l.id]} onChange={(e) => setPacked({ ...packed, [l.id]: e.target.value })} /></Td>
        <Td className="text-amber-700">{Number(l.quantity) - Number(packed[l.id]) > 0 ? qty(Number(l.quantity) - Number(packed[l.id])) : ''}</Td></tr>)}
    </Table>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <Field label="Dispatch date"><Input type="date" value={dDate} onChange={(e) => setDDate(e.target.value)} /></Field>
      <Field label="Remarks (vehicle, driver, shortages…)"><Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
    </div>
    <div className="mt-4 flex flex-wrap justify-end gap-2">
      <Button variant="secondary" onClick={async () => { if (await saveQtys(false)) await onMove(order, 'packed', remarks); onClose() }}><PackageCheck size={15} />Save as packed</Button>
      <Button onClick={async () => { if (await saveQtys(true)) await onMove(order, 'dispatched', remarks, dDate); onClose() }}><Truck size={15} />Mark dispatched</Button>
    </div>
  </Modal>
}
