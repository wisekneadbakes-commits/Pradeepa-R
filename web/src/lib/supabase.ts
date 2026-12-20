import { createClient } from '@supabase/supabase-js'

// Public values: the project URL and the *publishable* key are meant to be in the browser.
// Environment variables override them (e.g. for a staging project).
// All authorisation is enforced in Postgres via RLS and SECURITY DEFINER functions.
// Never put the service-role key here.
const url = (import.meta.env.VITE_SUPABASE_URL as string) || 'https://uicmitrweluwfhkfvzlm.supabase.co'
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || 'sb_publishable_ujNXPcRPWaqJlAmEe9fSqg_PlwxbPfZ'

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
})
