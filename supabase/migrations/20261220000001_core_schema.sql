-- =====================================================================
-- CRAEV ORDERHUB : core schema, roles and Row Level Security
-- Timezone: Asia/Kolkata. All "business dates" are IST calendar dates.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.app_role as enum ('super_admin', 'customer', 'production', 'dispatch', 'finance');
create type public.customer_type as enum ('company_counter', 'retail', 'wholesale');
create type public.order_status as enum (
  'draft',          -- being built by customer, not yet submitted
  'pending',        -- submitted by customer, editable until cutoff
  'confirmed',      -- accepted by admin
  'locked',         -- cutoff passed / locked by admin, no edits
  'in_production',
  'ready',          -- production complete
  'packed',
  'dispatched',
  'delivered',
  'cancelled'
);
create type public.production_status as enum ('not_started', 'in_progress', 'completed');

-- ---------------------------------------------------------------------
-- Company settings (singleton row)
-- ---------------------------------------------------------------------
create table public.company_settings (
  id                 boolean primary key default true check (id),
  company_name       text not null default 'CRAEV',
  address            text,
  gstin              text,
  phone              text,
  email              text,
  timezone           text not null default 'Asia/Kolkata',
  -- Orders for delivery date D close at cutoff_time on (D - cutoff_day_offset)
  cutoff_time        time not null default '22:00',
  cutoff_day_offset  int  not null default 1 check (cutoff_day_offset between 0 and 7),
  auto_lock_at_cutoff boolean not null default true,
  order_no_prefix    text not null default 'ORD',
  updated_at         timestamptz not null default now(),
  updated_by         uuid
);
insert into public.company_settings default values;

-- ---------------------------------------------------------------------
-- Profiles: one per auth user, carries the role
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  email       text,
  mobile      text,
  role        public.app_role not null default 'customer',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Customers and their authorised logins
-- ---------------------------------------------------------------------
create table public.customers (
  id                uuid primary key default gen_random_uuid(),
  customer_code     text not null unique,
  name              text not null,
  customer_type     public.customer_type not null,
  contact_person    text,
  mobile            text,
  email             text,
  billing_address   text,
  delivery_address  text,
  gstin             text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  payment_terms     text,
  route             text,
  cutoff_time_override time,          -- optional per-customer cutoff
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references public.profiles(id)
);

