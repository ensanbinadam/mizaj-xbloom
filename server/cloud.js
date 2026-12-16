// xBloom cloud mapping/encryption adapted from Janczykkkko/xbloom-ble
// and cryptofishbug/xbloom-recipe-cli (MIT). See THIRD_PARTY_NOTICES.md.
import { publicEncrypt, constants, createPublicKey } from 'node:crypto';
import { normalizeImport, totalWater, validationErrors } from '../src/recipe.js';

const API_ROOT = 'https://client-api.xbloom.com/';
const PUBLIC_KEY = createPublicKey({ key: Buffer.from('MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC4LF40GZ72SdhMyl765K/i4nY5CPcHz2Q1IKWKZ9S79xmK7G8pUhbVf4EZLvnNF1+9IvOFQUKV5Z7ZNNviqSpnql9tAT+8+J/He0R7pcirvVSxgdr2i9V/C/gmqAEZ5qVTzRnd3uWdFoKzPdEBxP0IporJ1VBbCv90yBSOhVxO+QIDAQAB', 'base64'), type: 'spki', format: 'der' });
export function encryptForm(data, key = PUBLIC_KEY) {
  const input = Buffer.from(JSON.stringify(data), 'utf8');
  const chunks = [];
  for (let i = 0; i < input.length; i += 117) chunks.push(publicEncrypt({ key, padding: constants.RSA_PKCS1_PADDING }, input.subarray(i, i + 117)));
  return Buffer.concat(chunks).toString('base64');
}
export function cloudErrors(recipe) {
  const errors = validationErrors(recipe);
  if (errors.length) return errors;
  // These are the verified adapter limits, not a claim about the hardware's ultimate capacity.
  if (!Number.isInteger(recipe.dose_g) || recipe.dose_g > 18) errors.push('الربط التجريبي يدعم جرعة صحيحة حتى 18 غ. تبقى الجرعات الأخرى متاحة للتصميم والحفظ.');
  if (totalWater(recipe) > 500) errors.push('نطاق الربط التجريبي يصل إلى 500 مل ماء تحضير.');
  if (recipe.pours.some(p => p.temp_c > 95 || p.pause_s > 99)) errors.push('نطاق الربط التجريبي: حرارة حتى 95 درجة وانتظار حتى 99 ثانية.');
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
      isEnableVibrationBefore: 2, isEnableVibrationAfter: p.agitation ? 1 : 2,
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
  const same = (a, b) => Number.isFinite(Number(a)) && Math.abs(Number(a) - Number(b)) < 0.001;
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
export class CloudClient {
  constructor({ email, password, memberId, token, fetcher = fetch } = {}) {
    this.email = email; this.password = password; this.memberId = memberId; this.token = token;
    this.fetcher = fetcher;
  }
  configured() { return !!((this.memberId && this.token) || (this.email && this.password)); }
  baseForm() { return { interfaceVersion: 20240918, skey: 'testskey', phoneType: 'Android', clientType: 2, languageType: 1, memberId: Number(this.memberId), token: this.token }; }
  async post(endpoint, form) {
    const response = await this.fetcher(new URL(endpoint, API_ROOT), { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' }, body: encryptForm(form), signal: AbortSignal.timeout(12000), redirect: 'error' });
    if (!response.ok) throw new Error('تعذّر الاتصال بخدمة xBloom.');
    const data = await response.json();
    // Never expose an upstream response: it may contain user/account information.
    if (data.result !== 'success') throw new Error('رفضت خدمة xBloom الطلب؛ تحقق من الحساب وصلاحية جلسته.');
    return data;
  }
  async authenticate() {
    if (this.memberId && this.token) return;
    if (!this.email || !this.password) throw new Error('حساب خدمة الربط غير مضبوط.');
    const data = await this.post('tMemberLogin.thtml', { interfaceVersion: 20240918, skey: 'testskey', phoneType: 'Android', clientType: 2, languageType: 1, email: this.email, password: this.password, jpushId: '' });
    if (!Number.isInteger(Number(data.member?.tableId)) || Number(data.member?.tableId) <= 0 || !data.token) throw new Error('لم تُرجع خدمة xBloom جلسة صالحة.');
    this.memberId = Number(data.member.tableId); this.token = data.token;
  }
  async createRecipe(recipe) {
    // Validate BEFORE authenticating or sending anything to the external account.
    const cloud = toCloudRecipe(recipe);
    await this.authenticate();
    const created = await this.post('tuRecipeAdd.tuhtml', { ...this.baseForm(), ...cloud });
    const tableId = created.tableId;
    if (tableId === undefined || tableId === null) throw new Error('نتيجة حفظ الوصفة غير مؤكدة. افحص التطبيق قبل إعادة المحاولة.');
    const direct = validateShareUrl(created.shareRecipeLink);
    if (direct) { assertSharedMatches(recipe, await this.fetchPublic(direct)); return { tableId, shareUrl: direct }; }
    const listed = await this.post('tuMyTeaRecipeCreated.tuhtml', { ...this.baseForm(), pageNumber: 1, countPerPage: 100 });
    const item = (Array.isArray(listed.list) ? listed.list : []).find(r => String(r.tableId) === String(tableId));
    const shareUrl = validateShareUrl(item?.shareRecipeLink);
    if (!shareUrl) throw new Error('حُفظت الوصفة لكن لم يتوفر رابط مشاركة. افتح التطبيق وراجع وصفات حساب الخدمة؛ لا تُعد الحفظ تلقائيًا.');
    assertSharedMatches(recipe, await this.fetchPublic(shareUrl));
    return { tableId, shareUrl };
  }
  async fetchPublic(shareUrl) {
    const validated = validateShareUrl(shareUrl);
    if (!validated) throw new Error('رابط مشاركة غير صالح.');
    const response = await this.fetcher(new URL('RecipeDetail.html', API_ROOT), {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', Referer: 'https://share-h5.xbloom.com/' },
      body: JSON.stringify({ tableIdOfRSA: new URL(validated).searchParams.get('id'), interfaceVersion: 19700101, skey: 'testskey' }),
      signal: AbortSignal.timeout(10000), redirect: 'error',
    });
    if (!response.ok) throw new Error('تعذّر التحقق من رابط الوصفة.');
    const data = await response.json();
    if (data.result !== 'success') throw new Error('تعذّر التحقق من رابط الوصفة.');
    return data;
  }
}
