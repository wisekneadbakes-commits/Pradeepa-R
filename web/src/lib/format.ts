import { formatInTimeZone } from 'date-fns-tz'
import { addDays, startOfWeek, startOfMonth, format } from 'date-fns'

export const TZ = 'Asia/Kolkata'

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
export const money = (n: number | string | null | undefined) => inr.format(Number(n ?? 0))
export const qty = (n: number | string | null | undefined) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(n ?? 0))

/** Today's calendar date in IST as yyyy-MM-dd */
export const istToday = () => formatInTimeZone(new Date(), TZ, 'yyyy-MM-dd')
export const istDateTime = (iso: string | null | undefined) =>
  iso ? formatInTimeZone(new Date(iso), TZ, 'dd MMM yyyy, hh:mm a') : '—'
export const prettyDate = (d: string | null | undefined) =>
  d ? format(new Date(d + 'T00:00:00'), 'dd MMM yyyy') : '—'

export const shiftDate = (d: string, days: number) => format(addDays(new Date(d + 'T00:00:00'), days), 'yyyy-MM-dd')

export type RangeKey = 'today' | 'yesterday' | 'week' | 'month' | 'custom'
export function rangeFor(key: RangeKey, custom?: { from: string; to: string }): { from: string; to: string } {
  const t = istToday()
  const td = new Date(t + 'T00:00:00')
  switch (key) {
    case 'today': return { from: t, to: t }
    case 'yesterday': { const y = shiftDate(t, -1); return { from: y, to: y } }
    case 'week': return { from: format(startOfWeek(td, { weekStartsOn: 1 }), 'yyyy-MM-dd'), to: t }
    case 'month': return { from: format(startOfMonth(td), 'yyyy-MM-dd'), to: t }
    case 'custom': return custom ?? { from: t, to: t }
  }
}

export function errMsg(e: unknown): string {
  if (!e) return 'Unknown error'
  if (typeof e === 'string') return e
  if (typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message)
  return 'Unexpected error'
}
