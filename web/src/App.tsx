import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AuthProvider, useAuth } from './lib/auth'
import type { AppRole } from './lib/types'
import Layout, { homeFor } from './components/Layout'
import { Spinner } from './components/ui'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import Customers from './pages/Customers'
import CustomerDetail from './pages/CustomerDetail'
import Products from './pages/Products'
import Users from './pages/Users'
import Orders from './pages/Orders'
import PlaceOrder from './pages/PlaceOrder'
import MyOrders from './pages/MyOrders'
import Production from './pages/Production'
import Dispatch from './pages/Dispatch'
import Reports from './pages/Reports'
import AuditLog from './pages/AuditLog'
import SettingsPage from './pages/Settings'

function Guard({ roles, children }: { roles: AppRole[]; children: ReactNode }) {
  const { profile } = useAuth()
  if (!profile) return null
  return roles.includes(profile.role) ? <>{children}</> : <Navigate to={homeFor(profile.role)} replace />
}

function Shell() {
  const { session, profile, loading, signOut } = useAuth()
  if (loading) return <Spinner />
  if (!session) return <Routes><Route path="/reset-password" element={<ResetPassword />} /><Route path="*" element={<Login />} /></Routes>
  if (!profile || !profile.is_active) return <div className="mx-auto mt-24 max-w-md rounded-xl border bg-white p-6 text-center shadow-sm">
    <h1 className="font-semibold">Account not active</h1>
    <p className="mt-2 text-sm text-stone-600">Your account is waiting for approval by a CRAEV administrator.</p>
    <button onClick={signOut} className="mt-4 text-sm text-brand-700 underline">Sign out</button></div>

  const A: AppRole[] = ['super_admin']
  return <Routes>
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route element={<Layout />}>
      <Route path="/" element={<Navigate to={homeFor(profile.role)} replace />} />
      <Route path="/dashboard" element={<Guard roles={['super_admin', 'finance']}><Dashboard /></Guard>} />
      <Route path="/order" element={<Guard roles={['customer']}><PlaceOrder /></Guard>} />
      <Route path="/my-orders" element={<Guard roles={['customer']}><MyOrders /></Guard>} />
      <Route path="/orders" element={<Guard roles={['super_admin', 'finance']}><Orders /></Guard>} />
      <Route path="/production" element={<Guard roles={['super_admin', 'production']}><Production /></Guard>} />
      <Route path="/dispatch" element={<Guard roles={['super_admin', 'dispatch']}><Dispatch /></Guard>} />
      <Route path="/reports" element={<Guard roles={['super_admin', 'finance']}><Reports /></Guard>} />
      <Route path="/customers" element={<Guard roles={['super_admin', 'finance']}><Customers /></Guard>} />
      <Route path="/customers/:id" element={<Guard roles={['super_admin', 'finance']}><CustomerDetail /></Guard>} />
      <Route path="/products" element={<Guard roles={['super_admin', 'finance', 'production']}><Products /></Guard>} />
      <Route path="/users" element={<Guard roles={A}><Users /></Guard>} />
      <Route path="/audit" element={<Guard roles={A}><AuditLog /></Guard>} />
      <Route path="/settings" element={<Guard roles={A}><SettingsPage /></Guard>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes>
}

export default function App() {
  return <AuthProvider><BrowserRouter><Shell /></BrowserRouter></AuthProvider>
}
