-- Customers cannot read public.products directly (it holds default prices),
-- so order detail screens use this function to get product names for their own orders.
create or replace function public.my_order_items(p_order uuid)
returns table (id uuid, order_id uuid, product_id uuid, quantity numeric, unit_price numeric, gst_rate numeric,
               line_total numeric, packed_qty numeric, dispatched_qty numeric, name text, sku text, uom text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.order_id, i.product_id, i.quantity, i.unit_price, i.gst_rate, i.line_total,
         i.packed_qty, i.dispatched_qty, p.name, p.sku, p.uom
  from public.order_items i
  join public.orders o on o.id = i.order_id
  join public.products p on p.id = i.product_id
  where i.order_id = p_order
    and (o.customer_id in (select public.my_customer_ids()) or public.is_staff())
  order by p.name
$$;
revoke execute on function public.my_order_items(uuid) from public, anon;
grant execute on function public.my_order_items(uuid) to authenticated;
