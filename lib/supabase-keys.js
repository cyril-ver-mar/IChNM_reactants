/**
 * Новые ключи Supabase (sb_publishable_… / sb_secret_…) — не JWT.
 * Их кладут только в заголовок apikey. Bearer остаётся для JWT:
 * старых ключей anon/service_role и токена вошедшего человека.
 */

export function isNewSupabaseKey(key) {
  return typeof key === 'string' && (key.startsWith('sb_publishable_') || key.startsWith('sb_secret_'));
}

export function isJwt(key) {
  if (typeof key !== 'string') return false;
  const parts = key.split('.');
  return parts.length === 3 && parts.every((part) => part.length > 0) && !key.startsWith('sb_');
}

export function restAuthHeaders(apiKey, accessToken) {
  const headers = {};
  if (apiKey) headers.apikey = apiKey;
  if (accessToken && isJwt(accessToken)) headers.Authorization = 'Bearer ' + accessToken;
  else if (apiKey && !isNewSupabaseKey(apiKey) && isJwt(apiKey)) headers.Authorization = 'Bearer ' + apiKey;
  return headers;
}

/** Убирает Bearer, если туда попал новый ключ sb_publishable_ / sb_secret_. */
export function sanitizeSupabaseHeaders(headers, apiKey) {
  const next = new Headers(headers || {});
  const auth = next.get('Authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (match && isNewSupabaseKey(match[1].trim())) next.delete('Authorization');
  if (apiKey && !next.has('apikey')) next.set('apikey', apiKey);
  return next;
}

export function fetchStrippingNewKeyBearer(apiKey) {
  return async (input, init) => {
    const headers = sanitizeSupabaseHeaders(init && init.headers, apiKey);
    return fetch(input, Object.assign({}, init, { headers }));
  };
}
