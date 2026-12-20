-- Trigger functions must never be callable via /rest/v1/rpc
revoke execute on function public.audit_trigger(), public.guard_profile_update(), public.order_items_before_write(),
  public.order_items_guard_delete(), public.orders_before_write(), public.recalc_order_totals(), public.touch_updated_at()
  from authenticated, anon, public;
