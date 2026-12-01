import { createClient } from '@supabase/supabase-js';
import { fetchStrippingNewKeyBearer } from './supabase-keys.js';

let client = null;

export function browserSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!client) {
    client = createClient(url, key, {
      global: { fetch: fetchStrippingNewKeyBearer(key) }
    });
  }
  return client;
}

export function demoMode() {
  return process.env.NEXT_PUBLIC_DEMO === '1';
}
