/** Срок, после которого индикатор пинга меняет цвет. Расписание — раз в 2 дня. */
export const KEEPALIVE_GREEN_MS = 3.5 * 24 * 60 * 60 * 1000;
export const KEEPALIVE_YELLOW_MS = 6 * 24 * 60 * 60 * 1000;
export const KEEPALIVE_INTERVAL = 'каждые 2 дня';

function plural(n, one, few, many) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

export function formatAgo(ageMs) {
  if (ageMs == null || !Number.isFinite(ageMs)) return 'ещё не было';
  const minutes = Math.floor(ageMs / 60000);
  if (minutes < 1) return 'только что';
  if (minutes < 60) return minutes + ' ' + plural(minutes, 'минуту', 'минуты', 'минут') + ' назад';
  const hours = Math.floor(ageMs / 3600000);
  if (hours < 24) return hours + ' ' + plural(hours, 'час', 'часа', 'часов') + ' назад';
  const days = Math.floor(ageMs / 86400000);
  return days + ' ' + plural(days, 'день', 'дня', 'дней') + ' назад';
}

export function sourceLabel(source) {
  if (source === 'manual') return 'вручную';
  if (source === 'github-actions') return 'по расписанию';
  return source || '';
}

/**
 * Зелёный — последний успешный пинг новее ~3,5 суток.
 * Жёлтый — до 6 суток. Красный — старше или пингов не было.
 */
export function describeKeepalive(lastOkAt, now = Date.now()) {
  const parsed = lastOkAt ? new Date(lastOkAt).getTime() : NaN;
  const has = Number.isFinite(parsed);
  const ageMs = has ? Math.max(0, now - parsed) : null;
  let level = 'red';
  if (has && ageMs < KEEPALIVE_GREEN_MS) level = 'green';
  else if (has && ageMs <= KEEPALIVE_YELLOW_MS) level = 'yellow';
  return {
    level,
    ageMs,
    ago: formatAgo(ageMs),
    interval: KEEPALIVE_INTERVAL,
    warning: level === 'red'
  };
}
