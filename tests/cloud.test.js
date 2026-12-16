import test from 'node:test';
import assert from 'node:assert/strict';
import { CloudClient, toCloudRecipe, encryptForm, validateShareUrl, cloudErrors, assertSharedMatches } from '../server/cloud.js';
import { generateRecipe } from '../src/recipe.js';

test('cloud mapping uses ratio, numeric booleans, correct Studio model and stringified pours', () => {
  const recipe = generateRecipe({ dose_g: 16, water_ml: 240 });
  const mapped = toCloudRecipe(recipe, 12345);
  assert.equal(mapped.dose, 16); assert.equal(mapped.grandWater, 15);
  assert.equal(mapped.adaptedModel, 1); assert.equal(mapped.isSetGrinderSize, 1);
  assert.equal(mapped.createTimeStamp, 12345);
  assert.equal(JSON.parse(mapped.pourDataJSONStr).reduce((s, p) => s + p.volume, 0), 240);
});
test('pre-ground mapping omits grind size and does not activate the grinder', () => {
  const mapped = toCloudRecipe(generateRecipe({ no_grind: true }));
  assert.equal(mapped.isSetGrinderSize, 2);
  assert.equal(Object.hasOwn(mapped, 'grinderSize'), false);
});
test('planning can exceed adapter limits but cannot silently publish unsupported settings', () => {
  const fractional = generateRecipe({ dose_g: 20.5, water_ml: 328 });
  assert.ok(cloudErrors(fractional).length);
  assert.throws(() => toCloudRecipe(fractional));
  const hot = generateRecipe(); hot.pours[1].temp_c = 98;
  assert.throws(() => toCloudRecipe(hot), /95/);
});
test('cloud authentication payload is encrypted in 117-byte chunks and is nondeterministic', () => {
  const form = { email: 'example@example.com', password: 'fake-test-password', text: 'قهوة'.repeat(150) };
  const a = encryptForm(form); const b = encryptForm(form);
  const expected = Math.ceil(Buffer.byteLength(JSON.stringify(form)) / 117) * 128;
  assert.equal(Buffer.from(a, 'base64').length, expected);
  assert.notEqual(a, b);
});
test('only genuine HTTPS xBloom share URLs are accepted', () => {
  assert.equal(validateShareUrl('https://share-h5.xbloom.com/?id=abc'), 'https://share-h5.xbloom.com/?id=abc');
  for (const value of ['javascript:alert(1)', 'https://share-h5.xbloom.com.attacker.test/?id=a', 'http://share-h5.xbloom.com/?id=x', 'https://share-h5.xbloom.com/', 'https://user:pass@share-h5.xbloom.com/?id=x']) assert.equal(validateShareUrl(value), null);
});
test('creation finds the share link by exact returned recipe ID, without update or delete', async () => {
  const client = new CloudClient({ memberId: 123, token: 'test-token' });
  const calls = [];
  client.post = async (endpoint, data) => {
    calls.push({ endpoint, data });
    if (endpoint === 'tuRecipeAdd.tuhtml') return { result: 'success', tableId: 456 };
    return { result: 'success', list: [{ tableId: 999, shareRecipeLink: 'https://share-h5.xbloom.com/?id=wrong' }, { tableId: 456, shareRecipeLink: 'https://share-h5.xbloom.com/?id=right' }] };
  };
  client.fetchPublic = async () => {
    const mapped = toCloudRecipe(generateRecipe());
    return { recipeVo: { ...mapped, pourList: JSON.parse(mapped.pourDataJSONStr) } };
  };
  const result = await client.createRecipe(generateRecipe());
  assert.equal(result.shareUrl, 'https://share-h5.xbloom.com/?id=right');
  assert.deepEqual(calls.map(c => c.endpoint), ['tuRecipeAdd.tuhtml', 'tuMyTeaRecipeCreated.tuhtml']);
});
test('invalid recipes trigger no network/auth request', async () => {
  const client = new CloudClient(); let called = false;
  client.post = async () => { called = true; };
  await assert.rejects(() => client.createRecipe({}), /وزن|اسم/);
  assert.equal(called, false);
});
test('missing share link reports a possibly completed save instead of retrying creation', async () => {
  const client = new CloudClient({ memberId: 1, token: 'fake' }); let writes = 0;
  client.post = async endpoint => { if (endpoint.includes('Add')) { writes++; return { tableId: 45 }; } return { list: [] }; };
  await assert.rejects(() => client.createRecipe(generateRecipe()), /حُفظت الوصفة/);
  assert.equal(writes, 1);
});
test('cloud preserves all three distinct patterns and verifies the public round trip', () => {
  const recipe = generateRecipe();
  recipe.pours[1].pattern = 'ring'; recipe.pours[2].pattern = 'center';
  const mapped = toCloudRecipe(recipe);
  const pours = JSON.parse(mapped.pourDataJSONStr);
  assert.deepEqual(pours.map(p => p.pattern), [3, 2, 1, 3]);
  const shared = { recipeVo: { ...mapped, pourList: pours } };
  assert.doesNotThrow(() => assertSharedMatches(recipe, shared));
  shared.recipeVo.pourList[0].volume++;
  assert.throws(() => assertSharedMatches(recipe, shared), /لا تطابق/);
});
