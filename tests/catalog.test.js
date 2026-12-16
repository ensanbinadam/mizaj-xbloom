import test from 'node:test';
import assert from 'node:assert/strict';
import { COFFEE_CATALOG, filterCatalog, recipeFromCatalog } from '../src/catalog.js';
import { cloudErrors, toCloudRecipe, recipeFromCloud } from '../src/xbloom-schema.js';
import { serializeRecipe, parseRecipeFile } from '../src/files.js';

test('every catalog recipe can be exported and mapped to Studio without losing brew settings', () => {
  for (const item of COFFEE_CATALOG) {
    const recipe = recipeFromCatalog(item.id);
    assert.deepEqual(cloudErrors(recipe), [], item.id);
    assert.deepEqual(parseRecipeFile(serializeRecipe(recipe)), recipe);
    const wire = toCloudRecipe(recipe);
    const recovered = recipeFromCloud({ recipeVo: { ...wire, pourList: JSON.parse(wire.pourDataJSONStr) } });
    for (const key of ['dose_g', 'water_ml', 'ratio', 'grind', 'dripper']) assert.deepEqual(recovered[key], recipe[key], `${item.id}: ${key}`);
    const brewingSettings = pours => pours.map(({ label, ...settings }) => settings);
    assert.deepEqual(brewingSettings(recovered.pours), brewingSettings(recipe.pours), item.id);
    assert.equal(recipe.coffee.name, '', 'an inspiration must not identify the user’s actual beans');
  }
});

test('pre-ground selection disables the machine grinder for every catalog recipe', () => {
  for (const item of COFFEE_CATALOG) {
    const recipe = recipeFromCatalog(item.id, { preGround: true });
    const wire = toCloudRecipe(recipe);
    assert.equal(recipe.grind, 0);
    assert.equal(wire.isSetGrinderSize, 2);
    assert.equal(Object.hasOwn(wire, 'grinderSize'), false);
    assert.deepEqual(cloudErrors(recipe), []);
  }
});

test('editing an opened recipe cannot change templates or later family members’ copies', () => {
  const original = recipeFromCatalog('dunkin-original');
  const changed = recipeFromCatalog('dunkin-original');
  changed.pours[0].ml = 999;
  changed.coffee.name = 'بن البيت';
  assert.deepEqual(recipeFromCatalog('dunkin-original'), original);
  assert.throws(() => recipeFromCatalog('unknown'), /لم نجد/);
});

test('catalog search accepts Arabic variants, Latin accents, tasting notes and combined filters', () => {
  assert.equal(filterCatalog({ query: 'دُونكن' })[0]?.id, 'dunkin-original');
  assert.equal(filterCatalog({ query: 'qualita oro' })[0]?.id, 'lavazza-oro');
  assert.equal(filterCatalog({ query: 'كراميل' })[0]?.id, 'illy-classico');
  assert.equal(filterCatalog({ query: 'Starbucks', roast: 'dark', brand: 'Starbucks' })[0]?.id, 'starbucks-italian');
  assert.equal(filterCatalog({ query: 'Dunkin', roast: 'light' }).length, 0);
  assert.equal(filterCatalog({ query: 'قهوة سعودية' })[0]?.id, 'saudi-first-cup');
  assert.deepEqual(filterCatalog({ category: 'saudi' }).map(item => item.id), ['saudi-first-cup']);
  assert.ok(filterCatalog({ category: 'world' }).every(item => item.id !== 'saudi-first-cup'));
});

test('Saudi home recipe preserves the successful first cup without changing any machine setting', () => {
  const recipe = recipeFromCatalog('saudi-first-cup');
  assert.equal(recipe.name, 'قهوة سعودية بالتقطير');
  assert.deepEqual([recipe.dose_g, recipe.water_ml, recipe.grind, recipe.ratio, recipe.dripper], [15, 240, 65, 16, 'Omni']);
  assert.deepEqual(recipe.pours.map(p => [p.ml, p.temp_c, p.pause_s, p.rpm, p.flow_ml_s, p.pattern, p.agitation, p.vibration_before]), [
    [40, 92, 30, 120, 3.2, 'spiral', true, false],
    [70, 91, 10, 120, 3.2, 'spiral', false, false],
    [65, 90, 10, 120, 3.2, 'spiral', false, false],
    [65, 90, 0, 120, 3.2, 'spiral', false, false],
  ]);
});
