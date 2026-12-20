import { createClient } from '@supabase/supabase-js'
const URL='https://uicmitrweluwfhkfvzlm.supabase.co', KEY='sb_publishable_ujNXPcRPWaqJlAmEe9fSqg_PlwxbPfZ'
const mk = () => createClient(URL, KEY, { auth: { persistSession: false } })
const results = []; const check = (name, ok, detail='') => { results.push([ok ? 'PASS' : 'FAIL', name, detail]); }
const login = async (email, password) => { const c = mk(); const { error } = await c.auth.signInWithPassword({ email, password }); if (error) throw new Error(email+': '+error.message); return c }
const admin = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD)
const fn = async (body) => { const { data, error } = await admin.functions.invoke('admin-users', { body }); if (error) { let m = error.message; try { m = (await error.context.json()).error } catch {} ; throw new Error(m) } return data }
const istDate = (d) => new Date(Date.now() + 5.5*3600e3 + d*86400e3).toISOString().slice(0,10)
const D = istDate(2), PW = 'TestPass-' + Math.random().toString(36).slice(2,10)
const created = { users: [], customers: [], products: [] }
try {
  // masters
  const { data: cats } = await admin.from('product_categories').select('id,name')
  const cat = (n) => cats.find((c) => c.name === n).id
  const { data: custs, error: ce } = await admin.from('customers').insert([
    { customer_code: 'ZZTEST-A', name: 'ZZ Test Counter A', customer_type: 'company_counter', gstin: '29ABCDE1234F1Z5' },
    { customer_code: 'ZZTEST-B', name: 'ZZ Test Retail B', customer_type: 'retail' }]).select()
  check('admin creates customers', !ce, ce?.message); created.customers = custs.map((c) => c.id)
  const [A, B] = custs
  const { data: prods, error: pe } = await admin.from('products').insert([
    { sku: 'ZZT-PUFF', name: 'ZZ Veg Puff', category_id: cat('Puffs'), default_price: 20, gst_rate: 5 },
    { sku: 'ZZT-BRWN', name: 'ZZ Brownie', category_id: cat('Brownies'), default_price: 40, gst_rate: 18 }]).select()
  check('admin creates products', !pe, pe?.message); created.products = prods.map((p) => p.id)
  const [P1, P2] = prods
  const { error: cpe } = await admin.from('customer_products').insert([{ customer_id: A.id, product_id: P1.id, price: 18 }, { customer_id: B.id, product_id: P2.id, price: 38 }])
  check('admin assigns products with customer prices', !cpe, cpe?.message)

  // users via edge function
  const u = {}
  for (const [k, role, cids] of [['cust', 'customer', [A.id]], ['prod', 'production', []], ['disp', 'dispatch', []], ['fin', 'finance', []]]) {
    const r = await fn({ action: 'create', email: `zz-${k}@orderhub.test`, password: PW, full_name: `ZZ ${role}`, role, customer_ids: cids })
    u[k] = r.id; created.users.push(r.id)
  }
  check('edge function creates 4 role users', Object.keys(u).length === 4)

  // non-admin cannot use the edge function
  const cust = await login('zz-cust@orderhub.test', PW)
  { const { error } = await cust.functions.invoke('admin-users', { body: { action: 'create', email: 'x@y.test', password: 'xxxxxxxxx', role: 'super_admin' } }); check('customer blocked from admin-users function', !!error) }

  // CUSTOMER
  { const { data } = await cust.from('customers').select('customer_code'); check('customer sees only own customer', data.length === 1 && data[0].customer_code === 'ZZTEST-A', JSON.stringify(data)) }
  { const { data } = await cust.from('products').select('id'); check('customer cannot read products table (default prices hidden)', data.length === 0) }
  { const { data } = await cust.rpc('my_catalog', { p_customer: A.id }); check('customer catalog = own products at own price', data.length === 1 && Number(data[0].price) === 18, JSON.stringify(data)) }
  { const { data } = await cust.rpc('my_catalog', { p_customer: B.id }); check('customer cannot read other customer catalog', data.length === 0) }
  { const { data } = await cust.from('customer_products').select('*'); check('customer sees only own price rows', data.length === 1 && data[0].customer_id === A.id) }
  const { data: order, error: oe } = await cust.from('orders').insert({ customer_id: A.id, delivery_date: D }).select().single()
  check('customer places order before cutoff', !oe, oe?.message)
  { const { error } = await cust.from('order_items').insert({ order_id: order.id, product_id: P1.id, quantity: 10, unit_price: 1 }); check('customer adds item', !error, error?.message) }
  { const { data } = await cust.from('orders').select('total').eq('id', order.id).single(); check('server-side price used (10 x 18 + 5% GST = 189)', Number(data.total) === 189, data.total) }
  { const { error } = await cust.from('order_items').insert({ order_id: order.id, product_id: P2.id, quantity: 1 }); check('customer cannot order unassigned product', !!error, error?.message) }
  { const { error } = await cust.from('orders').insert({ customer_id: B.id, delivery_date: D }); check('customer cannot order for another customer', !!error, error?.message) }
  { const { error } = await cust.from('orders').insert({ customer_id: A.id, delivery_date: istDate(-1) }); check('customer cannot order after cutoff', !!error, error?.message) }
  { const { error } = await cust.from('orders').update({ status: 'confirmed' }).eq('id', order.id); check('customer cannot confirm own order', !!error, error?.message) }
  { const { error } = await cust.from('profiles').update({ role: 'super_admin' }).eq('id', u.cust); check('customer cannot escalate role', !!error, error?.message) }
  { const { error } = await cust.from('order_items').update({ quantity: 15 }).eq('order_id', order.id); const { data } = await cust.from('orders').select('total').eq('id', order.id).single()
    check('customer edits qty before cutoff (15 x 18 x 1.05 = 283.5)', !error && Number(data.total) === 283.5, error?.message ?? data.total) }
  { const { data } = await cust.from('audit_logs').select('id'); check('customer cannot read audit log', data.length === 0) }

  // PRODUCTION
  const prod = await login('zz-prod@orderhub.test', PW)
  { const { data } = await prod.rpc('production_requirements', { p_date: D }); const r = data.find((x) => x.sku === 'ZZT-PUFF'); check('production sees consolidated requirement 15', r && Number(r.required_qty) === 15, JSON.stringify(r)) }
  { const { data } = await prod.from('customer_products').select('*'); check('production cannot see customer prices', data.length === 0) }
  { await prod.from('order_items').update({ quantity: 99 }).eq('order_id', order.id); const { data } = await admin.from('order_items').select('quantity').eq('order_id', order.id).single(); check('production cannot change ordered qty', Number(data.quantity) === 15) }
  { const { error } = await prod.rpc('update_production', { p_date: D, p_product: P1.id, p_produced: 15, p_status: 'completed' }); check('production updates progress', !error, error?.message) }

  // ADMIN lock
  { const { data, error } = await admin.rpc('lock_orders_for_date', { p_date: D }); check('admin locks orders for date', !error && data >= 1, error?.message ?? data) }
  { const { error } = await cust.from('order_items').update({ quantity: 1 }).eq('order_id', order.id); const { data } = await admin.from('order_items').select('quantity').eq('order_id', order.id).single(); check('customer cannot edit locked order', Number(data.quantity) === 15, error?.message) }
  { const { error } = await prod.rpc('set_order_status', { p_order: order.id, p_status: 'ready' }); check('production marks order ready', !error, error?.message) }

  // DISPATCH
  const disp = await login('zz-disp@orderhub.test', PW)
  const { data: item } = await disp.from('order_items').select('id').eq('order_id', order.id).single()
  { const { error } = await disp.rpc('record_item_dispatch', { p_item: item.id, p_packed: 14 }); check('dispatch records packed qty', !error, error?.message) }
  { const { error } = await disp.rpc('set_order_status', { p_order: order.id, p_status: 'packed' }); check('dispatch marks packed', !error, error?.message) }
  { const { data, error } = await disp.rpc('set_order_status', { p_order: order.id, p_status: 'dispatched', p_remarks: 'Van 2, 1 short', p_dispatch_date: D }); check('dispatch marks dispatched with date & remarks', !error && data.dispatch_date === D, error?.message) }
  { const { error } = await disp.rpc('set_order_status', { p_order: order.id, p_status: 'confirmed' }); check('dispatch cannot move order backwards', !!error, error?.message) }

  // FINANCE
  const fin = await login('zz-fin@orderhub.test', PW)
  { const { data } = await fin.from('orders').select('total').eq('id', order.id).single(); check('finance sees order value', Number(data.total) === 283.5) }
  { await fin.from('customer_products').update({ price: 1 }).eq('customer_id', A.id); const { data } = await admin.from('customer_products').select('price').eq('customer_id', A.id).single(); check('finance cannot change prices', Number(data.price) === 18) }
  { const { error } = await fin.rpc('set_order_status', { p_order: order.id, p_status: 'delivered' }); check('finance cannot change status', !!error) }
  { const { data } = await fin.from('audit_logs').select('id'); check('finance cannot read audit log', data.length === 0) }

  { const { error } = await disp.rpc('set_order_status', { p_order: order.id, p_status: 'delivered' }); check('dispatch marks delivered', !error, error?.message) }
  { const { data } = await cust.from('orders').select('status,dispatch_remarks').eq('id', order.id).single(); check('customer sees status & dispatch remarks', data.status === 'delivered', JSON.stringify(data)) }
  { const { data } = await admin.from('audit_logs').select('id').limit(5); check('admin reads audit log', data.length > 0) }
  { await fn({ action: 'set_active', user_id: u.fin, active: false }); const c = mk(); const { error } = await c.auth.signInWithPassword({ email: 'zz-fin@orderhub.test', password: PW }); check('deactivated user cannot sign in', !!error, error?.message) }
} catch (e) { check('UNEXPECTED', false, e.message) }
finally {
  // cleanup test data
  await admin.from('orders').delete().in('customer_id', created.customers)
  await admin.from('production_progress').delete().in('product_id', created.products)
  await admin.from('customer_products').delete().in('customer_id', created.customers)
  await admin.from('customers').delete().in('id', created.customers)
  await admin.from('products').delete().in('id', created.products)
  for (const id of created.users) { try { await fn({ action: 'delete', user_id: id }) } catch (e) { check('cleanup user', false, e.message) } }
  const { count } = await admin.from('customers').select('id', { count: 'exact', head: true }).like('customer_code', 'ZZTEST%')
  check('cleanup removed test data', count === 0)
}
for (const r of results) console.log(r.join(' | '))
console.log(`\n${results.filter((r) => r[0] === 'PASS').length}/${results.length} passed`)
