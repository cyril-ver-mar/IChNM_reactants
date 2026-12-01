import { explainDbError } from '../db-error.js';
import { userClient, serviceClient } from './persist.js';
import { isDemo } from './memory.js';

export async function actorFromRequest(request) {
  if (isDemo()) {
    return { ok: true, email: 'cyril@lab.example', role: 'admin', name: 'Кирилл', demo: true };
  }
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return { ok: false, status: 401, error: 'Нужно войти' };
  const client = await userClient(token);
  const { data, error } = await client.auth.getUser();
  const email = String(data?.user?.email || '').toLowerCase();
  if (error || !email) return { ok: false, status: 401, error: 'Сессия недействительна. Войдите снова.' };
  const admin = serviceClient();
  const { error: linkError } = await admin.from('profiles').update({ auth_user_id: data.user.id }).eq('email', email).is('auth_user_id', null);
  if (linkError) return { ok: false, status: 500, error: explainDbError(linkError) };
  const { data: profile, error: profileError } = await admin.from('profiles').select('*').eq('email', email).maybeSingle();
  if (profileError) return { ok: false, status: 500, error: explainDbError(profileError) };
  if (!profile || profile.active === false) {
    return { ok: false, status: 403, denied: true, email, error: 'Доступ закрыт' };
  }
  return {
    ok: true,
    email: profile.email,
    role: profile.role === 'admin' ? 'admin' : 'user',
    name: profile.name || '',
    id: profile.id,
    authUserId: profile.auth_user_id || data.user.id
  };
}
