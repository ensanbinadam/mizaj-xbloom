import { normalizeImport } from './recipe.js';

export const ROAST_LABELS = { light: 'فاتح', medium: 'متوسط', dark: 'غامق' };

// Brand sources describe the beans only. Every brewing setting below is a
// Mizaj starting point for Studio / Omni, not a recipe supplied by the brand.
export const COFFEE_CATALOG = [
  {
    id: 'saudi-first-cup', category: 'saudi', brand: 'مِزاج المنزل', brandEn: 'Mizaj',
    title: 'قهوة سعودية بالتقطير', product: 'وصفة التجربة الأولى', recipeName: 'قهوة سعودية بالتقطير',
    roast: 'medium', tags: ['سعودية', 'بن محمّص منزليًا', 'من دون إضافات'],
    description: 'وصفة البداية نفسها؛ أعطت مع بن محمّص منزليًا كوبًا وصفه صاحب التجربة بأنه قريب من القهوة العربية السعودية.',
    aliases: 'السعودية سعوديه عربي عربية عربيه دلة دله منزل البيت تجربة اولى البداية المتوازنة',
    source: null,
    note: 'وصفة التجربة الأولى من مِزاج، بالمقادير والصبّات التي جُرّبت على الماكينة بنجاح. وصف صاحب التجربة مذاقها بأنه قريب من القهوة العربية السعودية مع بن محمّص منزليًا. هذه طريقة تقطير بفلتر، وتختلف عن غلي القهوة في الدلة. لا تتضمن الوصفة هيلًا أو زعفرانًا أو إضافات تلقائية. إعداد التحميص المتوسط نقطة بداية، وليس وصفًا مؤكدًا لدرجة تحميص البن المنزلي. اشطف الفلتر وأفرغ ماء الشطف قبل التحضير.',
    labels: ['الترطيب', 'الصبّة الثانية', 'الصبّة الثالثة', 'الصبّة الرابعة'],
    grind: 65, rpm: 120, volumes: [40, 70, 65, 65], temperatures: [92, 91, 90, 90], pauses: [30, 10, 10, 0], flow: 3.2,
  },
  {
    id: 'dunkin-original', brand: 'دانكن', brandEn: 'Dunkin’', title: 'أوريجينال بلِند', product: 'Original Blend',
    roast: 'medium', tags: ['متوازن', 'ناعم', 'يومي'],
    description: 'كوب يومي متوازن وناعم، مستوحى من وصف دانكن لخلطتها الأصلية المتوسطة.',
    aliases: 'دونكن دنكن dunkin donuts اوريجنال اوريجينال',
    source: 'https://www.dunkinathome.com/products/ground/original-blend',
    grind: 65, rpm: 120, volumes: [40, 70, 65, 65], temperatures: [92, 91, 90, 90], pauses: [30, 10, 10, 0], flow: 3.2,
  },
  {
    id: 'starbucks-pike', brand: 'ستاربكس', brandEn: 'Starbucks', title: 'بايك بليس', product: 'Pike Place Roast',
    roast: 'medium', tags: ['كاكاو', 'برالين', 'مستدير'],
    description: 'اقتراح لكوب مستدير، مستوحى من إيحاءات الكاكاو وحلوى البرالين في وصف بايك بليس.',
    aliases: 'ستار بكس بايك بيك شوكولاتة شوكولاته',
    source: 'https://athome.starbucks.com/learn/finding-right-roast-you',
    grind: 65, rpm: 120, volumes: [40, 65, 60, 60], temperatures: [91, 90, 90, 89], pauses: [30, 10, 10, 0], flow: 3.2,
  },
  {
    id: 'starbucks-veranda', brand: 'ستاربكس', brandEn: 'Starbucks', title: 'فيرندا بلِند', product: 'Veranda Blend',
    roast: 'light', tags: ['خفيف', 'شوكولاتة بالحليب', 'شعير محمّص'],
    description: 'اقتراح للتحميص الفاتح، مستوحى من وصف فيرندا بالشعير المحمّص والشوكولاتة بالحليب.',
    aliases: 'ستار بكس فيراندا فيرندا بلوند blonde',
    source: 'https://athome.starbucks.com/products/veranda-blend-ground',
    grind: 63, rpm: 120, volumes: [45, 65, 65, 65], temperatures: [94, 94, 93, 92], pauses: [35, 10, 10, 0], flow: 3.3,
  },
  {
    id: 'starbucks-italian', brand: 'ستاربكس', brandEn: 'Starbucks', title: 'إيطاليان روست', product: 'Italian Roast',
    roast: 'dark', tags: ['غامق', 'كاكاو داكن', 'مارشميلو محمّص'],
    description: 'اقتراح بحرارة ألطف للتحميص الغامق، مستوحى من الكاكاو الداكن والمارشميلو المحمّص في وصف الشركة.',
    aliases: 'ستار بكس ايطالي ايطاليان دارك dark',
    source: 'https://athome.starbucks.com/learn/finding-right-roast-you',
    grind: 68, rpm: 120, volumes: [40, 95, 90], temperatures: [88, 87, 86], pauses: [25, 10, 0], flow: 3.3,
  },
  {
    id: 'lavazza-oro', brand: 'لافازا', brandEn: 'Lavazza', title: 'كواليتا أورو', product: 'Qualità Oro',
    roast: 'medium', tags: ['عطري', 'فاكهي', 'زهري'],
    description: 'اقتراح تقطير عطري مستوحى من وصف أورو الفاكهي والزهري؛ ليس وصفة الإسبريسو الخاصة بالشركة.',
    aliases: 'لافاتزا لافازة اورو كواليتا كواليتي ارابيكا arabica',
    source: 'https://www.lavazzausa.com/en/coffee-beans/qualita-oro',
    grind: 64, rpm: 120, volumes: [40, 70, 65, 65], temperatures: [93, 92, 92, 91], pauses: [35, 10, 10, 0], flow: 3.3,
  },
  {
    id: 'illy-classico', brand: 'إيلي', brandEn: 'illy', title: 'كلاسيكو', product: 'Classico',
    roast: 'medium', tags: ['كراميل', 'زهر البرتقال', 'ياسمين'],
    description: 'اقتراح تقطير ناعم مستوحى من إيحاءات الكراميل وزهر البرتقال والياسمين في وصف كلاسيكو.',
    aliases: 'ايلي الي كلاسيك كلاسيكو كاراميل classic',
    source: 'https://www.illy.com/en-us/coffee/whole-bean-coffee/whole-bean-classico-coffee-medium-roast/8841ST.html',
    grind: 64, rpm: 120, volumes: [40, 65, 60, 60], temperatures: [92, 91, 90, 90], pauses: [30, 10, 10, 0], flow: 3.2,
  },
];

