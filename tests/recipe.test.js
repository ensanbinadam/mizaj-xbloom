import test from 'node:test';
import assert from 'node:assert/strict';
import { generateRecipe, totalWater, allocateWater, normalizeImport, validationErrors, syncTotals } from '../src/recipe.js';
import { parseRecipeFile, serializeRecipe } from '../src/files.js';
import { createRecipeLink, recipeFromHash } from '../src/links.js';

test('water allocation preserves exact totals across doses, counts and sizes', () => {
  for (const dose of [1, 10, 15, 18, 20.5, 40, 60]) {
    for (let count = 2; count <= 9; count++) {
      for (const total of [count, 55, 120, 237, 500, 1200]) {
        const pours = allocateWater(total, count, dose);
        assert.equal(pours.length, count);
        assert.equal(pours.reduce((a, b) => a + b), total);
        assert.ok(pours.every(n => Number.isInteger(n) && n > 0));
      }
    }
  }
});
test('a fractional planning dose stays fractional rather than being silently truncated', () => {
  const recipe = generateRecipe({ dose_g: 20.5, water_ml: 328 });
  assert.equal(recipe.dose_g, 20.5);
  assert.equal(recipe.ratio, 16);
  assert.equal(totalWater(recipe), 328);
});
test('iced recipe counts extraction water independently from manually added ice', () => {
  const recipe = generateRecipe({ dose_g: 15, water_ml: 120, kind: 'iced', ice_g: 130 });
  assert.equal(totalWater(recipe), 120);
  assert.equal(recipe.ratio, 8);
  assert.equal(recipe.ice_g, 130);
});
test('recipe JSON and YAML retain Arabic metadata, pours, notes, grind off and ice', () => {
  const original = generateRecipe({ name: 'قهوة الأسرة (صباحًا)', coffee_name: 'إثيوبيا', origin: 'إثيوبيا', note: 'حلاوة & فاكهية، 25%، TCP/IP', kind: 'iced', ice_g: 100, no_grind: true });
  for (const format of ['json', 'yaml']) {
    const parsed = parseRecipeFile(serializeRecipe(original, format), `coffee.${format}`);
    assert.deepEqual(parsed, normalizeImport(original));
  }
});
test('imports reject incompatible totals instead of silently overwriting them', () => {
  const recipe = generateRecipe();
  recipe.water_ml += 1;
  assert.throws(() => normalizeImport(recipe), /مجموع الصبّات/);
  const second = generateRecipe(); second.ratio = 9;
  assert.throws(() => normalizeImport(second), /النسبة/);
});
test('imports reject strings, nonfinite values, booleans and malformed pour collections', () => {
  for (const value of ['15', null, true, NaN, Infinity]) {
    const recipe = generateRecipe(); recipe.dose_g = value;
    assert.ok(validationErrors(recipe).length);
  }
  const recipe = generateRecipe(); recipe.pours = [null, {}];
  assert.ok(validationErrors(recipe).length);
  assert.throws(() => normalizeImport({ schema: 'mizaj.recipe/v99' }), /إصدار/);
  assert.throws(() => parseRecipeFile('invalid'), /تعذّر/);
});
test('untrusted overrides of machine protocol are excluded from imported files', () => {
  const recipe = generateRecipe();
  const imported = normalizeImport({ ...recipe, tail: 255, seq: 1, stage_temps: [999, 999], raw_frames: ['anything'] });
  for (const field of ['tail', 'seq', 'stage_temps', 'raw_frames']) assert.equal(Object.hasOwn(imported, field), false);
});
test('recipe links round-trip Unicode without uploading or changing the destination host', () => {
  const recipe = generateRecipe({ name: 'صباح الأسرة ☕', note: 'استخدم 15g من البن — حلوة (25%)' });
  const link = createRecipeLink(recipe, 'https://family.github.io/mizaj/?lang=ar');
  assert.equal(new URL(link).hostname, 'family.github.io');
  assert.deepEqual(recipeFromHash(new URL(link).hash), normalizeImport(recipe));
  assert.throws(() => recipeFromHash('#recipe=%%%'));
  assert.equal(recipeFromHash('#section'), null);
});
test('manual pour edits update water and ratio without changing bean dose', () => {
  const recipe = generateRecipe(); recipe.pours[1].ml += 25;
  syncTotals(recipe);
  assert.equal(recipe.dose_g, 15);
  assert.equal(recipe.water_ml, 265);
  assert.equal(recipe.ratio, 265 / 15);
});
test('only a spiral pour can carry agitation in the verified profile', () => {
  const recipe = generateRecipe(); recipe.pours[0].pattern = 'center';
  assert.ok(validationErrors(recipe).some(e => e.includes('التحريك')));
});
test('huge files and YAML aliases are rejected', () => {
  assert.throws(() => parseRecipeFile('x'.repeat(250001)), /كبير/);
  assert.throws(() => parseRecipeFile('a: &a [1]\nb: *a\n', 'a.yaml'));
});
