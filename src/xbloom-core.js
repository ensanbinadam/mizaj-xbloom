import { API_ROOT, assertSharedMatches, toCloudRecipe, validateShareUrl } from './xbloom-schema.js';

export class XBloomError extends Error {
  constructor(message, { mayHaveSaved = false, code = 'request', tableId = null } = {}) {
    super(message); this.name = 'XBloomError'; this.mayHaveSaved = mayHaveSaved; this.code = code; this.tableId = tableId;
  }
}
export class XBloomClient {
  constructor({ email, password, memberId, token, fetcher = (input, init) => globalThis.fetch(input, init), encryptor, delay = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
    this.email = email; this.password = password; this.memberId = memberId; this.token = token;
    this.fetcher = fetcher; this.encryptor = encryptor; this.delay = delay;
  }
  configured() { return !!((this.memberId && this.token) || (this.email && this.password)); }
  isAuthenticated() { return !!(this.memberId && this.token); }
  logout() { this.memberId = null; this.token = null; this.email = null; this.password = null; }
  baseForm() { return { interfaceVersion: 20240918, skey: 'testskey', phoneType: 'Android', clientType: 2, languageType: 1, memberId: Number(this.memberId), token: this.token }; }
  async post(endpoint, form) {
    const writing = endpoint === 'tuRecipeAdd.tuhtml';
    let response;
    try {
      response = await this.fetcher(new URL(endpoint, API_ROOT), {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
        body: await this.encryptor(form), signal: AbortSignal.timeout(18000), redirect: 'error', credentials: 'omit',
      });
    } catch { throw new XBloomError(writing ? 'انقطع الاتصال بعد إرسال الطلب. افحص نتيجة الحفظ قبل تكراره.' : 'تعذّر الاتصال بـ xBloom. تحقق من الإنترنت ثم حاول مجددًا.', { mayHaveSaved: writing, code: 'network' }); }
    if (response.status === 401 || response.status === 403) {
      this.memberId = null; this.token = null;
      throw new XBloomError('انتهت جلسة xBloom أو رُفض الدخول. سجّل الدخول مجددًا.', { code: 'auth' });
    }
    if (!response.ok) throw new XBloomError('تعذّر إكمال طلب xBloom.', { mayHaveSaved: writing, code: 'upstream' });
    let data;
    try { data = await response.json(); }
    catch { throw new XBloomError('لم تصل نتيجة صالحة من xBloom.', { mayHaveSaved: writing, code: 'response' }); }
    if (data.result !== 'success') {
      const login = endpoint === 'tMemberLogin.thtml';
      throw new XBloomError(login ? 'لم ينجح الدخول. تحقق من بريد وكلمة مرور حساب xBloom الرسمي.' : 'رفض xBloom الطلب. راجع القيم أو سجّل الدخول مجددًا.', { code: login ? 'auth' : 'rejected' });
    }
    return data;
  }
  async login(email, password) {
    this.memberId = null; this.token = null;
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) throw new XBloomError('أدخل بريد وكلمة مرور حساب xBloom.', { code: 'auth' });
    const data = await this.post('tMemberLogin.thtml', { interfaceVersion: 20240918, skey: 'testskey', phoneType: 'Android', clientType: 2, languageType: 1, email: email.trim(), password, jpushId: '' });
    if (!Number.isInteger(Number(data.member?.tableId)) || Number(data.member?.tableId) <= 0 || typeof data.token !== 'string' || !data.token) throw new XBloomError('لم يُرجع xBloom جلسة دخول صالحة.', { code: 'auth' });
    this.memberId = Number(data.member.tableId); this.token = data.token;
    // Do not retain credentials. Only the short-lived in-memory account session is kept.
    return { memberId: this.memberId };
  }
  async authenticate() {
    if (this.isAuthenticated()) return;
    if (!this.email || !this.password) throw new XBloomError('سجّل الدخول إلى حساب xBloom أولًا.', { code: 'auth' });
    await this.login(this.email, this.password);
  }
  async listRecipes() {
    await this.authenticate();
    const listed = await this.post('tuMyTeaRecipeCreated.tuhtml', { ...this.baseForm(), pageNumber: 1, countPerPage: 100 });
    return Array.isArray(listed.list) ? listed.list : [];
  }
  async findSavedRecipe(recipe, { tableId, timestamp, attempts = 1 } = {}) {
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt) await this.delay(1000);
      const items = await this.listRecipes();
      const candidates = items.filter(item => tableId != null ? String(item.tableId) === String(tableId) : item.theName === recipe.name && Number(item.createTimeStamp) === timestamp);
      if (candidates.length > 1) throw new XBloomError('توجد أكثر من نتيجة محتملة. راجع الوصفات داخل التطبيق.', { mayHaveSaved: true, code: 'ambiguous' });
      const item = candidates[0];
      const shareUrl = validateShareUrl(item?.shareRecipeLink);
      if (shareUrl) {
        assertSharedMatches(recipe, await this.fetchPublic(shareUrl));
        return { tableId: item.tableId, shareUrl };
      }
    }
    throw new XBloomError('حُفظت الوصفة أو ما زالت نتيجتها غير مؤكدة. افتح التطبيق أو اختر «فحص نتيجة الحفظ»؛ لن نكرر إنشاءها تلقائيًا.', { mayHaveSaved: true, code: 'uncertain', tableId });
  }
  async createRecipe(recipe, { timestamp = Date.now() } = {}) {
    const cloud = toCloudRecipe(recipe, timestamp);
    await this.authenticate();
    const created = await this.post('tuRecipeAdd.tuhtml', { ...this.baseForm(), ...cloud });
    const tableId = created.tableId;
    if (tableId == null) throw new XBloomError('نتيجة حفظ الوصفة غير مؤكدة. اختر فحص نتيجة الحفظ.', { mayHaveSaved: true, code: 'uncertain' });
    try {
      const direct = validateShareUrl(created.shareRecipeLink);
      if (direct) { assertSharedMatches(recipe, await this.fetchPublic(direct)); return { tableId, shareUrl: direct }; }
      return await this.findSavedRecipe(recipe, { tableId, timestamp, attempts: 3 });
    } catch (error) {
      throw new XBloomError(error.message, { mayHaveSaved: true, code: 'uncertain', tableId });
    }
  }
  async fetchPublic(shareUrl) {
    const validated = validateShareUrl(shareUrl);
    if (!validated) throw new XBloomError('أدخل رابط مشاركة صالحًا من xBloom.');
    let response;
    try {
      response = await this.fetcher(new URL('RecipeDetail.html', API_ROOT), {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ tableIdOfRSA: new URL(validated).searchParams.get('id'), interfaceVersion: 19700101, skey: 'testskey' }),
        signal: AbortSignal.timeout(15000), redirect: 'error', credentials: 'omit',
      });
    } catch { throw new XBloomError('تعذّرت قراءة رابط الوصفة من xBloom. تحقق من الإنترنت.'); }
    if (!response.ok) throw new XBloomError('تعذّر التحقق من رابط الوصفة.');
    const data = await response.json();
    if (data.result !== 'success') throw new XBloomError('تعذّر التحقق من رابط الوصفة.');
    return data;
  }
}
