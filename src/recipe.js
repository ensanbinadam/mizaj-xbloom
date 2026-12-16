// Recipe planning and validation are intentionally independent of Bluetooth.
export const PATTERNS = { spiral: 'حلزوني', ring: 'دائري', center: 'مركزي' };
export const PROFILES = {
  balanced: { title: 'متوازن', hint: 'بداية متوازنة للاستكشاف', temp: 92, grind: 62, count: 4, flow: 3.2 },
  fruity: { title: 'فاكهي وواضح', hint: 'حرارة أعلى قليلًا للتحميص الفاتح', temp: 94, grind: 60, count: 4, flow: 3.3 },
  sweet: { title: 'حلو ومستدير', hint: 'صبّات هادئة وحرارة معتدلة', temp: 91, grind: 63, count: 3, flow: 3.1 },
  chocolate: { title: 'شوكولاتي', hint: 'بداية ألطف للتحميص الأغمق', temp: 88, grind: 65, count: 3, flow: 3.2 },
};
const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const integerIn = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

export function allocateWater(total, count, dose) {
  if (!integerIn(total, 2, 4000) || !integerIn(count, 2, 9) || total < count) {
    throw new Error('اختر ماءً كافيًا وعدد صبّات من 2 إلى 9.');
  }
  const bloom = Math.max(1, Math.min(Math.round(dose * 2.5), Math.floor(total * 0.3), total - count + 1));
  const rest = total - bloom;
  return [bloom, ...Array.from({ length: count - 1 }, (_, i) => Math.floor(rest / (count - 1)) + (i < rest % (count - 1) ? 1 : 0))];
}

export function generateRecipe(options = {}) {
  const dose = options.dose_g ?? 15;
  const water = options.water_ml ?? 240;
  const profile = PROFILES[options.profile ?? 'balanced'] ?? PROFILES.balanced;
  const roastOffset = { light: 1, medium: 0, dark: -3 }[options.roast ?? 'medium'] ?? 0;
  const temp = Math.max(80, Math.min(95, profile.temp + roastOffset));
  const count = options.pour_count ?? profile.count;
  const volumes = allocateWater(water, count, dose);
  const recipe = {
    schema: 'mizaj.recipe/v1',
    name: options.name || 'وصفتي الأولى',
    dose_g: dose,
    grind: options.no_grind ? 0 : (options.grind ?? profile.grind),
    ratio: water / dose,
    water_ml: water,
    ice_g: options.kind === 'iced' ? (options.ice_g ?? Math.round(dose * 7)) : 0,
    kind: options.kind ?? 'hot',
    dripper: options.dripper ?? 'Omni',
    note: options.note ?? '',
    coffee: { name: options.coffee_name ?? '', roaster: options.roaster ?? '', origin: options.origin ?? '', process: options.process ?? 'washed', roast: options.roast ?? 'medium' },
    generator: { profile: options.profile ?? 'balanced', method: 'rule-based', version: 1 },
    pours: volumes.map((ml, i) => ({
      label: i === 0 ? 'الترطيب' : `الصبّة ${i + 1}`,
      ml,
      temp_c: Math.max(40, temp - (i === count - 1 ? 1 : 0)),
      pattern: 'spiral',
      agitation: i === 0,
      vibration_before: false,
      pause_s: i === 0 ? 35 : (i === count - 1 ? 0 : 10),
      rpm: 90,
      flow_ml_s: profile.flow,
    })),
  };
  assertRecipe(recipe);
  return recipe;
}

export function totalWater(recipe) { return recipe.pours.reduce((sum, pour) => sum + pour.ml, 0); }
export function timeEstimate(recipe) { return recipe.pours.reduce((sum, p) => sum + p.ml / p.flow_ml_s + p.pause_s, 0); }

