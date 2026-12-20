import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { format, subMonths } from 'date-fns'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { Order, OrderStatus } from '../lib/types'
import { istDateTime, istToday, money, prettyDate, qty } from '../lib/format'
import { DateRange } from '../components/DateRange'
import { Card, Input, Kpi, PageHeader, Spinner, StatusBadge, Table, Td } from '../components/ui'

const BRAND = '#c26a2b'
type Item = { product_id: string; quantity: number; line_total: number; products: { name: string; sku: string; uom: string }; orders: { delivery_date: string; status: OrderStatus } }
type Activity = { id: number; at: string; action: string; table_name: string | null; actor_role: string | null; new_data: Record<string, unknown> | null }

const inK = (n: number) => n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${(n / 1000).toFixed(0)}k` : `₹${n}`

export default function Dashboard() {
  const { profile } = useAuth()
  const [range, setRange] = useState({ from: istToday(), to: istToday() })
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [monthly, setMonthly] = useState<{ month: string; value: number; orders: number }[]>([])
  const [activeCustomers, setActiveCustomers] = useState(0)
  const [activity, setActivity] = useState<Activity[]>([])
  const [cq, setCq] = useState('')

  useEffect(() => {
    (async () => {
      setOrders(null)
      const [{ data: os }, { data: it }] = await Promise.all([
        supabase.from('orders').select('*, customers(name,customer_code,customer_type,route,delivery_address)').gte('delivery_date', range.from).lte('delivery_date', range.to).neq('status', 'draft'),
        supabase.from('order_items').select('product_id,quantity,line_total,products(name,sku,uom),orders!inner(delivery_date,status)')
          .gte('orders.delivery_date', range.from).lte('orders.delivery_date', range.to).not('orders.status', 'in', '(draft,cancelled)'),
      ])
      setOrders((os as Order[]) ?? []); setItems((it as unknown as Item[]) ?? [])
    })()
  }, [range])

  useEffect(() => {
    (async () => {
      const from = format(subMonths(new Date(istToday() + 'T00:00:00'), 11), 'yyyy-MM-01')
      const [{ data: m }, { count }] = await Promise.all([
        supabase.from('orders').select('delivery_date,total').gte('delivery_date', from).not('status', 'in', '(draft,cancelled)'),
        supabase.from('customers').select('id', { count: 'exact', head: true }).eq('is_active', true),
      ])
      const agg = new Map<string, { value: number; orders: number }>()
      for (let i = 11; i >= 0; i--) agg.set(format(subMonths(new Date(istToday() + 'T00:00:00'), i), 'yyyy-MM'), { value: 0, orders: 0 })
      for (const o of m ?? []) { const k = o.delivery_date.slice(0, 7); const a = agg.get(k); if (a) { a.value += Number(o.total); a.orders++ } }
      setMonthly([...agg.entries()].map(([k, v]) => ({ month: format(new Date(k + '-01T00:00:00'), 'MMM yy'), ...v })))
      setActiveCustomers(count ?? 0)
      if (profile?.role === 'super_admin') {
        const { data: a } = await supabase.from('audit_logs').select('id,at,action,table_name,actor_role,new_data').order('at', { ascending: false }).limit(12)
        setActivity((a as Activity[]) ?? [])
      }
    })()
  }, [profile])

  const live = (orders ?? []).filter((o) => o.status !== 'cancelled')
  const c = (s: OrderStatus[]) => live.filter((o) => s.includes(o.status)).length
  const totalValue = live.reduce((s, o) => s + Number(o.total), 0)

  const daily = useMemo(() => {
    const m = new Map<string, number>()
    for (const o of live) m.set(o.delivery_date, (m.get(o.delivery_date) ?? 0) + Number(o.total))
    return [...m.entries()].sort().map(([d, v]) => ({ day: format(new Date(d + 'T00:00:00'), 'dd MMM'), value: Math.round(v) }))
  }, [orders]) // eslint-disable-line

  const byCustomer = useMemo(() => {
    const m = new Map<string, { name: string; code: string; orders: number; value: number }>()
    for (const o of live) { const k = o.customer_id; const r = m.get(k) ?? { name: o.customers?.name ?? '', code: o.customers?.customer_code ?? '', orders: 0, value: 0 }; r.orders++; r.value += Number(o.total); m.set(k, r) }
    return [...m.values()].sort((a, b) => b.value - a.value)
  }, [orders]) // eslint-disable-line

  const topProducts = useMemo(() => {
    const m = new Map<string, { name: string; qty: number; value: number; uom: string }>()
    for (const i of items) { const r = m.get(i.product_id) ?? { name: i.products.name, qty: 0, value: 0, uom: i.products.uom }; r.qty += Number(i.quantity); r.value += Number(i.line_total); m.set(i.product_id, r) }
    return [...m.values()].sort((a, b) => b.qty - a.qty).slice(0, 10)
  }, [items])

  return <>
    <PageHeader title="Dashboard" subtitle={range.from === range.to ? `Delivery date ${prettyDate(range.from)}` : `${prettyDate(range.from)} – ${prettyDate(range.to)}`}
      actions={<DateRange value={range} onChange={setRange} />} />
    {!orders ? <Spinner /> : <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
        <Kpi label="Total orders" value={live.length} /><Kpi label="Order value" value={money(totalValue)} />
        <Kpi label="Active customers" value={activeCustomers} /><Kpi label="Pending" value={c(['pending'])} tone="amber" />
        <Kpi label="Confirmed" value={c(['confirmed'])} tone="blue" /><Kpi label="Locked" value={c(['locked'])} />
        <Kpi label="Production pending" value={c(['pending', 'confirmed', 'locked', 'in_production'])} tone="amber" />
        <Kpi label="Dispatch pending" value={c(['ready', 'packed'])} tone="amber" /><Kpi label="Completed" value={c(['dispatched', 'delivered'])} tone="green" />
        <Kpi label="Cancelled" value={(orders ?? []).filter((o) => o.status === 'cancelled').length} tone="red" />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Daily order value">
          {daily.length < 2 ? <p className="py-16 text-center text-sm text-stone-500">{daily.length ? `${daily[0].day}: ${money(daily[0].value)}. Pick a longer range to see the trend.` : 'No orders in this range.'}</p> :
          <ResponsiveContainer width="100%" height={240}><AreaChart data={daily} margin={{ left: 8, right: 8, top: 8 }}>
            <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="day" tick={{ fontSize: 11, fill: '#78716c' }} tickLine={false} axisLine={false} />
            <YAxis tickFormatter={inK} tick={{ fontSize: 11, fill: '#78716c' }} tickLine={false} axisLine={false} width={52} />
            <Tooltip formatter={(v) => [money(Number(v)), 'Value']} cursor={{ stroke: '#a8a29e' }} />
            <Area type="monotone" dataKey="value" stroke={BRAND} strokeWidth={2} fill={BRAND} fillOpacity={0.12} activeDot={{ r: 5 }} />
          </AreaChart></ResponsiveContainer>}
        </Card>
        <Card title="Monthly order value (last 12 months)">
          <ResponsiveContainer width="100%" height={240}><BarChart data={monthly} margin={{ left: 8, right: 8, top: 8 }}>
            <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="month" tick={{ fontSize: 11, fill: '#78716c' }} tickLine={false} axisLine={false} />
            <YAxis tickFormatter={inK} tick={{ fontSize: 11, fill: '#78716c' }} tickLine={false} axisLine={false} width={52} />
            <Tooltip formatter={(v, _n, p) => [`${money(Number(v))} · ${p.payload.orders} orders`, 'Value']} cursor={{ fill: '#f5f5f4' }} />
            <Bar dataKey="value" fill={BRAND} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart></ResponsiveContainer>
        </Card>
        <Card title="Customer-wise sales" actions={<Input placeholder="Search…" value={cq} onChange={(e) => setCq(e.target.value)} className="w-40 py-1" />}>
          <div className="max-h-80 overflow-y-auto"><Table head={['Customer', 'Orders', 'Value', 'Share']} empty={!byCustomer.length}>
            {byCustomer.filter((r) => !cq || `${r.name} ${r.code}`.toLowerCase().includes(cq.toLowerCase())).map((r) => <tr key={r.code}>
              <Td>{r.name} <span className="text-xs text-stone-500">{r.code}</span></Td><Td>{r.orders}</Td><Td className="tabular-nums">{money(r.value)}</Td>
              <Td><div className="flex items-center gap-2"><div className="h-1.5 w-20 rounded bg-stone-100"><div className="h-1.5 rounded" style={{ width: `${(r.value / (totalValue || 1)) * 100}%`, background: BRAND }} /></div>
                <span className="text-xs tabular-nums text-stone-600">{((r.value / (totalValue || 1)) * 100).toFixed(1)}%</span></div></Td></tr>)}
          </Table></div>
        </Card>
        <Card title="Top-selling products (by quantity)">
          <Table head={['Product', 'Quantity', 'Value']} empty={!topProducts.length}>
            {topProducts.map((p) => <tr key={p.name}><Td>{p.name}</Td><Td className="tabular-nums">{qty(p.qty)} {p.uom}</Td><Td className="tabular-nums">{money(p.value)}</Td></tr>)}
          </Table>
        </Card>
        <Card title={profile?.role === 'super_admin' ? 'Recent activity' : 'Recent orders'} className="lg:col-span-2">
          {profile?.role === 'super_admin' ? <ul className="divide-y text-sm">{activity.map((a) => <li key={a.id} className="flex justify-between gap-4 py-2">
            <span><b className="capitalize">{a.action.replace('_', ' ')}</b> {a.table_name?.replace('_', ' ')} {a.new_data && 'order_no' in a.new_data ? String(a.new_data.order_no) : a.new_data && 'name' in a.new_data ? String(a.new_data.name) : ''}
              {a.new_data && 'status' in a.new_data && a.table_name === 'orders' && <> → <StatusBadge status={a.new_data.status as OrderStatus} /></>}
              <span className="ml-2 text-xs text-stone-500">{a.actor_role?.replace('_', ' ') ?? 'system'}</span></span>
            <span className="whitespace-nowrap text-xs text-stone-500">{istDateTime(a.at)}</span></li>)}
            {!activity.length && <li className="py-4 text-center text-stone-500">No activity yet.</li>}</ul>
          : <Table head={['Order', 'Customer', 'Status', 'Value', 'Updated']}>{[...live].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 10).map((o) =>
            <tr key={o.id}><Td className="font-mono text-xs">{o.order_no}</Td><Td>{o.customers?.name}</Td><Td><StatusBadge status={o.status} /></Td><Td>{money(o.total)}</Td><Td>{istDateTime(o.updated_at)}</Td></tr>)}</Table>}
        </Card>
      </div>
    </>}
  </>
}
