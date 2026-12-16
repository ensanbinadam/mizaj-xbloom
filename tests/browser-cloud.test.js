import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import forge from 'node-forge';
import { encryptBrowserForm, BrowserCloudClient } from '../src/xbloom-browser.js';
import { XBloomClient, XBloomError } from '../src/xbloom-core.js';
import { RecipePublisher } from '../src/xbloom-publisher.js';
import { generateRecipe } from '../src/recipe.js';
import { recipeFromCloud, toCloudRecipe, validateShareUrl } from '../src/xbloom-schema.js';

const memoryStorage = () => {
  const values = new Map();
  return { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), values };
};
const mappedPublic = recipe => {
  const mapped = toCloudRecipe(recipe);
  return { result: 'success', recipeVo: { ...mapped, pourList: JSON.parse(mapped.pourDataJSONStr) } };
};
test('browser RSA encryption decrypts to exact UTF-8 JSON across Arabic chunk boundaries', () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 1024, publicKeyEncoding: { format: 'pem', type: 'spki' }, privateKeyEncoding: { format: 'pem', type: 'pkcs1' } });
  const pub = forge.pki.publicKeyFromPem(pair.publicKey);
  const priv = forge.pki.privateKeyFromPem(pair.privateKey);
  const form = { email: 'test@example.invalid', password: 'fake-password', text: 'قهوة الأسرة (25%)'.repeat(40) };
  const cipher = forge.util.decode64(encryptBrowserForm(form, pub));
  let recovered = '';
  for (let i = 0; i < cipher.length; i += 128) recovered += priv.decrypt(cipher.slice(i, i + 128), 'RSAES-PKCS1-V1_5');
  const actual = JSON.parse(new TextDecoder().decode(Uint8Array.from(recovered, c => c.charCodeAt(0))));
  assert.deepEqual(actual, form);
});
test('login sends encrypted credentials only to the fixed xBloom host and retains no password', async () => {
  let request;
  const client = new BrowserCloudClient({ fetcher: async (url, options) => { request = { url, options }; return Response.json({ result: 'success', member: { tableId: 123 }, token: 'test-session' }); } });
  await client.login(' user@example.invalid ', 'test-password');
  assert.equal(request.url.origin, 'https://client-api.xbloom.com');
  assert.equal(request.options.credentials, 'omit'); assert.equal(request.options.redirect, 'error');
  assert.ok(!request.options.body.includes('test-password'));
  assert.equal(client.isAuthenticated(), true);
  assert.equal(client.password, undefined); assert.equal(client.email, undefined);
  client.logout(); assert.equal(client.isAuthenticated(), false); assert.equal(client.token, null);
});
test('failed login is a clear failure and never creates a recipe', async () => {
  let calls = 0;
  const client = new BrowserCloudClient({ fetcher: async () => { calls++; return Response.json({ result: 'failed', info: 'private response details' }); } });
  await assert.rejects(() => client.login('a@example.invalid', 'wrong'), error => error.code === 'auth' && !error.message.includes('private'));
  assert.equal(calls, 1); assert.equal(client.isAuthenticated(), false);
});
test('browser public import uses CORS-compatible headers and preserves three pour patterns', async () => {
  const recipe = generateRecipe(); recipe.pours[1].pattern = 'ring'; recipe.pours[2].pattern = 'center';
  let request;
  const client = new XBloomClient({ fetcher: async (url, options) => { request = { url, options }; return Response.json(mappedPublic(recipe)); } });
  const parsed = recipeFromCloud(await client.fetchPublic('https://share-h5.xbloom.com/?id=test'));
  assert.deepEqual(parsed.pours.map(p => p.pattern), ['spiral', 'ring', 'center', 'spiral']);
  assert.equal(request.options.headers.Referer, undefined);
  assert.equal(request.options.credentials, 'omit');
});
test('default transport keeps the browser fetch receiver valid', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = function () { assert.equal(this, globalThis); return Promise.resolve(Response.json(mappedPublic(generateRecipe()))); };
  try {
    const client = new XBloomClient();
    const result = await client.fetchPublic('https://share-h5.xbloom.com/?id=test');
    assert.equal(result.result, 'success');
  } finally { globalThis.fetch = original; }
});
test('public import refuses to silently discard bypass water', () => {
  const data = mappedPublic(generateRecipe());
  data.recipeVo.isEnableBypassWater = 1; data.recipeVo.bypassVolume = 50;
  assert.throws(() => recipeFromCloud(data), /Bypass/);
});
test('publish receipts survive a new page instance and prevent duplicate creates', async () => {
  let creates = 0; const storage = memoryStorage();
  const client = { memberId: 123, isAuthenticated: () => true, createRecipe: async () => { creates++; return { tableId: 4, shareUrl: 'https://share-h5.xbloom.com/?id=saved' }; } };
  const recipe = generateRecipe();
  const first = await new RecipePublisher(client, { storage }).publish(recipe);
  const second = await new RecipePublisher(client, { storage }).publish(recipe);
  assert.deepEqual(first, second); assert.equal(creates, 1);
  assert.ok(![...storage.values.values()].some(v => /password|token/.test(v)));
});
test('receipts are isolated by xBloom account', async () => {
  let creates = 0; const storage = memoryStorage();
  const client = { memberId: 123, isAuthenticated: () => true, createRecipe: async () => { creates++; return { tableId: creates, shareUrl: 'https://share-h5.xbloom.com/?id=saved' }; } };
  const publisher = new RecipePublisher(client, { storage });
  await publisher.publish(generateRecipe()); client.memberId = 456; await publisher.publish(generateRecipe());
  assert.equal(creates, 2);
});
test('uncertain writes cannot be repeated, but recovery only reads existing recipes', async () => {
  let creates = 0, reads = 0; const storage = memoryStorage();
  const client = {
    memberId: 123, isAuthenticated: () => true,
    createRecipe: async () => { creates++; throw new XBloomError('connection lost', { mayHaveSaved: true, tableId: 9 }); },
    findSavedRecipe: async (_recipe, options) => { reads++; assert.equal(options.tableId, 9); return { tableId: 9, shareUrl: 'https://share-h5.xbloom.com/?id=recovered' }; },
  };
  const publisher = new RecipePublisher(client, { storage }); const recipe = generateRecipe();
  await assert.rejects(() => publisher.publish(recipe));
  await assert.rejects(() => publisher.publish(recipe), /فحص/); assert.equal(creates, 1);
  const recovered = await new RecipePublisher(client, { storage }).recover(recipe);
  assert.ok(validateShareUrl(recovered.shareUrl)); assert.equal(creates, 1); assert.equal(reads, 1);
});
test('an explicit pre-write rejection can be corrected and tried again', async () => {
  let creates = 0; const storage = memoryStorage();
  const client = { memberId: 123, isAuthenticated: () => true, createRecipe: async () => { creates++; if (creates === 1) throw new XBloomError('rejected'); return { tableId: 1, shareUrl: 'https://share-h5.xbloom.com/?id=ok' }; } };
  const publisher = new RecipePublisher(client, { storage });
  await assert.rejects(() => publisher.publish(generateRecipe()));
  await publisher.publish(generateRecipe()); assert.equal(creates, 2);
});
test('storage failure prevents any external write', async () => {
  let creates = 0;
  const client = { memberId: 123, isAuthenticated: () => true, createRecipe: async () => { creates++; } };
  const storage = { getItem: () => null, setItem: () => { throw new Error('no storage'); } };
  await assert.rejects(() => new RecipePublisher(client, { storage }).publish(generateRecipe()));
  assert.equal(creates, 0);
});
test('simultaneous clicks cannot publish twice', async () => {
  let release; const wait = new Promise(resolve => { release = resolve; });
  let entered; const started = new Promise(resolve => { entered = resolve; });
  let creates = 0;
  const client = { memberId: 123, isAuthenticated: () => true, createRecipe: async () => { creates++; entered(); await wait; return { tableId: 1, shareUrl: 'https://share-h5.xbloom.com/?id=ok' }; } };
  const publisher = new RecipePublisher(client, { storage: memoryStorage() });
  const first = publisher.publish(generateRecipe()); await started;
  await assert.rejects(() => publisher.publish(generateRecipe()), /انتظر/);
  release(); await first; assert.equal(creates, 1);
});
