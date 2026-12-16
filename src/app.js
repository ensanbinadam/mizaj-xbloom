import './style.css';
import { generateRecipe, PROFILES, PATTERNS, totalWater, timeEstimate, syncTotals, validationErrors, allocateWater, assertRecipe } from './recipe.js';
import { exportRecipe, parseRecipeFile } from './files.js';
import { loadDraft, saveDraft, loadLibrary, saveLibrary } from './storage.js';
import { createRecipeLink, recipeFromHash } from './links.js';
import { BrowserCloudClient } from './xbloom-browser.js';
import { RecipePublisher } from './xbloom-publisher.js';
import { cloudErrors, recipeFromCloud, validateShareUrl } from './xbloom-schema.js';
import { COFFEE_CATALOG, ROAST_LABELS, filterCatalog, recipeFromCatalog } from './catalog.js';

const icons = {
  cup: '<path d="M4 8h13v7a6.5 6.5 0 0 1-13 0V8Z"/><path d="M17 9h2a3 3 0 0 1 0 6h-2M7 3v2m4-2v2m4-2v2"/>',
  edit: '<path d="m15 4 5 5-11 11H4v-5L15 4Zm-2 2 5 5"/>',
  library: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="16" rx="1"/><path d="m17 5 4 14M5 8h1m6 0h1"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10 6-3M9 14l6 3"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  arrow: '<path d="M20 12H4m6-6-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  save: '<path d="M5 3h12l4 4v14H3V3h2Zm2 0v7h10V3M7 21v-7h10v7"/>',
  spark: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>',
  water: '<path d="M12 3S5 11 5 15a7 7 0 0 0 14 0c0-4-7-12-7-12Z"/>',
  link: '<path d="m10 14 4-4m-7 1-2 2a4 4 0 0 0 6 6l2-2m-2-10 2-2a4 4 0 0 1 6 6l-2 2"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? icons.cup}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number.isFinite(n) ? new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(n) : '—';
let recipe = loadDraft() ?? generateRecipe();
let library = loadLibrary();
let view = 'create';
let selectedProfile = 'balanced';
const catalogFilters = { query: '', brand: 'all', roast: 'all', category: 'all', preGround: false };
let activeId = null;
let toastTimer;
let publishBusy = false;
let publishedLink = '';
let publishedRecipe = '';
let accountBusy = false;
let importBusy = false;
let accountEmail = '';
let accountMessage = '';
let publishMessage = '';
let needsRecovery = false;
const xbloom = new BrowserCloudClient();
const publisher = new RecipePublisher(xbloom);
const EXAMPLE_LINK = 'https://share-h5.xbloom.com/?id=yt6qpBQfZwsB0100lMbbkQ%3D%3D';

function toast(message) {
  const target = document.querySelector('#toast');
  target.textContent = message; target.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => target.classList.remove('show'), 4500);
}
function persist() {
  try { if (!validationErrors(recipe).length) saveDraft(recipe); } catch { toast('تعذّر الحفظ على هذا المتصفح. نزّل ملف الوصفة للاحتفاظ بها.'); }
}
function field(label, key, value, options = {}) {
  const { type = 'number', min = '', max = '', step = '1', unit = '', placeholder = '', wide = false } = options;
  return `<label class="field ${wide ? 'wide' : ''}"><span>${label}</span><span class="input-wrap"><input data-field="${key}" type="${type}" value="${esc(value)}" ${type === 'number' ? `min="${min}" max="${max}" step="${step}" inputmode="decimal" dir="ltr"` : 'dir="auto"'} placeholder="${esc(placeholder)}" />${unit ? `<small>${unit}</small>` : ''}</span></label>`;
}
function selectField(label, key, value, entries) {
  return `<label class="field"><span>${label}</span><select data-field="${key}">${Object.entries(entries).map(([k, v]) => `<option value="${k}" ${value === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
}
function sectionTitle(number, title, subtitle = '') {
  return `<div class="section-heading"><span class="step-number">${number}</span><div><h2>${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ''}</div></div>`;
}

function shell() {
  document.querySelector('#app').innerHTML = `<div class="app-shell">
    <aside class="rail">
      <a class="brand" href="#" data-action="create"><span class="brand-icon">${icon('cup')}</span><span>مِزاج<small>MIZAJ STUDIO</small></span></a>
      <div class="rail-caption">مساحتك لتحضير القهوة</div>
      <nav aria-label="التنقل الرئيسي">${[['create', 'edit', 'صمّم وصفتك'], ['catalog', 'cup', 'المكتبة العالمية'], ['library', 'library', 'مكتبتي'], ['transfer', 'share', 'الإرسال إلى xBloom']].map(([id, image, label]) => `<button class="nav-item ${view === id ? 'active' : ''}" data-action="${id}" ${view === id ? 'aria-current="page"' : ''}>${icon(image)}<span>${label}</span>${id === 'library' ? `<small>${library.length}</small>` : ''}</button>`).join('')}</nav>
      <div class="rail-bottom"><span class="tiny-label">مصمّم لوصفات</span><strong dir="ltr">xBloom Studio</strong><p>موقع مستقل · يعمل من متصفحك</p><span class="version">الإصدار 0.3</span></div>
    </aside>
    <main>
      <header class="topbar"><span>${{ create: 'الوصفات / وصفة مخصّصة', catalog: 'الوصفات / المكتبة العالمية', library: 'وصفاتك المحفوظة', transfer: 'وصفة واحدة، على كل أجهزتك' }[view]}</span><span class="device-tag"><i></i><bdi>xBloom Studio · Twilight</bdi></span></header>
      <div class="page-content">${view === 'create' ? composer() : view === 'catalog' ? catalogView() : view === 'library' ? libraryView() : transferView()}</div>
      <footer class="footer">مِزاج مساحة لتجربة الوصفات. الاقتراحات نقطة بداية وتحتاج ضبطًا حسب البن ونتيجة الكوب.</footer>
    </main></div>
    <input id="recipe-file" type="file" accept=".json,.yaml,.yml,application/json,text/yaml" hidden />
    <dialog id="link-dialog"><form method="dialog"><button class="close-dialog" aria-label="إغلاق">×</button><h2>رابط الوصفة</h2><p>يفتح الوصفة داخل مِزاج على الجهاز الآخر.</p><input id="recipe-link-value" readonly dir="ltr" aria-label="رابط الوصفة" /><button class="primary" value="close">تم</button></form></dialog>`;
  if (view === 'create') updateSummary();
}

function composer() {
  const coffee = recipe.coffee ?? {};
  return `<section class="hero"><div><span class="eyebrow">كل كوب له مِزاج</span><h1>وصفتك، على ذوقك<span>.</span></h1><p>اختر بنّك، اضبط المقادير، وصمّم تفاصيل كل صبّة.</p></div><button class="secondary import-top" data-action="import">${icon('upload')}استيراد وصفة</button></section>
  <div class="workspace"><div class="editor">
    <section class="card">${sectionTitle('01', 'البن والمذاق', 'تفاصيل بنّك تساعدك على حفظ تجاربك ومقارنتها.')}
      <div class="fields two">${field('اسم الوصفة', 'name', recipe.name, { type: 'text', placeholder: 'مثل: كوب الصباح' })}${field('اسم البن', 'coffee.name', coffee.name, { type: 'text', placeholder: 'المحصول أو اسم الكيس' })}${field('المحمصة', 'coffee.roaster', coffee.roaster, { type: 'text', placeholder: 'اختياري' })}${field('المنشأ', 'coffee.origin', coffee.origin, { type: 'text', placeholder: 'اختياري' })}${selectField('التحميص', 'coffee.roast', coffee.roast || 'medium', { light: 'فاتح', medium: 'متوسط', dark: 'غامق' })}${selectField('المعالجة', 'coffee.process', coffee.process || 'washed', { washed: 'مغسولة', natural: 'مجفّفة', honey: 'عسلية', anaerobic: 'لاهوائية', other: 'أخرى / غير معروفة' })}</div>
      <div class="taste-label">أي كوب تفضّل؟</div><div class="taste-grid">${Object.entries(PROFILES).map(([k, p]) => `<button class="taste ${selectedProfile === k ? 'selected' : ''}" data-profile="${k}" aria-pressed="${selectedProfile === k}"><span>${p.title}</span><small>${p.hint}</small></button>`).join('')}</div>
    </section>
    <section class="card">${sectionTitle('02', 'المقادير والطحن', 'كمية الماء هنا هي ماء التحضير الذي يمرّ عبر البن.')}
      <div class="kind-switch" role="group" aria-label="طريقة التقديم"><button data-kind="hot" class="${recipe.kind !== 'iced' ? 'selected' : ''}" aria-pressed="${recipe.kind !== 'iced'}">حار</button><button data-kind="iced" class="${recipe.kind === 'iced' ? 'selected' : ''}" aria-pressed="${recipe.kind === 'iced'}">على الثلج</button></div>
      <div class="fields three">${field('وزن البن', 'dose_g', recipe.dose_g, { min: 1, max: 60, step: 0.1, unit: 'غ' })}${field('ماء التحضير', 'water_ml', recipe.water_ml, { min: recipe.pours.length, max: 4000, unit: 'مل' })}${field('النسبة · 1 إلى', 'ratio', Number(recipe.ratio.toFixed(2)), { min: 1, max: 60, step: 0.1 })}${field('درجة الطحن', 'grind', recipe.grind, { min: 0, max: 80 })}${field('سرعة المطحنة', 'rpm', recipe.pours[0].rpm, { min: 60, max: 120, step: 10, unit: 'RPM' })}${selectField('القمع', 'dripper', recipe.dripper, { Omni: 'Omni', xPod: 'xPod', Other: 'قمع آخر' })}${recipe.kind === 'iced' ? field('الثلج في وعاء التقديم', 'ice_g', recipe.ice_g, { min: 0, max: 2000, unit: 'غ' }) : ''}</div>
      <p class="field-hint">درجة الطحن 0 تعني استخدام بن مطحون مسبقًا. المقادير الكبيرة في مساحة التصميم لا تؤكد ملاءمتها لسعة القمع.</p>
      <div class="generate-row"><span>اقتراح أولي وفق المذاق والتحميص</span><button class="primary" data-action="generate">${icon('spark')}ولّد الصبّات</button></div>
    </section>
    <section class="card pour-section">${sectionTitle('03', 'تفاصيل الصبّات', 'عدّل كل خطوة، ويُحسب الإجمالي تلقائيًا.')}<div class="pour-list">${recipe.pours.map(pourCard).join('')}</div>
      <button class="add-pour" data-action="add-pour" ${recipe.pours.length >= 9 ? 'disabled' : ''}>${icon('plus')}أضف صبّة</button>
      <label class="field notes"><span>ملاحظاتك على الوصفة والكوب</span><textarea data-field="note" rows="3" placeholder="الإيحاءات، تاريخ التحميص، أو ما تريد تغييره في التجربة التالية…">${esc(recipe.note)}</textarea></label>
    </section>
  </div><aside class="preview-column"><div id="live-preview"></div></aside></div>`;
}
function pourCard(p, index) {
  return `<article class="pour-card" data-pour="${index}"><div class="pour-head"><span class="pour-index">${String(index + 1).padStart(2, '0')}</span><input aria-label="اسم الصبّة ${index + 1}" data-stage="label" value="${esc(p.label)}" /><button class="remove-pour" data-remove="${index}" aria-label="حذف الصبّة ${index + 1}" ${recipe.pours.length <= 2 ? 'disabled' : ''}>×</button></div>
    <div class="fields four">${stageField('الماء', 'ml', p.ml, 'مل', 1, 2000)}${stageField('الحرارة', 'temp_c', p.temp_c, '°C', 40, 98)}${stageField('الانتظار بعدها', 'pause_s', p.pause_s, 'ث', 0, 255)}${stageField('التدفق', 'flow_ml_s', p.flow_ml_s, 'مل/ث', 3, 3.5, 0.1)}</div>
    <div class="pour-extras"><label>نمط الصب<select data-stage="pattern" aria-label="نمط الصبّة ${index + 1}">${Object.entries(PATTERNS).map(([v, title]) => `<option value="${v}" ${p.pattern === v ? 'selected' : ''}>${title}</option>`).join('')}</select></label><label class="checkbox"><input type="checkbox" data-stage="vibration_before" ${p.vibration_before ? 'checked' : ''} />تحريك قبل الصبّة</label><label class="checkbox"><input type="checkbox" data-stage="agitation" ${p.agitation ? 'checked' : ''} ${p.pattern !== 'spiral' ? 'disabled' : ''} />تحريك بعد الصبّة</label></div>
  </article>`;
}
function stageField(label, key, value, unit, min, max, step = 1) {
  return `<label class="field"><span>${label}</span><span class="input-wrap"><input type="number" data-stage="${key}" value="${value}" min="${min}" max="${max}" step="${step}" inputmode="decimal" dir="ltr" /><small>${unit}</small></span></label>`;
}
function updateSummary() {
  const target = document.querySelector('#live-preview'); if (!target) return;
  const errors = validationErrors(recipe);
  const total = totalWater(recipe);
  const seconds = timeEstimate(recipe);
  target.innerHTML = `<section class="preview card"><div class="preview-top"><span class="eyebrow">معاينة الوصفة</span><span class="small-pill">${recipe.kind === 'iced' ? 'على الثلج' : 'حار'}</span></div>
    <div class="cup-art"><svg viewBox="0 0 240 170" aria-hidden="true"><ellipse cx="118" cy="147" rx="67" ry="8" fill="#dde2d7"/><path d="M157 67h15c42 0 38 52 0 52h-13" fill="none" stroke="#6b8474" stroke-width="9"/><path d="M58 65h107l-8 53c-4 22-20 32-45 32s-43-11-47-32Z" fill="#294e45"/><ellipse cx="111.5" cy="65" rx="53.5" ry="13" fill="#527566"/><ellipse cx="111.5" cy="65" rx="45" ry="8" fill="#b88f61"/><path d="M98 38c-13-13 13-16 0-29m27 29c-13-13 13-16 0-29" fill="none" stroke="#a5b29e" stroke-width="3" stroke-linecap="round"/><path d="M78 89c3 30 13 39 32 40" fill="none" stroke="#6e8a71" stroke-width="3" stroke-linecap="round"/></svg></div>
    <h2 dir="auto">${esc(recipe.name || 'وصفتك')}</h2><p class="preview-coffee" dir="auto">${esc(recipe.coffee?.name || 'بنّك المفضّل')} ${recipe.coffee?.roaster ? '· ' + esc(recipe.coffee.roaster) : ''}</p>
    <div class="stats"><div><strong dir="ltr">${num(recipe.dose_g)} <small>g</small></strong><span>البن</span></div><div><strong dir="ltr">${num(total)} <small>ml</small></strong><span>ماء التحضير</span></div><div><strong dir="ltr">1:${num(total / recipe.dose_g)}</strong><span>النسبة</span></div></div>
    ${recipe.ice_g ? `<div class="ice-note">ثلج في وعاء التقديم: <bdi>${num(recipe.ice_g)} غ</bdi> · يضاف يدويًا</div>` : ''}
    <div class="timeline-heading"><span>${recipe.pours.length} صبّات</span><span dir="ltr">${Math.floor(seconds / 60) || 0}:${String(Math.round(seconds % 60) || 0).padStart(2, '0')}</span></div>
    <div class="mini-timeline">${recipe.pours.map((p, i) => `<div class="timeline-row"><i>${i + 1}</i><div><span class="timeline-name">${esc(p.label)}</span><div class="water-track"><span style="width:${Math.max(1, Math.min(100, p.ml / Math.max(total, 1) * 100))}%"></span></div></div><bdi>${num(p.ml)} مل</bdi></div>`).join('')}</div>
    <p class="small-note">الوقت يشمل الصب والانتظار فقط، دون الطحن وتصريف الماء النهائي. الناتج في الكوب أقل من ماء التحضير.</p>
    ${errors.length ? `<div class="validation" role="alert">${errors.map(esc).join('<br>')}</div>` : ''}
    <button class="primary full" data-action="transfer" ${errors.length ? 'disabled' : ''}>${icon('share')}حفظ في تطبيق xBloom</button><button class="secondary full" data-action="save" ${errors.length ? 'disabled' : ''}>${icon('save')}احفظ في مكتبتي</button>${activeId ? '<button class="text-button full" data-action="save-copy">احفظ نسخة جديدة</button>' : ''}<button class="text-button full" data-action="download-json" ${errors.length ? 'disabled' : ''}>${icon('download')}نزّل نسخة للملف</button>
    <p class="compat-note">سجّل الدخول بحساب xBloom لحفظ الوصفة فيه، ثم حضّرها من التطبيق الرسمي.</p></section>`;
}
function libraryView() {
  return `<section class="hero"><div><span class="eyebrow">تجارب تستحق الرجوع إليها</span><h1>مكتبتك، ومِزاجك<span>.</span></h1><p>هذه الوصفات محفوظة في هذا المتصفح. شارك ملفًا أو رابطًا لنقلها بين أفراد الأسرة.</p></div><button class="primary" data-action="import">${icon('upload')}استيراد ملف</button></section>
    ${library.length ? `<div class="library-grid">${library.map(item => `<article class="card library-card"><span class="small-pill">${item.recipe.kind === 'iced' ? 'على الثلج' : 'حار'}</span><h2 dir="auto">${esc(item.recipe.name)}</h2><p dir="auto">${esc(item.recipe.coffee?.name || 'وصفة مخصّصة')}</p><div class="library-stats"><bdi>${item.recipe.dose_g} غ</bdi><span>·</span><bdi>${totalWater(item.recipe)} مل</bdi><span>·</span><bdi>${item.recipe.pours.length} صبّات</bdi></div><p class="small-note">${esc(item.recipe.note.slice(0, 120) || 'أضف ملاحظاتك بعد التجربة.')}</p><div class="library-actions"><button class="primary" data-open="${esc(item.id)}">افتح وعدّل</button><button class="icon-button" data-export="${esc(item.id)}" aria-label="تنزيل ${esc(item.recipe.name)}">${icon('download')}</button><button class="text-button" data-delete="${esc(item.id)}">حذف</button></div></article>`).join('')}</div>` : `<section class="card empty-state">${icon('library')}<h2>أول وصفة تبدأ من هنا</h2><p>احفظ وصفتك الحالية، أو استورد ملفًا أرسله أحد أفراد الأسرة.</p><button class="primary" data-action="create">صمّم وصفتك الأولى ${icon('arrow')}</button></section>`}`;
}
function catalogView() {
  const brands = [...new Map(COFFEE_CATALOG.map(item => [item.brandEn, item.brand])).entries()];
  return `<section class="hero"><div><span class="eyebrow">قهوة سعودية وعالمية</span><h1>اختر أسلوب كوبك<span>.</span></h1><p>ابدأ بوصفة منزلية مجرّبة أو اقتراح مستوحى من قهوة تعرفها، ثم عدّلها لبنّك.</p></div><span class="catalog-total">${COFFEE_CATALOG.length} وصفات</span></section>
    <aside class="catalog-note"><span class="catalog-note-icon">${icon('cup')}</span><div><h2>إلهام للمذاق، بوصفات من مِزاج</h2><p>هذه اقتراحات تقطير مستقلة، وليست وصفات الشركات أو ضمانًا لمطابقة المقهى. الإيحاءات تصف البن المرجعي وليست نكهات مضافة. يمكنك استخدام بنّك المنزلي، والنتيجة تتغيّر حسب البن والتحميص.</p></div></aside>
    <div class="catalog-categories" role="group" aria-label="نوع الوصفات">${[['all', 'كل الوصفات'], ['saudi', 'قهوة سعودية'], ['world', 'قهوة عالمية']].map(([value, label]) => `<button class="${catalogFilters.category === value ? 'selected' : ''}" data-catalog-category="${value}" aria-pressed="${catalogFilters.category === value}">${label}</button>`).join('')}</div>
    <section class="card catalog-toolbar" aria-label="البحث في المكتبة العالمية">
      <label class="field catalog-search"><span>ابحث عن قهوة أو مذاق</span><input type="search" data-catalog-filter="query" value="${esc(catalogFilters.query)}" placeholder="دانكن، كراميل، Starbucks…" dir="auto" /></label>
      <label class="field"><span>العلامة أو الأسلوب</span><select data-catalog-filter="brand"><option value="all">كل العلامات والأساليب</option>${brands.map(([value, label]) => `<option value="${esc(value)}" ${catalogFilters.brand === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label class="field"><span>التحميص</span><select data-catalog-filter="roast"><option value="all">كل درجات التحميص</option>${Object.entries(ROAST_LABELS).map(([value, label]) => `<option value="${value}" ${catalogFilters.roast === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label class="field"><span>البن الذي ستستخدمه</span><select data-catalog-filter="preGround"><option value="false" ${!catalogFilters.preGround ? 'selected' : ''}>حبوب كاملة</option><option value="true" ${catalogFilters.preGround ? 'selected' : ''}>مطحون للتقطير</option></select></label>
      <p class="catalog-grind-hint" id="catalog-grind-hint">${catalogGrindHint()}</p>
    </section>
    <div class="catalog-results-heading"><span id="catalog-count" role="status" aria-live="polite">${filterCatalog(catalogFilters).length} من ${COFFEE_CATALOG.length} وصفات</span><button class="text-button" data-action="reset-catalog">مسح البحث والتصفية</button></div>
    <div id="catalog-results">${catalogCards()}</div>`;
}
function catalogGrindHint() {
  return catalogFilters.preGround ? 'سيفتح الاقتراح مع تعطيل المطحنة. ضع البن المطحون المناسب للتقطير في الفلتر.' : 'سيفتح الاقتراح مع درجة طحن مقترحة. يمكنك تعديلها قبل الإرسال.';
}
function catalogCards() {
  const items = filterCatalog(catalogFilters);
  if (!items.length) return `<section class="card empty-state">${icon('cup')}<h2>لم نجد وصفة بهذه الخيارات</h2><p>جرّب اسمًا آخر أو اعرض المكتبة كاملة.</p><button class="primary" data-action="reset-catalog">عرض كل الوصفات</button></section>`;
  return `<div class="catalog-grid">${items.map(item => {
    const water = item.volumes.reduce((sum, ml) => sum + ml, 0);
    return `<article class="card catalog-card roast-${item.roast}"><div class="catalog-card-top"><span class="catalog-brand">${esc(item.brand)} <bdi>${esc(item.brandEn)}</bdi></span><span class="small-pill">${item.category === 'saudi' ? 'إعداد ' : 'تحميص '}${ROAST_LABELS[item.roast]}</span></div>
      <span class="catalog-inspiration">${item.category === 'saudi' ? 'تجربة منزلية ناجحة' : 'مستوحاة من'}</span><h2>${esc(item.title)}</h2><p class="catalog-product" dir="auto">${esc(item.product)}</p>
      <div class="catalog-tags">${item.tags.map(tag => `<span>${esc(tag)}</span>`).join('')}</div><p class="catalog-description">${esc(item.description)}</p>
      <dl class="catalog-stats"><div><dt>البن</dt><dd><bdi>15 غ</bdi></dd></div><div><dt>ماء التحضير</dt><dd><bdi>${water} مل</bdi></dd></div><div><dt>الحرارة</dt><dd><bdi>${Math.min(...item.temperatures)}–${Math.max(...item.temperatures)} °C</bdi></dd></div></dl>
      <div class="catalog-card-actions"><button class="primary" data-catalog-open="${item.id}" aria-label="${item.recipeName ? `افتح وصفة ${esc(item.recipeName)}` : `افتح وصفة ${esc(item.brand)} ${esc(item.product)}`}">افتح الوصفة ${icon('arrow')}</button>${item.source ? `<a href="${esc(item.source)}" target="_blank" rel="noopener noreferrer" class="catalog-source">وصف البن من الشركة ${icon('link')}</a>` : '<p class="catalog-origin">نفس وصفة مِزاج الأولى · بدون إضافات</p>'}</div>
    </article>`;
  }).join('')}</div>`;
}
function updateCatalogResults() {
  document.querySelector('#catalog-results').innerHTML = catalogCards();
  document.querySelector('#catalog-count').textContent = `${filterCatalog(catalogFilters).length} من ${COFFEE_CATALOG.length} وصفات`;
  document.querySelector('#catalog-grind-hint').textContent = catalogGrindHint();
}
function transferView() {
  const freshLink = validateShareUrl(publishedLink) && publishedRecipe === JSON.stringify(recipe);
  const errors = cloudErrors(recipe);
  return `<section class="hero"><div><span class="eyebrow">من وصفتك إلى التطبيق الرسمي</span><h1>احفظ في xBloom، وحضّر<span>.</span></h1><p>استخدم حسابك نفسه في التطبيق. الحفظ يتم مباشرة من المتصفح إلى xBloom.</p></div></section>
  <div class="transfer-grid"><section class="card official-card"><span class="small-pill">تطبيق الشركة الرسمي</span><h2 dir="ltr">xBloom Coffee</h2>
    <div class="export-recipe"><strong dir="auto">${esc(recipe.name)}</strong><span><bdi>${recipe.dose_g} غ</bdi> · <bdi>${totalWater(recipe)} مل</bdi> · ${recipe.pours.length} صبّات</span></div>
    ${xbloom.isAuthenticated() ? `<div class="connected-account"><div><strong>متصل بحساب xBloom</strong><span dir="ltr">${esc(accountEmail)}</span></div><button class="text-button" data-action="logout" ${publishBusy ? 'disabled' : ''}>خروج</button></div>` : `<form id="xbloom-login"><h3>اربط حسابك مرة لهذه الجلسة</h3><p class="account-note">أدخل بريد وكلمة مرور حساب تطبيق xBloom الرسمي. يُرسلان مباشرة إلى خدمة الشركة، ولا يُحفظان في الموقع.</p><label class="field"><span>بريد حساب xBloom</span><input name="email" type="email" required autocomplete="username" dir="ltr" placeholder="name@example.com" value="${esc(accountEmail)}" ${accountBusy ? 'disabled' : ''} /></label><label class="field"><span>كلمة مرور xBloom</span><input name="password" type="password" required autocomplete="current-password" ${accountBusy ? 'disabled' : ''} /></label><button class="primary full" type="submit" ${accountBusy ? 'disabled' : ''}>${accountBusy ? 'جارٍ الدخول…' : 'تسجيل الدخول إلى xBloom'}</button><p class="account-note">الجلسة تبقى في ذاكرة الصفحة حتى تغلقها أو تسجّل الخروج. الربط مستقل وغير رسمي من xBloom.</p></form>`}
    ${!xbloom.isAuthenticated() ? `<details class="account-help"><summary>دخلت بـ Google أو بكود البريد؟</summary><p>هذه الصفحة تستخدم كلمة مرور حساب تطبيق xBloom، وليست كلمة مرور Gmail أو حساب المتجر.</p><ol><li>افتح تطبيق xBloom Coffee ثم <bdi>My Profile</bdi> (ملفي الشخصي).</li><li>اختر <bdi>Set Password</bdi> (تعيين كلمة مرور) إذا ظهر، وعيّن كلمة مرور لنفس حسابك.</li><li>ارجع إلى هنا وأدخل بريد الحساب وكلمة المرور التي عيّنتها في xBloom.</li></ol><p>إذا ظهر <bdi>Sign Up / Log in</bdi> داخل الملف الشخصي، فأكمل الدخول إلى حساب التطبيق من هناك. قد يختلف حساب المتجر المفتوح داخل التطبيق عن حساب وصفات الماكينة.</p><p>الدخول بكود البريد مباشرة من مِزاج لم يُتحقق منه؛ حقل كلمة المرور لا يقبل الكود بديلًا عنها.</p></details>` : ''}
    ${accountMessage ? `<p class="inline-message" role="status">${esc(accountMessage)}</p>` : ''}
    ${errors.length ? `<div class="validation" role="alert">${errors.map(esc).join('<br>')}<br><button class="text-button" data-action="create">عدّل الوصفة</button></div>` : ''}
    ${xbloom.isAuthenticated() ? `<button class="primary full" data-action="publish" ${publishBusy || errors.length || needsRecovery ? 'disabled' : ''}>${publishBusy ? 'جارٍ الحفظ والتحقق…' : 'احفظ هذه الوصفة في xBloom'}</button>` : ''}
    ${needsRecovery && xbloom.isAuthenticated() ? `<button class="secondary full" data-action="recover-publish" ${publishBusy ? 'disabled' : ''}>فحص نتيجة الحفظ — دون إنشاء نسخة</button>` : ''}
    ${publishMessage ? `<p class="inline-message ${freshLink ? 'success-message' : ''}" role="status">${esc(publishMessage)}</p>` : ''}
    ${freshLink ? `<a class="primary full official-link" href="${esc(publishedLink)}" target="_blank" rel="noopener">افتح الوصفة في xBloom</a><button class="secondary full" data-action="copy-official-link">نسخ رابط xBloom للأسرة</button><p class="account-note">ستجدها في وصفات حسابك داخل التطبيق أيضًا. إذا فتح الرابط في المتصفح، اختر منه فتح تطبيق xBloom.</p>` : ''}
    <p class="account-note">زر الحفظ يضيف الوصفة إلى حسابك ويتحقق من تفاصيلها. التحضير والاتصال بالماكينة يتمان من التطبيق الرسمي. الثلج يضاف يدويًا؛ الملاحظات وبيانات البن تبقى في ملف مِزاج.</p>
    <details class="public-import"><summary>افتح وصفة من رابط xBloom</summary><label class="field"><span>رابط مشاركة xBloom</span><input id="xbloom-import-url" type="url" dir="ltr" placeholder="https://share-h5.xbloom.com/?id=…" /></label><button class="secondary full" data-action="import-xbloom" ${importBusy ? 'disabled' : ''}>${importBusy ? 'جارٍ الاستيراد…' : 'استيراد الوصفة من xBloom'}</button><button class="text-button full" data-action="import-example" ${importBusy ? 'disabled' : ''}>جرّب وصفة Light Roast الرسمية</button><p class="account-note">قراءة الرابط لا تحتاج تسجيل دخول، ولا تُنشئ وصفة في الحساب.</p></details>
  </section><section class="card"><div class="section-heading"><span class="feature-icon">${icon('download')}</span><div><h2>نسخة للرجوع والمشاركة</h2><p>ملف مِزاج يحتفظ بالتفاصيل والملاحظات.</p></div></div><div class="export-buttons"><button class="secondary" data-action="download-json">${icon('download')}تنزيل JSON</button><button class="secondary" data-action="share-file">${icon('share')}مشاركة ملف مِزاج</button><button class="secondary" data-action="download-yaml">تنزيل YAML</button><button class="secondary" data-action="download-text">نسخة مقروءة</button></div><p class="field-hint">هذه الملفات لإعادة فتح الوصفة في مِزاج. استخدم الحفظ بالحساب أو رابط xBloom لنقلها إلى التطبيق الرسمي.</p><hr/><h3>رابط الوصفة داخل مِزاج</h3><p>يفتح إعدادات الوصفة لأفراد الأسرة للتعديل والحفظ في حساباتهم.</p><button class="secondary full" data-action="share-link">${icon('link')}نسخ رابط مِزاج</button><button class="secondary full" data-action="import">${icon('upload')}فتح ملف وصفة محفوظ</button><a class="help-link" href="https://tbdxsupport.zendesk.com/hc/en-us/articles/27093783794843-How-do-I-save-recipes-shared-by-others-in-the-app" target="_blank" rel="noopener">شرح الشركة لحفظ الوصفات المشتركة</a></section></div>`;
}

function reallocate(total) {
  const volumes = allocateWater(total, recipe.pours.length, recipe.dose_g);
  recipe.pours.forEach((p, i) => { p.ml = volumes[i]; });
  syncTotals(recipe);
}
document.addEventListener('input', event => {
  const target = event.target;
  const catalogKey = target.dataset.catalogFilter;
  if (catalogKey && Object.hasOwn(catalogFilters, catalogKey)) {
    catalogFilters[catalogKey] = catalogKey === 'preGround' ? target.value === 'true' : target.value;
    updateCatalogResults(); return;
  }
  const stage = target.dataset.stage;
  const key = target.dataset.field;
  if (!stage && !key) return;
  if (stage) {
    const pour = recipe.pours[Number(target.closest('[data-pour]').dataset.pour)];
    pour[stage] = target.type === 'checkbox' ? target.checked : target.type === 'number' ? target.valueAsNumber : target.value;
    syncTotals(recipe);
  } else if (key === 'water_ml' || key === 'ratio') {
    const total = key === 'water_ml' ? target.valueAsNumber : Math.round(target.valueAsNumber * recipe.dose_g);
    try { reallocate(total); } catch { target.setCustomValidity('أدخل كمية ماء صحيحة وكافية للصبات.'); target.reportValidity(); return; }
    target.setCustomValidity('');
    const other = document.querySelector(`[data-field="${key === 'water_ml' ? 'ratio' : 'water_ml'}"]`);
    if (other) other.value = key === 'water_ml' ? Number(recipe.ratio.toFixed(2)) : recipe.water_ml;
  } else if (key === 'rpm') recipe.pours.forEach(p => { p.rpm = target.valueAsNumber; });
  else if (key.startsWith('coffee.')) { recipe.coffee ??= {}; recipe.coffee[key.split('.')[1]] = target.value; }
  else recipe[key] = target.type === 'number' ? target.valueAsNumber : target.value;
  if (key === 'dose_g') { syncTotals(recipe); document.querySelector('[data-field="ratio"]').value = Number(recipe.ratio.toFixed(2)); }
  if (key === 'dripper' || stage === 'pattern') {
    if (stage && target.value !== 'spiral') recipe.pours[Number(target.closest('[data-pour]').dataset.pour)].agitation = false;
    shell();
  } else updateSummary();
  persist();
});

document.addEventListener('click', async event => {
  const target = event.target.closest('button, a[data-action]'); if (!target) return;
  if (target.dataset.action) event.preventDefault();
  try {
    if (target.dataset.catalogCategory) {
      Object.assign(catalogFilters, { category: target.dataset.catalogCategory, query: '', brand: 'all', roast: 'all' }); shell(); return;
    }
    if (target.dataset.catalogOpen) {
      recipe = recipeFromCatalog(target.dataset.catalogOpen, catalogFilters);
      activeId = null; selectedProfile = 'balanced'; view = 'create'; persist(); shell(); scrollTo({ top: 0 });
      toast('فُتحت الوصفة المقترحة. راجع نوع البن والطحن، ثم احفظها في xBloom.'); return;
    }
    if (target.dataset.profile) { selectedProfile = target.dataset.profile; shell(); return; }
    if (target.dataset.kind) { recipe.kind = target.dataset.kind; recipe.ice_g = recipe.kind === 'iced' ? Math.round(recipe.dose_g * 7) : 0; persist(); shell(); return; }
    if (target.dataset.remove !== undefined) { recipe.pours.splice(Number(target.dataset.remove), 1); syncTotals(recipe); persist(); shell(); return; }
    if (target.dataset.open) { const item = library.find(r => r.id === target.dataset.open); recipe = structuredClone(item.recipe); activeId = item.id; view = 'create'; persist(); shell(); scrollTo({ top: 0 }); return; }
    if (target.dataset.export) { await exportRecipe(library.find(r => r.id === target.dataset.export).recipe); toast('بدأ تنزيل ملف الوصفة.'); return; }
    if (target.dataset.delete) { library = library.filter(r => r.id !== target.dataset.delete); saveLibrary(library); if (activeId === target.dataset.delete) activeId = null; shell(); toast('حُذفت الوصفة من مكتبة هذا المتصفح.'); return; }
    const action = target.dataset.action;
    if (['create', 'catalog', 'library', 'transfer'].includes(action)) { if (action === 'transfer') await refreshPublishReceipt(); view = action; shell(); scrollTo({ top: 0 }); return; }
    if (action === 'reset-catalog') { Object.assign(catalogFilters, { query: '', brand: 'all', roast: 'all', category: 'all' }); shell(); return; }
    if (action === 'import') { document.querySelector('#recipe-file').click(); return; }
    if (action === 'generate') {
      assertRecipe(recipe);
      const fresh = generateRecipe({ ...recipe, profile: selectedProfile, roast: recipe.coffee?.roast, coffee_name: recipe.coffee?.name, roaster: recipe.coffee?.roaster, origin: recipe.coffee?.origin, process: recipe.coffee?.process, no_grind: recipe.grind === 0 });
      recipe = fresh; persist(); shell(); toast('وُلّدت صبّات أولية. عدّلها بعد تجربة الكوب.');
    } else if (action === 'add-pour') {
      if (recipe.pours.length >= 9) return;
      recipe.pours.push({ ...recipe.pours.at(-1), label: `الصبّة ${recipe.pours.length + 1}`, ml: 30, pause_s: 0 }); syncTotals(recipe); persist(); shell();
    } else if (action === 'save' || action === 'save-copy') {
      assertRecipe(recipe);
      const item = { id: action === 'save-copy' ? crypto.randomUUID() : (activeId ?? crypto.randomUUID()), savedAt: new Date().toISOString(), recipe: structuredClone(recipe) };
      const next = [item, ...library.filter(r => r.id !== item.id)]; saveLibrary(next); library = next; activeId = item.id; updateSummary(); toast('حُفظت الوصفة في مكتبة هذا الجهاز.');
    } else if (action?.startsWith('download-')) {
      await exportRecipe(recipe, action.split('-')[1]); toast('بدأ تنزيل ملف الوصفة.');
    } else if (action === 'share-file') {
      await exportRecipe(recipe, 'json', true); toast('اكتملت مشاركة الملف أو بدأ تنزيله.');
    } else if (action === 'share-link') {
      const link = createRecipeLink(recipe, location.href);
      try { await navigator.clipboard.writeText(link); toast('نُسخ رابط الوصفة.'); }
      catch { document.querySelector('#recipe-link-value').value = link; document.querySelector('#link-dialog').showModal(); }
    } else if (action === 'publish') await publishRecipe();
    else if (action === 'recover-publish') await publishRecipe(true);
    else if (action === 'logout') {
      if (publishBusy) return;
      xbloom.logout(); accountEmail = ''; accountMessage = 'سُجل الخروج، وانتهت جلسة الحساب في هذه الصفحة.';
      publishedLink = ''; publishedRecipe = ''; needsRecovery = false; publishMessage = ''; shell();
    } else if (action === 'import-xbloom' || action === 'import-example') {
      await importXBloom(action === 'import-example' ? EXAMPLE_LINK : document.querySelector('#xbloom-import-url').value.trim());
    } else if (action === 'copy-official-link') {
      const url = validateShareUrl(publishedLink);
      if (!url) throw new Error('احفظ الوصفة في xBloom للحصول على رابطها أولًا.');
      await navigator.clipboard.writeText(url); toast('نُسخ رابط xBloom. يستطيع أفراد الأسرة فتحه في التطبيق الرسمي.');
    }
  } catch (error) { if (error.name !== 'AbortError') toast(error.message || 'تعذّرت العملية. حاول مجددًا.'); }
});

document.addEventListener('change', async event => {
  if (event.target.id !== 'recipe-file') return;
  const file = event.target.files?.[0]; if (!file) return;
  try {
    if (file.size > 250000) throw new Error('الملف أكبر من 250 كيلوبايت. اختر ملف وصفة أصغر.');
    recipe = parseRecipeFile(await file.text(), file.name); activeId = null; view = 'create'; persist(); shell(); scrollTo({ top: 0 }); toast('فُتحت الوصفة. راجعها واحفظها في مكتبتك.');
  } catch (error) { toast(error.message); event.target.value = ''; }
});

async function refreshPublishReceipt() {
  if (publishBusy) return;
  const status = await publisher.status(recipe);
  needsRecovery = !!status && status.state !== 'success';
  if (status?.state === 'success' && validateShareUrl(status.result?.shareUrl)) {
    publishedLink = status.result.shareUrl; publishedRecipe = JSON.stringify(recipe);
    publishMessage = 'هذه الوصفة محفوظة في حسابك. رابطها متاح دون إنشاء نسخة أخرى.';
  } else {
    publishedLink = ''; publishedRecipe = '';
    publishMessage = needsRecovery ? 'توجد محاولة حفظ لم تُحسم نتيجتها. افحص نتيجتها قبل إنشاء نسخة جديدة.' : '';
  }
}
document.addEventListener('submit', async event => {
  if (event.target.id !== 'xbloom-login') return;
  event.preventDefault();
  if (accountBusy) return;
  const form = event.target;
  const email = form.elements.email.value.trim();
  accountEmail = email;
  let password = form.elements.password.value;
  form.elements.password.value = '';
  accountBusy = true; accountMessage = '';
  const button = form.querySelector('button[type="submit"]'); button.disabled = true; button.textContent = 'جارٍ الدخول إلى xBloom…';
  try {
    await xbloom.login(email, password);
    accountEmail = email; accountMessage = 'تم الدخول. يمكنك الآن حفظ الوصفة في حساب التطبيق الرسمي.';
    await refreshPublishReceipt();
  } catch (error) { accountMessage = error.message; }
  finally { password = ''; accountBusy = false; shell(); }
});
async function publishRecipe(recover = false) {
  if (publishBusy) return;
  assertRecipe(recipe);
  const payload = structuredClone(recipe);
  publishBusy = true; publishMessage = recover ? 'جارٍ فحص الوصفات الموجودة في حسابك…' : 'جارٍ حفظ الوصفة والتحقق من المقادير والصبّات…'; shell();
  try {
    const result = recover ? await publisher.recover(payload) : await publisher.publish(payload);
    const url = validateShareUrl(result.shareUrl);
    if (!url) throw new Error('لم يتوفر رابط صالح. افحص وصفات حسابك داخل التطبيق.');
    publishedLink = url; publishedRecipe = JSON.stringify(payload); needsRecovery = false;
    publishMessage = 'حُفظت الوصفة في حساب xBloom، وقورنت تفاصيلها بعد الحفظ. افتحها في التطبيق الرسمي للتحضير.';
    toast('حُفظت الوصفة في xBloom وتحققنا من تفاصيلها.');
  } catch (error) {
    const status = await publisher.status(payload).catch(() => null);
    needsRecovery = !!status && status.state !== 'success'; publishMessage = error.message;
  } finally { publishBusy = false; shell(); }
}
async function importXBloom(url) {
  if (importBusy) return;
  importBusy = true;
  const button = document.querySelector('[data-action="import-xbloom"]'); if (button) { button.disabled = true; button.textContent = 'جارٍ قراءة الوصفة من xBloom…'; }
  try {
    const data = await xbloom.fetchPublic(url);
    recipe = recipeFromCloud(data); activeId = null; persist();
    publishedLink = ''; publishedRecipe = ''; publishMessage = ''; needsRecovery = false;
    view = 'create'; shell(); scrollTo({ top: 0 }); toast('استوردنا الوصفة مباشرة من xBloom. يمكنك تعديلها وحفظها بحسابك.');
  } finally { importBusy = false; if (document.contains(button)) { button.disabled = false; button.textContent = 'استيراد الوصفة من xBloom'; } }
}

try {
  if (location.hash === '#catalog') view = 'catalog';
  const shared = recipeFromHash(location.hash);
  if (shared) { recipe = shared; persist(); history.replaceState(null, '', location.pathname + location.search); setTimeout(() => toast('فُتحت الوصفة المشتركة. راجعها قبل حفظها أو نقلها.'), 200); }
} catch { setTimeout(() => toast('رابط الوصفة غير صحيح. لم يتغير آخر حفظ.'), 200); }
shell();
