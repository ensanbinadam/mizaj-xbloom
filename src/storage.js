import { normalizeImport } from './recipe.js';
const LIBRARY_KEY = 'mizaj.library.v1';
const DRAFT_KEY = 'mizaj.draft.v1';
export function loadDraft() {
  try { return normalizeImport(JSON.parse(localStorage.getItem(DRAFT_KEY))); } catch { return null; }
}
export function saveDraft(recipe) { localStorage.setItem(DRAFT_KEY, JSON.stringify(normalizeImport(recipe))); }
export function loadLibrary() {
  try {
    const raw = JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 300).flatMap(item => {
      try { return [{ id: String(item.id), savedAt: String(item.savedAt), recipe: normalizeImport(item.recipe) }]; } catch { return []; }
    });
  } catch { return []; }
}
export function saveLibrary(items) {
  if (items.length > 300) throw new Error('مكتبتك تحتوي على 300 وصفة. نزّل نسخة من الوصفات التي لا تحتاجها قبل إضافة المزيد.');
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(items));
}
