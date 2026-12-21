import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Pencil } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { Order, OrderItem } from '../lib/types'
import { istDateTime, istToday, money, prettyDate, qty } from '../lib/format'
import { Button, Card, Modal, PageHeader, Select, Spinner, StatusBadge, Table, Td } from '../components/ui'

export default function MyOrders() {
  const { customers, session } = useAuth()
  const nav = useNavigate()
  const reorder = (o: Order) => o.status === 'cancelled' && !!o.cancelled_by && o.cancelled_by === session?.user.id
  const canEdit = (o: Order) => (['draft', 'pending'].includes(o.status) || reorder(o)) && o.delivery_date > istToday()
  const edit = (o: Order) => nav(`/order?date=${o.delivery_date}&customer=${o.customer_id}`)
  const [rows, setRows] = useState<Order[] | null>(null); const [cust, setCust] = useState('')
  const [open, setOpen] = useState<Order | null>(null); const [items, setItems] = useState<OrderItem[]>([])
  useEffect(() => {
    let qb = supabase.from('orders').select('*, customers(name,customer_code)').order('delivery_date', { ascending: false }).limit(200)
    if (cust) qb = qb.eq('customer_id', cust)
    qb.then(({ data }) => setRows((data as Order[]) ?? []))
  }, [cust])
  useEffect(() => {
    if (!open) return
    setItems([])
    supabase.rpc('my_order_items', { p_order: open.id }).then(({ data }) => setItems(((data ?? []) as Array<OrderItem & { name: string; sku: string; uom: string }>)
      .map((r) => ({ ...r, products: { name: r.name, sku: r.sku, uom: r.uom } }))))
  }, [open])
  return <>
    <PageHeader title="My orders" subtitle="Order history and status" actions={customers.length > 1 &&
      <Select value={cust} onChange={(e) => setCust(e.target.value)} className="w-auto"><option value="">All accounts</option>
        {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>} />
    <Card>{!rows ? <Spinner /> : <Table head={['Order no', 'Delivery date', 'Status', 'Total', 'Account', 'Submitted', 'Dispatch', '']} empty={!rows.length}>
      {rows.map((o) => <tr key={o.id} className="cursor-pointer hover:bg-stone-50" onClick={() => setOpen(o)}>
        <Td className="font-mono text-xs">{o.order_no}</Td><Td>{prettyDate(o.delivery_date)}</Td>
        <Td><StatusBadge status={o.status} /></Td><Td className="tabular-nums">{money(o.total)}</Td><Td>{o.customers?.name}</Td><Td>{istDateTime(o.submitted_at)}</Td>
        <Td>{o.dispatch_date ? prettyDate(o.dispatch_date) : '—'}</Td>
        <Td>{canEdit(o) && <Button variant="secondary" size="sm" onClick={(e) => { e.stopPropagation(); edit(o) }}><Pencil size={14} /> {reorder(o) ? 'Order again' : 'Edit'}</Button>}</Td></tr>)}
    </Table>}</Card>
    <Modal open={!!open} onClose={() => setOpen(null)} title={`Order ${open?.order_no ?? ''}`} wide>
      {open && <>
        <div className="mb-3 flex flex-wrap gap-4 text-sm"><span>Delivery: <b>{prettyDate(open.delivery_date)}</b></span><StatusBadge status={open.status} />
          {open.dispatch_remarks && <span>Dispatch note: {open.dispatch_remarks}</span>}</div>
        <Table head={['Product', 'Qty', 'Rate', 'Amount', 'Dispatched']}>
          {items.map((i) => <tr key={i.id}><Td>{i.products?.name}</Td><Td>{qty(i.quantity)} {i.products?.uom}</Td><Td>{money(i.unit_price)}</Td>
            <Td className="tabular-nums">{money(i.line_total)}</Td><Td>{i.dispatched_qty != null ? qty(i.dispatched_qty) : '—'}</Td></tr>)}
        </Table>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          {canEdit(open) ? <Button onClick={() => edit(open)}><Pencil size={14} /> {reorder(open) ? 'Order again' : 'Edit order'}</Button>
            : <span className="text-xs text-stone-500">This order is {open.status.replace('_', ' ')} and can no longer be edited.</span>}
          <span><b>Total {money(open.total)}</b> <span className="text-xs text-stone-500">(incl. GST)</span></span></div>
      </>}
    </Modal>
  </>
}
