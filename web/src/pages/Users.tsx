import { useEffect, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { ROLE_LABEL, type AppRole, type Customer, type Profile } from '../lib/types'
import { errMsg, istDateTime } from '../lib/format'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td } from '../components/ui'

async function adminUsers(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) {
    let msg = error.message
    try { const ctx = (error as { context?: Response }).context; if (ctx) msg = (await ctx.json()).error ?? msg } catch { /* keep msg */ }
    throw new Error(msg)
  }
  return data
}

export default function Users() {
  const { profile: me } = useAuth()
  const [rows, setRows] = useState<Profile[] | null>(null); const [customers, setCustomers] = useState<Customer[]>([])
  const [links, setLinks] = useState<{ user_id: string; customer_id: string }[]>([])
  const [q, setQ] = useState(''); const [role, setRole] = useState('')
  const [creating, setCreating] = useState(false); const [resetFor, setResetFor] = useState<Profile | null>(null)
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)

  const load = async () => {
    const [p, c, l] = await Promise.all([supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('customers').select('*').eq('is_active', true).order('name'), supabase.from('customer_users').select('user_id,customer_id')])
    setRows((p.data as Profile[]) ?? []); setCustomers((c.data as Customer[]) ?? []); setLinks(l.data ?? [])
  }
  useEffect(() => { load() }, [])
  const cname = new Map(customers.map((c) => [c.id, c.name]))

  async function run(body: Record<string, unknown>, ok: string) {
    try { await adminUsers(body); setMsg({ kind: 'success', text: ok }); load() } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }) }
  }

  const filtered = (rows ?? []).filter((u) => (!q || `${u.full_name} ${u.email}`.toLowerCase().includes(q.toLowerCase())) && (!role || u.role === role))

  return <>
    <PageHeader title="Users" subtitle="Create logins, set roles, deactivate access" actions={<Button onClick={() => setCreating(true)}><Plus size={16} />Create user</Button>} />
    {msg && <div className="mb-3"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
    <Card>
      <div className="mb-3 flex flex-wrap gap-2">
        <Input placeholder="Search name or email…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={role} onChange={(e) => setRole(e.target.value)} className="w-auto"><option value="">All roles</option>
          {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
      </div>
      {!rows ? <Spinner /> : <Table head={['Name', 'Email', 'Role', 'Customer accounts', 'Created', 'Status', '']} empty={!filtered.length}>
        {filtered.map((u) => <tr key={u.id}>
          <Td className="font-medium">{u.full_name || '—'}</Td><Td>{u.email}</Td>
          <Td><Select value={u.role} className="w-auto py-1" disabled={u.id === me?.id}
            onChange={(e) => run({ action: 'update', user_id: u.id, role: e.target.value }, 'Role updated')}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Td>
          <Td className="max-w-xs truncate">{links.filter((l) => l.user_id === u.id).map((l) => cname.get(l.customer_id)).filter(Boolean).join(', ') || '—'}</Td>
          <Td>{istDateTime(u.created_at)}</Td>
          <Td>{u.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}</Td>
          <Td className="space-x-1">
            <Button size="sm" variant="ghost" onClick={() => setResetFor(u)}>Reset password</Button>
            {u.id !== me?.id && <Button size="sm" variant={u.is_active ? 'ghost' : 'secondary'}
              onClick={() => run({ action: 'set_active', user_id: u.id, active: !u.is_active }, u.is_active ? 'User deactivated' : 'User activated')}>
              {u.is_active ? 'Deactivate' : 'Activate'}</Button>}
          </Td>
        </tr>)}
      </Table>}
    </Card>
    <Modal open={creating} onClose={() => setCreating(false)} title="Create user">
      <CreateUser customers={customers} onDone={(t) => { setCreating(false); setMsg({ kind: 'success', text: t }); load() }} />
    </Modal>
    <Modal open={!!resetFor} onClose={() => setResetFor(null)} title={`Reset password · ${resetFor?.email}`}>
      <ResetPw onSubmit={async (pw) => { await run({ action: 'reset_password', user_id: resetFor!.id, password: pw }, 'Password reset'); setResetFor(null) }} />
    </Modal>
  </>
}

function ResetPw({ onSubmit }: { onSubmit: (pw: string) => void }) {
  const [pw, setPw] = useState('')
  return <form onSubmit={(e) => { e.preventDefault(); onSubmit(pw) }} className="space-y-3">
    <Field label="New password" hint="At least 8 characters. Share it with the user securely."><Input value={pw} minLength={8} required onChange={(e) => setPw(e.target.value)} /></Field>
    <div className="flex justify-end"><Button>Reset</Button></div></form>
}

function CreateUser({ customers, onDone }: { customers: Customer[]; onDone: (msg: string) => void }) {
  const [f, setF] = useState({ full_name: '', email: '', mobile: '', password: '', role: 'customer' as AppRole })
  const [cids, setCids] = useState<string[]>([]); const [cq, setCq] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await adminUsers({ action: 'create', ...f, customer_ids: f.role === 'customer' ? cids : [] }); onDone(`User ${f.email} created`) }
    catch (e) { setErr(errMsg(e)) } finally { setBusy(false) }
  }
  return <form onSubmit={submit} className="space-y-3">
    <Alert>{err}</Alert>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Full name *"><Input required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
      <Field label="Role *"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as AppRole })}>
        {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      <Field label="Email (login) *"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      <Field label="Mobile"><Input value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Field label="Initial password *" hint="At least 8 characters"><Input required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field></div>
    </div>
    {f.role === 'customer' && <Field label={`Customer accounts this login can order for (${cids.length})`}>
      <Input placeholder="Filter customers…" value={cq} onChange={(e) => setCq(e.target.value)} className="mb-2" />
      <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">
        {customers.filter((c) => !cq || `${c.name} ${c.customer_code}`.toLowerCase().includes(cq.toLowerCase())).map((c) =>
          <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cids.includes(c.id)}
            onChange={(e) => setCids(e.target.checked ? [...cids, c.id] : cids.filter((x) => x !== c.id))} />{c.name} <span className="text-xs text-stone-500">{c.customer_code}</span></label>)}
      </div></Field>}
    <div className="flex justify-end"><Button disabled={busy}>{busy ? 'Creating…' : 'Create user'}</Button></div>
  </form>
}
