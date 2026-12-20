import { useState } from 'react'
import { rangeFor, type RangeKey } from '../lib/format'
import { Input } from './ui'

const KEYS: [RangeKey, string][] = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Custom']]

export function DateRange({ value, onChange }: { value: { from: string; to: string }; onChange: (r: { from: string; to: string }) => void }) {
  const [key, setKey] = useState<RangeKey>('today')
  return <div className="flex flex-wrap items-center gap-2">
    <div className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5">
      {KEYS.map(([k, l]) => <button key={k} onClick={() => { setKey(k); if (k !== 'custom') onChange(rangeFor(k)) }}
        className={`rounded-md px-2.5 py-1 text-xs font-medium ${key === k ? 'bg-brand-600 text-white' : 'text-stone-700 hover:bg-stone-100'}`}>{l}</button>)}
    </div>
    {key === 'custom' && <>
      <Input type="date" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} className="w-auto py-1" />
      <span className="text-sm text-stone-500">to</span>
      <Input type="date" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} className="w-auto py-1" />
    </>}
  </div>
}
