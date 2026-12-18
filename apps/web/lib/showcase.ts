// Showcase of example Instagram storefronts (landing + /examples). Static, illustrative data only:
// the shops are made up, so no real seller is implied to use Silteme. Rendered by the real
// Storefront component in preview mode, so no request ever reaches the API.
import type { PublicPage, PublicProduct } from '@silteme/api-client';

export type ShowcaseCategory = 'food' | 'beauty' | 'fashion' | 'education' | 'handmade' | 'services';
export const SHOWCASE_CATEGORIES: ShowcaseCategory[] = [
  'food',
  'beauty',
  'fashion',
  'education',
  'handmade',
  'services',
];

export type ShowcaseShop = {
  page: PublicPage;
  category: ShowcaseCategory;
  city: string;
  /** Followers shown on the card, e.g. "12,4K". */
  followers: string;
};

type P = [type: PublicProduct['type'], title: string, description: string, priceKzt: number];

function shop(
  handle: string,
  title: string,
  category: ShowcaseCategory,
  city: string,
  followers: string,
  bio: string,
  theme: NonNullable<PublicPage['theme']>,
  products: P[],
  links: string[] = ['Instagram'],
): ShowcaseShop {
  return {
    category,
    city,
    followers,
    page: {
      handle,
      title,
      bio,
      theme,
      default_locale: 'kk',
      contacts: { instagram_username: handle, whatsapp_phone: '+77010000000' },
      links: links.map((l, i) => ({ id: `${handle}-l${i}`, title: l, url: 'https://instagram.com/' })),
      products: products.map(([type, t, description, kzt], i) => ({
        id: `${handle}-p${i}`,
        type,
        title: t,
        description,
        price: { amount_minor: kzt * 100, currency: 'KZT' },
        payment_methods: ['kaspi'],
        in_stock: true,
      })),
      show_badge: true,
    },
  };
}

