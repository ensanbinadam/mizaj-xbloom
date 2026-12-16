import http from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { CloudClient, cloudErrors } from './cloud.js';
import { normalizeImport } from '../src/recipe.js';

export function createBridge({ familyKey, allowedOrigins, cloud, maxPerHour = 30 } = {}) {
  const attempts = new Map();
  let requests = [];
  let pending = false;
  const configured = () => typeof familyKey === 'string' && familyKey.length >= 24 && Array.isArray(allowedOrigins) && allowedOrigins.length > 0 && cloud?.configured();
  return http.createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const origin = request.headers.origin;
    const originAllowed = allowedOrigins?.includes(origin);
    if (originAllowed) {
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Vary', 'Origin');
      response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    }
    const reply = (code, message, extra = {}) => { response.writeHead(code); response.end(JSON.stringify({ message, ...extra })); };
    if (request.method === 'GET' && request.url === '/health') return reply(200, configured() ? 'ready' : 'not configured');
    if (!originAllowed) return reply(403, 'مصدر الطلب غير مسموح.');
    if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
    if (request.url !== '/api/publish' || request.method !== 'POST') return reply(404, 'مسار غير موجود.');
    if (!configured()) return reply(503, 'خدمة الربط غير مهيأة بعد. اضبط حساب الخدمة ورمز الأسرة والمصدر المسموح.');
    const candidate = Buffer.from(request.headers.authorization ?? '');
    const expected = Buffer.from(`Bearer ${familyKey}`);
    if (candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) return reply(401, 'رمز الوصول غير صحيح.');
    if (!String(request.headers['content-type'] ?? '').startsWith('application/json')) return reply(415, 'أرسل JSON فقط.');
    const now = Date.now();
    requests = requests.filter(t => now - t < 3600000);
    if (requests.length >= maxPerHour) return reply(429, 'وصلت الخدمة إلى حد الحفظ لهذه الساعة.');
    if (pending) return reply(409, 'انتظر اكتمال عملية الحفظ الجارية.');
    const chunks = [];
    let byteLength = 0;
    try {
      for await (const chunk of request) {
        byteLength += chunk.length;
        if (byteLength > 32768) return reply(413, 'ملف الوصفة كبير جدًا.');
        chunks.push(chunk);
      }
      const raw = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const recipe = normalizeImport(raw.recipe);
      const errors = cloudErrors(recipe);
      if (errors.length) return reply(422, errors.join('\n'));
      const fingerprint = createHash('sha256').update(JSON.stringify(recipe)).digest('hex');
      const previous = attempts.get(fingerprint);
      if (previous?.state === 'success') return reply(200, 'الرابط متاح.', previous.result);
      if (previous) return reply(409, 'نتيجة محاولة سابقة غير مؤكدة. افحص حساب التطبيق قبل إعادة حفظ هذه الوصفة.');
      // Both limits are rechecked after reading the body: simultaneous requests cannot race.
      if (pending) return reply(409, 'انتظر اكتمال عملية الحفظ الجارية.');
      if (requests.length >= maxPerHour) return reply(429, 'وصلت الخدمة إلى حد الحفظ لهذه الساعة.');
      pending = true; requests.push(Date.now()); attempts.set(fingerprint, { state: 'uncertain' });
      try {
        const result = await cloud.createRecipe(recipe);
        attempts.set(fingerprint, { state: 'success', result });
        return reply(200, 'حُفظت الوصفة. افتح الرابط في التطبيق وراجع إعداداتها.', result);
      } catch {
        // No retries after a potentially completed external write, and no account data in errors.
        return reply(502, 'لم تتأكد نتيجة الحفظ أو استخراج الرابط. افحص التطبيق قبل أي محاولة جديدة.');
      } finally { pending = false; }
    } catch { return reply(400, 'ملف الوصفة غير صحيح. لم تُرسل وصفة إلى الخدمة.'); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cloud = new CloudClient({ email: process.env.XBLOOM_EMAIL, password: process.env.XBLOOM_PASSWORD, memberId: process.env.XBLOOM_MEMBER_ID, token: process.env.XBLOOM_TOKEN });
  const server = createBridge({ familyKey: process.env.MIZAJ_FAMILY_KEY, allowedOrigins: (process.env.MIZAJ_ALLOWED_ORIGINS ?? 'http://127.0.0.1:5173').split(',').map(s => s.trim()), cloud });
  server.requestTimeout = 15000; server.headersTimeout = 10000;
  server.listen(Number(process.env.PORT ?? 8787), process.env.HOST ?? '127.0.0.1', () => console.log('Mizaj bridge listening. Account credentials and recipes are not logged.'));
}
