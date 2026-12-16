import { normalizeImport } from './recipe.js';
import { cloudErrors } from './xbloom-schema.js';

// Store publish receipts, never account passwords/tokens. A pending receipt is
// durable before the external write so refreshing cannot silently repeat it.
export class RecipePublisher {
  constructor(client, { storage = globalThis.localStorage, now = Date.now } = {}) {
    this.client = client; this.storage = storage; this.now = now; this.busy = false;
    this.key = 'mizaj.xbloom.receipts.v1';
  }
  async fingerprint(recipe) {
    const bytes = new TextEncoder().encode(`${this.client.memberId}:${JSON.stringify(normalizeImport(recipe))}`);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
  }
  read() {
    const raw = this.storage.getItem(this.key);
    if (!raw) return {};
    try { const value = JSON.parse(raw); if (value && typeof value === 'object' && !Array.isArray(value)) return value; } catch { /* Do not discard uncertain writes. */ }
    throw new Error('سجل الحفظ المحلي غير قابل للقراءة. راجع وصفاتك في التطبيق قبل إنشاء نسخة أخرى.');
  }
  write(receipts) { this.storage.setItem(this.key, JSON.stringify(receipts)); }
  async status(recipe) {
    if (!this.client.isAuthenticated()) return null;
    return this.read()[await this.fingerprint(recipe)] ?? null;
  }
  async publish(raw) {
    if (this.busy) throw new Error('انتظر انتهاء عملية الحفظ الجارية.');
    if (!this.client.isAuthenticated()) throw new Error('سجّل الدخول إلى حساب xBloom أولًا.');
    const recipe = normalizeImport(raw);
    const errors = cloudErrors(recipe);
    if (errors.length) throw new Error(errors.join('\n'));
    this.busy = true;
    let fingerprint, receipts;
    try {
      fingerprint = await this.fingerprint(recipe); receipts = this.read();
      const previous = receipts[fingerprint];
      if (previous?.state === 'success') return previous.result;
      if (previous) throw new Error('توجد محاولة حفظ تحتاج فحص نتيجتها. اختر «فحص نتيجة الحفظ» بدل إنشاء نسخة أخرى.');
      const timestamp = this.now();
      // Bound local state without ever dropping unresolved operations.
      const entries = Object.entries(receipts);
      if (entries.length >= 300) {
        const completed = entries.find(([, value]) => value.state === 'success');
        if (!completed) throw new Error('سجل الحفظ يحتوي على محاولات غير محسومة. راجعها قبل الحفظ.');
        delete receipts[completed[0]];
      }
      receipts[fingerprint] = { state: 'pending', timestamp };
      this.write(receipts);
      try {
        const result = await this.client.createRecipe(recipe, { timestamp });
        receipts[fingerprint] = { state: 'success', timestamp, result };
        this.write(receipts);
        return result;
      } catch (error) {
        if (error.mayHaveSaved === false) delete receipts[fingerprint];
        else receipts[fingerprint] = { state: 'uncertain', timestamp, tableId: error.tableId ?? null };
        this.write(receipts);
        throw error;
      }
    } finally { this.busy = false; }
  }
  async recover(raw) {
    if (this.busy) throw new Error('انتظر انتهاء العملية الحالية.');
    if (!this.client.isAuthenticated()) throw new Error('سجّل الدخول إلى نفس حساب xBloom أولًا.');
    this.busy = true;
    try {
      const recipe = normalizeImport(raw);
      const fingerprint = await this.fingerprint(recipe); const receipts = this.read();
      const previous = receipts[fingerprint];
      if (!previous) throw new Error('لا توجد محاولة حفظ سابقة لهذه الوصفة في هذا الحساب.');
      if (previous.state === 'success') return previous.result;
      const result = await this.client.findSavedRecipe(recipe, { tableId: previous.tableId, timestamp: previous.timestamp });
      receipts[fingerprint] = { state: 'success', timestamp: previous.timestamp, result };
      this.write(receipts);
      return result;
    } finally { this.busy = false; }
  }
}
