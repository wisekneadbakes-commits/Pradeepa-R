import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { X } from 'lucide-react'
import type { OrderStatus } from '../lib/types'
import { STATUS_LABEL } from '../lib/types'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export function Button({ variant = 'primary', size = 'md', className, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; size?: 'sm' | 'md' }) {
  return <button {...p} className={cx(
    'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:opacity-50 disabled:cursor-not-allowed',
    size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm',
    variant === 'primary' && 'bg-brand-600 text-white hover:bg-brand-700',
    variant === 'secondary' && 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-100',
    variant === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
    variant === 'ghost' && 'text-stone-700 hover:bg-stone-100',
    className)} />
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block text-sm">
    <span className="mb-1 block font-medium text-stone-700">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
  </label>
}
const inputCls = 'rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'
// Full width unless the caller sets its own width (w-auto, w-24, max-w-xs…)
const width = (c?: string) => (c && /(^|\s)(w-|max-w-)/.test(c) ? '' : 'w-full')
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, width(p.className), p.className)} />
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, width(p.className), 'pr-8', p.className)} />
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={2} {...p} className={cx(inputCls, width(p.className), p.className)} />

export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cx('rounded-xl border border-stone-200 bg-white shadow-sm', className)}>
    {(title || actions) && <header className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-3">
      <h2 className="text-sm font-semibold text-stone-800">{title}</h2><div className="flex flex-wrap gap-2">{actions}</div>
    </header>}
    <div className="p-4">{children}</div>
  </section>
}

export function Kpi({ label, value, tone = 'stone', icon }: { label: string; value: ReactNode; tone?: 'stone' | 'amber' | 'green' | 'blue' | 'red'; icon?: ReactNode }) {
  const tones = { stone: 'text-stone-900', amber: 'text-amber-700', green: 'text-emerald-700', blue: 'text-sky-700', red: 'text-red-700' }
  return <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-stone-500">{label}{icon}</div>
    <div className={cx('mt-2 text-2xl font-semibold tabular-nums', tones[tone])}>{value}</div>
  </div>
}

const statusTone: Record<OrderStatus, string> = {
  draft: 'bg-stone-100 text-stone-700', pending: 'bg-amber-100 text-amber-800', confirmed: 'bg-sky-100 text-sky-800',
  locked: 'bg-violet-100 text-violet-800', in_production: 'bg-orange-100 text-orange-800', ready: 'bg-teal-100 text-teal-800',
  packed: 'bg-indigo-100 text-indigo-800', dispatched: 'bg-blue-100 text-blue-800', delivered: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-700',
}
export const StatusBadge = ({ status }: { status: OrderStatus }) =>
  <span className={cx('inline-flex rounded-full px-2 py-0.5 text-xs font-medium', statusTone[status])}>{STATUS_LABEL[status]}</span>

export const Badge = ({ children, tone = 'stone' }: { children: ReactNode; tone?: 'stone' | 'green' | 'red' | 'amber' }) => {
  const t = { stone: 'bg-stone-100 text-stone-700', green: 'bg-emerald-100 text-emerald-800', red: 'bg-red-100 text-red-700', amber: 'bg-amber-100 text-amber-800' }
  return <span className={cx('inline-flex rounded-full px-2 py-0.5 text-xs font-medium', t[tone])}>{children}</span>
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    if (open) window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onMouseDown={onClose}>
    <div className={cx('mt-10 w-full rounded-xl bg-white shadow-xl', wide ? 'max-w-4xl' : 'max-w-xl')} onMouseDown={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between border-b px-5 py-3">
        <h3 className="font-semibold">{title}</h3>
        <button onClick={onClose} className="rounded p-1 hover:bg-stone-100" aria-label="Close"><X size={18} /></button>
      </div>
      <div className="p-5">{children}</div>
    </div>
  </div>
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: boolean }) {
  return <div className="overflow-x-auto">
    <table className="min-w-full text-sm">
      <thead><tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wide text-stone-500">
        {head.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}
      </tr></thead>
      <tbody className="divide-y divide-stone-100">{children}</tbody>
    </table>
    {empty && <div className="py-10 text-center text-sm text-stone-500">Nothing to show yet.</div>}
  </div>
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) =>
  <td className={cx('whitespace-nowrap px-3 py-2', className)}>{children}</td>

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info'; children: ReactNode }) {
  if (!children) return null
  const t = { error: 'border-red-200 bg-red-50 text-red-800', success: 'border-emerald-200 bg-emerald-50 text-emerald-800', info: 'border-sky-200 bg-sky-50 text-sky-800' }
  return <div className={cx('rounded-lg border px-3 py-2 text-sm', t[kind])}>{children}</div>
}

export const PageHeader = ({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) =>
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-xl font-semibold text-stone-900">{title}</h1>{subtitle && <p className="text-sm text-stone-500">{subtitle}</p>}</div>
    <div className="flex flex-wrap gap-2">{actions}</div>
  </div>

export const Spinner = () => <div className="flex justify-center py-10"><div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" /></div>
