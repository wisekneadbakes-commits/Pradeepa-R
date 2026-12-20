import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { LayoutDashboard, Users, Package, ClipboardList, Factory, Truck, IndianRupee, ScrollText, Settings, LogOut, Menu, ShoppingCart, History, UserCog, Store } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { ROLE_LABEL, type AppRole } from '../lib/types'

type NavItem = { to: string; label: string; icon: typeof LayoutDashboard; roles: AppRole[] }
export const NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['super_admin', 'finance'] },
  { to: '/order', label: 'Place order', icon: ShoppingCart, roles: ['customer'] },
  { to: '/my-orders', label: 'My orders', icon: History, roles: ['customer'] },
  { to: '/orders', label: 'Orders', icon: ClipboardList, roles: ['super_admin', 'finance'] },
  { to: '/production', label: 'Production', icon: Factory, roles: ['super_admin', 'production'] },
  { to: '/dispatch', label: 'Dispatch', icon: Truck, roles: ['super_admin', 'dispatch'] },
  { to: '/reports', label: 'Reports', icon: IndianRupee, roles: ['super_admin', 'finance'] },
  { to: '/customers', label: 'Customers', icon: Store, roles: ['super_admin', 'finance'] },
  { to: '/products', label: 'Products', icon: Package, roles: ['super_admin', 'finance', 'production'] },
  { to: '/users', label: 'Users', icon: UserCog, roles: ['super_admin'] },
  { to: '/audit', label: 'Audit log', icon: ScrollText, roles: ['super_admin'] },
  { to: '/settings', label: 'Settings', icon: Settings, roles: ['super_admin'] },
]

export function homeFor(role: AppRole) {
  return { super_admin: '/dashboard', finance: '/dashboard', customer: '/order', production: '/production', dispatch: '/dispatch' }[role]
}

export default function Layout() {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  if (!profile) return null
  const items = NAV.filter((n) => n.roles.includes(profile.role))
  return <div className="min-h-screen md:flex">
    <aside className={`${open ? 'block' : 'hidden'} fixed inset-0 z-40 w-64 bg-stone-900 text-stone-200 md:static md:block md:min-h-screen`}>
      <div className="flex items-center gap-2 px-5 py-5">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-500 font-bold text-white">C</div>
        <div><div className="font-semibold tracking-wide text-white">CRAEV</div><div className="text-[11px] uppercase tracking-widest text-stone-400">OrderHub</div></div>
      </div>
      <nav className="space-y-0.5 px-3">
        {items.map(({ to, label, icon: Icon }) =>
          <NavLink key={to} to={to} onClick={() => setOpen(false)}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-brand-600 text-white' : 'hover:bg-stone-800'}`}>
            <Icon size={17} />{label}
          </NavLink>)}
      </nav>
      <div className="mt-6 border-t border-stone-800 px-5 py-4 text-sm">
        <div className="font-medium text-white">{profile.full_name || profile.email}</div>
        <div className="text-xs text-stone-400">{ROLE_LABEL[profile.role]}</div>
        <NavLink to="/reset-password" onClick={() => setOpen(false)} className="mt-3 block text-stone-300 hover:text-white">Change password</NavLink>
        <button onClick={signOut} className="mt-2 flex items-center gap-2 text-stone-300 hover:text-white"><LogOut size={15} />Sign out</button>
      </div>
    </aside>
    <div className="flex-1">
      <div className="flex items-center justify-between border-b bg-white px-4 py-3 md:hidden">
        <button onClick={() => setOpen(!open)} aria-label="Menu"><Menu /></button>
        <span className="font-semibold">CRAEV OrderHub</span><Users size={18} className="opacity-0" />
      </div>
      <main className="mx-auto max-w-7xl p-4 md:p-6"><Outlet /></main>
    </div>
  </div>
}
