import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus, Download, Upload } from 'lucide-react'
import * as XLSX from 'xlsx'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { Category, Product } from '../lib/types'
import { errMsg, money } from '../lib/format'
import { exportXlsx } from '../lib/export'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea } from '../components/ui'

const UOMS = ['pcs', 'kg', 'g', 'box', 'pack', 'tray', 'loaf', 'dozen', 'slice']

function ProductForm({ initial, cats, onSaved }: { initial: Partial<Product>; cats: Category[]; onSaved: () => void }) {
  const [f, setF] = useState<Partial<Product>>(initial); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const payload = { sku: f.sku?.trim().toUpperCase(), name: f.name?.trim(), category_id: Number(f.category_id), uom: f.uom,
      default_price: Number(f.default_price ?? 0), gst_rate: Number(f.gst_rate ?? 0), hsn_code: f.hsn_code || null,
      description: f.description || null, is_active: f.is_active ?? true }
    const { error } = f.id ? await supabase.from('products').update(payload).eq('id', f.id) : await supabase.from('products').insert(payload)
    setBusy(false); if (error) setErr(errMsg(error)); else onSaved()
  }
  return <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
    <div className="sm:col-span-2"><Alert>{err}</Alert></div>
    <Field label="SKU / Item code *"><Input required value={f.sku ?? ''} onChange={(e) => setF({ ...f, sku: e.target.value })} /></Field>
    <Field label="Product name *"><Input required value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <Field label="Category *"><Select required value={f.category_id ?? ''} onChange={(e) => setF({ ...f, category_id: Number(e.target.value) })}>
      <option value="">Select…</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
    <Field label="Unit of measurement *"><Select value={f.uom ?? 'pcs'} onChange={(e) => setF({ ...f, uom: e.target.value })}>
      {UOMS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
    <Field label="Default selling price (₹)" hint="Reference only; customers are billed at their assigned price"><Input type="number" step="0.01" min="0" value={f.default_price ?? ''} onChange={(e) => setF({ ...f, default_price: Number(e.target.value) })} /></Field>
    <Field label="GST rate (%)"><Select value={String(f.gst_rate ?? 0)} onChange={(e) => setF({ ...f, gst_rate: Number(e.target.value) })}>
      {[0, 5, 12, 18, 28].map((g) => <option key={g} value={g}>{g}%</option>)}</Select></Field>
    <Field label="HSN code"><Input value={f.hsn_code ?? ''} onChange={(e) => setF({ ...f, hsn_code: e.target.value })} /></Field>
    <Field label="Status"><Select value={f.is_active === false ? '0' : '1'} onChange={(e) => setF({ ...f, is_active: e.target.value === '1' })}>
      <option value="1">Active</option><option value="0">Inactive</option></Select></Field>
    <div className="sm:col-span-2"><Field label="Description"><Textarea value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
    <div className="flex justify-end sm:col-span-2"><Button disabled={busy}>{busy ? 'Saving…' : 'Save product'}</Button></div>
  </form>
}

export default function Products() {
  const { profile } = useAuth(); const isAdmin = profile?.role === 'super_admin'
  const [rows, setRows] = useState<Product[] | null>(null); const [cats, setCats] = useState<Category[]>([])
  const [q, setQ] = useState(''); const [cat, setCat] = useState(''); const [status, setStatus] = useState('active')
  const [editing, setEditing] = useState<Partial<Product> | null>(null)
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)

  const load = async () => {
    const [p, c] = await Promise.all([supabase.from('products').select('*').order('name'), supabase.from('product_categories').select('*').order('sort_order')])
    setRows((p.data as Product[]) ?? []); setCats((c.data as Category[]) ?? [])
  }
  useEffect(() => { load() }, [])
  const cmap = useMemo(() => new Map(cats.map((c) => [c.id, c.name])), [cats])
  const filtered = (rows ?? []).filter((p) => (!q || `${p.name} ${p.sku}`.toLowerCase().includes(q.toLowerCase()))
    && (!cat || p.category_id === Number(cat)) && (status === 'all' || (status === 'active') === p.is_active))

  async function importFile(file: File) {
    try {
      const wb = XLSX.read(await file.arrayBuffer())
      const data = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]])
      const byName = new Map(cats.map((c) => [c.name.toLowerCase(), c.id]))
      const rowsIn = data.map((r, i) => {
        const g = (k: string) => r[Object.keys(r).find((x) => x.trim().toLowerCase() === k) ?? ''] as string | number | undefined
        const catId = byName.get(String(g('category') ?? 'other').trim().toLowerCase()) ?? byName.get('other')
        if (!g('sku') || !g('name')) throw new Error(`Row ${i + 2}: SKU and Name are required`)
        return { sku: String(g('sku')).trim().toUpperCase(), name: String(g('name')).trim(), category_id: catId, uom: String(g('uom') ?? 'pcs'),
          default_price: Number(g('price') ?? 0), gst_rate: Number(g('gst') ?? 0), hsn_code: g('hsn') ? String(g('hsn')) : null }
      })
      const { error } = await supabase.from('products').upsert(rowsIn, { onConflict: 'sku' })
      if (error) throw error
      setMsg({ kind: 'success', text: `Imported ${rowsIn.length} products` }); load()
    } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }) }
  }

  return <>
    <PageHeader title="Products" subtitle={`${rows?.filter((r) => r.is_active).length ?? 0} active products`} actions={<>
      <Button variant="secondary" onClick={() => exportXlsx('products', { Products: filtered.map((p) => ({ SKU: p.sku, Name: p.name,
        Category: cmap.get(p.category_id), UOM: p.uom, Price: Number(p.default_price), GST: Number(p.gst_rate), HSN: p.hsn_code, Status: p.is_active ? 'Active' : 'Inactive' })) })}>
        <Download size={15} />Excel</Button>
      {isAdmin && <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-stone-100"
        title="Columns: SKU, Name, Category, UOM, Price, GST, HSN"><Upload size={15} />Import Excel
        <input type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = '' }} /></label>}
      {isAdmin && <Button onClick={() => setEditing({ uom: 'pcs', gst_rate: 5, is_active: true })}><Plus size={16} />Add product</Button>}
    </>} />
    {msg && <div className="mb-3"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
    <Card>
      <div className="mb-3 flex flex-wrap gap-2">
        <Input placeholder="Search name or SKU…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto"><option value="">All categories</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
          <option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option></Select>
      </div>
      {!rows ? <Spinner /> : <Table head={['SKU', 'Product', 'Category', 'UOM', 'Default price', 'GST', 'Status', '']} empty={!filtered.length}>
        {filtered.map((p) => <tr key={p.id} className="hover:bg-stone-50">
          <Td className="font-mono text-xs">{p.sku}</Td><Td className="font-medium">{p.name}</Td><Td>{cmap.get(p.category_id)}</Td><Td>{p.uom}</Td>
          <Td className="tabular-nums">{money(p.default_price)}</Td><Td>{Number(p.gst_rate)}%</Td>
          <Td>{p.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}</Td>
          <Td>{isAdmin && <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>Edit</Button>}</Td>
        </tr>)}
      </Table>}
    </Card>
    <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit product' : 'Add product'} wide>
      {editing && <ProductForm initial={editing} cats={cats} onSaved={() => { setEditing(null); load() }} />}
    </Modal>
  </>
}
