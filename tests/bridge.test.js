import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createBridge } from '../server/index.js';
import { generateRecipe } from '../src/recipe.js';

const origin = 'https://family.github.io';
const key = 'a-test-only-family-code-123456789';
async function fixture(t, createRecipe) {
  const cloud = { configured: () => true, createRecipe };
  const server = createBridge({ familyKey: key, allowedOrigins: [origin], cloud });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}/api/publish`;
  const send = (recipe = generateRecipe(), headers = {}) => fetch(url, { method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ recipe }) });
  return { send };
}
test('bridge blocks wrong origin and family key before any external write', async t => {
  let writes = 0; const { send } = await fixture(t, async () => { writes++; });
  assert.equal((await send(undefined, { Origin: 'https://other.test' })).status, 403);
  assert.equal((await send(undefined, { Authorization: 'Bearer wrong' })).status, 401);
  assert.equal(writes, 0);
});
test('malformed/unsupported recipes are blocked before any external write', async t => {
  let writes = 0; const { send } = await fixture(t, async () => { writes++; });
  assert.equal((await send({})).status, 400);
  assert.equal((await send(generateRecipe({ dose_g: 20, water_ml: 320 }))).status, 422);
  assert.equal(writes, 0);
});
test('repeated successful requests return the same link without duplicating the recipe', async t => {
  let writes = 0; const { send } = await fixture(t, async () => { writes++; return { tableId: 1, shareUrl: 'https://share-h5.xbloom.com/?id=abc' }; });
  const first = await send(); assert.equal(first.status, 200); const data = await first.json();
  const second = await send(); assert.equal(second.status, 200); assert.equal((await second.json()).shareUrl, data.shareUrl);
  assert.equal(writes, 1);
});
test('an uncertain external write is never automatically repeated and account details stay hidden', async t => {
  let writes = 0; const { send } = await fixture(t, async () => { writes++; throw new Error('secret-account-token'); });
  const first = await send(); assert.equal(first.status, 502); assert.ok(!(await first.text()).includes('secret-account-token'));
  assert.equal((await send()).status, 409); assert.equal(writes, 1);
});
test('concurrent publishes cannot race to write the same account', async t => {
  let release; const wait = new Promise(resolve => { release = resolve; });
  let entered; const started = new Promise(resolve => { entered = resolve; });
  const { send } = await fixture(t, async () => { entered(); await wait; return { tableId: 1, shareUrl: 'https://share-h5.xbloom.com/?id=abc' }; });
  const first = send(); await started;
  assert.equal((await send(generateRecipe({ name: 'وصفة أخرى' }))).status, 409);
  release(); assert.equal((await first).status, 200);
});
