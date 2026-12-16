import { normalizeImport, totalWater, validationErrors } from './recipe.js';

// Wire fields documented by the credited community clients and checked against
// public xBloom recipes. These validation limits are conservative adapter limits.
export const API_ROOT = 'https://client-api.xbloom.com/';
export const RSA_PUBLIC_KEY_B64 = 'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC4LF40GZ72SdhMyl765K/i4nY5CPcHz2Q1IKWKZ9S79xmK7G8pUhbVf4EZLvnNF1+9IvOFQUKV5Z7ZNNviqSpnql9tAT+8+J/He0R7pcirvVSxgdr2i9V/C/gmqAEZ5qVTzRnd3uWdFoKzPdEBxP0IporJ1VBbCv90yBSOhVxO+QIDAQAB';

export function cloudErrors(recipe) {
  const errors = validationErrors(recipe);
  if (errors.length) return errors;
  if (!Number.isInteger(recipe.dose_g) || recipe.dose_g > 18) errors.push('نطاق الإرسال المتحقق منه: جرعة صحيحة من 1 إلى 18 غ. تبقى الجرعات الأخرى متاحة للتصميم والحفظ في ملف.');
  if (totalWater(recipe) > 500) errors.push('نطاق الإرسال المتحقق منه يصل إلى 500 مل ماء تحضير.');
  if (recipe.pours.some(p => p.temp_c > 95 || p.pause_s > 99)) errors.push('نطاق الإرسال المتحقق منه: حرارة حتى 95 درجة وانتظار حتى 99 ثانية.');
  if (recipe.pours.some(p => p.rpm !== recipe.pours[0].rpm)) errors.push('سرعة المطحنة يجب أن تكون موحّدة لكل الوصفة.');
  return errors;
}
export function toCloudRecipe(raw, timestamp = Date.now()) {
  const recipe = normalizeImport(raw);
  const errors = cloudErrors(recipe);
  if (errors.length) throw new Error(errors.join('\n'));
  const mapped = {
    theName: recipe.name, dose: recipe.dose_g, grandWater: totalWater(recipe) / recipe.dose_g,
    rpm: recipe.pours[0].rpm, cupType: { xPod: 1, Omni: 2, Other: 3 }[recipe.dripper] ?? 3,
    adaptedModel: 1, isEnableBypassWater: 2, isSetGrinderSize: recipe.grind === 0 ? 2 : 1,
    theColor: '#C9D5B8', theSubsetId: 0, bypassTemp: 85, bypassVolume: 0,
    subSetType: 2, appPlace: [4], createTimeStamp: timestamp, isShortcuts: 2,
    pourDataJSONStr: JSON.stringify(recipe.pours.map((p, i) => ({
      theName: i === 0 ? 'Bloom' : `Pour${i + 1}`, volume: p.ml, temperature: p.temp_c,
      flowRate: p.flow_ml_s, pattern: { center: 1, ring: 2, spiral: 3 }[p.pattern], pausing: p.pause_s,
      isEnableVibrationBefore: p.vibration_before ? 1 : 2, isEnableVibrationAfter: p.agitation ? 1 : 2,
    }))),
  };
  if (recipe.grind !== 0) mapped.grinderSize = recipe.grind;
  return mapped;
}
export function validateShareUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'share-h5.xbloom.com' && !url.username && !url.password && !!url.searchParams.get('id') ? url.href : null;
  } catch { return null; }
}
export function assertSharedMatches(recipe, shared) {
  const expected = toCloudRecipe(recipe);
  const actual = shared?.recipeVo;
  if (!actual) throw new Error('لم يمكن التحقق من الوصفة المشتركة بعد الحفظ.');
  const same = (a, b) => a !== null && a !== undefined && Number.isFinite(Number(a)) && Math.abs(Number(a) - Number(b)) < 0.001;
  for (const key of ['dose', 'grandWater', 'rpm', 'cupType', 'adaptedModel', 'isSetGrinderSize']) {
    if (!same(actual[key], expected[key])) throw new Error('إعدادات الوصفة المحفوظة لا تطابق المطلوب. راجع التطبيق.');
  }
  if (recipe.grind !== 0 && !same(actual.grinderSize, expected.grinderSize)) throw new Error('درجة الطحن المحفوظة لا تطابق المطلوب.');
  const pours = Array.isArray(actual.pourList) ? actual.pourList : [];
  const expectedPours = JSON.parse(expected.pourDataJSONStr);
  if (pours.length !== expectedPours.length) throw new Error('عدد الصبّات المحفوظة لا يطابق المطلوب.');
  for (let i = 0; i < pours.length; i++) {
    for (const key of ['volume', 'temperature', 'flowRate', 'pattern', 'pausing', 'isEnableVibrationBefore', 'isEnableVibrationAfter']) {
      if (!same(pours[i][key], expectedPours[i][key])) throw new Error('تفاصيل الصبّات المحفوظة لا تطابق المطلوب. راجع التطبيق.');
    }
  }
}
export function recipeFromCloud(payload) {
  const raw = payload?.recipeVo;
  if (!raw || !Array.isArray(raw.pourList)) throw new Error('لم تتوفر بيانات الوصفة في رابط xBloom.');
  const recipe = {
    name: String(raw.theName ?? 'وصفة xBloom'), dose_g: Number(raw.dose),
    grind: Number(raw.isSetGrinderSize) === 2 ? 0 : Number(raw.grinderSize),
    dripper: ({ 1: 'xPod', 2: 'Omni', 3: 'Other' })[raw.cupType] ?? 'Other',
    note: 'مستوردة من رابط مشاركة xBloom.',
    pours: raw.pourList.map((p, i) => ({
      label: i === 0 ? 'الترطيب' : `الصبّة ${i + 1}`, ml: Number(p.volume), temp_c: Number(p.temperature),
      flow_ml_s: Math.round(Number(p.flowRate) * 10) / 10, pattern: ({ 1: 'center', 2: 'ring', 3: 'spiral' })[p.pattern],
      pause_s: Number(p.pausing), rpm: Number(raw.rpm),
      agitation: Number(p.isEnableVibrationAfter) === 1, vibration_before: Number(p.isEnableVibrationBefore) === 1,
    })),
  };
  // A bypass requires separate treatment. Refuse rather than silently losing water.
  if (Number(raw.isEnableBypassWater) === 1 && Number(raw.bypassVolume) > 0) throw new Error('هذه الوصفة تحتوي ماء تجاوز (Bypass). استيراده لم يُضف بعد؛ لن نحذف ماءه بصمت.');
  return normalizeImport(recipe);
}
