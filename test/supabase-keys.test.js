import test from 'node:test';
import assert from 'node:assert/strict';
import { isJwt, isNewSupabaseKey, restAuthHeaders, sanitizeSupabaseHeaders } from '../lib/supabase-keys.js';

test('new publishable and secret keys are not sent as Bearer', () => {
  const publishable = restAuthHeaders('sb_publishable_example');
  assert.equal(publishable.apikey, 'sb_publishable_example');
  assert.equal(publishable.Authorization, undefined);
  assert.equal(isNewSupabaseKey('sb_publishable_example'), true);

  const secret = restAuthHeaders('sb_secret_example');
  assert.equal(secret.Authorization, undefined);
  assert.equal(isJwt('sb_secret_example'), false);
});

test('legacy JWT keys stay in both apikey and Authorization', () => {
  const legacy = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2ln';
  const headers = restAuthHeaders(legacy);
  assert.equal(headers.apikey, legacy);
  assert.equal(headers.Authorization, 'Bearer ' + legacy);
  assert.equal(isNewSupabaseKey(legacy), false);
});

test('a signed-in user JWT is the bearer even when the project key is new', () => {
  const user = 'header.payload.sig';
  const headers = restAuthHeaders('sb_publishable_example', user);
  assert.equal(headers.apikey, 'sb_publishable_example');
  assert.equal(headers.Authorization, 'Bearer ' + user);
});

test('sanitize drops a new key that the client put in Authorization', () => {
  const headers = sanitizeSupabaseHeaders({
    Authorization: 'Bearer sb_secret_example',
    apikey: 'sb_secret_example'
  }, 'sb_secret_example');
  assert.equal(headers.get('Authorization'), null);
  assert.equal(headers.get('apikey'), 'sb_secret_example');

  const kept = sanitizeSupabaseHeaders({
    Authorization: 'Bearer header.payload.sig'
  }, 'sb_publishable_example');
  assert.equal(kept.get('Authorization'), 'Bearer header.payload.sig');
  assert.equal(kept.get('apikey'), 'sb_publishable_example');
});
