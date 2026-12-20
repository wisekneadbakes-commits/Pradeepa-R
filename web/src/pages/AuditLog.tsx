import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { istDateTime } from '../lib/format'
import { Button, Card, Input, Modal, PageHeader, Select, Spinner, Table, Td } from '../components/ui'

type A = { id: number; at: string; actor_id: string | null; actor_role: string | null; action: string; table_name: string | null; record_id: string | null; old_data: unknown; new_data: unknown }

export default function AuditLog() {
  const [rows, setRows] = useState<A[] | null>(null); const [names, setNames] = useState<Map<string, string>>(new Map())
  const [table, setTable] = useState(''); const [action, setAction] = useState(''); const [from, setFrom] = useState(''); const [page, setPage] = useState(0)
  const [open, setOpen] = useState<A | null>(null)
  useEffect(() => { supabase.from('profiles').select('id,full_name,email').then(({ data }) => setNames(new Map((data ?? []).map((p) => [p.id, p.full_name || p.email])))) }, [])
  useEffect(() => {
    let q = supabase.from('audit_logs').select('*').order('at', { ascending: false }).range(page * 100, page * 100 + 99)
    if (table) q = q.eq('table_name', table); if (action) q = q.eq('action', action); if (from) q = q.gte('at', `${from}T00:00:00+05:30`)
    q.then(({ data }) => setRows((data as A[]) ?? []))
  }, [table, action, from, page])
  return <>
    <PageHeader title="Audit log" subtitle="Every change to masters, prices, orders and users" />
    <Card>
      <div className="mb-3 flex flex-wrap gap-2">
        <Select value={table} onChange={(e) => { setTable(e.target.value); setPage(0) }} className="w-auto"><option value="">All tables</option>
          {['orders', 'order_items', 'customers', 'customer_products', 'products', 'profiles', 'customer_users', 'production_progress', 'company_settings', 'auth.users'].map((t) => <option key={t}>{t}</option>)}</Select>
        <Select value={action} onChange={(e) => { setAction(e.target.value); setPage(0) }} className="w-auto"><option value="">All actions</option>
          {['insert', 'update', 'delete', 'lock_date', 'create_user', 'deactivate_user', 'activate_user', 'reset_password', 'update_user'].map((t) => <option key={t}>{t}</option>)}</Select>
        <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0) }} className="w-auto" />
      </div>
      {!rows ? <Spinner /> : <Table head={['When (IST)', 'User', 'Role', 'Action', 'Table', 'Record', '']} empty={!rows.length}>
        {rows.map((a) => <tr key={a.id}><Td>{istDateTime(a.at)}</Td><Td>{a.actor_id ? names.get(a.actor_id) ?? a.actor_id.slice(0, 8) : 'system'}</Td>
          <Td>{a.actor_role ?? '—'}</Td><Td>{a.action}</Td><Td>{a.table_name}</Td><Td className="font-mono text-xs">{a.record_id?.slice(0, 13)}</Td>
          <Td><Button size="sm" variant="ghost" onClick={() => setOpen(a)}>View</Button></Td></tr>)}
      </Table>}
      <div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
        <Button size="sm" variant="secondary" disabled={(rows?.length ?? 0) < 100} onClick={() => setPage(page + 1)}>Next</Button></div>
    </Card>
    <Modal open={!!open} onClose={() => setOpen(null)} title={`${open?.action} · ${open?.table_name}`} wide>
      <div className="grid gap-3 md:grid-cols-2 text-xs">
        <div><h4 className="mb-1 font-semibold">Before</h4><pre className="max-h-96 overflow-auto rounded bg-stone-100 p-2">{JSON.stringify(open?.old_data, null, 2)}</pre></div>
        <div><h4 className="mb-1 font-semibold">After</h4><pre className="max-h-96 overflow-auto rounded bg-stone-100 p-2">{JSON.stringify(open?.new_data, null, 2)}</pre></div>
      </div>
    </Modal>
  </>
}
