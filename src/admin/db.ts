import { createClient } from '@supabase/supabase-js';
import { supabaseKey, supabaseUrl } from '../api';

export const db = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
