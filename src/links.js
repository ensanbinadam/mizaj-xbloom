import { normalizeImport, assertRecipe } from './recipe.js';
export function createRecipeLink(recipe, base) {
  assertRecipe(recipe);
  const bytes = new TextEncoder().encode(JSON.stringify(normalizeImport(recipe)));
  const encoded = btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  if (encoded.length > 24000) throw new Error('الوصفة طويلة لمشاركة الرابط. شارك ملف JSON بدلًا منه.');
  const url = new URL(base); url.hash = `recipe=${encoded}`;
  return url.href;
}
export function recipeFromHash(hash) {
  if (!hash.startsWith('#recipe=')) return null;
  const encoded = hash.slice(8);
  if (encoded.length > 24000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error('رابط الوصفة غير صحيح.');
  const raw = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  return normalizeImport(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
}
