// CRAEV OrderHub: admin-only user management.
// Uses the service-role key, which exists only inside the Edge Function runtime
// (SUPABASE_SERVICE_ROLE_KEY is injected by Supabase, never shipped to the browser).
import { createClient } from 'npm:@supabase/supabase-js@2'

const ROLES = ['super_admin', 'customer', 'production', 'dispatch', 'finance']
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  // Identify caller from their JWT and require an active super_admin profile
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: who, error: whoErr } = await admin.auth.getUser(token)
  if (whoErr || !who.user) return json({ error: 'Not signed in' }, 401)
  const { data: caller } = await admin.from('profiles').select('role,is_active').eq('id', who.user.id).single()
  if (!caller || caller.role !== 'super_admin' || !caller.is_active) return json({ error: 'Super Admin only' }, 403)

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'Invalid JSON' }, 400) }
  const action = String(body.action ?? '')

  const audit = (act: string, record: string, data: unknown) =>
    admin.from('audit_logs').insert({ actor_id: who.user!.id, actor_role: 'super_admin', action: act, table_name: 'auth.users', record_id: record, new_data: data })

  try {
    if (action === 'create') {
      const email = String(body.email ?? '').trim().toLowerCase()
      const password = String(body.password ?? '')
      const role = String(body.role ?? '')
      const full_name = String(body.full_name ?? '').trim()
      const mobile = body.mobile ? String(body.mobile) : null
      const customerIds = Array.isArray(body.customer_ids) ? body.customer_ids.map(String) : []
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Valid email required' }, 400)
      if (password.length < 8) return json({ error: 'Password must be at least 8 characters' }, 400)
      if (!ROLES.includes(role)) return json({ error: 'Invalid role' }, 400)

      const { data, error } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { full_name },
        app_metadata: { role, created_by_admin: true },
      })
      if (error) return json({ error: error.message }, 400)
      const uid = data.user.id
      await admin.from('profiles').update({ full_name, mobile, role, is_active: true }).eq('id', uid)
      if (role === 'customer' && customerIds.length) {
        const { error: lErr } = await admin.from('customer_users').insert(customerIds.map((c) => ({ customer_id: c, user_id: uid })))
        if (lErr) return json({ error: `User created but linking failed: ${lErr.message}`, id: uid }, 207)
      }
      await audit('create_user', uid, { email, role, customerIds })
      return json({ id: uid })
    }

    const userId = String(body.user_id ?? '')
    if (!userId) return json({ error: 'user_id required' }, 400)

    if (action === 'set_active') {
      const active = Boolean(body.active)
      if (!active && userId === who.user.id) return json({ error: 'You cannot deactivate yourself' }, 400)
      const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' })
      if (error) return json({ error: error.message }, 400)
      await admin.from('profiles').update({ is_active: active }).eq('id', userId)
      await audit(active ? 'activate_user' : 'deactivate_user', userId, { active })
      return json({ ok: true })
    }

    if (action === 'reset_password') {
      const password = String(body.password ?? '')
      if (password.length < 8) return json({ error: 'Password must be at least 8 characters' }, 400)
      const { error } = await admin.auth.admin.updateUserById(userId, { password })
      if (error) return json({ error: error.message }, 400)
      await audit('reset_password', userId, {})
      return json({ ok: true })
    }

    if (action === 'update') {
      const role = body.role ? String(body.role) : undefined
      if (role && !ROLES.includes(role)) return json({ error: 'Invalid role' }, 400)
      if (role && userId === who.user.id && role !== 'super_admin') return json({ error: 'You cannot remove your own admin role' }, 400)
      const patch: Record<string, unknown> = {}
      if (role) patch.role = role
      if (body.full_name !== undefined) patch.full_name = String(body.full_name)
      if (body.mobile !== undefined) patch.mobile = body.mobile ? String(body.mobile) : null
      const { error } = await admin.from('profiles').update(patch).eq('id', userId)
      if (error) return json({ error: error.message }, 400)
      if (role) await admin.auth.admin.updateUserById(userId, { app_metadata: { role } })
      await audit('update_user', userId, patch)
      return json({ ok: true })
    }

    if (action === 'delete') {
      if (userId === who.user.id) return json({ error: 'You cannot delete yourself' }, 400)
      const { count } = await admin.from('orders').select('id', { count: 'exact', head: true }).eq('placed_by', userId)
      if (count) return json({ error: 'This user has placed orders. Deactivate the user instead.' }, 400)
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) return json({ error: error.message }, 400)
      await audit('delete_user', userId, {})
      return json({ ok: true })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Server error' }, 500)
  }
})