export const SHOWCASE: ShowcaseShop[] = [
  shop(
    'aru.cakes',
    'Aru Cakes',
    'food',
    'Алматы',
    '18,2K',
    'Үй торттары мен бенто · Домашние торты и бенто',
    { preset: 'steppe', accent_color: '#b45309' },
    [
      ['physical', 'Бенто-торт', '450 г · 2–3 адамға', 12500],
      ['physical', 'Торт «Медовик»', '1,5 кг · 8–10 адамға', 24000],
      ['digital', 'PDF: 10 крем рецепті', 'Қадамдық фото-нұсқаулық', 4900],
      ['consultation', 'Мастер-класс 1:1', 'Онлайн · 90 мин', 15000],
    ],
  ),
  shop(
    'baursak.house',
    'Baursak House',
    'food',
    'Шымкент',
    '9,7K',
    'Бауырсақ, шелпек, тойға дастарқан · Выпечка на той',
    { preset: 'bazaar', accent_color: '#c2410c' },
    [
      ['physical', 'Бауырсақ, 1 кг', 'Таңертең пісірілген', 3500],
      ['physical', 'Той жиынтығы', '50 адамға дейін', 45000],
      ['physical', 'Шелпек, 10 дана', 'Жұма күнге тапсырыс', 3000],
    ],
  ),
  shop(
    'qymyz.farm',
    'Qymyz Farm',
    'food',
    'Қарағанды',
    '6,1K',
    'Табиғи қымыз бен шұбат жеткізу · Кумыс и шубат с доставкой',
    { preset: 'steppe', accent_color: '#4d7c0f' },
    [
      ['physical', 'Қымыз, 1,5 л', 'Сол күні сауылған', 2800],
      ['physical', 'Шұбат, 1 л', 'Түйе сүті', 2500],
      ['physical', 'Апталық жазылым', '7 бөтелке · жеткізу тегін', 17500],
    ],
  ),
  shop(
    'almaty.coffee.box',
    'Coffee Box',
    'food',
    'Алматы',
    '11,3K',
    'Specialty кофе, үйге жеткізу · Свежая обжарка каждую неделю',
    { preset: 'almaty_night', accent_color: '#d97706' },
    [
      ['physical', 'Эфиопия, 250 г', 'Жеміс, жасмин', 6900],
      ['physical', 'Колумбия, 1 кг', 'Шоколад, жаңғақ', 19900],
      ['digital', 'Гайд: V60 дайындау', 'PDF · 12 бет', 1990],
    ],
  ),
  shop(
    'dana.lashes',
    'Dana Lashes',
    'beauty',
    'Астана',
    '24,8K',
    'Кірпік ұзарту және оқыту · Наращивание ресниц и обучение',
    { preset: 'minimal', accent_color: '#db2777' },
    [
      ['consultation', 'Классика', '2 сағат · Есіл ауданы', 9000],
      ['consultation', '2D–3D көлем', '2,5 сағат', 12000],
      ['digital', 'Онлайн курс «Lash-шебер»', '14 сабақ · сертификат', 49000],
    ],
  ),
  shop(
    'nail.studio.ayana',
    'Ayana Nails',
    'beauty',
    'Алматы',
    '15,6K',
    'Маникюр, педикюр, дизайн · Маникюр без сколов 3 недели',
    { preset: 'minimal', accent_color: '#e11d48' },
    [
      ['consultation', 'Маникюр + гель-лак', '1,5 сағат', 7000],
      ['consultation', 'Педикюр', '1 сағат', 8000],
      ['physical', 'Сыйлық сертификаты', '10 000 ₸', 10000],
    ],
  ),
  shop(
    'zhuldyz.brows',
    'Zhuldyz Brows',
    'beauty',
    'Атырау',
    '8,9K',
    'Қас сәулеті, ламинирлеу · Архитектура и ламинирование бровей',
    { preset: 'steppe', accent_color: '#9f1239' },
    [
      ['consultation', 'Қас сәулеті + бояу', '45 мин', 5000],
      ['consultation', 'Ламинирлеу', '1 сағат', 8000],
      ['digital', 'Үйде күтім: гайд', 'PDF', 2500],
    ],
  ),
  shop(
    'sabyn.natural',
    'Sabyn Natural',
    'beauty',
    'Өскемен',
    '5,4K',
    'Қолдан жасалған табиғи сабын · Натуральное мыло ручной работы',
    { preset: 'steppe', accent_color: '#15803d' },
    [
      ['physical', 'Сабын «Алтай шөптері»', '120 г', 2200],
      ['physical', 'Сыйлық жиынтығы', '4 сабын + қорап', 8500],
      ['physical', 'Қатты сусабын', '80 г', 3000],
    ],
  ),
  shop(
    'kiim.atelier',
    'Kiim Atelier',
    'fashion',
    'Алматы',
    '31,0K',
    'Ұлттық нақышты заманауи киім · Современная одежда с орнаментом',
    { preset: 'almaty_night', accent_color: '#a16207' },
    [
      ['physical', 'Шапан-пальто', 'S–XL · тапсырыспен 10 күн', 89000],
      ['physical', 'Камзол', 'Жүн, қолдан тігілген', 54000],
      ['consultation', 'Жеке өлшем алу', 'Ательеде · 30 мин', 5000],
    ],
  ),
  shop(
    'mini.moda.kz',
    'Mini Moda',
    'fashion',
    'Астана',
    '12,1K',
    'Балалар киімі 0–7 жас · Детская одежда из хлопка',
    { preset: 'minimal', accent_color: '#0284c7' },
    [
      ['physical', 'Боди, 3 дана', 'Мақта · 0–12 ай', 7900],
      ['physical', 'Күзгі комбинезон', '1–3 жас', 18900],
      ['physical', 'Пижама', '2–7 жас', 6500],
    ],
  ),
  shop(
    'sneaker.room.kz',
    'Sneaker Room',
    'fashion',
    'Алматы',
    '42,5K',
    'Түпнұсқа кроссовкалар · Оригинальные кроссовки с проверкой',
    { preset: 'almaty_night', accent_color: '#16a34a' },
    [
      ['physical', 'New Balance 530', '36–45 · түпнұсқа', 59000],
      ['physical', 'Кроссовка тазалау', 'Химчистка · 3 күн', 6000],
      ['physical', 'Шұлық жиынтығы', '5 жұп · мақта', 4900],
    ],
  ),
  shop(
    'english.with.aigerim',
    'English with Aigerim',
    'education',
    'Онлайн',
    '27,3K',
    'IELTS 7+ дайындық · Подготовка к IELTS онлайн',
    { preset: 'minimal', accent_color: '#4f46e5' },
    [
      ['consultation', 'Деңгейді анықтау', 'Zoom · 30 мин', 3000],
      ['consultation', 'Жеке сабақ', 'Zoom · 60 мин', 8000],
      ['digital', 'IELTS Writing шаблондары', 'PDF · 40 бет', 5900],
    ],
  ),
  shop(
    'math.ustaz',
    'Math Ustaz',
    'education',
    'Тараз',
    '14,0K',
    'ҰБТ математика 120+ · Математика для ЕНТ',
    { preset: 'steppe', accent_color: '#2563eb' },
    [
      ['digital', 'ҰБТ: 500 есеп шешімімен', 'PDF', 6900],
      ['consultation', 'Топтық сабақ', 'Аптасына 3 рет · ай', 25000],
      ['consultation', 'Жеке сабақ', '60 мин', 6000],
    ],
  ),
  shop(
    'qazaq.tili.online',
    'Qazaq Tili Online',
    'education',
    'Онлайн',
    '19,5K',
    'Ересектерге қазақ тілі · Казахский язык с нуля',
    { preset: 'steppe', accent_color: '#0891b2' },
    [
      ['digital', 'Курс A1: 20 видео-сабақ', 'Өмір бойы қолжетімді', 19900],
      ['consultation', 'Сөйлеу клубы', 'Онлайн · 60 мин', 2500],
      ['digital', 'Сөздік-карточкалар', 'PDF · 300 сөз', 2900],
    ],
  ),
  shop(
    'kilem.art',
    'Kilem Art',
    'handmade',
    'Түркістан',
    '7,8K',
    'Текемет пен сырмақ · Войлочные ковры ручной работы',
    { preset: 'bazaar', accent_color: '#b91c1c' },
    [
      ['physical', 'Сырмақ 1×1,5 м', 'Қолдан басылған', 65000],
      ['physical', 'Киіз тақия', 'Ою-өрнекпен', 9000],
      ['physical', 'Текемет тапсырысқа', '30 күн', 180000],
    ],
  ),
  shop(
    'kumis.jewelry',
    'Kumis Jewelry',
    'handmade',
    'Алматы',
    '22,7K',
    'Күмістен ұлттық әшекей · Серебро с казахским орнаментом',
    { preset: 'almaty_night', accent_color: '#94a3b8' },
    [
      ['physical', 'Білезік «Қошқармүйіз»', '925 күміс', 28000],
      ['physical', 'Сырға «Тұмар»', '925 күміс', 19000],
      ['physical', 'Сақина гравюрамен', 'Өлшем 15–20', 15000],
    ],
  ),
  shop(
    'candle.dala',
    'Dala Candles',
    'handmade',
    'Петропавл',
    '4,9K',
    'Соя балауызынан шамдар · Свечи из соевого воска',
    { preset: 'steppe', accent_color: '#a16207' },
    [
      ['physical', 'Шам «Жусан»', '200 мл · 40 сағат', 5500],
      ['physical', 'Шам жиынтығы', '3 хош иіс', 14500],
      ['digital', 'Шам жасау мастер-классы', 'Видео · 45 мин', 7900],
    ],
  ),
  shop(
    'fit.with.madi',
    'Fit with Madi',
    'services',
    'Онлайн',
    '35,2K',
    'Онлайн жаттықтырушы · Тренировки и питание онлайн',
    { preset: 'almaty_night', accent_color: '#f97316' },
    [
      ['digital', '30 күндік бағдарлама', 'Үйде жаттығу · видео', 12900],
      ['consultation', 'Жеке тамақтану жоспары', 'Zoom · 45 мин', 15000],
      ['consultation', 'Онлайн жүргізу, ай', 'WhatsApp арқылы', 35000],
    ],
  ),
  shop(
    'photo.by.erlan',
    'Photo by Erlan',
    'services',
    'Астана',
    '10,4K',
    'Той, love story, контент түсіру · Фотограф в Астане',
    { preset: 'almaty_night', accent_color: '#e5e7eb' },
    [
      ['consultation', 'Контент-түсірілім', '1 сағат · 50 фото', 30000],
      ['consultation', 'Той түсірілімі', '6 сағат', 150000],
      ['digital', 'Lightroom пресеттері', '12 пресет', 4900],
    ],
  ),
  shop(
    'psy.gulnar',
    'Психолог Гүлнар',
    'services',
    'Онлайн',
    '16,8K',
    'Жеке және жұптық кеңес · Психолог онлайн, КЗ/РУ',
    { preset: 'steppe', accent_color: '#7c3aed' },
    [
      ['consultation', 'Алғашқы кездесу', 'Zoom · 50 мин', 12000],
      ['consultation', 'Жұптық кеңес', 'Zoom · 80 мин', 20000],
      ['digital', 'Жұмыс дәптері «Мазасыздық»', 'PDF · 30 бет', 3900],
    ],
  ),
];

export function findShowcase(handle: string): ShowcaseShop | undefined {
  return SHOWCASE.find((s) => s.page.handle === handle);
}
