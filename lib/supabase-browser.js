import { createClient } from '@supabase/supabase-js';
import { fetchStrippingNewKeyBearer, publicSupabaseConfig } from './supabase-keys.js';

let client = null;
let clientError = null;

export function browserSupabase() {
  const config = publicSupabaseConfig();
  if (!config.ok) return null;
  if (clientError) return null;
  if (!client) {
    try {
      client = createClient(config.url, config.key, {
        global: { fetch: fetchStrippingNewKeyBearer(config.key) }
      });
    } catch (error) {
      clientError = error;
      return null;
    }
  }
  return client;
}

export function browserSupabaseError() {
  return clientError;
}

export function demoMode() {
  return process.env.NEXT_PUBLIC_DEMO === '1';
}