const searchText = value => String(value).normalize('NFKD').replace(/\p{M}/gu, '').replace(/ـ/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function filterCatalog({ query = '', brand = 'all', roast = 'all', category = 'all' } = {}) {
  const words = searchText(query).split(/\s+/).filter(Boolean);
  return COFFEE_CATALOG.filter(item => {
    const haystack = searchText([item.brand, item.brandEn, item.title, item.product, item.aliases, item.description, ...item.tags].join(' '));
    return (category === 'all' || (item.category ?? 'world') === category) && (brand === 'all' || item.brandEn === brand) && (roast === 'all' || item.roast === roast) && words.every(word => haystack.includes(word));
  });
}

export function recipeFromCatalog(id, { preGround = false } = {}) {
  const item = COFFEE_CATALOG.find(entry => entry.id === id);
  if (!item) throw new Error('لم نجد هذه الوصفة في المكتبة العالمية.');
  return normalizeImport({
    schema: 'mizaj.recipe/v1', name: item.recipeName ?? `مستوحاة من ${item.brand} ${item.product}`,
    dose_g: 15, grind: preGround ? 0 : item.grind, ice_g: 0, kind: 'hot', dripper: 'Omni',
    // Selecting an inspiration does not mean the user owns this brand of beans.
    coffee: { name: '', roaster: '', origin: '', process: 'other', roast: item.roast },
    note: (item.note ?? `وصفة تقطير مقترحة من مِزاج، مستوحاة من ${item.brand} ${item.product}. ليست وصفة رسمية أو مطابقة للمقهى. الإيحاءات تصف البن المرجعي وليست نكهات مضافة. النتيجة تعتمد على البن والتحميص والماء.\nمرجع وصف البن: ${item.source}`) + (preGround ? '\nالطحن معطّل: ضع البن المطحون المناسب للتقطير في الفلتر.' : ''),
    pours: item.volumes.map((ml, i) => ({
      label: item.labels?.[i] ?? (i === 0 ? 'الترطيب' : `الصبّة ${i + 1}`), ml, temp_c: item.temperatures[i],
      pattern: 'spiral', agitation: i === 0, vibration_before: false,
      pause_s: item.pauses[i], rpm: item.rpm, flow_ml_s: item.flow,
    })),
  });
}