create table public.customer_users (
  customer_id  uuid not null references public.customers(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (customer_id, user_id)
);
create index on public.customer_users(user_id);

-- ---------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------
create table public.product_categories (
  id         serial primary key,
  name       text not null unique,
  sort_order int not null default 0,
  is_active  boolean not null default true
);
insert into public.product_categories(name, sort_order) values
  ('Cakes',1),('Breads',2),('Puffs',3),('Cookies',4),('Brownies',5),
  ('Muffins',6),('Sandwiches',7),('Confectionery',8),('Other',99);

create table public.products (
  id             uuid primary key default gen_random_uuid(),
  sku            text not null unique,
  name           text not null,
  category_id    int not null references public.product_categories(id),
  uom            text not null default 'pcs',
  default_price  numeric(12,2) not null default 0 check (default_price >= 0),
  gst_rate       numeric(5,2) not null default 0 check (gst_rate between 0 and 28),
  hsn_code       text,
  description    text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Products assigned to a customer, with that customer's price
create table public.customer_products (
  customer_id  uuid not null references public.customers(id) on delete cascade,
  product_id   uuid not null references public.products(id) on delete cascade,
  price        numeric(12,2) not null check (price >= 0),
  min_qty      numeric(12,2) not null default 0,
  is_active    boolean not null default true,
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles(id),
  primary key (customer_id, product_id)
);
create index on public.customer_products(product_id);

-- ---------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------
create sequence public.order_no_seq;

create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  order_no         text not null unique,
  customer_id      uuid not null references public.customers(id),
  delivery_date    date not null,
  status           public.order_status not null default 'pending',
  subtotal         numeric(14,2) not null default 0,
  tax_total        numeric(14,2) not null default 0,
  total            numeric(14,2) not null default 0,
  customer_notes   text,
  internal_notes   text,
  placed_by        uuid references public.profiles(id),
  submitted_at     timestamptz,
  confirmed_at     timestamptz,
  locked_at        timestamptz,
  packed_at        timestamptz,
  dispatched_at    timestamptz,
  delivered_at     timestamptz,
  dispatch_date    date,
  dispatch_remarks text,
  invoice_ref      text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (customer_id, delivery_date)
);
create index on public.orders(delivery_date);
create index on public.orders(status);

create table public.order_items (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders(id) on delete cascade,
  product_id      uuid not null references public.products(id),
  quantity        numeric(12,2) not null check (quantity > 0),
  unit_price      numeric(12,2) not null default 0,   -- snapshot, set server-side
  gst_rate        numeric(5,2)  not null default 0,   -- snapshot, set server-side
  line_total      numeric(14,2) not null default 0,
  packed_qty      numeric(12,2),
  dispatched_qty  numeric(12,2),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (order_id, product_id)
);
create index on public.order_items(product_id);

-- Production progress per delivery date and product
create table public.production_progress (
  delivery_date  date not null,
  product_id     uuid not null references public.products(id),
  produced_qty   numeric(12,2) not null default 0 check (produced_qty >= 0),
  status         public.production_status not null default 'not_started',
  remarks        text,
  updated_at     timestamptz not null default now(),
  updated_by     uuid references public.profiles(id),
  primary key (delivery_date, product_id)
);

-- Audit log (append only)
create table public.audit_logs (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_role  public.app_role,
  action      text not null,
  table_name  text,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb
);
create index on public.audit_logs(at desc);
create index on public.audit_logs(table_name, record_id);

-- =====================================================================
-- Helper functions (SECURITY DEFINER so RLS policies can call them
-- without recursion). All pinned to an empty search_path.
-- =====================================================================
create or replace function public.current_app_role()
returns public.app_role language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_app_role() = 'super_admin', false)
$$;

create or replace function public.has_role(variadic roles public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_app_role() = any(roles), false)
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_role('super_admin','production','dispatch','finance')
$$;

create or replace function public.my_customer_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select cu.customer_id
  from public.customer_users cu
  join public.customers c on c.id = cu.customer_id and c.is_active
  join public.profiles p on p.id = cu.user_id and p.is_active and p.role = 'customer'
  where cu.user_id = auth.uid()
$$;

create or replace function public.ist_now()
returns timestamp language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kolkata')
$$;

create or replace function public.ist_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

-- Cutoff moment (timestamptz) for a customer's delivery date
create or replace function public.order_cutoff(p_customer uuid, p_delivery date)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select ((p_delivery - s.cutoff_day_offset)
          + coalesce(c.cutoff_time_override, s.cutoff_time)) at time zone 'Asia/Kolkata'
  from public.company_settings s
  left join public.customers c on c.id = p_customer
$$;

create or replace function public.before_cutoff(p_customer uuid, p_delivery date)
returns boolean language sql stable set search_path = '' as $$
  select now() < public.order_cutoff(p_customer, p_delivery)
$$;

-- Can the current customer user still edit this order?
create or replace function public.customer_can_edit(p_order uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.orders o
    where o.id = p_order
      and o.customer_id in (select public.my_customer_ids())
      and o.status in ('draft','pending')
      and public.before_cutoff(o.customer_id, o.delivery_date)
  )
$$;

