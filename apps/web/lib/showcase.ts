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
  /** Wide cover photo for the gallery card. */
  cover: string;
};

/** Unsplash photos (free Unsplash License), hotlinked per Unsplash guidelines. */
const IMG: Record<string, { avatar: string; cover: string; products: string[] }> = {
  'aru.cakes': {
    avatar: '1778904912387-f9d856a8526a',
    cover: '1621303837174-89787a7d4729',
    products: [
      '1659271940584-25589f320198',
      '1624000961428-eeece184988b',
      '1581016327131-6cf17ab1f2c1',
      '1786114352364-b354a97bfbce',
    ],
  },
  'baursak.house': {
    avatar: '1767324672458-7dec3a2acffa',
    cover: '1675150277436-9c7348972c11',
    products: ['1759302307623-0ed463b8a9b9', '1679541946014-a47f1ec0dc1a', '1788600881845-9c16fe9f3905'],
  },
  'qymyz.farm': {
    avatar: '1535728534313-e206f59bed23',
    cover: '1782935777483-becac3147ffe',
    products: ['1576186726115-4d51596775d1', '1608634960479-c70cf0c3dece', '1523473827533-2a64d0d36748'],
  },
  'almaty.coffee.box': {
    avatar: '1524350876685-274059332603',
    cover: '1758221052634-33f352d1318b',
    products: ['1695245503558-5cdb37f49092', '1685798830559-c116586a0d33', '1759259639356-7c6e74eed1ec'],
  },
  'dana.lashes': {
    avatar: '1639629509821-c54cdd984227',
    cover: '1589710751893-f9a6770ad71b',
    products: ['1772236617396-2f8460293c07', '1674049406467-824ea37c7184', '1770999086860-143f54adf01b'],
  },
  'nail.studio.ayana': {
    avatar: '1610992015762-45dca7fa3a85',
    cover: '1632345031435-8727f6897d53',
    products: ['1762373349045-c2decd4ec3f3', '1607779097040-26e80aa78e66', '1612887390768-fb02affea7a6'],
  },
  'zhuldyz.brows': {
    avatar: '1777521778743-d152c0404e32',
    cover: '1519415387722-a1c3bbef716c',
    products: ['1516220362602-dba5272034e7', '1666858619985-701e36b3bc57', '1637851497145-0faa2e456081'],
  },
  'sabyn.natural': {
    avatar: '1781080922537-7d5338f96e95',
    cover: '1775210603565-37cc9269326f',
    products: ['1783773465109-30a94863dbc2', '1612800083273-24ea5c80313d', '1618840313409-66c0d92d6f26'],
  },
  'kiim.atelier': {
    avatar: '1780511440969-1d689c8f3b92',
    cover: '1794340322251-eff1fba1832b',
    products: ['1760513827316-8a1830e7de58', '1679920157758-516689ad3508', '1470167290877-7d5d3446de4c'],
  },
  'mini.moda.kz': {
    avatar: '1622290319146-7b63df48a635',
    cover: '1766918780914-5df4a5a98c44',
    products: ['1768693602418-260d828b878d', '1766918780916-228d10b071be', '1522771930-78848d9293e8'],
  },
  'sneaker.room.kz': {
    avatar: '1628413993904-94ecb60f1239',
    cover: '1760302318631-a8d342cd4951',
    products: ['1551107696-a4b0c5a0d9a2', '1559745206-ca4056293ddc', '1674160145633-ccb6d12f4692'],
  },
  'english.with.aigerim': {
    avatar: '1588912914017-923900a34710',
    cover: '1551754809-c0a4e5b246ec',
    products: ['1663866702581-a9712aed5c93', '1700773428278-13f13630d18d', '1543165796-5426273eaab3'],
  },
  'math.ustaz': {
    avatar: '1518133835878-5a93cc3f89e5',
    cover: '1509228468518-180dd4864904',
    products: ['1676302447092-14a103558511', '1708011271935-3e109df56fe0', '1518133910546-b6c2fb7d79e3'],
  },
  'qazaq.tili.online': {
    avatar: '1777058590996-da3052085799',
    cover: '1659651117607-d2b397cf100f',
    products: ['1769794370964-78412732f1cd', '1785780224428-1e71ec3a1199', '1785780224428-7b690d3d58bd'],
  },
  'kilem.art': {
    avatar: '1791676126920-bf915893508b',
    cover: '1794340319350-349e86cfc24c',
    products: ['1539285647774-95ce954f7f50', '1713666122130-ec1cd50ff9f3', '1513361524446-5c9c7f710a7b'],
  },
  'kumis.jewelry': {
    avatar: '1511253819057-5408d4d70465',
    cover: '1761222101900-9c9e34fac2ce',
    products: ['1605884878538-6468614df578', '1676329945867-01c9975aa9d1', '1719924998065-0c60e329ef58'],
  },
  'candle.dala': {
    avatar: '1757688525739-8d1e13daf44f',
    cover: '1643716991951-285e23e35961',
    products: ['1620915789294-c972b1b1af7c', '1602607203475-c5e99918dfc5', '1603905179139-db12ab535ca9'],
  },
  'fit.with.madi': {
    avatar: '1760084081757-6f918c08403b',
    cover: '1584735935682-2f2b69dff9d2',
    products: ['1571019613454-1cb2f99b2d8b', '1771074168436-8692a866cdb1', '1714646442330-9068099f5521'],
  },
  'photo.by.erlan': {
    avatar: '1590486803833-1c5dc8ddd4c8',
    cover: '1497316730643-415fac54a2af',
    products: ['1541516160071-4bb0c5af65ba', '1532712938310-34cb3982ef74', '1502982720700-bfff97f2ecac'],
  },
  'psy.gulnar': {
    avatar: '1604881991664-593b31b88488',
    cover: '1637245048732-adf1a547835e',
    products: ['1758273241078-8eec353836be', '1604881991720-f91add269bed', '1579017308347-e53e0d2fc5e9'],
  },
};

const photo = (id: string, w: number, h: number) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&h=${h}&q=70`;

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
  const img = IMG[handle];
  return {
    category,
    city,
    followers,
    cover: img ? photo(img.cover, 800, 400) : '',
    page: {
      handle,
      title,
      bio,
      avatar_url: img ? photo(img.avatar, 240, 240) : null,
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
        image_url: img?.products[i] ? photo(img.products[i], 800, 600) : null,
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
