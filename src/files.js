import { parse, stringify } from 'yaml';
import { normalizeImport, assertRecipe, recipeText } from './recipe.js';

export function parseRecipeFile(text, name = 'recipe.json') {
  if (text.length > 250000) throw new Error('الملف كبير جدًا. اختر ملف وصفة أصغر من 250 كيلوبايت.');
  let raw;
  try {
    raw = /\.ya?ml$/i.test(name) ? parse(text, { maxAliasCount: 0, uniqueKeys: true }) : JSON.parse(text);
  } catch { throw new Error('تعذّر قراءة الملف. اختر وصفة صحيحة بصيغة JSON أو YAML.'); }
  return normalizeImport(raw);
}
export function serializeRecipe(recipe, format = 'json') {
  assertRecipe(recipe);
  // Metadata for people is retained; low-level setpoints and arbitrary opcodes are excluded.
  const normalized = normalizeImport(recipe);
  if (format === 'text') return recipeText(normalized);
  if (format === 'yaml') return stringify(normalized);
  return JSON.stringify(normalized, null, 2);
}
export async function exportRecipe(recipe, format = 'json', share = false) {
  const text = serializeRecipe(recipe, format);
  const extension = { json: 'json', yaml: 'yaml', text: 'txt' }[format];
  if (!extension) throw new Error('صيغة الملف غير معروفة.');
  const stem = recipe.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 70) || 'recipe';
  const filename = `${stem}.${extension}`;
  const file = new File([text], filename, { type: format === 'json' ? 'application/json' : 'text/plain;charset=utf-8' });
  if (share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: recipe.name });
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
