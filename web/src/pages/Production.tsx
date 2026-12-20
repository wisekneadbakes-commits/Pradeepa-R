import { useEffect, useState } from 'react'
import { Download, Printer, Play, CheckCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { ProductionStatus } from '../lib/types'
import { errMsg, istToday, prettyDate, qty, shiftDate } from '../lib/format'
import { exportXlsx } from '../lib/export'
import { Alert, Badge, Button, Card, Input, Kpi, PageHeader, Select, Spinner, Table, Td } from '../components/ui'

interface Req { product_id: string; sku: string; product_name: string; category: string; uom: string; required_qty: number; produced_qty: number; status: ProductionStatus; order_count: number }
const PS: Record<ProductionStatus, string> = { not_started: 'Not started', in_progress: 'In progress', completed: 'Completed' }

export default function Production() {
  const [date, setDate] = useState(shiftDate(istToday(), 1))
  const [rows, setRows] = useState<Req[] | null>(null); const [draft, setDraft] = useState<Record<string, string>>({})
  const [cat, setCat] = useState(''); const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [orderCounts, setOrderCounts] = useState({ total: 0, locked: 0, open: 0 })

  const load = async () => {
    const [{ data }, { data: os }] = await Promise.all([supabase.rpc('production_requirements', { p_date: date }),
      supabase.from('orders').select('id,status').eq('delivery_date', date).not('status', 'in', '(draft,cancelled)')])
    setRows((data as Req[]) ?? [])
    const list = os ?? []
    setOrderCounts({ total: list.length, locked: list.filter((o) => o.status !== 'pending' && o.status !== 'confirmed').length, open: list.filter((o) => ['pending', 'confirmed'].includes(o.status)).length })
  }
  useEffect(() => { load() }, [date]) // eslint-disable-line

  async function update(r: Req, status?: ProductionStatus) {
    const produced = draft[r.product_id] !== undefined ? Number(draft[r.product_id]) : Number(r.produced_qty)
    const st = status ?? (produced >= Number(r.required_qty) ? 'completed' : produced > 0 ? 'in_progress' : 'not_started')
    const { error } = await supabase.rpc('update_production', { p_date: date, p_product: r.product_id, p_produced: produced, p_status: st })
    if (error) setMsg({ kind: 'error', text: errMsg(error) }); else { setDraft((d) => { const n = { ...d }; delete n[r.product_id]; return n }); load() }
  }
  async function bulkOrders(to: 'in_production' | 'ready') {
    const from = to === 'in_production' ? ['confirmed', 'locked'] : ['in_production', 'confirmed', 'locked']
    const { data } = await supabase.from('orders').select('id').eq('delivery_date', date).in('status', from)
    let fail = 0
    for (const o of data ?? []) { const { error } = await supabase.rpc('set_order_status', { p_order: o.id, p_status: to }); if (error) fail++ }
    setMsg(fail ? { kind: 'error', text: `${fail} order(s) could not be updated` } : { kind: 'success', text: `${data?.length ?? 0} order(s) marked ${to === 'ready' ? 'ready' : 'in production'}` })
    load()
  }

  const cats = [...new Set((rows ?? []).map((r) => r.category))]
  const shown = (rows ?? []).filter((r) => !cat || r.category === cat)
  const done = (rows ?? []).filter((r) => r.status === 'completed').length

  return <>
    <PageHeader title="Production requirements" subtitle={`Consolidated quantities for delivery on ${prettyDate(date)}`} actions={<>
      <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-auto" />
      <Button variant="secondary" onClick={() => window.print()}><Printer size={15} />Print</Button>
      <Button variant="secondary" onClick={() => exportXlsx(`production_${date}`, { Production: shown.map((r) => ({ Category: r.category, SKU: r.sku, Product: r.product_name,
        UOM: r.uom, Required: Number(r.required_qty), Produced: Number(r.produced_qty), Status: PS[r.status], Orders: Number(r.order_count) })) })}><Download size={15} />Excel</Button>
    </>} />
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      <Kpi label="Products to make" value={rows?.length ?? '—'} /><Kpi label="Completed" value={`${done} / ${rows?.length ?? 0}`} tone="green" />
      <Kpi label="Orders" value={orderCounts.total} /><Kpi label="Still open (before cutoff)" value={orderCounts.open} tone={orderCounts.open ? 'amber' : 'stone'} />
    </div>
    {orderCounts.open > 0 && <div className="mb-3"><Alert kind="info">{orderCounts.open} order(s) are still open and quantities may change until cutoff.</Alert></div>}
    {msg && <div className="mb-3"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
    <Card actions={<>
      <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto py-1"><option value="">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</Select>
      <Button size="sm" variant="secondary" onClick={() => bulkOrders('in_production')}><Play size={14} />Start production</Button>
      <Button size="sm" onClick={() => bulkOrders('ready')}><CheckCheck size={14} />Mark all orders ready</Button>
    </>}>
      {!rows ? <Spinner /> : <Table head={['Category', 'SKU', 'Product', 'Required', 'Produced', 'Balance', 'Status', '']} empty={!shown.length}>
        {shown.map((r) => { const bal = Number(r.required_qty) - Number(draft[r.product_id] ?? r.produced_qty)
          return <tr key={r.product_id}>
            <Td className="text-stone-500">{r.category}</Td><Td className="font-mono text-xs">{r.sku}</Td><Td className="font-medium">{r.product_name}</Td>
            <Td className="text-base font-semibold tabular-nums">{qty(r.required_qty)} <span className="text-xs font-normal text-stone-500">{r.uom}</span></Td>
            <Td><Input type="number" min="0" className="w-24 py-1" value={draft[r.product_id] ?? String(Number(r.produced_qty))}
              onChange={(e) => setDraft({ ...draft, [r.product_id]: e.target.value })} onBlur={() => draft[r.product_id] !== undefined && update(r)} /></Td>
            <Td className={`tabular-nums ${bal > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{qty(bal)}</Td>
            <Td><Badge tone={r.status === 'completed' ? 'green' : r.status === 'in_progress' ? 'amber' : 'stone'}>{PS[r.status]}</Badge></Td>
            <Td>{r.status !== 'completed' && <Button size="sm" variant="ghost" onClick={() => { setDraft({ ...draft, [r.product_id]: String(r.required_qty) }); supabase.rpc('update_production', { p_date: date, p_product: r.product_id, p_produced: r.required_qty, p_status: 'completed' }).then(load) }}>Done</Button>}</Td>
          </tr> })}
      </Table>}
    </Card>
  </>
}
