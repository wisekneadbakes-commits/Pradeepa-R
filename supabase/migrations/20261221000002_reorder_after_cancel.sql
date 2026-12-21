-- Let a counter re-order for a day after cancelling its own order (before cutoff).
-- An order cancelled by CRAEV staff stays cancelled for the counter.
alter table public.orders add column if not exists cancelled_by uuid references auth.users(id) on delete set null,
                          add column if not exists cancelled_at timestamptz;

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

  -- Remember who cancelled, so a counter can re-open only an order it cancelled itself
  if new.status = 'cancelled' and (tg_op = 'INSERT' or old.status <> 'cancelled') then
    new.cancelled_by := auth.uid(); new.cancelled_at := now();
  elsif new.status <> 'cancelled' then
    new.cancelled_by := null; new.cancelled_at := null;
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
      if old.status = 'cancelled' then
        if new.status = 'cancelled' then
          raise exception 'Order is cancelled';
        end if;
        if old.cancelled_by is null or not exists (
             select 1 from public.profiles p where p.id = old.cancelled_by and p.role = 'customer') then
          raise exception 'This order was cancelled by CRAEV. Please contact CRAEV to re-open it.';
        end if;
      elsif old.status not in ('draft','pending') then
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
      if new.status = 'pending' and old.status in ('draft','cancelled') then new.submitted_at := now(); end if;
    end if;
  end if;
  return new;
end $$;

drop policy if exists orders_own_update on public.orders;
create policy orders_own_update on public.orders for update to authenticated
  using (customer_id in (select public.my_customer_ids()) and status in ('draft','pending','cancelled'))
  with check (customer_id in (select public.my_customer_ids()));
revoke execute on function public.orders_before_write() from public, anon, authenticated;
