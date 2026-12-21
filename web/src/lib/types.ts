export type AppRole = 'super_admin' | 'customer' | 'production' | 'dispatch' | 'finance'
export type CustomerType = 'company_counter' | 'retail' | 'wholesale'
export type OrderStatus =
  | 'draft' | 'pending' | 'confirmed' | 'locked' | 'in_production'
  | 'ready' | 'packed' | 'dispatched' | 'delivered' | 'cancelled'
export type ProductionStatus = 'not_started' | 'in_progress' | 'completed'

export interface Profile {
  id: string; full_name: string; email: string | null; mobile: string | null
  role: AppRole; is_active: boolean; created_at: string
}
export interface Customer {
  id: string; customer_code: string; name: string; customer_type: CustomerType
  contact_person: string | null; mobile: string | null; email: string | null
  billing_address: string | null; delivery_address: string | null; gstin: string | null
  payment_terms: string | null; route: string | null; cutoff_time_override: string | null
  is_active: boolean; created_at: string
}
export interface Category { id: number; name: string; sort_order: number; is_active: boolean }
export interface Product {
  id: string; sku: string; name: string; category_id: number; uom: string
  default_price: number; gst_rate: number; hsn_code: string | null; description: string | null
  is_active: boolean
}
export interface CustomerProduct {
  customer_id: string; product_id: string; price: number; min_qty: number; is_active: boolean
}
export interface CatalogItem {
  product_id: string; sku: string; name: string; category: string; uom: string
  price: number; gst_rate: number; min_qty: number
}
export interface Order {
  id: string; order_no: string; customer_id: string; delivery_date: string; status: OrderStatus
  subtotal: number; tax_total: number; total: number; customer_notes: string | null
  internal_notes: string | null; submitted_at: string | null; locked_at: string | null
  dispatch_date: string | null; dispatch_remarks: string | null; invoice_ref: string | null
  cancelled_by?: string | null; cancelled_at?: string | null
  created_at: string; updated_at: string
  customers?: Pick<Customer, 'name' | 'customer_code' | 'customer_type' | 'route' | 'delivery_address'>
}
export interface OrderItem {
  id: string; order_id: string; product_id: string; quantity: number; unit_price: number
  gst_rate: number; line_total: number; packed_qty: number | null; dispatched_qty: number | null
  products?: Pick<Product, 'name' | 'sku' | 'uom'>
}
export interface CompanySettings {
  company_name: string; address: string | null; gstin: string | null; phone: string | null
  email: string | null; fssai: string | null; pan: string | null; cutoff_time: string; cutoff_day_offset: number
  auto_lock_at_cutoff: boolean; order_no_prefix: string
}

export const ROLE_LABEL: Record<AppRole, string> = {
  super_admin: 'Super Admin', customer: 'Customer / Counter', production: 'Production',
  dispatch: 'Dispatch', finance: 'Finance',
}
export const CUSTOMER_TYPE_LABEL: Record<CustomerType, string> = {
  company_counter: 'Company Counter', retail: 'Retail', wholesale: 'Wholesale',
}
export const STATUS_LABEL: Record<OrderStatus, string> = {
  draft: 'Draft', pending: 'Pending', confirmed: 'Confirmed', locked: 'Locked',
  in_production: 'In production', ready: 'Ready', packed: 'Packed',
  dispatched: 'Dispatched', delivered: 'Delivered', cancelled: 'Cancelled',
}
