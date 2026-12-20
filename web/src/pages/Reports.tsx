import { useEffect, useMemo, useState } from 'react'
import { Download, FileSpreadsheet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { CUSTOMER_TYPE_LABEL, STATUS_LABEL, type CustomerType, type OrderStatus } from '../lib/types'
import { istToday, money, prettyDate, qty } from '../lib/format'
import { exportCsv, exportXlsx, type Row } from '../lib/export'
import { DateRange } from '../components/DateRange'
import { Button, Card, Kpi, PageHeader, Spinner, Table, Td } from '../components/ui'

type O = { id: string; order_no: string; delivery_date: string; status: OrderStatus; subtotal: number; tax_total: number; total: number; invoice_ref: string | null;
  customers: { name: string; customer_code: string; customer_type: CustomerType; gstin: string | null; payment_terms: string | null } }
type I = { order_id: string; quantity: number; line_total: number; gst_rate: number; unit_price: number; products: { name: string; sku: string; uom: string; hsn_code: string | null } }
type Tab = 'daily' | 'customer' | 'product' | 'register'

export default function Reports() {
  const [range, setRange] = useState({ from: istToday(), to: istToday() })
  const [orders, setOrders] = useState<O[] | null>(null); const [items, setItems] = useState<I[]>([]); const [tab, setTab] = useState<Tab>('daily')

  useEffect(() => { (async () => {
    setOrders(null)
    const { data } = await supabase.from('orders').select('id,order_no,delivery_date,status,subtotal,tax_total,total,invoice_ref,customers(name,customer_code,customer_type,gstin,payment_terms)')
      .gte('delivery_date', range.from).lte('delivery_date', range.to).not('status', 'in', '(draft,cancelled)').order('delivery_date')
    const os = (data as unknown as O[]) ?? []; setOrders(os)
    const all: I[] = []
    for (let i = 0; i < os.length; i += 200) {
      const { data: it } = await supabase.from('order_items').select('order_id,quantity,line_total,gst_rate,unit_price,products(name,sku,uom,hsn_code)').in('order_id', os.slice(i, i + 200).map((o) => o.id))
      all.push(...((it as unknown as I[]) ?? []))
    }
    setItems(all)
  })() }, [range])

  const tables = useMemo(() => {
    const os = orders ?? []
    const daily = new Map<string, { orders: number; sub: number; tax: number; total: number }>()
    const cust = new Map<string, { Code: string; Customer: string; Type: string; GSTIN: string; 'Payment terms': string; Orders: number; Subtotal: number; GST: number; Total: number }>()
    for (const o of os) {
      const d = daily.get(o.delivery_date) ?? { orders: 0, sub: 0, tax: 0, total: 0 }; d.orders++; d.sub += +o.subtotal; d.tax += +o.tax_total; d.total += +o.total; daily.set(o.delivery_date, d)
      const k = o.customers.customer_code
      const c = cust.get(k) ?? { Code: k, Customer: o.customers.name, Type: CUSTOMER_TYPE_LABEL[o.customers.customer_type], GSTIN: o.customers.gstin ?? '', 'Payment terms': o.customers.payment_terms ?? '', Orders: 0, Subtotal: 0, GST: 0, Total: 0 }
      c.Orders++; c.Subtotal += +o.subtotal; c.GST += +o.tax_total; c.Total += +o.total; cust.set(k, c)
    }
    const prod = new Map<string, { SKU: string; Product: string; HSN: string; UOM: string; Quantity: number; 'Avg rate': number; Value: number }>()
    for (const i of items) {
      const p = prod.get(i.products.sku) ?? { SKU: i.products.sku, Product: i.products.name, HSN: i.products.hsn_code ?? '', UOM: i.products.uom, Quantity: 0, 'Avg rate': 0, Value: 0 }
      p.Quantity += +i.quantity; p.Value += +i.line_total; p['Avg rate'] = Math.round((p.Value / p.Quantity) * 100) / 100; prod.set(i.products.sku, p)
    }
    const r2 = (n: number) => Math.round(n * 100) / 100
    return {
      daily: [...daily.entries()].map(([d, v]) => ({ Date: d, Orders: v.orders, Subtotal: r2(v.sub), GST: r2(v.tax), Total: r2(v.total) })),
      customer: [...cust.values()].map((c) => ({ ...c, Subtotal: r2(c.Subtotal), GST: r2(c.GST), Total: r2(c.Total) })).sort((a, b) => b.Total - a.Total),
      product: [...prod.values()].map((p) => ({ ...p, Value: r2(p.Value) })).sort((a, b) => b.Value - a.Value),
      register: os.map((o) => ({ 'Order no': o.order_no, Date: o.delivery_date, Code: o.customers.customer_code, Customer: o.customers.name, GSTIN: o.customers.gstin ?? '',
        Status: STATUS_LABEL[o.status], Subtotal: +o.subtotal, GST: +o.tax_total, Total: +o.total, 'Invoice ref': o.invoice_ref ?? '' })),
    } satisfies Record<Tab, Row[]>
  }, [orders, items])

  const sum = (orders ?? []).reduce((a, o) => ({ sub: a.sub + +o.subtotal, tax: a.tax + +o.tax_total, total: a.total + +o.total }), { sub: 0, tax: 0, total: 0 })
  const rows: Row[] = tables[tab]
  const head = Object.keys(rows[0] ?? {})
  const fmt = (k: string, v: unknown) => typeof v === 'number' && ['Subtotal', 'GST', 'Total', 'Value', 'Avg rate'].includes(k) ? money(v) : typeof v === 'number' ? qty(v) : k === 'Date' ? prettyDate(String(v)) : String(v ?? '')
  const name = `${tab}_${range.from}_${range.to}`
  const TABS: [Tab, string][] = [['daily', 'Daily sales'], ['customer', 'Customer-wise'], ['product', 'Product-wise'], ['register', 'Order register']]

  return <>
    <PageHeader title="Reports" subtitle="Sales and order value (excludes drafts and cancelled orders)" actions={<>
      <DateRange value={range} onChange={setRange} />
      <Button onClick={() => exportXlsx(`craev_reports_${range.from}_${range.to}`, { 'Daily sales': tables.daily, 'Customer-wise': tables.customer, 'Product-wise': tables.product, 'Order register': tables.register })}>
        <FileSpreadsheet size={15} />Export all (Excel)</Button>
    </>} />
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      <Kpi label="Orders" value={orders?.length ?? '—'} /><Kpi label="Subtotal" value={money(sum.sub)} /><Kpi label="GST" value={money(sum.tax)} /><Kpi label="Total value" value={money(sum.total)} tone="green" />
    </div>
    <Card title={<div className="inline-flex rounded-lg border border-stone-300 p-0.5">{TABS.map(([k, l]) =>
      <button key={k} onClick={() => setTab(k)} className={`rounded-md px-3 py-1 text-xs font-medium ${tab === k ? 'bg-brand-600 text-white' : 'text-stone-700 hover:bg-stone-100'}`}>{l}</button>)}</div>}
      actions={<><Button size="sm" variant="secondary" onClick={() => exportCsv(name, rows)}><Download size={14} />CSV</Button>
        <Button size="sm" variant="secondary" onClick={() => exportXlsx(name, { Report: rows })}><Download size={14} />Excel</Button></>}>
      {!orders ? <Spinner /> : <Table head={head} empty={!rows.length}>
        {rows.map((r, i) => <tr key={i}>{head.map((k) => <Td key={k} className={typeof r[k] === 'number' ? 'text-right tabular-nums' : ''}>{fmt(k, r[k])}</Td>)}</tr>)}
      </Table>}
    </Card>
  </>
}