export function validationErrors(recipe) {
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) return ['ملف الوصفة يجب أن يحتوي على وصفة واحدة.'];
  const errors = [];
  if (typeof recipe.name !== 'string' || !recipe.name.trim() || recipe.name.length > 180) errors.push('أدخل اسمًا للوصفة لا يتجاوز 180 حرفًا.');
  if (!finite(recipe.dose_g) || recipe.dose_g < 1 || recipe.dose_g > 60) errors.push('وزن البن في مساحة التصميم من 1 إلى 60 غ.');
  if (!integerIn(recipe.grind, 0, 80)) errors.push('الطحن من 1 إلى 80؛ القيمة 0 تعني بنًا مطحونًا مسبقًا.');
  if (recipe.ice_g != null && (!finite(recipe.ice_g) || recipe.ice_g < 0 || recipe.ice_g > 2000)) errors.push('كمية الثلج من 0 إلى 2000 غ.');
  if (!Array.isArray(recipe.pours) || recipe.pours.length < 2 || recipe.pours.length > 9) return [...errors, 'عدد الصبّات من 2 إلى 9.'];
  recipe.pours.forEach((p, i) => {
    const prefix = `الصبّة ${i + 1}: `;
    if (!p || typeof p !== 'object' || Array.isArray(p)) { errors.push(prefix + 'البيانات غير صحيحة.'); return; }
    if (!integerIn(p.ml, 1, 2000)) errors.push(prefix + 'كمية الماء عدد صحيح من 1 إلى 2000 مل.');
    if (!integerIn(p.temp_c, 40, 98)) errors.push(prefix + 'الحرارة من 40 إلى 98 درجة.');
    if (!Object.hasOwn(PATTERNS, p.pattern)) errors.push(prefix + 'نمط الصب غير معروف.');
    if (typeof p.agitation !== 'boolean') errors.push(prefix + 'إعداد التحريك غير صحيح.');
    if (p.vibration_before !== undefined && typeof p.vibration_before !== 'boolean') errors.push(prefix + 'إعداد التحريك قبل الصبّة غير صحيح.');
    if (p.agitation && p.pattern !== 'spiral') errors.push(prefix + 'التحريك متاح مع الصب الحلزوني في هذه النسخة.');
    if (!integerIn(p.pause_s, 0, 255)) errors.push(prefix + 'الانتظار من 0 إلى 255 ثانية.');
    if (!integerIn(p.rpm, 60, 120) || p.rpm % 10 !== 0) errors.push(prefix + 'سرعة المطحنة من 60 إلى 120 بدورات من 10.');
    if (!finite(p.flow_ml_s) || p.flow_ml_s < 3 || p.flow_ml_s > 3.5 || Math.abs(p.flow_ml_s * 10 - Math.round(p.flow_ml_s * 10)) > 1e-6) errors.push(prefix + 'التدفق من 3 إلى 3.5 مل/ث بخطوة 0.1.');
  });
  if (recipe.pours.every(p => p && finite(p.ml))) {
    const total = totalWater(recipe);
    if (total > 4000) errors.push('مجموع ماء التصميم لا يتجاوز 4000 مل.');
    if (recipe.water_ml !== undefined && (!finite(recipe.water_ml) || recipe.water_ml !== total)) errors.push('إجمالي ماء الوصفة لا يساوي مجموع الصبّات.');
    if (recipe.ratio !== undefined && (!finite(recipe.ratio) || Math.abs(recipe.ratio * recipe.dose_g - total) > 0.51)) errors.push('النسبة لا تطابق وزن البن ومجموع ماء الصبّات.');
  }
  return errors;
}
export function assertRecipe(recipe) {
  const errors = validationErrors(recipe);
  if (errors.length) throw new Error(errors.join('\n'));
  return recipe;
}
export function syncTotals(recipe) {
  recipe.water_ml = totalWater(recipe);
  recipe.ratio = recipe.water_ml / recipe.dose_g;
  return recipe;
}

export function normalizeImport(raw) {
  if (raw?.schema && raw.schema !== 'mizaj.recipe/v1') throw new Error('إصدار ملف الوصفة غير مدعوم.');
  // Do not accept arbitrary wire frames, stage setpoints, tail overrides or executable data.
  const recipe = {
    schema: 'mizaj.recipe/v1', name: raw?.name, dose_g: raw?.dose_g, grind: raw?.grind,
    ice_g: raw?.ice_g ?? 0, kind: raw?.kind === 'iced' ? 'iced' : 'hot',
    dripper: String(raw?.dripper ?? 'Omni').slice(0, 100), note: String(raw?.note ?? '').slice(0, 5000),
    coffee: Object.fromEntries(['name', 'roaster', 'origin', 'process', 'roast'].map(k => [k, String(raw?.coffee?.[k] ?? '').slice(0, 180)])),
    pours: Array.isArray(raw?.pours) ? raw.pours.map((p, i) => ({
      label: String(p?.label ?? `الصبّة ${i + 1}`).slice(0, 100), ml: p?.ml, temp_c: p?.temp_c,
      pattern: p?.pattern ?? 'spiral', agitation: p?.agitation ?? false, pause_s: p?.pause_s ?? 0,
      vibration_before: p?.vibration_before ?? false,
      rpm: p?.rpm ?? 90, flow_ml_s: p?.flow_ml_s ?? 3.2,
    })) : raw?.pours,
  };
  // Verify user-supplied totals before deriving fresh totals.
  if (raw?.ratio !== undefined) recipe.ratio = raw.ratio;
  if (raw?.water_ml !== undefined) recipe.water_ml = raw.water_ml;
  assertRecipe(recipe);
  return syncTotals(recipe);
}

export function recipeText(recipe) {
  assertRecipe(recipe);
  return `${recipe.name}\nالبن: ${recipe.dose_g} غ | ماء التحضير: ${totalWater(recipe)} مل | النسبة: 1:${(totalWater(recipe) / recipe.dose_g).toFixed(1)}\nالطحن: ${recipe.grind === 0 ? 'مسبق' : recipe.grind}${recipe.ice_g ? ` | الثلج: ${recipe.ice_g} غ` : ''}\n\n${recipe.pours.map((p, i) => `${i + 1}. ${p.label}: ${p.ml} مل، ${p.temp_c}°، ${PATTERNS[p.pattern]}، ${p.flow_ml_s} مل/ث، انتظار ${p.pause_s} ث`).join('\n')}${recipe.note ? '\n\n' + recipe.note : ''}`;
}