-- =====================================================================
-- Triggers
-- =====================================================================
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','customers','products','customer_products','orders','order_items','production_progress','company_settings'] loop
    execute format('create trigger trg_touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- New auth user -> profile (role always 'customer' unless created by admin function)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, email, full_name, role, is_active)
  values (
    new.id, new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce((new.raw_app_meta_data->>'role')::public.app_role, 'customer'),
    -- self sign-ups are inactive until an admin activates them
    coalesce((new.raw_app_meta_data->>'created_by_admin')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users cannot change their own role / active flag
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_active is distinct from old.is_active
       or new.id is distinct from old.id or new.email is distinct from old.email then
      raise exception 'Not authorised to change role, status or email';
    end if;
  end if;
  return new;
end $$;
create trigger trg_guard_profile before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Order defaults and guards
create or replace function public.orders_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_role public.app_role := public.current_app_role();
begin
  if tg_op = 'INSERT' then
    new.order_no := coalesce(nullif(new.order_no, ''),
      (select order_no_prefix from public.company_settings) || '-' ||
      to_char(new.delivery_date, 'YYMMDD') || '-' || lpad(nextval('public.order_no_seq')::text, 5, '0'));
    new.placed_by := coalesce(auth.uid(), new.placed_by);
    new.subtotal := 0; new.tax_total := 0; new.total := 0;
    if new.status = 'pending' then new.submitted_at := now(); end if;
  end if;

  -- Customer users: only draft/pending, before cutoff, may not touch staff fields
  -- (skipped for internal system updates such as total recalculation)
  if auth.uid() is not null and v_role = 'customer'
     and coalesce(current_setting('craev.internal', true), '') <> '1' then
    if new.customer_id not in (select public.my_customer_ids()) then
      raise exception 'Not authorised for this customer';
    end if;
    if not public.before_cutoff(new.customer_id, new.delivery_date) then
      raise exception 'Order cutoff has passed for %', new.delivery_date;
    end if;
    if new.status not in ('draft','pending','cancelled') then
      raise exception 'Customers cannot set status %', new.status;
    end if;
    if tg_op = 'UPDATE' then
      if old.status not in ('draft','pending') then
        raise exception 'Order is % and can no longer be edited', old.status;
      end if;
      if new.customer_id <> old.customer_id or new.delivery_date <> old.delivery_date
         or new.order_no <> old.order_no
         or new.internal_notes is distinct from old.internal_notes
         or new.invoice_ref is distinct from old.invoice_ref
         or new.dispatch_remarks is distinct from old.dispatch_remarks
         or new.subtotal <> old.subtotal or new.total <> old.total or new.tax_total <> old.tax_total then
        raise exception 'Customers may only change notes and submit/cancel';
      end if;
      if new.status = 'pending' and old.status = 'draft' then new.submitted_at := now(); end if;
    end if;
  end if;
  return new;
end $$;
create trigger trg_orders_before_write before insert or update on public.orders
  for each row execute function public.orders_before_write();

-- Order items: price is ALWAYS taken from customer_products, never the client
create or replace function public.order_items_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; v_price numeric; v_gst numeric; v_status public.order_status;
        v_role public.app_role := public.current_app_role();
begin
  select o.customer_id, o.status into v_customer, v_status from public.orders o where o.id = new.order_id;

  if tg_op = 'INSERT' or new.product_id <> old.product_id or new.quantity <> old.quantity then
    select cp.price, p.gst_rate into v_price, v_gst
    from public.customer_products cp join public.products p on p.id = cp.product_id
    where cp.customer_id = v_customer and cp.product_id = new.product_id
      and cp.is_active and p.is_active;
    if v_price is null then
      raise exception 'Product is not assigned to this customer';
    end if;
    new.unit_price := v_price;
    new.gst_rate := v_gst;
  elsif tg_op = 'UPDATE' then
    new.unit_price := old.unit_price;
    new.gst_rate := old.gst_rate;
  end if;
  new.line_total := round(new.quantity * new.unit_price, 2);

  -- Only admin may change ordered quantity once order left draft/pending
  if auth.uid() is not null and v_role <> 'super_admin' then
    if v_role = 'customer' then
      if not public.customer_can_edit(new.order_id) then
        raise exception 'Order can no longer be edited';
      end if;
      if tg_op = 'UPDATE' and (new.packed_qty is distinct from old.packed_qty
          or new.dispatched_qty is distinct from old.dispatched_qty) then
        raise exception 'Not authorised';
      end if;
    elsif v_role = 'dispatch' then
      if tg_op = 'INSERT' or new.quantity <> old.quantity or new.product_id <> old.product_id then
        raise exception 'Dispatch users can only record packed / dispatched quantities';
      end if;
    else
      raise exception 'Not authorised to modify order items';
    end if;
  end if;
  return new;
end $$;
create trigger trg_items_before_write before insert or update on public.order_items
  for each row execute function public.order_items_before_write();

create or replace function public.order_items_guard_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_admin() and not public.customer_can_edit(old.order_id) then
    raise exception 'Order can no longer be edited';
  end if;
  return old;
end $$;
create trigger trg_items_guard_delete before delete on public.order_items
  for each row execute function public.order_items_guard_delete();

-- Recalculate order totals
create or replace function public.recalc_order_totals()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_order uuid := coalesce(new.order_id, old.order_id);
begin
  perform set_config('craev.internal', '1', true);
  update public.orders o set
    subtotal  = t.sub,
    tax_total = t.tax,
    total     = t.sub + t.tax
  from (
    select coalesce(sum(line_total),0) sub,
           coalesce(sum(round(line_total * gst_rate / 100, 2)),0) tax
    from public.order_items where order_id = v_order
  ) t
  where o.id = v_order;
  perform set_config('craev.internal', '', true);
  return null;
end $$;
create trigger trg_items_totals after insert or update or delete on public.order_items
  for each row execute function public.recalc_order_totals();

-- Generic audit trigger
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs(actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(), public.current_app_role(), lower(tg_op), tg_table_name,
    coalesce(
      case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end ->> 'id',
      case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end ->> 'customer_id'
    ),
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end
  );
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','customers','customer_users','products','customer_products','orders','order_items','production_progress','company_settings'] loop
    execute format('create trigger trg_audit after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t);
  end loop;
end $$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.company_settings    enable row level security;
alter table public.profiles            enable row level security;
alter table public.customers           enable row level security;
alter table public.customer_users      enable row level security;
alter table public.product_categories  enable row level security;
alter table public.products            enable row level security;
alter table public.customer_products   enable row level security;
alter table public.orders              enable row level security;
alter table public.order_items         enable row level security;
alter table public.production_progress enable row level security;
alter table public.audit_logs          enable row level security;

-- company_settings: everyone signed-in can read (cutoff), only admin writes
create policy settings_read  on public.company_settings for select to authenticated using (true);
create policy settings_admin on public.company_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- profiles
create policy profiles_self_read  on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
create policy profiles_self_upd   on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_all  on public.profiles for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- customers
create policy customers_staff_read on public.customers for select to authenticated using (public.is_staff());
create policy customers_own_read   on public.customers for select to authenticated using (id in (select public.my_customer_ids()));
create policy customers_admin_all  on public.customers for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- customer_users
create policy cu_own_read   on public.customer_users for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy cu_admin_all  on public.customer_users for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- categories: read for all signed-in, admin writes
create policy cat_read  on public.product_categories for select to authenticated using (true);
create policy cat_admin on public.product_categories for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- products: staff read all; customers use the my_catalog() function (hides default price)
create policy products_staff_read on public.products for select to authenticated using (public.is_staff());
create policy products_admin_all  on public.products for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- customer_products: admin + finance read all; customers read only their own rows
create policy cp_staff_read on public.customer_products for select to authenticated using (public.has_role('super_admin','finance'));
create policy cp_own_read   on public.customer_products for select to authenticated using (customer_id in (select public.my_customer_ids()));
create policy cp_admin_all  on public.customer_products for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- orders
create policy orders_staff_read  on public.orders for select to authenticated using (public.is_staff());
create policy orders_own_read    on public.orders for select to authenticated using (customer_id in (select public.my_customer_ids()));
create policy orders_own_insert  on public.orders for insert to authenticated
  with check (customer_id in (select public.my_customer_ids()) and public.current_app_role() = 'customer');
create policy orders_own_update  on public.orders for update to authenticated
  using (customer_id in (select public.my_customer_ids()) and status in ('draft','pending'))
  with check (customer_id in (select public.my_customer_ids()));
create policy orders_admin_all   on public.orders for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- production / dispatch / finance change status only through RPCs below (no direct UPDATE)

-- order_items
create policy items_staff_read  on public.order_items for select to authenticated using (public.is_staff());
create policy items_own_read    on public.order_items for select to authenticated
  using (order_id in (select id from public.orders where customer_id in (select public.my_customer_ids())));
create policy items_own_write   on public.order_items for insert to authenticated with check (public.customer_can_edit(order_id));
create policy items_own_update  on public.order_items for update to authenticated using (public.customer_can_edit(order_id)) with check (public.customer_can_edit(order_id));
create policy items_own_delete  on public.order_items for delete to authenticated using (public.customer_can_edit(order_id));
create policy items_admin_all   on public.order_items for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- production_progress
create policy prod_read  on public.production_progress for select to authenticated using (public.is_staff());
create policy prod_write on public.production_progress for all to authenticated
  using (public.has_role('super_admin','production')) with check (public.has_role('super_admin','production'));

-- audit_logs: admin read only; nobody writes directly (triggers are SECURITY DEFINER)
create policy audit_admin_read on public.audit_logs for select to authenticated using (public.is_admin());

-- =====================================================================
-- Read functions / views
-- =====================================================================

-- Customer catalogue: assigned products with the customer's own price only
create or replace function public.my_catalog(p_customer uuid)
returns table (product_id uuid, sku text, name text, category text, uom text, price numeric, gst_rate numeric, min_qty numeric)
language sql stable security definer set search_path = '' as $$
  select p.id, p.sku, p.name, c.name, p.uom, cp.price, p.gst_rate, cp.min_qty
  from public.customer_products cp
  join public.products p on p.id = cp.product_id and p.is_active
  join public.product_categories c on c.id = p.category_id
  where cp.customer_id = p_customer and cp.is_active
    and (p_customer in (select public.my_customer_ids()) or public.is_admin())
  order by c.sort_order, p.name
$$;

-- Consolidated production requirement for a delivery date
create or replace function public.production_requirements(p_date date)
returns table (product_id uuid, sku text, product_name text, category text, uom text,
               required_qty numeric, produced_qty numeric, status public.production_status,
               order_count bigint)
language sql stable security definer set search_path = '' as $$
  select p.id, p.sku, p.name, c.name, p.uom,
         sum(oi.quantity), coalesce(pp.produced_qty, 0), coalesce(pp.status, 'not_started'),
         count(distinct o.id)
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  join public.products p on p.id = oi.product_id
  join public.product_categories c on c.id = p.category_id
  left join public.production_progress pp on pp.delivery_date = o.delivery_date and pp.product_id = p.id
  where o.delivery_date = p_date
    and o.status not in ('draft','cancelled')
    and public.has_role('super_admin','production','dispatch')
  group by p.id, p.sku, p.name, c.name, c.sort_order, p.uom, pp.produced_qty, pp.status
  order by c.sort_order, p.name
$$;

-- =====================================================================
-- Status-change RPCs (server-side validation of who may do what)
-- =====================================================================
create or replace function public.set_order_status(p_order uuid, p_status public.order_status, p_remarks text default null, p_dispatch_date date default null)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare v_role public.app_role := public.current_app_role(); o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'Order not found'; end if;

  if v_role = 'super_admin' then
    null; -- admin may move to any status
  elsif v_role = 'production' and p_status in ('in_production','ready')
        and o.status in ('confirmed','locked','in_production','ready') then
    null;
  elsif v_role = 'dispatch' and p_status in ('packed','dispatched','delivered')
        and o.status in ('locked','in_production','ready','packed','dispatched') then
    null;
  else
    raise exception 'Role % cannot move order from % to %', v_role, o.status, p_status;
  end if;

  update public.orders set
    status = p_status,
    confirmed_at  = case when p_status = 'confirmed'  then now() else confirmed_at end,
    locked_at     = case when p_status = 'locked'     then now() else locked_at end,
    packed_at     = case when p_status = 'packed'     then now() else packed_at end,
    dispatched_at = case when p_status = 'dispatched' then now() else dispatched_at end,
    delivered_at  = case when p_status = 'delivered'  then now() else delivered_at end,
    dispatch_date = case when p_status = 'dispatched' then coalesce(p_dispatch_date, public.ist_today())
                         when p_dispatch_date is not null and v_role in ('dispatch','super_admin') then p_dispatch_date
                         else dispatch_date end,
    dispatch_remarks = case when v_role in ('dispatch','super_admin') and p_remarks is not null
                            then p_remarks else dispatch_remarks end
  where id = p_order
  returning * into o;
  return o;
end $$;

-- Lock all submitted orders for a delivery date (admin or cron)
create or replace function public.lock_orders_for_date(p_date date)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Only Super Admin can lock orders';
  end if;
  update public.orders set status = 'locked', locked_at = now()
  where delivery_date = p_date and status in ('pending','confirmed');
  get diagnostics n = row_count;
  insert into public.audit_logs(actor_id, actor_role, action, table_name, record_id, new_data)
  values (auth.uid(), public.current_app_role(), 'lock_date', 'orders', p_date::text, jsonb_build_object('locked', n));
  return n;
end $$;

-- Reopen a locked order (admin only) so it can be edited again
create or replace function public.reopen_order(p_order uuid)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if not public.is_admin() then raise exception 'Only Super Admin can reopen orders'; end if;
  update public.orders set status = 'pending', locked_at = null where id = p_order returning * into o;
  return o;
end $$;

-- Auto lock: called by pg_cron every few minutes; locks orders whose cutoff has passed
create or replace function public.auto_lock_due_orders()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not (select auto_lock_at_cutoff from public.company_settings) then return 0; end if;
  update public.orders o set status = 'locked', locked_at = now()
  where o.status in ('pending','confirmed')
    and now() >= public.order_cutoff(o.customer_id, o.delivery_date);
  get diagnostics n = row_count;
  return n;
end $$;

-- Dispatch: record packed / dispatched quantity per line
create or replace function public.record_item_dispatch(p_item uuid, p_packed numeric, p_dispatched numeric default null)
returns public.order_items language plpgsql security definer set search_path = '' as $$
declare r public.order_items;
begin
  if not public.has_role('super_admin','dispatch') then raise exception 'Not authorised'; end if;
  if (p_packed is not null and p_packed < 0) or (p_dispatched is not null and p_dispatched < 0) then
    raise exception 'Quantities cannot be negative';
  end if;
  update public.order_items set
    packed_qty = coalesce(p_packed, packed_qty),
    dispatched_qty = coalesce(p_dispatched, dispatched_qty)
  where id = p_item returning * into r;
  if r.id is null then raise exception 'Item not found'; end if;
  return r;
end $$;

-- Production progress upsert
create or replace function public.update_production(p_date date, p_product uuid, p_produced numeric,
                                                    p_status public.production_status, p_remarks text default null)
returns public.production_progress language plpgsql security definer set search_path = '' as $$
declare r public.production_progress;
begin
  if not public.has_role('super_admin','production') then raise exception 'Not authorised'; end if;
  insert into public.production_progress(delivery_date, product_id, produced_qty, status, remarks, updated_by)
  values (p_date, p_product, p_produced, p_status, p_remarks, auth.uid())
  on conflict (delivery_date, product_id) do update
    set produced_qty = excluded.produced_qty, status = excluded.status,
        remarks = excluded.remarks, updated_by = excluded.updated_by
  returning * into r;
  return r;
end $$;

-- =====================================================================
-- Privileges: lock down functions to signed-in users only
-- =====================================================================
revoke execute on all functions in schema public from public, anon;
grant  execute on all functions in schema public to authenticated;
revoke execute on function public.auto_lock_due_orders() from authenticated;
revoke execute on function public.handle_new_user() from authenticated;

-- Auto-lock orders at cutoff every 5 minutes (Supabase pg_cron)
create extension if not exists pg_cron;
select cron.schedule('craev-auto-lock', '*/5 * * * *', 'select public.auto_lock_due_orders()');
