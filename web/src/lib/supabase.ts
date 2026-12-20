import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

if (!url || !key) throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY')

// Only the public (publishable) key is used in the browser. All authorisation
// is enforced in Postgres via RLS and SECURITY DEFINER functions.
export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
})
