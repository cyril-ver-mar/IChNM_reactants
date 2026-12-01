export const GRANTS_HINT = 'в базе не выданы права — выполните 0003_grants.sql';

export function explainDbError(error) {
  const message = String(error && error.message ? error.message : error || '');
  if (/permission denied/i.test(message) || /\b42501\b/.test(message)) return GRANTS_HINT;
  return message;
}
