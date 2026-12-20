import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Trash2, UserPlus, PackagePlus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { CUSTOMER_TYPE_LABEL, type Category, type Customer, type CustomerProduct, type Order, type Product, type Profile } from '../lib/types'
import { errMsg, money, prettyDate } from '../lib/format'
import { Alert, Badge, Button, Card, Input, Modal, PageHeader, Select, Spinner, StatusBadge, Table, Td } from '../components/ui'
import { CustomerForm } from './Customers'

export default function CustomerDetail() {
  const { id } = useParams()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'super_admin'
  const [c, setC] = useState<Customer | null>(null)
  const [assigned, setAssigned] = useState<CustomerProduct[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [cats, setCats] = useState<Category[]>([])
  const [users, setUsers] = useState<Profile[]>([])
  const [linked, setLinked] = useState<string[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [err, setErr] = useState(''); const [ok, setOk] = useState('')
  const [edit, setEdit] = useState(false); const [addProd, setAddProd] = useState(false)
  const [priceDraft, setPriceDraft] = useState<Record<string, string>>({})
  const [pick, setPick] = useState<Record<string, string>>({}); const [pq, setPq] = useState('')
  const [userPick, setUserPick] = useState('')

  async function load() {
    const [cr, cp, pr, ct, cu, or] = await Promise.all([
      supabase.from('customers').select('*').eq('id', id!).single(),
      supabase.from('customer_products').select('*').eq('customer_id', id!),
      supabase.from('products').select('*').order('name'),
      supabase.from('product_categories').select('*').order('sort_order'),
      supabase.from('customer_users').select('user_id').eq('customer_id', id!),
      supabase.from('orders').select('*').eq('customer_id', id!).order('delivery_date', { ascending: false }).limit(60),
    ])
    setC(cr.data as Customer); setAssigned((cp.data as CustomerProduct[]) ?? []); setProducts((pr.data as Product[]) ?? [])
    setCats((ct.data as Category[]) ?? []); setLinked((cu.data ?? []).map((r: { user_id: string }) => r.user_id)); setOrders((or.data as Order[]) ?? [])
    if (isAdmin) {
      const { data } = await supabase.from('profiles').select('*').eq('role', 'customer').order('full_name')
      setUsers((data as Profile[]) ?? [])
    }
  }
  useEffect(() => { load() }, [id]) // eslint-disable-line

  const pmap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const cmap = useMemo(() => new Map(cats.map((x) => [x.id, x.name])), [cats])
  const unassigned = products.filter((p) => p.is_active && !assigned.some((a) => a.product_id === p.id)
    && (!pq || `${p.name} ${p.sku}`.toLowerCase().includes(pq.toLowerCase())))

  const flash = (m: string) => { setOk(m); setErr(''); setTimeout(() => setOk(''), 2500) }

  async function savePrice(cp: CustomerProduct) {
    const v = Number(priceDraft[cp.product_id])
    if (!(v >= 0)) { setErr('Enter a valid price'); return }
    const { error } = await supabase.from('customer_products').update({ price: v, updated_by: profile!.id })
      .eq('customer_id', cp.customer_id).eq('product_id', cp.product_id)
    if (error) setErr(errMsg(error)); else { flash('Price updated'); setPriceDraft((d) => { const n = { ...d }; delete n[cp.product_id]; return n }); load() }
  }
  async function toggleCp(cp: CustomerProduct) {
    const { error } = await supabase.from('customer_products').update({ is_active: !cp.is_active }).eq('customer_id', cp.customer_id).eq('product_id', cp.product_id)
    if (error) setErr(errMsg(error)); else load()
  }
  async function removeCp(cp: CustomerProduct) {
    if (!confirm('Remove this product from the customer?')) return
    const { error } = await supabase.from('customer_products').delete().eq('customer_id', cp.customer_id).eq('product_id', cp.product_id)
    if (error) setErr(errMsg(error)); else load()
  }
  async function assignPicked() {
    const rows = Object.entries(pick).filter(([, v]) => v !== '').map(([pid, v]) => ({ customer_id: id!, product_id: pid, price: Number(v), updated_by: profile!.id }))
    if (!rows.length) return
    const { error } = await supabase.from('customer_products').insert(rows)
    if (error) setErr(errMsg(error)); else { setPick({}); setAddProd(false); flash(`${rows.length} product(s) assigned`); load() }
  }
  async function linkUser() {
    if (!userPick) return
    const { error } = await supabase.from('customer_users').insert({ customer_id: id!, user_id: userPick })
    if (error) setErr(errMsg(error)); else { setUserPick(''); load() }
  }
  async function unlinkUser(uid: string) {
    const { error } = await supabase.from('customer_users').delete().eq('customer_id', id!).eq('user_id', uid)
    if (error) setErr(errMsg(error)); else load()
  }

  if (!c) return <Spinner />
  const umap = new Map(users.map((u) => [u.id, u]))
  return <>
    <Link to="/customers" className="mb-3 inline-flex items-center gap-1 text-sm text-stone-600 hover:text-stone-900"><ArrowLeft size={15} />Customers</Link>
    <PageHeader title={c.name} subtitle={`${c.customer_code} · ${CUSTOMER_TYPE_LABEL[c.customer_type]}`}
      actions={isAdmin && <Button variant="secondary" onClick={() => setEdit(true)}>Edit details</Button>} />
    <div className="mb-3 space-y-2"><Alert>{err}</Alert><Alert kind="success">{ok}</Alert></div>
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Details" className="lg:col-span-1">
        <dl className="space-y-2 text-sm">
          {([['Contact', c.contact_person], ['Mobile', c.mobile], ['Email', c.email], ['GSTIN', c.gstin], ['Payment terms', c.payment_terms],
            ['Route', c.route], ['Billing address', c.billing_address], ['Delivery address', c.delivery_address], ['Cutoff override', c.cutoff_time_override]] as const)
            .map(([k, v]) => <div key={k}><dt className="text-xs text-stone-500">{k}</dt><dd>{v || '—'}</dd></div>)}
          <div><dt className="text-xs text-stone-500">Status</dt><dd>{c.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}</dd></div>
        </dl>
      </Card>
      <div className="space-y-4 lg:col-span-2">
        <Card title={`Assigned products & prices (${assigned.length})`} actions={isAdmin && <Button size="sm" onClick={() => setAddProd(true)}><PackagePlus size={14} />Assign products</Button>}>
          <Table head={['SKU', 'Product', 'Category', 'Default', 'Customer price', 'Status', '']} empty={!assigned.length}>
            {assigned.sort((a, b) => (pmap.get(a.product_id)?.name ?? '').localeCompare(pmap.get(b.product_id)?.name ?? '')).map((cp) => {
              const p = pmap.get(cp.product_id); const draft = priceDraft[cp.product_id]
              return <tr key={cp.product_id}>
                <Td className="font-mono text-xs">{p?.sku}</Td><Td>{p?.name}</Td><Td>{p && cmap.get(p.category_id)}</Td>
                <Td className="text-stone-500">{money(p?.default_price)}</Td>
                <Td>{isAdmin ? <div className="flex items-center gap-1">
                  <Input type="number" step="0.01" min="0" className="w-24 py-1" value={draft ?? String(cp.price)}
                    onChange={(e) => setPriceDraft({ ...priceDraft, [cp.product_id]: e.target.value })} />
                  {draft !== undefined && <Button size="sm" onClick={() => savePrice(cp)}>Save</Button>}
                </div> : money(cp.price)}</Td>
                <Td>{isAdmin ? <button onClick={() => toggleCp(cp)}>{cp.is_active ? <Badge tone="green">Active</Badge> : <Badge>Paused</Badge>}</button>
                  : cp.is_active ? 'Active' : 'Paused'}</Td>
                <Td>{isAdmin && <button onClick={() => removeCp(cp)} className="text-stone-400 hover:text-red-600" aria-label="Remove"><Trash2 size={15} /></button>}</Td>
              </tr>
            })}
          </Table>
        </Card>
        {isAdmin && <Card title="Authorised logins">
          <div className="mb-3 flex gap-2">
            <Select value={userPick} onChange={(e) => setUserPick(e.target.value)}><option value="">Select a customer user…</option>
              {users.filter((u) => !linked.includes(u.id)).map((u) => <option key={u.id} value={u.id}>{u.full_name || u.email} ({u.email})</option>)}</Select>
            <Button onClick={linkUser} disabled={!userPick}><UserPlus size={15} />Link</Button>
          </div>
          <p className="mb-2 text-xs text-stone-500">Create new logins on the Users page, then link them here. One customer can have several logins.</p>
          <ul className="divide-y text-sm">{linked.map((uid) => { const u = umap.get(uid); return <li key={uid} className="flex items-center justify-between py-2">
            <span>{u?.full_name || u?.email || uid} <span className="text-stone-500">{u?.email}</span> {u && !u.is_active && <Badge tone="red">Inactive</Badge>}</span>
            <Button size="sm" variant="ghost" onClick={() => unlinkUser(uid)}>Unlink</Button></li> })}
            {!linked.length && <li className="py-2 text-stone-500">No logins linked yet.</li>}</ul>
        </Card>}
        <Card title="Order history (latest 60)">
          <Table head={['Order no', 'Delivery date', 'Status', 'Total']} empty={!orders.length}>
            {orders.map((o) => <tr key={o.id}><Td className="font-mono text-xs">{o.order_no}</Td><Td>{prettyDate(o.delivery_date)}</Td>
              <Td><StatusBadge status={o.status} /></Td><Td className="tabular-nums">{money(o.total)}</Td></tr>)}
          </Table>
        </Card>
      </div>
    </div>
    <Modal open={edit} onClose={() => setEdit(false)} title="Edit customer" wide>
      <CustomerForm initial={c} onSaved={() => { setEdit(false); load() }} />
    </Modal>
    <Modal open={addProd} onClose={() => setAddProd(false)} title="Assign products" wide>
      <Input placeholder="Search products…" value={pq} onChange={(e) => setPq(e.target.value)} className="mb-3" />
      <div className="max-h-[50vh] overflow-y-auto">
        <Table head={['', 'SKU', 'Product', 'Default price', 'Customer price']} empty={!unassigned.length}>
          {unassigned.map((p) => <tr key={p.id}>
            <Td><input type="checkbox" checked={p.id in pick} onChange={(e) => setPick((s) => { const n = { ...s }; if (e.target.checked) n[p.id] = String(p.default_price); else delete n[p.id]; return n })} /></Td>
            <Td className="font-mono text-xs">{p.sku}</Td><Td>{p.name}</Td><Td>{money(p.default_price)}</Td>
            <Td>{p.id in pick && <Input type="number" step="0.01" min="0" className="w-24 py-1" value={pick[p.id]} onChange={(e) => setPick({ ...pick, [p.id]: e.target.value })} />}</Td>
          </tr>)}
        </Table>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setPick(Object.fromEntries(unassigned.map((p) => [p.id, String(p.default_price)])))}>Select all at default price</Button>
        <Button onClick={assignPicked} disabled={!Object.keys(pick).length}>Assign {Object.keys(pick).length || ''}</Button>
      </div>
    </Modal>
  </>
}
