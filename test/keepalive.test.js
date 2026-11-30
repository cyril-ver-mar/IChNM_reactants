import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEEPALIVE_GREEN_MS,
  KEEPALIVE_YELLOW_MS,
  describeKeepalive,
  formatAgo,
  sourceLabel
} from '../lib/keepalive.js';

const now = Date.parse('2026-06-15T12:00:00.000Z');

test('no ping is red', () => {
  const status = describeKeepalive(null, now);
  assert.equal(status.level, 'red');
  assert.equal(status.ago, 'ещё не было');
  assert.equal(status.warning, true);
  assert.equal(status.interval, 'каждые 2 дня');
});

test('a fresh ping is green and an old one turns yellow then red', () => {
  const hour = describeKeepalive(new Date(now - 60 * 60 * 1000).toISOString(), now);
  assert.equal(hour.level, 'green');
  assert.equal(hour.ago, '1 час назад');

  const justInside = describeKeepalive(new Date(now - KEEPALIVE_GREEN_MS + 60 * 1000).toISOString(), now);
  assert.equal(justInside.level, 'green');

  const justOutside = describeKeepalive(new Date(now - KEEPALIVE_GREEN_MS - 60 * 1000).toISOString(), now);
  assert.equal(justOutside.level, 'yellow');

  const sixDays = describeKeepalive(new Date(now - KEEPALIVE_YELLOW_MS).toISOString(), now);
  assert.equal(sixDays.level, 'yellow');

  const tooOld = describeKeepalive(new Date(now - KEEPALIVE_YELLOW_MS - 60 * 60 * 1000).toISOString(), now);
  assert.equal(tooOld.level, 'red');
  assert.equal(tooOld.warning, true);
});

test('age is phrased in Russian', () => {
  assert.equal(formatAgo(30 * 1000), 'только что');
  assert.equal(formatAgo(2 * 60 * 1000), '2 минуты назад');
  assert.equal(formatAgo(5 * 60 * 60 * 1000), '5 часов назад');
  assert.equal(formatAgo(2 * 24 * 60 * 60 * 1000), '2 дня назад');
  assert.equal(formatAgo(21 * 24 * 60 * 60 * 1000), '21 день назад');
  assert.equal(sourceLabel('github-actions'), 'по расписанию');
  assert.equal(sourceLabel('manual'), 'вручную');
});
