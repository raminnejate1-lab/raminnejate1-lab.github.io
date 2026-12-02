/* ============================================================
   پلاک‌ایران — منطق سامانه ثبت و پیگیری شماره‌گذاری خودروهای وارداتی
   ============================================================ */
'use strict';

/* ==================== ابزارهای کمکی ==================== */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/* تبدیل ارقام فارسی/عربی به لاتین */
const toLatin = (v) => String(v == null ? '' : v)
  .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
  .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));

/* نمایش عدد با ارقام فارسی */
const fa = (v) => String(v).replace(/[0-9]/g, (d) => FA_DIGITS[+d]);

/* عدد از ورودی کاربر */
const num = (v) => {
  const clean = toLatin(v).replace(/[^\d.\-]/g, '');
  const n = parseFloat(clean);
  return Number.isFinite(n) ? n : 0;
};

const money = (n) => fa(Math.round(n || 0).toLocaleString('en-US'));

const faDate = (iso) => {
  try {
    return new Date(iso).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch (e) {
    return '—';
  }
};

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ذخیره‌سازی محلی */
const DB = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const val = JSON.parse(raw);
      return val == null ? fallback : val;
    } catch (e) { return fallback; }
  },
  set(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  },
  del(key) { try { localStorage.removeItem(key); } catch (e) {} }
};

const K = {
  orders: 'plakiran.orders',
  docs: 'plakiran.docs',
  contacts: 'plakiran.contacts'
};

/* پیام کوتاه */
let toastTimer = null;
function toast(msg, kind) {
  const box = $('#toast');
  if (!box) return;
  box.textContent = msg;
  box.className = 'toast show' + (kind ? ' toast--' + kind : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = 'toast' + (kind ? ' toast--' + kind : ''); }, 3400);
}

/* کپی در کلیپ‌بورد */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* ادامه با روش جایگزین */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) { return false; }
}

/* ==================== داده‌ها ==================== */
const PLATES = [
  {
    key: 'national',
    name: 'پلاک ملی (دائم)',
    tag: 'دائم',
    short: 'ملی',
    band: 'IR',
    cls: 'plate--national',
    desc: 'برای خودرویی که به‌طور قطعی ترخیص شده و حقوق ورودی آن پرداخت شده است؛ پلاک ایرانی دائمی با شماره و حرف سریال صادر می‌شود.',
    validity: 'دائم — تا اسقاط خودرو یا انتقال مالکیت',
    travel: 'بدون محدودیت در سراسر کشور',
    condition: 'کامل بودن پرداخت حقوق ورودی، معاینه فنی معتبر، بیمه شخص ثالث و سن مجاز خودرو بر اساس آخرین بخشنامه',
    docs: [
      'اظهارنامه و ترخیصیه گمرک ایران',
      'گواهی صادرات و فاکتور خرید خودرو',
      'معاینه فنی معتبر از مرکز مجاز',
      'بیمه‌نامه شخص ثالث',
      'مدارک هویتی مالک یا وکیل قانونی'
    ]
  },
  {
    key: 'temporary',
    name: 'پلاک گذر موقت',
    tag: 'زمان‌دار',
    short: 'گذر موقت',
    band: 'گذر موقت',
    cls: 'plate--temporary',
    desc: 'برای خودرویی که مالک قصد استفاده موقت در ایران دارد و تعهد خروج خودرو تا پایان مهلت را می‌دهد؛ مهلت با شرایط روز قابل تمدید است.',
    validity: '۳ تا ۱۲ ماه، قابل تمدید با تأیید مرجع',
    travel: 'در سراسر کشور با الزام خروج تا پایان مهلت',
    condition: 'تعهدنامه خروج، ضمانت یا تضمین معتبر، بیمه و معاینه فنی، ثبت در سامانه گمرک',
    docs: [
      'تعهدنامه خروج خودرو از کشور',
      'بیمه‌نامه معتبر و معاینه فنی',
      'اظهارنامه گمرکی و بارنامه ورود',
      'ضمانت / تضمین بانکی یا سند ملکی',
      'مدارک هویتی مالک و مبدأ خودرو'
    ]
  },
  {
    key: 'freezone',
    name: 'پلاک منطقه آزاد',
    tag: 'منطقه‌ای',
    short: 'منطقه آزاد',
    band: 'منطقه آزاد',
    cls: 'plate--freezone',
    desc: 'برای خودروی موجود در مناطق آزاد تجاری–صنعتی؛ تردد در محدوده منطقه و مسیرهای مجاز انجام می‌شود و ورود به سرزمین اصلی مجوز جداگانه دارد.',
    validity: 'وابسته به اعتبار کارت و مجوز منطقه آزاد',
    travel: 'محدوده منطقه آزاد و مسیرهای مجاز',
    condition: 'سکونت یا فعالیت در منطقه آزاد، کارت منطقه، بیمه و معاینه فنی منطقه',
    docs: [
      'سند / کارت مالکیت منطقه آزاد',
      'مجوز تردد در محدوده منطقه',
      'بیمه‌نامه و معاینه فنی',
      'اظهارنامه ورود به منطقه',
      'مدارک هویتی و کارت سکونت'
    ]
  },
  {
    key: 'transit',
    name: 'پلاک ترانزیت',
    tag: 'عبوری',
    short: 'ترانزیت',
    band: 'ترانزیت',
    cls: 'plate--transit',
    desc: 'برای عبور خودرو از خاک ایران به مقصد کشور ثالث؛ مسیر و مهلت مشخص است و خودرو نباید در ایران بفروشد یا ثبت شود.',
    validity: 'مهلت کوتاه عبور، بر اساس مجوز ترانزیت',
    travel: 'فقط مسیر ترانزیتی تعیین‌شده',
    condition: 'مجوز ترانزیت، ضمانت گمرکی، بیمه بین‌المللی و پلاک معتبر کشور مبدأ',
    docs: [
      'مجوز ترانزیت و مسیر مصوب',
      'ضمانت‌نامه گمرکی معتبر',
      'بیمه بین‌المللی خودرو',
      'بارنامه و مدارک مبدأ و مقصد',
      'اظهارنامه ترانزیت گمرک ایران'
    ]
  }
];

const FAQ = [
  {
    q: 'آیا خودروی وارداتی از امارات می‌تواند پلاک ملی بگیرد؟',
    a: 'بله، اگر خودرو به‌طور قطعی ترخیص شود و حقوق ورودی کامل پرداخت شده باشد و شرایط سنی آخرین بخشنامه را داشته باشد. در غیر این صورت گذر موقت یا پلاک منطقه آزاد بررسی می‌شود.'
  },
  {
    q: 'چه تفاوتی بین گذر موقت و پلاک ملی است؟',
    a: 'پلاک ملی دائمی است و خودرو در ایران می‌ماند. گذر موقت زمان‌دار است، تعهد خروج دارد و نیازمند ضمانت یا تضمین معتبر است.'
  },
  {
    q: 'مدارک اصلی سمت امارات چه چیزهایی است؟',
    a: 'فسخ ثبت (Deregistration)، گواهی صادرات، گواهی مبدأ، فاکتور خرید، بیمه محموله و بارنامه یا بلیت رو-رو.'
  },
  {
    q: 'حقوق ورودی چطور محاسبه می‌شود؟',
    a: 'بر پایه ارزش گمرکی خودرو، سال ساخت، حجم موتور و نوع سوخت، با درصدهای اعلامی گمرک ایران و مالیات بر ارزش افزوده. برآورد این صفحه تقریبی است.'
  },
  {
    q: 'چه زمانی خودرو را می‌توان در انبار گمرک نگه داشت؟',
    a: 'پس از ورود و اظهار، در صورت نبود پرداخت یا نقص مدارک، خودرو به انبار گمرک منتقل می‌شود و هزینه انبارداری روزشمار دارد.'
  },
  {
    q: 'آیا خودروی برقی شرایط متفاوتی دارد؟',
    a: 'برای خودروهای برقی و هیبرید، تعرفه و مقررات جداگانه‌ای اعمال می‌شود و باید آخرین مصوبه گمرک و سازمان استاندارد بررسی شود.'
  },
  {
    q: 'مهلت کل مسیر چقدر است؟',
    a: 'به‌طور تقریبی از دو هفته تا دو ماه؛ حمل دریایی، صف تخلیه بندر، ارزیابی گمرکی و نوبت معاینه فنی بیشترین زمان را می‌برند.'
  },
  {
    q: 'آیا این سامانه جایگزین گمرک یا راهور است؟',
    a: 'نه. این سامانه اطلاعات را یک‌جا جمع می‌کند و پیگیری را آسان می‌سازد؛ مرجع نهایی گمرک ایران و راهور ناجا است.'
  }
];

const STAGES = [
  { title: 'ثبت درخواست', time: 'ثبت پرونده و دریافت کد رهگیری' },
  { title: 'بررسی کارشناس', time: 'هم‌خوانی شاسی، سال ساخت و مدارک' },
  { title: 'تکمیل مدارک', time: 'رفع نقص مدارک گمرکی و بیمه‌ای' },
  { title: 'اظهار و ارزیابی گمرکی', time: 'تعیین ارزش گمرکی و تعرفه' },
  { title: 'پرداخت حقوق ورودی', time: 'پرداخت حقوق ورودی و عوارض' },
  { title: 'ترخیص / انبار گمرک', time: 'خروج از گمرک یا انتقال به انبار' },
  { title: 'معاینه فنی و بیمه', time: 'مرکز معاینه فنی و بیمه شخص ثالث' },
  { title: 'تحویل پلاک و مدارک', time: 'شماره‌گذاری راهور و تحویل پلاک' }
];

const ROUTE = [
  {
    title: 'بازرسی و فسخ ثبت در امارات',
    days: '۲ تا ۵ روز',
    desc: 'خودرو در دبی یا شارجه بازرسی و از سیستم ثبت محلی خارج می‌شود.',
    tasks: ['بازرسی فنی و کنترل شاسی', 'فسخ ثبت (Deregistration)', 'دریافت گواهی صادرات']
  },
  {
    title: 'اظهارنامه صادراتی و مدارک مبدأ',
    days: '۱ تا ۳ روز',
    desc: 'اظهارنامه صادراتی در گمرک امارات ثبت و گواهی مبدأ از اتاق بازرگانی گرفته می‌شود.',
    tasks: ['اظهارنامه صادراتی جبل علی', 'گواهی مبدأ (Certificate of Origin)', 'فاکتور و پروفرما با مهر فروشنده']
  },
  {
    title: 'بارگیری و حمل دریایی',
    days: '۷ تا ۲۰ روز',
    desc: 'خودرو با کشتی رو-رو یا کانتینر ۴۰ فوت از بندر خروج به بندر ورودی ایران منتقل می‌شود.',
    tasks: ['رزرو کشتی رو-رو یا کانتینر', 'بیمه محموله', 'دریافت بارنامه (B/L)']
  },
  {
    title: 'ورود به بندر ایران و تخلیه',
    days: '۲ تا ۵ روز',
    desc: 'تخلیه در بندرعباس، بندرلنگه یا بوشهر و انتقال به محوطه گمرکی.',
    tasks: ['تخلیه و کنترل سالم بودن خودرو', 'تشکیل پرونده در گمرک ورودی', 'اخذ قبض انبار']
  },
  {
    title: 'اظهار و ارزیابی گمرکی',
    days: '۳ تا ۷ روز',
    desc: 'اظهارنامه الکترونیکی و تعیین ارزش گمرکی بر پایه سال ساخت و مشخصات خودرو.',
    tasks: ['ثبت اظهارنامه در سامانه گمرک', 'ارزیابی و تعیین ارزش', 'بررسی استاندارد و انرژی']
  },
  {
    title: 'پرداخت حقوق ورودی و عوارض',
    days: '۱ تا ۳ روز',
    desc: 'پرداخت حقوق ورودی، مالیات بر ارزش افزوده و هزینه‌های خدمات گمرکی.',
    tasks: ['محاسبه و پرداخت حقوق ورودی', 'پرداخت مالیات بر ارزش افزوده', 'دریافت ترخیصیه']
  },
  {
    title: 'ترخیص یا انتقال به انبار',
    days: '۲ تا ۵ روز',
    desc: 'خروج خودرو از گمرک یا نگهداری موقت در انبار گمرک تا تکمیل پرداخت.',
    tasks: ['صدور پروانه ترخیص', 'یا انتقال به انبار گمرک', 'خروج خودرو از محوطه بندری']
  },
  {
    title: 'معاینه فنی و شماره‌گذاری',
    days: '۳ تا ۱۰ روز',
    desc: 'معاینه فنی، بیمه شخص ثالث و تشکیل پرونده شماره‌گذاری در راهور.',
    tasks: ['معاینه فنی مرکز مجاز', 'بیمه شخص ثالث', 'تشکیل پرونده راهور و تحویل پلاک']
  }
];

const UAE_DOCS = [
  { id: 'uae-1', label: 'گواهی صادرات (Export Certificate)' },
  { id: 'uae-2', label: 'فسخ ثبت / Deregistration' },
  { id: 'uae-3', label: 'فاکتور خرید یا پروفرما' },
  { id: 'uae-4', label: 'گواهی مبدأ از اتاق بازرگانی' },
  { id: 'uae-5', label: 'بیمه‌نامه محموله' },
  { id: 'uae-6', label: 'بارنامه (B/L) یا بلیت رو-رو' },
  { id: 'uae-7', label: 'اظهارنامه صادراتی گمرک' },
  { id: 'uae-8', label: 'عکس شاسی و پلاک خودرو' }
];

const IRAN_DOCS = [
  { id: 'ir-1', label: 'ثبت‌نام در سامانه جامع تجارت' },
  { id: 'ir-2', label: 'مجوز ثبت سفارش' },
  { id: 'ir-3', label: 'اظهارنامه الکترونیکی گمرک' },
  { id: 'ir-4', label: 'ارزیابی و تعیین ارزش گمرکی' },
  { id: 'ir-5', label: 'پرداخت حقوق ورودی و عوارض' },
  { id: 'ir-6', label: 'ترخیصیه یا قبض انبار گمرک' },
  { id: 'ir-7', label: 'معاینه فنی معتبر' },
  { id: 'ir-8', label: 'بیمه شخص ثالث' }
];

const BIOS = [
  {
    title: 'نسخه رسمی',
    text: 'پلاک‌ایران\nسامانه ثبت و پیگیری شماره‌گذاری خودروهای وارداتی.\nاز گمرک دبی تا پلاک ایران، یک پرونده و یک کد رهگیری.\nپلاک ملی، گذر موقت، منطقه آزاد و ترانزیت.\n👇 ثبت درخواست'
  },
  {
    title: 'نسخه کوتاه',
    text: 'پلاک‌ایران | شماره‌گذاری خودرو وارداتی\nپلاک ملی · گذر موقت · منطقه آزاد · ترانزیت\nپیگیری پرونده گمرکی با یک کد\nثبت درخواست از لینک پایین'
  },
  {
    title: 'نسخه صمیمی',
    text: 'ماشینت از دبی اومده و نمی‌دونی از کجا شروع کنی؟\nاینجا مشخصات خودرو، مسیر و مدارک گمرکی رو یک‌جا ثبت می‌کنی و کد رهگیری می‌گیری.\nاز ترخیص تا پلاک، قدم‌به‌قدم پیگیری می‌کنی.\nپیام بده تا مسیر پلاکت رو بگیم 💬'
  }
];

const CAPTIONS = [
  {
    title: 'معرفی سامانه',
    text: 'خرید خودرو از امارات فقط خرید نیست؛ یک پرونده گمرکی و شماره‌گذاری است.\nدر پلاک‌ایران مشخصات مشتری، خودرو، مسیر و مدارک را یک‌جا ثبت کنید و کد رهگیری بگیرید.\n#پلاک_ایران #شماره_گذاری #خودرو_وارداتی #گمرک'
  },
  {
    title: 'پلاک ملی یا گذر موقت؟',
    text: 'پلاک ملی: دائمی، بدون محدودیت تردد، نیازمند ترخیص قطعی و پرداخت کامل حقوق ورودی.\nگذر موقت: زمان‌دار، با تعهد خروج و نیاز به ضمانت.\nکدام برای شما منطقی است؟ در سایت مقایسه کنید.\n#پلاک_ملی #گذر_موقت #خودرو_وارداتی #گمرک_ایران'
  },
  {
    title: 'مدارک سمت امارات',
    text: 'بدون این چهار برگ، پرونده جلو نمی‌رود:\n۱) گواهی صادرات\n۲) فسخ ثبت (Deregistration)\n۳) گواهی مبدأ\n۴) بارنامه یا بلیت رو-رو\nچک‌لیست کامل در صفحه مسیر واردات.\n#گمرک #دبی #امارات #واردات_خودرو'
  },
  {
    title: 'مدارک سمت ایران',
    text: 'سمت ایران چه می‌خواهید؟\nاظهارنامه الکترونیکی، ارزیابی ارزش گمرکی، پرداخت حقوق ورودی، ترخیصیه، معاینه فنی و بیمه شخص ثالث.\nهمه در یک چک‌لیست تیک‌خور در پلاک‌ایران.\n#ترخیص_خودرو #گمرک_بندرعباس #شماره_گذاری'
  },
  {
    title: 'انبار گمرک',
    text: 'اگر پرداخت حقوق ورودی یا مدارک ناقص بماند، خودرو به انبار گمرک می‌رود و هزینه انبارداری روزشمار شروع می‌شود.\nدر فرم درخواست این وضعیت را ثبت کنید تا کارشناس شما سریع‌تر پیگیری کند.\n#انبار_گمرک #تخلیه_بندر #خودرو_وارداتی'
  },
  {
    title: 'برآورد هزینه',
    text: 'حقوق ورودی، مالیات بر ارزش افزوده، حمل و خدمات؛ بدون برآورد اولیه نمی‌توان تصمیم گرفت.\nبرآوردکننده سایت با فرض‌های قابل ویرایش، بازه هزینه را نشان می‌دهد.\nتوجه: نرخ نهایی را گمرک تعیین می‌کند.\n#هزینه_ترخیص #حقوق_ورودی #ارزش_گمرکی'
  },
  {
    title: 'مسیر حمل',
    text: 'رو-رو ارزان‌ترین و رایج‌ترین روش حمل خودرو از امارات است.\nکانتینر ۴۰ فوت گران‌تر اما ایمن‌تر برای خودروهای گران‌قیمت.\nحمل زمینی نیازمند مجوز ترانزیت و هماهنگی مرزی است.\n#رو_رو #کانتینر #جبل_علی #بندرعباس'
  },
  {
    title: 'پیگیری پرونده',
    text: 'هشت وضعیت شفاف از «ثبت درخواست» تا «تحویل پلاک».\nکد رهگیری را نگه دارید؛ هر لحظه بدانید پرونده کجاست.\nبدون تماس تلفنی، بدون رفت‌وبرگشت به گمرک.\n#پیگیری_پرونده #شماره_گذاری #پلاک_ایران'
  }
];

const STORIES = [
  { label: 'قبل / بعد', text: 'ویدیوی کوتاه: خودرو در پارکینگ دبی، بعد همان خودرو با پلاک ایرانی در خیابان. متن روی ویدیو: «از جبل علی تا پلاک ملی، ۳۱ روز».' },
  { label: 'پرسش تعاملی', text: 'استیکر «نظرسنجی»: پلاک ملی می‌خواهی یا گذر موقت؟ بعد از بستن نظرسنجی، یک اسلاید توضیح تفاوت را بگذارید.' },
  { label: 'مدارک در دست', text: 'ویدیوی دست‌ها که مدارک را یکی‌یکی روی میز می‌گذارد: گواهی صادرات، گواهی مبدأ، بارنامه. متن: «این چهار برگ، پرونده را باز می‌کند».' },
  { label: 'اشتباه رایج', text: 'سه اشتباه: فاکتور بدون مهر، شاسی ناخوانده، نبود تعهدنامه خروج. هر اشتباه یک اسلاید با راه‌حل کوتاه.' },
  { label: 'پشت صحنه', text: 'ویدیوی کوتاه از تخلیه خودرو در بندر و کنترل بدنه، با صدای محیط و یک متن کوتاه درباره زمان تخلیه.' },
  { label: 'شهادت مشتری', text: 'یک مشتری ۲۰ ثانیه درباره تجربه‌اش بگوید: «کد رهگیری داشتم و هر مرحله را می‌دیدم».' }
];

const HASHTAGS = [
  { group: 'اصلی', tags: ['#پلاک_ایران', '#شماره_گذاری', '#خودرو_وارداتی'] },
  { group: 'گمرکی', tags: ['#گمرک', '#ترخیص_خودرو', '#اظهارنامه', '#حقوق_ورودی'] },
  { group: 'مسیر', tags: ['#دبی', '#امارات', '#بندرعباس', '#جبل_علی', '#رو_رو'] },
  { group: 'پلاک', tags: ['#پلاک_ملی', '#گذر_موقت', '#منطقه_آزاد', '#ترانزیت'] },
  { group: 'مخاطب', tags: ['#واردات_خودرو', '#خرید_خودرو', '#مشاوره_خودرو'] }
];

const CALENDAR = [
  { week: 'هفته ۱', topic: 'معرفی و اعتماد', format: 'پست معرفی سامانه + بیو', cta: 'ثبت درخواست' },
  { week: 'هفته ۱', topic: 'چهار نوع پلاک', format: 'کاروسل مقایسه پلاک‌ها', cta: 'ذخیره پست' },
  { week: 'هفته ۱', topic: 'مدارک امارات', format: 'ریلز چک‌لیست', cta: 'مشاهده چک‌لیست' },
  { week: 'هفته ۲', topic: 'مسیر واردات', format: 'کاروسل هشت گام', cta: 'پیگیری مسیر' },
  { week: 'هفته ۲', topic: 'هزینه واقعی', format: 'پست برآورد هزینه', cta: 'محاسبه هزینه' },
  { week: 'هفته ۲', topic: 'پرسش و پاسخ', format: 'استوری پرسش تعاملی', cta: 'پیام بده' },
  { week: 'هفته ۳', topic: 'پرونده واقعی', format: 'ریلز داستان مشتری', cta: 'ثبت درخواست' },
  { week: 'هفته ۳', topic: 'انبار گمرک', format: 'پست آموزشی', cta: 'ذخیره پست' },
  { week: 'هفته ۳', topic: 'اشتباه‌های رایج', format: 'کاروسل سه اشتباه', cta: 'خواندن راهنما' },
  { week: 'هفته ۴', topic: 'پیشنهاد و مشاوره', format: 'استوری نظرسنجی + پست', cta: 'ویزیت سایت' },
  { week: 'هفته ۴', topic: 'شهادت مشتری', format: 'ریلز ۲۰ ثانیه‌ای', cta: 'ثبت درخواست' },
  { week: 'هفته ۴', topic: 'جمع‌بندی', format: 'پست نکته‌های کلیدی', cta: 'شروع درخواست' }
];

const LAUNCH = [
  'نام صفحه و آیدی یکسان با دامنه سایت انتخاب کنید و دسته‌بندی «خدمات گمرکی» بگذارید.',
  'سه نسخه بیو را تست کنید و نسخه‌ای که بیشتر پیام می‌گیرد نگه دارید.',
  'لینک سایت را در بیو و در «مشاهده پروفایل» قرار دهید.',
  'پست معرفی و مقایسه پلاک‌ها را در هفته اول منتشر کنید.',
  'حداقل ۹ پست پایه بسازید تا پروفایل معتبر و کامل دیده شود.',
  'سه هایلایت بسازید: مدارک، مسیر، هزینه.',
  'پرسش‌های پرتکرار را با پاسخ کوتاه در صفحه ذخیره و در پست‌ها تکرار کنید.',
  'پس از هر پرونده، با اجازه مشتری یک ریلز یا استوری تجربه منتشر کنید.'
];

/* ==================== نام‌های فارسی فیلدها ==================== */
const REVIEW = [
  {
    title: 'مشتری',
    items: [
      ['customerName', 'نام و نام خانوادگی'],
      ['nationalId', 'کد ملی'],
      ['passportNo', 'شماره پاسپورت'],
      ['phone', 'موبایل'],
      ['email', 'ایمیل'],
      ['city', 'شهر / استان'],
      ['address', 'نشانی']
    ]
  },
  {
    title: 'خودرو',
    items: [
      ['make', 'برند'],
      ['model', 'مدل'],
      ['year', 'سال ساخت'],
      ['vin', 'شماره شاسی'],
      ['engineNo', 'شماره موتور'],
      ['color', 'رنگ'],
      ['fuelType', 'نوع سوخت'],
      ['engineCc', 'حجم موتور'],
      ['transmission', 'گیربکس'],
      ['bodyType', 'نوع بدنه'],
      ['mileage', 'کارکرد']
    ]
  },
  {
    title: 'مبدأ و مقصد',
    items: [
      ['originCountry', 'کشور مبدأ'],
      ['originCity', 'شهر مبدأ'],
      ['originPort', 'بندر خروج'],
      ['transitCountries', 'کشورهای ترانزیت'],
      ['shippingMethod', 'روش حمل'],
      ['destPort', 'بندر ورودی'],
      ['destCustoms', 'گمرک مقصد'],
      ['warehouse', 'انبار گمرک'],
      ['warehouseName', 'نام انبار']
    ]
  },
  {
    title: 'گمرک و مدارک',
    items: [
      ['exportCertNo', 'گواهی صادرات'],
      ['exportCertDate', 'تاریخ گواهی'],
      ['billOfLading', 'بارنامه'],
      ['invoiceValue', 'ارزش فاکتور'],
      ['customsValue', 'ارزش گمرکی'],
      ['declarationNo', 'شماره اظهارنامه'],
      ['arrivalDate', 'تاریخ ورود به گمرک'],
      ['dutiesStatus', 'وضعیت حقوق ورودی'],
      ['clearanceNo', 'شماره ترخیصیه'],
      ['customsNotes', 'توضیح گمرکی']
    ]
  },
  {
    title: 'نوع پلاک',
    items: [
      ['plateTypeLabel', 'پلاک درخواستی'],
      ['tempMonths', 'مدت گذر موقت'],
      ['plateNote', 'توضیح درخواست']
    ]
  }
];

const SELECT_TEXT = {
  warehouse: { yes: 'انتقال به انبار گمرک', no: 'ترخیص مستقیم' }
};

/* ==================== رندرها ==================== */
function plateCard(p) {
  const docs = p.docs.map((d) => `<li>${esc(d)}</li>`).join('');
  return `
  <article class="plate-card">
    <div class="plate-card-head">
      <h3>${esc(p.name)}</h3>
      <span class="tag">${esc(p.tag)}</span>
    </div>
    <p>${esc(p.desc)}</p>
    <dl class="plate-meta">
      <div><dt>اعتبار</dt><dd>${esc(p.validity)}</dd></div>
      <div><dt>تردد</dt><dd>${esc(p.travel)}</dd></div>
      <div><dt>مدارک کلیدی</dt><dd>${fa(p.docs.length)} مورد</dd></div>
    </dl>
    <details class="mini-details">
      <summary>مدارک کلیدی</summary>
      <ul>${docs}</ul>
    </details>
    <a class="link-arrow" href="#/order">انتخاب این پلاک و ادامه ←</a>
  </article>`;
}

function renderPlates() {
  const home = $('#homePlates');
  if (home) home.innerHTML = PLATES.map(plateCard).join('');

  const grid = $('#platesGrid');
  if (grid) {
    grid.innerHTML = PLATES.map((p) => `
      <article class="card">
        <div class="plate-card-head">
          <h3>${esc(p.name)}</h3>
          <span class="tag">${esc(p.tag)}</span>
        </div>
        <p>${esc(p.desc)}</p>
        <p class="card-meta">شرط: ${esc(p.condition)}</p>
        <ul class="bullet-list">${p.docs.slice(0, 3).map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
      </article>`).join('');
  }

  const tbody = $('#platesTable tbody');
  if (tbody) {
    tbody.innerHTML = PLATES.map((p) => `
      <tr>
        <td><strong>${esc(p.name)}</strong></td>
        <td>${esc(p.validity)}</td>
        <td>${esc(p.travel)}</td>
        <td>${esc(p.docs.slice(0, 2).join('، '))}</td>
      </tr>`).join('');
  }
}

function renderFaq() {
  const box = $('#faqList');
  if (!box) return;
  box.innerHTML = FAQ.map((f) => `
    <details>
      <summary>${esc(f.q)}</summary>
      <p>${esc(f.a)}</p>
    </details>`).join('');
}

function renderPlateOptions() {
  const box = $('#plateOptions');
  if (!box) return;
  box.innerHTML = PLATES.map((p) => `
    <label class="plate-option">
      <input type="radio" name="plateType" value="${p.key}">
      <span class="plate-option-body">
        <span class="plate-option-title">${esc(p.name)} <em>${esc(p.tag)}</em></span>
        <span class="plate-option-desc">${esc(p.desc)}</span>
        <span class="plate-option-validity">اعتبار: ${esc(p.validity)}</span>
      </span>
    </label>`).join('');
}

function platePreviewHtml(key) {
  const p = PLATES.find((x) => x.key === key);
  if (!p) return '<p class="hint" style="color:rgba(255,255,255,.5)">یک نوع پلاک را انتخاب کنید.</p>';
  return `
    <div class="plate ${p.cls}">
      <span class="plate-band">${esc(p.band)}</span>
      <span class="plate-num">${fa('12')}</span>
      <span class="plate-letter">ب</span>
      <span class="plate-digits">${fa('456')} ${fa('78')}</span>
    </div>`;
}

function renderRoute() {
  const tl = $('#routeTimeline');
  if (tl) {
    tl.innerHTML = ROUTE.map((s) => `
      <li>
        <h3>${esc(s.title)} <span class="days">${esc(s.days)}</span></h3>
        <p>${esc(s.desc)}</p>
        <ul>${s.tasks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </li>`).join('');
  }
}

function renderDocs() {
  const state = DB.get(K.docs, {});
  const build = (list) => list.map((d) => `
    <label class="check">
      <input type="checkbox" data-doc="${d.id}" ${state[d.id] ? 'checked' : ''}>
      <span>${esc(d.label)}</span>
    </label>`).join('');

  const uae = $('#uaeDocs');
  if (uae) uae.innerHTML = build(UAE_DOCS);
  const iran = $('#iranDocs');
  if (iran) iran.innerHTML = build(IRAN_DOCS);

  $$('[data-doc]').forEach((box) => {
    box.addEventListener('change', () => {
      const next = DB.get(K.docs, {});
      next[box.dataset.doc] = box.checked;
      DB.set(K.docs, next);
    });
  });
}

function renderMarket() {
  const bios = $('#bioList');
  if (bios) {
    bios.innerHTML = BIOS.map((b) => `
      <article class="copy-card">
        <div class="copy-card-head">
          <h3>${esc(b.title)}</h3>
          <button type="button" class="copy-btn" data-copy="${esc(b.text)}">کپی</button>
        </div>
        <p>${esc(b.text)}</p>
      </article>`).join('');
  }

  const caps = $('#captionList');
  if (caps) {
    caps.innerHTML = CAPTIONS.map((c) => `
      <article class="copy-card">
        <div class="copy-card-head">
          <h3>${esc(c.title)}</h3>
          <button type="button" class="copy-btn" data-copy="${esc(c.text)}">کپی</button>
        </div>
        <p>${esc(c.text)}</p>
      </article>`).join('');
  }

  const stories = $('#storyList');
  if (stories) {
    stories.innerHTML = STORIES.map((s) => `
      <li><b>${esc(s.label)}</b><span>${esc(s.text)}</span></li>`).join('');
  }

  const tags = $('#hashtagList');
  if (tags) {
    tags.innerHTML = HASHTAGS.map((g) => `
      <div style="margin-bottom:.6rem">
        <p class="hint" style="margin:0 0 .3rem">${esc(g.group)}</p>
        <div class="hashtag-list">
          ${g.tags.map((t) => `<button type="button" class="hashtag-chip" data-copy="${esc(t)}">${esc(t)}</button>`).join('')}
        </div>
      </div>`).join('');
  }

  const cal = $('#calendarBody');
  if (cal) {
    cal.innerHTML = CALENDAR.map((r) => `
      <tr>
        <td>${esc(r.week)}</td>
        <td>${esc(r.topic)}</td>
        <td>${esc(r.format)}</td>
        <td>${esc(r.cta)}</td>
      </tr>`).join('');
  }

  const launch = $('#launchList');
  if (launch) {
    launch.innerHTML = LAUNCH.map((t) => `<li>${esc(t)}</li>`).join('');
  }
}

/* ==================== ویزارد درخواست ==================== */
const REQUIRED = {
  1: ['customerName', 'nationalId', 'phone', 'city'],
  2: ['make', 'model', 'year', 'vin'],
  3: ['originCountry', 'originPort', 'shippingMethod', 'destPort', 'destCustoms'],
  4: [],
  5: []
};

const wizard = { current: 1, max: 1, total: 6 };

function fieldValue(id) {
  const el = document.getElementById(id);
  return el ? String(el.value || '').trim() : '';
}

function setStep(step) {
  wizard.current = Math.min(Math.max(step, 1), wizard.total);
  wizard.max = Math.max(wizard.max, wizard.current);

  $$('#orderForm .wizard-step').forEach((box) => {
    box.hidden = Number(box.dataset.step) !== wizard.current;
  });

  $$('#stepper .step').forEach((btn) => {
    const n = Number(btn.dataset.step);
    btn.classList.toggle('is-current', n === wizard.current);
    btn.classList.toggle('is-done', n < wizard.current);
    btn.disabled = n > wizard.max;
  });

  const bar = $('#progressBar');
  if (bar) bar.style.width = (wizard.current / wizard.total * 100) + '%';

  const count = $('#stepCount');
  if (count) count.textContent = 'گام ' + fa(wizard.current) + ' از ' + fa(wizard.total);

  if ($('#prevBtn')) $('#prevBtn').hidden = wizard.current === 1;
  if ($('#nextBtn')) $('#nextBtn').hidden = wizard.current === wizard.total;
  if ($('#submitBtn')) $('#submitBtn').hidden = wizard.current !== wizard.total;

  if (wizard.current === 6) buildReview();
  if (wizard.current === 5) updateLivePlate();

  const top = $('#wizardTop');
  if (top) {
    const y = top.getBoundingClientRect().top + window.scrollY - 90;
    window.scrollTo({ top: Math.max(y, 0), behavior: 'smooth' });
  }
}

function clearInvalid() {
  $$('#orderForm .input.invalid').forEach((el) => el.classList.remove('invalid'));
  const err = $('#plateError');
  if (err) { err.textContent = ''; err.classList.remove('show'); }
}

function validateStep(step) {
  clearInvalid();
  let ok = true;

  (REQUIRED[step] || []).forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const val = String(el.value || '').trim();
    let bad = !val;

    if (!bad && id === 'nationalId') bad = toLatin(val).replace(/\D/g, '').length !== 10;
    if (!bad && id === 'phone') bad = toLatin(val).replace(/\D/g, '').length !== 11;
    if (!bad && id === 'year') {
      const y = num(val);
      bad = y < 1950 || y > new Date().getFullYear() + 1;
    }
    if (!bad && id === 'vin') bad = val.replace(/\s/g, '').length !== 17;

    if (bad) { el.classList.add('invalid'); ok = false; }
  });

  if (step === 5) {
    const picked = $('input[name="plateType"]:checked');
    const err = $('#plateError');
    if (!picked) {
      if (err) { err.textContent = 'یک نوع پلاک را انتخاب کنید.'; err.classList.add('show'); }
      ok = false;
    }
    const chk = $('#chkUndertaking');
    if (chk && !chk.checked) {
      toast('برای ادامه، تعهدنامه را تأیید کنید', 'err');
      ok = false;
    }
  }

  if (!ok && step !== 5) toast('لطفاً فیلدهای مشخص‌شده را کامل کنید', 'err');
  return ok;
}

function updateLivePlate() {
  const box = $('#livePlate');
  if (!box) return;
  const picked = $('input[name="plateType"]:checked');
  const tempBox = $('#tempBox');
  if (tempBox) tempBox.hidden = !picked || picked.value !== 'temporary';
  box.innerHTML = platePreviewHtml(picked ? picked.value : '');
}

function reviewValue(id) {
  if (id === 'plateTypeLabel') {
    const picked = $('input[name="plateType"]:checked');
    const p = picked ? PLATES.find((x) => x.key === picked.value) : null;
    return p ? p.name : '';
  }
  const raw = fieldValue(id);
  if (SELECT_TEXT[id] && SELECT_TEXT[id][raw]) return SELECT_TEXT[id][raw];
  return raw;
}

function buildReview() {
  const box = $('#reviewBox');
  if (!box) return;

  box.innerHTML = REVIEW.map((sec) => {
    const rows = sec.items
      .map(([id, label]) => [label, reviewValue(id)])
      .filter(([, v]) => v)
      .map(([label, v]) => `<div><dt>${esc(label)}</dt><dd>${esc(v)}</dd></div>`)
      .join('');

    if (!rows) return '';
    return `
      <section class="review-section">
        <h3>${esc(sec.title)}</h3>
        <dl>${rows}</dl>
      </section>`;
  }).join('') || '<p class="hint">اطلاعاتی برای بازبینی ثبت نشده است.</p>';
}

function collectOrder() {
  const data = {};
  $$('#orderForm [name]').forEach((el) => {
    if (el.name === 'plateType') return;
    data[el.name] = String(el.value || '').trim();
  });

  const picked = $('input[name="plateType"]:checked');
  data.plateType = picked ? picked.value : '';
  data.plateTypeLabel = reviewValue('plateTypeLabel');
  data.checks = {
    invoice: $('#chkInvoice') ? $('#chkInvoice').checked : false,
    originCert: $('#chkOriginCert') ? $('#chkOriginCert').checked : false,
    insurance: $('#chkInsurance') ? $('#chkInsurance').checked : false
  };

  return data;
}

function makeCode() {
  const year = fa(new Date().getFullYear() - 621);
  const rnd = String(Math.floor(1000 + Math.random() * 9000));
  return 'IP-' + year + '-' + rnd;
}

function orderSummary(order) {
  const d = order.data;
  return `
    <div class="order-grid">
      <div><span>مشتری</span><strong>${esc(d.customerName || '—')}</strong></div>
      <div><span>خودرو</span><strong>${esc([d.make, d.model, d.year].filter(Boolean).join(' ')) || '—'}</strong></div>
      <div><span>مسیر</span><strong>${esc([d.originCity || d.originCountry, d.destPort].filter(Boolean).join(' ← ')) || '—'}</strong></div>
      <div><span>نوع پلاک</span><strong>${esc(d.plateTypeLabel || '—')}</strong></div>
      <div><span>گمرک مقصد</span><strong>${esc(d.destCustoms || '—')}</strong></div>
      <div><span>موبایل</span><strong dir="ltr">${esc(d.phone || '—')}</strong></div>
    </div>`;
}

function saveOrder(order) {
  const all = DB.get(K.orders, []);
  all.unshift(order);
  DB.set(K.orders, all);
}

function onSubmit(e) {
  e.preventDefault();

  for (let s = 1; s <= 5; s += 1) {
    if (!validateStep(s)) {
      setStep(s);
      return;
    }
  }

  const confirmBox = $('#chkConfirm');
  if (!confirmBox || !confirmBox.checked) {
    toast('تأیید صحّت اطلاعات الزامی است', 'err');
    return;
  }

  const order = {
    code: makeCode(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    stage: 0,
    data: collectOrder()
  };

  saveOrder(order);

  $('#orderForm').hidden = true;
  $$('.stepper, .progress, .step-count').forEach((el) => { el.hidden = true; });

  const panel = $('#successPanel');
  if (panel) panel.hidden = false;

  const codeBox = $('#successCode');
  if (codeBox) codeBox.textContent = order.code;

  const summary = $('#successSummary');
  if (summary) summary.innerHTML = orderSummary(order);

  const track = $('#trackLink');
  if (track) track.setAttribute('href', '#/track');

  toast('درخواست شما با کد ' + order.code + ' ثبت شد', 'ok');
}

function resetWizard() {
  const form = $('#orderForm');
  if (form) {
    form.reset();
    form.hidden = false;
  }
  $$('#orderForm .wizard-step').forEach((box) => { box.hidden = Number(box.dataset.step) !== 1; });
  $$('.stepper, .progress, .step-count').forEach((el) => { el.hidden = false; });
  const panel = $('#successPanel');
  if (panel) panel.hidden = true;
  const docs = $('#docList');
  if (docs) docs.innerHTML = '';
  const tempBox = $('#tempBox');
  if (tempBox) tempBox.hidden = true;
  clearInvalid();
  wizard.current = 1;
  wizard.max = 1;
  setStep(1);
}

function initWizard() {
  renderPlateOptions();

  const form = $('#orderForm');
  if (!form) return;

  form.addEventListener('submit', onSubmit);

  if ($('#nextBtn')) {
    $('#nextBtn').addEventListener('click', () => {
      if (!validateStep(wizard.current)) return;
      setStep(wizard.current + 1);
    });
  }

  if ($('#prevBtn')) {
    $('#prevBtn').addEventListener('click', () => setStep(wizard.current - 1));
  }

  $$('#stepper .step').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Number(btn.dataset.step);
      if (n > wizard.max) {
        toast('ابتدا گام‌های قبلی را کامل کنید', 'err');
        return;
      }
      setStep(n);
    });
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t && t.name === 'plateType') {
      const err = $('#plateError');
      if (err) { err.textContent = ''; err.classList.remove('show'); }
      updateLivePlate();
    }
  });

  const warehouse = $('#warehouse');
  if (warehouse) {
    const sync = () => {
      const field = $('#warehouseNameField');
      if (field) field.hidden = warehouse.value !== 'yes';
    };
    warehouse.addEventListener('change', sync);
    sync();
  }

  const files = $('#docFiles');
  if (files) {
    files.addEventListener('change', () => {
      const list = $('#docList');
      if (!list) return;
      list.innerHTML = Array.from(files.files || [])
        .map((f) => `<li>${esc(f.name)}</li>`)
        .join('');
    });
  }

  if ($('#copyCodeBtn')) {
    $('#copyCodeBtn').addEventListener('click', async () => {
      const code = $('#successCode') ? $('#successCode').textContent.trim() : '';
      const ok = await copyText(code);
      toast(ok ? 'کد رهگیری کپی شد' : 'کپی ممکن نشد؛ کد را دستی بردارید', ok ? 'ok' : 'err');
    });
  }

  if ($('#newOrderBtn')) {
    $('#newOrderBtn').addEventListener('click', resetWizard);
  }

  setStep(1);
}

/* ==================== پیگیری ==================== */
function statusListHtml(stage) {
  return STAGES.map((s, i) => {
    const cls = i < stage ? 'done' : i === stage ? 'current' : 'pending';
    const dot = i < stage ? '✓' : fa(i + 1);
    return `
      <div class="status-item ${cls}">
        <span class="status-dot">${dot}</span>
        <span class="status-text">
          <strong>${esc(s.title)}</strong>
          <small>${esc(s.time)}</small>
        </span>
      </div>`;
  }).join('');
}

function orderCardHtml(order) {
  return `
    <div class="order-card">
      <div class="order-head">
        <div>
          <span class="order-code">${esc(order.code)}</span>
          <small>ثبت در ${faDate(order.createdAt)} · آخرین به‌روزرسانی ${faDate(order.updatedAt)}</small>
        </div>
        <span class="badge-status">${esc(STAGES[order.stage] ? STAGES[order.stage].title : '—')}</span>
      </div>
      ${orderSummary(order)}
      <div class="status-list">${statusListHtml(order.stage || 0)}</div>
    </div>`;
}

function findOrder(code) {
  const clean = String(code || '').trim().toUpperCase().replace(/\s/g, '');
  const all = DB.get(K.orders, []);
  return all.find((o) => String(o.code).toUpperCase() === clean) || null;
}

function initTrack() {
  const form = $('#trackForm');
  if (!form) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#trackCode');
    const out = $('#trackResult');
    const code = input ? input.value : '';
    const order = findOrder(code);

    if (!order) {
      if (out) {
        out.innerHTML = `
          <p class="empty-state">
            پرونده‌ای با کد «${esc(code.trim() || '—')}» در این مرورگر پیدا نشد.
            کد رهگیری با قالب IP-۱۴۰۴-XXXX در پایان ثبت درخواست نمایش داده می‌شود.
          </p>`;
      }
      toast('کد رهگیری پیدا نشد', 'err');
      return;
    }

    if (out) out.innerHTML = orderCardHtml(order);
    toast('وضعیت پرونده به‌روز شد', 'ok');
  });
}

/* ==================== برآورد هزینه ==================== */
function initEstimator() {
  const form = $('#estimateForm');
  if (!form) return;

  const calc = () => {
    const out = $('#estOut');
    if (!out) return;

    const value = num($('#estValue') ? $('#estValue').value : 0);
    const dutyRate = num($('#estDuty') ? $('#estDuty').value : 0);
    const vatRate = num($('#estVat') ? $('#estVat').value : 0);
    const ship = num($('#estShip') ? $('#estShip').value : 0);
    const service = num($('#estService') ? $('#estService').value : 0);
    const rate = num($('#estRate') ? $('#estRate').value : 0);

    const duty = value * dutyRate / 100;
    const vat = (value + duty) * vatRate / 100;
    const customsTotal = duty + vat;
    const totalUsd = value + customsTotal + ship + service;
    const totalToman = totalUsd * rate;

    const row = (label, usd, toman) => `
      <tr>
        <td>${esc(label)}</td>
        <td>${money(usd)} دلار</td>
        <td>${money(toman)} تومان</td>
      </tr>`;

    out.innerHTML = `
      <table>
        ${row('ارزش گمرکی خودرو', value, value * rate)}
        ${row('حقوق ورودی', duty, duty * rate)}
        ${row('مالیات بر ارزش افزوده', vat, vat * rate)}
        ${row('حمل و بیمه محموله', ship, ship * rate)}
        ${row('کارگزار، پلاک و خدمات', service, service * rate)}
        <tr>
          <td>جمع تقریبی</td>
          <td>${money(totalUsd)} دلار</td>
          <td>${money(totalToman)} تومان</td>
        </tr>
      </table>
      <p class="muted" style="margin:.6rem 0 0;color:var(--muted);font-size:.78rem">
        نرخ دلار فرضی: ${money(rate)} تومان · محاسبه نمایشی است؛ نرخ نهایی و ارزش گمرکی را گمرک ایران تعیین می‌کند.
      </p>`;
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    calc();
    toast('برآورد هزینه محاسبه شد', 'ok');
  });

  calc();
}

/* ==================== تماس ==================== */
function initContact() {
  const form = $('#contactForm');
  if (!form) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = fieldValue('contactName');
    const phone = fieldValue('contactPhone');
    const message = fieldValue('contactMessage');
    let ok = true;

    [['contactName', !name], ['contactPhone', toLatin(phone).replace(/\D/g, '').length !== 11], ['contactMessage', !message]]
      .forEach(([id, bad]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle('invalid', Boolean(bad));
        if (bad) ok = false;
      });

    if (!ok) {
      toast('نام، موبایل و متن پیام را کامل کنید', 'err');
      return;
    }

    const all = DB.get(K.contacts, []);
    all.unshift({ name, phone, message, at: new Date().toISOString() });
    DB.set(K.contacts, all);
    form.reset();
    toast('پیام شما ثبت شد؛ به‌زودی تماس می‌گیریم', 'ok');
  });
}

/* ==================== پنل کارشناسان ==================== */
function stageSelect(order, index) {
  const options = STAGES.map((s, i) =>
    `<option value="${i}" ${i === order.stage ? 'selected' : ''}>${esc(s.title)}</option>`).join('');
  return `<select class="mini-btn" data-stage="${index}">${options}</select>`;
}

function renderAdmin() {
  const tbody = $('#adminTable');
  if (!tbody) return;

  const all = DB.get(K.orders, []);
  const count = $('#adminCount');
  if (count) count.textContent = fa(all.length) + ' درخواست ثبت‌شده';
  const empty = $('#adminEmpty');
  if (empty) empty.hidden = all.length > 0;

  tbody.innerHTML = all.map((o, i) => {
    const d = o.data || {};
    return `
      <tr>
        <td><span class="order-code" style="font-size:.82rem">${esc(o.code)}</span></td>
        <td>${esc(d.customerName || '—')}<br><small style="color:var(--muted)" dir="ltr">${esc(d.phone || '')}</small></td>
        <td>${esc([d.make, d.model, d.year].filter(Boolean).join(' ') || '—')}<br><small style="color:var(--muted)" dir="ltr">${esc(d.vin || '')}</small></td>
        <td>${esc(d.plateTypeLabel || '—')}</td>
        <td>${stageSelect(o, i)}</td>
        <td>${faDate(o.createdAt)}</td>
        <td>
          <div class="row-actions">
            <button type="button" class="mini-btn mini-btn--gold" data-open="${esc(o.code)}">مشاهده</button>
            <button type="button" class="mini-btn" data-advance="${i}">مرحله بعد</button>
            <button type="button" class="mini-btn mini-btn--danger" data-del="${i}">حذف</button>
          </div>
        </td>
      </tr>`;
  }).join('');

  renderAdminMembers();
}

function csvEscape(v) {
  return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
}

function initAdmin() {
  renderAdmin();

  document.addEventListener('change', (e) => {
    const sel = e.target;
    if (!sel || !sel.dataset || sel.dataset.stage === undefined) return;
    const all = DB.get(K.orders, []);
    const order = all[Number(sel.dataset.stage)];
    if (!order) return;
    order.stage = Number(sel.value);
    order.updatedAt = new Date().toISOString();
    DB.set(K.orders, all);
    toast('مرحله پرونده ' + order.code + ' به‌روز شد', 'ok');
    renderAdmin();
  });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.dataset) return;

    if (t.dataset.advance !== undefined) {
      const all = DB.get(K.orders, []);
      const order = all[Number(t.dataset.advance)];
      if (!order) return;
      order.stage = Math.min((order.stage || 0) + 1, STAGES.length - 1);
      order.updatedAt = new Date().toISOString();
      DB.set(K.orders, all);
      renderAdmin();
      toast('پرونده ' + order.code + ' به مرحله بعد رفت', 'ok');
    }

    if (t.dataset.del !== undefined) {
      const all = DB.get(K.orders, []);
      const order = all[Number(t.dataset.del)];
      if (!order) return;
      if (!window.confirm('درخواست ' + order.code + ' حذف شود؟')) return;
      all.splice(Number(t.dataset.del), 1);
      DB.set(K.orders, all);
      renderAdmin();
      toast('درخواست حذف شد', 'ok');
    }

    if (t.dataset.open) {
      const order = findOrder(t.dataset.open);
      location.hash = '#/track';
      const input = $('#trackCode');
      if (input && order) input.value = order.code;
      const out = $('#trackResult');
      if (out && order) out.innerHTML = orderCardHtml(order);
    }
  });

  if ($('#adminExport')) {
    $('#adminExport').addEventListener('click', () => {
      const all = DB.get(K.orders, []);
      if (!all.length) {
        toast('درخواستی برای خروجی وجود ندارد', 'err');
        return;
      }
      const head = ['کد رهگیری', 'تاریخ ثبت', 'مشتری', 'کد ملی', 'موبایل', 'خودرو', 'شاسی', 'مبدأ', 'بندر ورودی', 'گمرک مقصد', 'نوع پلاک', 'مرحله'];
      const lines = [head.map(csvEscape).join(',')];

      all.forEach((o) => {
        const d = o.data || {};
        lines.push([
          o.code,
          faDate(o.createdAt),
          d.customerName || '',
          d.nationalId || '',
          d.phone || '',
          [d.make, d.model, d.year].filter(Boolean).join(' '),
          d.vin || '',
          d.originCity || d.originCountry || '',
          d.destPort || '',
          d.destCustoms || '',
          d.plateTypeLabel || '',
          STAGES[o.stage] ? STAGES[o.stage].title : ''
        ].map(csvEscape).join(','));
      });

      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'plakiran-orders.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('فایل CSV آماده شد', 'ok');
    });
  }

  if ($('#adminClear')) {
    $('#adminClear').addEventListener('click', () => {
      const all = DB.get(K.orders, []);
      if (!all.length) {
        toast('فهرست خالی است');
        return;
      }
      if (!window.confirm('همه ' + fa(all.length) + ' درخواست از این مرورگر پاک شود؟')) return;
      DB.set(K.orders, []);
      renderAdmin();
      toast('همه درخواست‌ها پاک شدند', 'ok');
    });
  }

  const adminCodeInput = $('#adminCode');
  if (adminCodeInput) adminCodeInput.value = adminCode();

  const adminCodeSave = $('#adminCodeSave');
  if (adminCodeSave) {
    adminCodeSave.addEventListener('click', () => {
      const input = $('#adminCode');
      setAdminCode(input ? input.value.trim() : '');
      toast('کد کارشناس ذخیره شد', 'ok');
    });
  }
}

/* ==================== کپی متن‌ها ==================== */
function initCopy() {
  document.addEventListener('click', async (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-copy]') : null;
    if (!btn) return;
    const ok = await copyText(btn.dataset.copy);
    toast(ok ? 'متن کپی شد' : 'کپی ممکن نشد؛ متن را دستی انتخاب کنید', ok ? 'ok' : 'err');
  });
}

/* ==================== منو و سال ==================== */
function initNav() {
  const toggle = $('#navToggle');
  if (toggle) {
    toggle.addEventListener('click', () => {
      const open = document.body.classList.toggle('nav-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'بستن منو' : 'باز کردن منو');
    });
  }

  $$('#mainNav a').forEach((a) => {
    a.addEventListener('click', () => {
      document.body.classList.remove('nav-open');
      if (toggle) toggle.setAttribute('aria-expanded', 'false');
    });
  });

  const year = $('#yearNow');
  if (year) {
    const jy = Math.max(1403, new Date().getFullYear() - 621);
    year.textContent = fa(jy);
  }
}

/* ==================== بازار و شبکه اعضا ==================== */
const ROLES = [
  { key: 'seller', label: 'فروشنده خودرو', short: 'فروشنده', group: 'sell' },
  { key: 'buyer', label: 'خریدار خودرو', short: 'خریدار', group: 'buy' },
  { key: 'exporter', label: 'صادرکننده و نمایشگاه امارات', short: 'صادرکننده', group: 'sell' },
  { key: 'shipping', label: 'خط کشتی‌رانی و فورواردر', short: 'کشتیرانی', group: 'ship' },
  { key: 'freight', label: 'باربری و حمل زمینی', short: 'باربری', group: 'ship' },
  { key: 'broker', label: 'ترخیص‌کار گمرکی', short: 'ترخیص‌کار', group: 'customs' },
  { key: 'customs', label: 'کارگمرک و اظهارنامه', short: 'گمرکی', group: 'customs' },
  { key: 'inspector', label: 'بازرسی فنی و معاینه', short: 'بازرسی', group: 'customs' }
];

const COUNTRIES = ['امارات متحده عربی', 'ایران', 'عمان', 'قطر', 'ترکیه', 'آلمان', 'کره جنوبی', 'ژاپن', 'چین', 'سایر'];

const REQUEST_TYPES = [
  { key: 'buy', label: 'خرید خودرو' },
  { key: 'freight', label: 'حمل و باربری' },
  { key: 'broker', label: 'ترخیص گمرکی' },
  { key: 'export', label: 'صادرات و نمایشگاه امارات' },
  { key: 'other', label: 'سایر' }
];

const MK = {
  members: 'plakiran.members',
  listings: 'plakiran.listings',
  requests: 'plakiran.requests',
  me: 'plakiran.me',
  threads: 'plakiran.threads'
};

const DEMO_MEMBERS = [
  {
    id: 'demo-m1', name: 'نمایشگاه الفجیره', role: 'seller', company: 'الفجیره موتورز',
    country: 'امارات متحده عربی', city: 'دبی', phone: '971501234567',
    services: 'خودروهای ژاپنی و کره؛ فاکتور رسمی، فسخ ثبت و بارگیری در جبل علی.',
    license: 'RTA-8841', years: '۹', demo: true
  },
  {
    id: 'demo-m2', name: 'علی مرادی', role: 'buyer', company: '',
    country: 'ایران', city: 'تهران', phone: '09121234567',
    services: 'خرید تویوتا و هیوندای از امارات؛ پرداخت نقدی و پلاک ملی.', demo: true
  },
  {
    id: 'demo-m3', name: 'هرمز ترخیص', role: 'broker', company: 'کارگمرک هرمز',
    country: 'ایران', city: 'بندرعباس', phone: '09177654321',
    services: 'اظهار، ارزیابی و ترخیص در بندرعباس و شهید رجایی.',
    license: 'گمرک ۴۲۲۱', years: '۱۲', demo: true
  },
  {
    id: 'demo-m4', name: 'خلیج فارس لجستیک', role: 'freight', company: 'باربری خلیج',
    country: 'ایران', city: 'بندرعباس', phone: '09173334455',
    services: 'تریلی، کفی و حمل خودرو از بندر به سراسر کشور.', years: '۷', demo: true
  },
  {
    id: 'demo-m5', name: 'Ocean Line', role: 'shipping', company: 'خط کشتی‌رانی اقیانوس',
    country: 'امارات متحده عربی', city: 'جبل علی', phone: '971509876543',
    services: 'رو-رو هفتگی جبل علی – بندرعباس و کانتینر ۴۰ فوت.', years: '۱۵', demo: true
  },
  {
    id: 'demo-m6', name: 'الشرق للتصدير', role: 'exporter', company: 'صادرات الشرق',
    country: 'امارات متحده عربی', city: 'شارجه', phone: '971555678901',
    services: 'فسخ ثبت، گواهی صادرات و گواهی مبدأ از اتاق بازرگانی.', demo: true
  },
  {
    id: 'demo-m7', name: 'Gulf Inspection', role: 'inspector', company: 'بازرسی فنی دبی',
    country: 'امارات متحده عربی', city: 'دبی', phone: '971527778899',
    services: 'بازرسی پیش از حمل و گزارش بدنه، شاسی و کارکرد.', demo: true
  }
];

const DEMO_LISTINGS = [
  {
    id: 'demo-l1', sellerId: 'demo-m1', sellerName: 'نمایشگاه الفجیره', demo: true,
    brand: 'تویوتا', model: 'کرولا ۲۰۲۲', year: '2022', price: '78000', currency: 'AED',
    mileage: '42000', city: 'دبی', country: 'امارات متحده عربی', target: 'ملی (دائم)',
    note: 'فول آپشن، بیمه تا ۲۰۲۶، فاکتور رسمی و فسخ ثبت آماده.'
  },
  {
    id: 'demo-l2', sellerId: 'demo-m1', sellerName: 'نمایشگاه الفجیره', demo: true,
    brand: 'نیسان', model: 'پاترول ۲۰۱۹', year: '2019', price: '155000', currency: 'AED',
    mileage: '96000', city: 'شارجه', country: 'امارات متحده عربی', target: 'گذر موقت',
    note: 'بدون تصادف، سرویس کامل نمایندگی، دو کلید.'
  },
  {
    id: 'demo-l3', sellerId: 'demo-m5', sellerName: 'Ocean Line', demo: true,
    brand: 'هیوندای', model: 'سانتافه ۲۰۲۳', year: '2023', price: '108000', currency: 'AED',
    mileage: '21000', city: 'ابوظبی', country: 'امارات متحده عربی', target: 'ملی (دائم)',
    note: 'هیبرید، گارانتی کارخانه، رزرو رو-رو هفته آینده.'
  }
];

const DEMO_REQUESTS = [
  {
    id: 'demo-r1', memberId: '', demo: true, type: 'buy', city: 'بندرعباس', phone: '09121112233',
    title: 'خرید لکسوس RX از دبی', details: 'بودجه ۱۲۰ هزار درهم، پلاک ملی، ترجیح حمل رو-رو.', createdAt: '2025-01-05T10:00:00.000Z'
  },
  {
    id: 'demo-r2', memberId: '', demo: true, type: 'broker', city: 'بندرلنگه', phone: '09124445566',
    title: 'ترخیص کانتینری از بندرلنگه', details: 'پرونده اظهار شده؛ نیاز به ترخیص‌کار برای ارزیابی و ترخیص.', createdAt: '2025-01-08T08:30:00.000Z'
  }
];

const market = { tab: 'directory', role: '', q: '', thread: '', withId: '' };

const roleOf = (key) => ROLES.find((r) => r.key === key) || ROLES[0];
const roleClass = (role) => 'role-badge role-badge--' + (role.group || 'sell');
const mkId = (prefix) => prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const typeLabel = (key) => (REQUEST_TYPES.find((t) => t.key === key) || REQUEST_TYPES[4]).label;

const getMembers = () => DB.get(MK.members, []);
const setMembers = (rows) => DB.set(MK.members, rows);
const getListings = () => DB.get(MK.listings, []);
const setListings = (rows) => DB.set(MK.listings, rows);
const getRequests = () => DB.get(MK.requests, []);
const setRequests = (rows) => DB.set(MK.requests, rows);
const getThreads = () => DB.get(MK.threads, []);
const setThreads = (rows) => DB.set(MK.threads, rows);
const myProfile = () => DB.get(MK.me, null);

/* ---- حالت آنلاین: سرور ---- */
const ONLINE = { ready: false, checked: false };

function apiToken() {
  try { return localStorage.getItem('plakiran.token') || ''; } catch (e) { return ''; }
}

function setApiToken(token) {
  try {
    if (token) localStorage.setItem('plakiran.token', token);
    else localStorage.removeItem('plakiran.token');
  } catch (e) {}
}

async function api(pathname, options) {
  const opts = Object.assign({ method: 'GET' }, options || {});
  opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});

  const token = apiToken();
  if (token) opts.headers.Authorization = 'Bearer ' + token;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  opts.signal = controller.signal;

  try {
    const res = await fetch(pathname, opts);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, data: {} };
  } finally {
    clearTimeout(timer);
  }
}

const API_ERRORS = {
  'phone-exists': 'این شماره قبلاً حساب دارد؛ از «ورود» استفاده کنید.',
  password: 'رمز عبور حداقل ۶ کاراکتر باشد.',
  phone: 'شماره موبایل معتبر نیست.',
  credentials: 'شماره یا رمز اشتباه است.',
  auth: 'وارد حساب شوید.',
  invalid: 'اطلاعات ناقص است.',
  'not-found': 'این عضو پیدا نشد.',
  self: 'به خودتان نمی‌توانید پیام بدهید.',
  empty: 'متن پیام خالی است.',
  network: 'سرور در دسترس نیست.'
};

function apiError(data) {
  const key = data && data.error ? data.error : 'network';
  return API_ERRORS[key] || 'عملیات انجام نشد.';
}

async function pullThreads() {
  if (!ONLINE.ready || !apiToken()) return false;
  const res = await api('/api/threads');
  if (!res.ok || !Array.isArray(res.data.threads)) return false;
  setThreads(res.data.threads);
  return true;
}

async function pullMarket() {
  if (!ONLINE.ready) return false;

  const results = await Promise.all([api('/api/members'), api('/api/listings'), api('/api/requests')]);
  const members = results[0];
  const listings = results[1];
  const requests = results[2];
  let changed = false;

  if (members.ok && Array.isArray(members.data.members)) { setMembers(members.data.members); changed = true; }
  if (listings.ok && Array.isArray(listings.data.listings)) { setListings(listings.data.listings); changed = true; }
  if (requests.ok && Array.isArray(requests.data.requests)) { setRequests(requests.data.requests); changed = true; }

  if (apiToken()) await pullThreads(); else setThreads([]);

  if (changed) {
    renderMarketPage();
    renderAdminMembers();
  }
  return changed;
}

function renderOnlineState() {
  const note = $('#onlineNote');
  if (note) {
    note.hidden = false;
    if (ONLINE.ready) {
      note.className = 'online-note';
      note.textContent = 'متصل به سرویس آنلاین: اعضا، آگهی‌ها و پیام‌ها روی سرور ذخیره می‌شوند و از هر دستگاهی دیده می‌شوند.';
    } else {
      note.className = 'online-note online-note--local';
      note.textContent = 'حالت محلی: سرویس آنلاین در دسترس نیست؛ همه‌چیز فقط در همین مرورگر ذخیره می‌شود.';
    }
  }
  renderAccount();
}

async function bootOnline() {
  const health = await api('/api/health');
  ONLINE.ready = Boolean(health.ok && health.data && health.data.ok === true);
  ONLINE.checked = true;

  if (!ONLINE.ready) {
    renderOnlineState();
    return;
  }

  if (apiToken()) {
    const meRes = await api('/api/me');
    if (meRes.ok && meRes.data.member) DB.set(MK.me, meRes.data.member);
    else setApiToken('');
  } else {
    DB.del(MK.me);
  }

  await pullMarket();
  fillRegisterForm();
  renderOnlineState();
  renderMarketPage();
}

function adminCode() {
  try { return localStorage.getItem('plakiran.admincode') || ''; } catch (e) { return ''; }
}

function setAdminCode(code) {
  try {
    if (code) localStorage.setItem('plakiran.admincode', code);
    else localStorage.removeItem('plakiran.admincode');
  } catch (e) {}
}

function profileScore(m) {
  const fields = [m.name, m.role, m.city, m.country, m.phone, m.services, m.license, m.email, m.years];
  const filled = fields.filter((v) => v && String(v).trim()).length;
  return Math.round(filled / fields.length * 100);
}

function trustLabel(m) {
  if (m.licenseStatus === 'verified') return { text: 'مجوز تأییدشده', cls: 'role-badge role-badge--buy' };
  if (m.licenseStatus === 'pending') return { text: 'مجوز در صف بررسی', cls: 'role-badge role-badge--ship' };
  if (m.licenseStatus === 'rejected') return { text: 'مجوز رد شد', cls: 'role-badge role-badge--bad' };
  if (m.license) return { text: 'مجوز اعلام‌شده', cls: 'role-badge' };
  return { text: 'بدون مجوز', cls: 'role-badge' };
}

function ensureMarket() {
  if (DB.get(MK.members, null) === null) {
    setMembers(DEMO_MEMBERS.map((m) => Object.assign({ licenseStatus: 'pending' }, m)));
  }
  if (DB.get(MK.listings, null) === null) setListings(DEMO_LISTINGS.slice());
  if (DB.get(MK.requests, null) === null) setRequests(DEMO_REQUESTS.slice());
  if (DB.get(MK.threads, null) === null) setThreads([]);
}

function memberCard(m) {
  const r = roleOf(m.role);
  const t = trustLabel(m);
  const digits = toLatin(m.phone || '').replace(/\D/g, '');
  const initial = String(m.name || 'ع').trim().charAt(0);
  return `
    <article class="member-card">
      <div class="member-head">
        <span class="member-avatar">${esc(initial)}</span>
        <div class="member-id">
          <h3>${esc(m.name)}${m.demo ? ' <span class="tag">نمونه</span>' : ''}</h3>
          <p class="member-sub">${esc([m.company, m.city, m.country].filter(Boolean).join(' · '))}</p>
        </div>
        <span class="${roleClass(r)}">${esc(r.short)}</span>
      </div>
      <div class="member-actions" style="padding-top:0">
        <span class="${t.cls}">${esc(t.text)}</span>
        <span class="tag">اعتبار پروفایل ${fa(profileScore(m))}٪</span>
      </div>
      <p class="member-services">${esc(m.services || 'خدمات ثبت نشده است.')}</p>
      <dl class="member-meta">
        ${m.license ? `<div><dt>مجوز</dt><dd>${esc(m.license)}</dd></div>` : ''}
        ${m.years ? `<div><dt>سابقه</dt><dd>${esc(m.years)} سال</dd></div>` : ''}
        <div><dt>تماس</dt><dd dir="ltr">${esc(m.phone || '—')}</dd></div>
      </dl>
      <div class="member-actions">
        ${digits.length >= 10 ? `<a class="mini-btn mini-btn--gold" href="tel:${esc(digits)}">تماس</a>` : ''}
        <button type="button" class="mini-btn" data-message="${esc(m.id)}">پیام</button>
        <button type="button" class="mini-btn" data-ask="${esc(m.id)}">درخواست</button>
      </div>
    </article>`;
}

function renderMembers() {
  const grid = $('#membersGrid');
  if (!grid) return;

  const q = market.q.toLowerCase();
  const list = getMembers().filter((m) => {
    if (market.role && m.role !== market.role) return false;
    if (!q) return true;
    const hay = [m.name, m.company, m.city, m.country, m.services, roleOf(m.role).label]
      .join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  });

  grid.innerHTML = list.map(memberCard).join('');
  const empty = $('#membersEmpty');
  if (empty) empty.hidden = list.length > 0;

  const chips = $('#roleChips');
  if (chips) {
    const items = [{ key: '', label: 'همه' }].concat(ROLES.map((r) => ({ key: r.key, label: r.label })));
    chips.innerHTML = items.map((c) =>
      `<button type="button" class="chip${market.role === c.key ? ' is-active' : ''}" data-role="${esc(c.key)}">${esc(c.label)}</button>`
    ).join('');
  }
}

function listingCard(l) {
  const price = l.price ? money(num(l.price)) + ' ' + esc(l.currency || 'AED') : 'استعلام قیمت';
  return `
    <article class="listing-card">
      <div class="listing-head">
        <h3>${esc([l.brand, l.model].filter(Boolean).join(' '))}</h3>
        <span class="tag">${esc(l.year || '—')}</span>
      </div>
      <p class="listing-price">${price}</p>
      <dl class="member-meta">
        <div><dt>کارکرد</dt><dd>${l.mileage ? money(num(l.mileage)) + ' کیلومتر' : '—'}</dd></div>
        <div><dt>محل خودرو</dt><dd>${esc([l.city, l.country].filter(Boolean).join('، ') || '—')}</dd></div>
        <div><dt>پلاک هدف</dt><dd>${esc(l.target || 'ملی / گذر موقت')}</dd></div>
        <div><dt>فروشنده</dt><dd>${esc(l.sellerName || 'عضو شبکه')}</dd></div>
      </dl>
      <p class="member-services">${esc(l.note || '')}</p>
      <div class="member-actions">
        <button type="button" class="mini-btn mini-btn--gold" data-order-listing="${esc(l.id)}">شروع پرونده</button>
        <button type="button" class="mini-btn" data-ask-listing="${esc(l.id)}">درخواست خرید</button>
        <button type="button" class="mini-btn" data-message="${esc(l.sellerId || '')}">پیام به فروشنده</button>
      </div>
    </article>`;
}

function renderListings() {
  const grid = $('#listingsGrid');
  if (!grid) return;
  const list = getListings().slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  grid.innerHTML = list.map(listingCard).join('');
  const empty = $('#listingsEmpty');
  if (empty) empty.hidden = list.length > 0;
}

function requestCard(r) {
  return `
    <article class="request-card" style="margin-bottom:.7rem">
      <div class="listing-head">
        <span class="role-badge role-badge--ship">${esc(typeLabel(r.type))}</span>
        <span class="tag">${r.createdAt ? faDate(r.createdAt) : '—'}</span>
      </div>
      <p class="request-title">${esc(r.title)}</p>
      <p class="member-services">${esc(r.details || '')}</p>
      <dl class="member-meta">
        <div><dt>شهر / بندر</dt><dd>${esc(r.city || '—')}</dd></div>
        <div><dt>تماس</dt><dd dir="ltr">${esc(r.phone || '—')}</dd></div>
      </dl>
      <div class="member-actions">
        ${r.phone ? `<button type="button" class="mini-btn mini-btn--gold" data-copy="${esc(r.phone)}">کپی شماره تماس</button>` : ''}
      </div>
    </article>`;
}

function renderRequests() {
  const box = $('#requestsList');
  if (!box) return;
  const list = getRequests().slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  box.innerHTML = list.map(requestCard).join('');
  const empty = $('#requestsEmpty');
  if (empty) empty.hidden = list.length > 0;
}

function renderAccount() {
  const box = $('#accountBox');
  if (!box) return;

  const me = myProfile();
  if (!me) {
    box.innerHTML = `
      ${ONLINE.ready ? `
      <div class="account-card">
        <h3>ورود با شماره موبایل</h3>
        <p>حساب شما روی سرور است؛ با همین شماره از هر دستگاهی وارد شوید و پیام واقعی بگیرید.</p>
        <form id="loginForm" novalidate>
          <div class="grid grid--2">
            <div class="field">
              <label for="loginPhone">شماره موبایل</label>
              <input class="input" id="loginPhone" type="tel" dir="ltr" placeholder="09121234567">
            </div>
            <div class="field">
              <label for="loginPassword">رمز عبور</label>
              <input class="input" id="loginPassword" type="password" dir="ltr" autocomplete="current-password">
            </div>
          </div>
          <button type="submit" class="btn btn-gold btn-sm">ورود</button>
          <p class="hint">حساب نمایشی برای تست پیام: موبایل 09121234567 · رمز demo1234</p>
        </form>
      </div>` : ''}
      <div class="account-card">
        <h3>هنوز عضو نشده‌اید</h3>
        <p>با ساخت پروفایل، خودرو عرضه می‌کنید یا درخواست می‌گذارید و شماره تماس شما برای اعضای دیگر نمایش داده می‌شود.</p>
        <div class="member-actions">
          <button type="button" class="btn btn-gold btn-sm" data-goto-tab="register">ثبت‌نام عضو</button>
          <button type="button" class="btn btn-ghost btn-sm" data-goto-tab="directory">دیدن اعضا</button>
        </div>
      </div>`;

    const loginForm = $('#loginForm');
    if (loginForm) loginForm.addEventListener('submit', onLogin);
    return;
  }

  const r = roleOf(me.role);
  const t = trustLabel(me);
  const score = profileScore(me);
  const missing = [
    ['company', 'نام تجاری'],
    ['email', 'ایمیل'],
    ['license', 'شماره مجوز'],
    ['years', 'سابقه کار'],
    ['services', 'خدمات']
  ].filter(([key]) => !String(me[key] || '').trim()).map(([, label]) => label);

  const myListings = getListings().filter((l) => l.memberId === me.id || l.sellerId === me.id || l.sellerName === me.name);
  const myRequests = getRequests().filter((x) => x.memberId === me.id);
  const myThreads = getThreads().filter((th) => th.withId === me.id);

  box.innerHTML = `
    <div class="trust-card">
      <div class="trust-head">
        <h3>اعتبار پروفایل</h3>
        <span class="score">${fa(score)}٪</span>
      </div>
      <div class="trust-bar"><span style="width:${score}%"></span></div>
      <p>وضعیت مجوز: ${esc(t.text)}</p>
      <p>${missing.length
        ? 'برای کامل شدن پروفایل این‌ها مانده: ' + esc(missing.join('، '))
        : 'پروفایل شما کامل است؛ تأیید مجوز، نشان اعتماد اصلی است.'}</p>
      <div class="member-actions">
        <button type="button" class="mini-btn mini-btn--gold" data-verify-request="1">درخواست تأیید مجوز</button>
        <button type="button" class="mini-btn" data-goto-tab="register">تکمیل پروفایل</button>
      </div>
    </div>

    <div class="account-card">
      <div class="member-head">
        <span class="member-avatar">${esc(String(me.name).trim().charAt(0))}</span>
        <div class="member-id">
          <h3>${esc(me.name)}</h3>
          <p class="member-sub">${esc([me.company, me.city, me.country].filter(Boolean).join(' · '))}</p>
        </div>
        <span class="${roleClass(r)}">${esc(r.label)}</span>
        ${ONLINE.ready ? '<span class="tag">آنلاین</span>' : ''}
      </div>
      <dl class="member-meta">
        <div><dt>شماره تماس</dt><dd dir="ltr">${esc(me.phone || '—')}</dd></div>
        <div><dt>ایمیل</dt><dd dir="ltr">${esc(me.email || '—')}</dd></div>
        <div><dt>مجوز / پروانه</dt><dd>${esc(me.license || '—')}</dd></div>
        <div><dt>سابقه</dt><dd>${esc(me.years ? me.years + ' سال' : '—')}</dd></div>
      </dl>
      <p class="member-services">${esc(me.services || '')}</p>
      <div class="member-actions">
        <button type="button" class="mini-btn mini-btn--gold" data-goto-tab="register">ویرایش پروفایل</button>
        <button type="button" class="mini-btn" data-goto-tab="listings">آگهی جدید</button>
        <button type="button" class="mini-btn" data-goto-tab="inbox">پیام‌هایم</button>
        <button type="button" class="mini-btn mini-btn--danger" data-logout="1">خروج از حساب</button>
      </div>
    </div>

    <div class="account-lists">
      <section class="block">
        <h3>آگهی‌های من</h3>
        ${myListings.length
          ? myListings.map((l) => `
            <div class="mini-row">
              <span>${esc([l.brand, l.model].filter(Boolean).join(' '))} · ${l.price ? money(num(l.price)) + ' ' + esc(l.currency || 'AED') : 'استعلام'}</span>
              <button type="button" class="mini-btn mini-btn--danger" data-del-listing="${esc(l.id)}">حذف</button>
            </div>`).join('')
          : '<p class="empty-state">هنوز آگهی خودرویی ثبت نکرده‌اید.</p>'}
      </section>

      <section class="block">
        <h3>درخواست‌های من</h3>
        ${myRequests.length
          ? myRequests.map((x) => `
            <div class="mini-row">
              <span>${esc(x.title)}</span>
              <button type="button" class="mini-btn mini-btn--danger" data-del-request="${esc(x.id)}">حذف</button>
            </div>`).join('')
          : '<p class="empty-state">درخواستی ثبت نکرده‌اید.</p>'}
      </section>

      <section class="block">
        <h3>گفت‌وگوهای من</h3>
        ${myThreads.length
          ? myThreads.map((th) => `
            <div class="mini-row">
              <span>${esc(th.withName || 'عضو')} · ${fa((th.messages || []).length)} پیام</span>
              <button type="button" class="mini-btn mini-btn--gold" data-thread="${esc(th.id)}">باز کردن</button>
            </div>`).join('')
          : '<p class="empty-state">هنوز گفت‌وگویی ندارید.</p>'}
      </section>
    </div>`;
}

function renderMarketPage() {
  renderMembers();
  renderListings();
  renderRequests();
  renderAccount();
  renderInbox();
}

/* ---- پیام مستقیم ---- */
function openThreadWith(withId) {
  const me = myProfile();
  if (!me) {
    toast('برای پیام دادن اول عضو شوید', 'err');
    setMarketTab('register');
    return;
  }
  if (!withId) {
    toast('فروشنده این آگهی ثبت نشده است', 'err');
    return;
  }
  if (withId === me.id) {
    toast('این پروفایل مال خود شماست', 'err');
    return;
  }

  const other = getMembers().find((m) => m.id === withId);
  if (!other) {
    toast('این عضو پیدا نشد', 'err');
    return;
  }

  const rows = getThreads();
  let thread = rows.find((t) => t.withId === withId);

  market.withId = withId;

  if (!thread) {
    thread = {
      id: ONLINE.ready && me ? 'th-' + me.id + '-' + withId : mkId('th'),
      withId,
      withName: other.name,
      withRole: other.role,
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    if (!ONLINE.ready) {
      rows.unshift(thread);
      setThreads(rows);
    }
  }

  market.thread = thread.id;
  setMarketTab('inbox');

  const box = $('#threadView');
  if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function sendMessage(e) {
  e.preventDefault();

  const me = myProfile();
  if (!me) {
    toast('برای ارسال پیام عضو شوید', 'err');
    return;
  }

  const input = $('#messageText');
  const text = input ? input.value.trim() : '';
  if (!text) {
    toast('متن پیام خالی است', 'err');
    return;
  }

  if (ONLINE.ready) {
    if (!apiToken()) {
      toast('برای ارسال پیام وارد حساب شوید', 'err');
      return;
    }

    const thread = getThreads().find((t) => t.id === market.thread);
    const withId = market.withId || (thread ? thread.withId : '');
    if (!withId) {
      toast('ابتدا از فهرست اعضا یک نفر را انتخاب کنید', 'err');
      return;
    }

    const res = await api('/api/threads/' + encodeURIComponent(withId), {
      method: 'POST',
      body: JSON.stringify({ text })
    });

    if (!res.ok) {
      toast(apiError(res.data), 'err');
      return;
    }

    if (input) input.value = '';
    await pullThreads();
    renderInbox();
    toast('پیام روی سرور ثبت شد', 'ok');
    return;
  }

  const rows = getThreads();
  const thread = rows.find((t) => t.id === market.thread);
  if (!thread) return;

  thread.messages = thread.messages || [];
  thread.messages.push({ from: me.id, fromName: me.name, text, at: new Date().toISOString() });
  thread.updatedAt = new Date().toISOString();
  setThreads(rows);

  if (input) input.value = '';
  renderInbox();
  toast('پیام ارسال شد', 'ok');
}

function renderInbox() {
  const list = $('#threadList');
  const view = $('#threadView');
  if (!list || !view) return;

  const me = myProfile();

  if (!me) {
    list.innerHTML = '<p class="empty-state">برای پیام دادن عضو شوید.</p>';
    view.innerHTML = `
      <div class="account-card">
        <h3>پیام مستقیم</h3>
        <p>با ثبت‌نام می‌توانید به فروشنده، باربری، ترخیص‌کار یا خریدار پیام بدهید و گفت‌وگو را در همین صفحه دنبال کنید.</p>
        <div class="member-actions">
          <button type="button" class="btn btn-gold btn-sm" data-goto-tab="register">ثبت‌نام عضو</button>
        </div>
      </div>`;
    return;
  }

  const threads = getThreads().slice().sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));

  list.innerHTML = threads.length
    ? threads.map((t) => {
        const last = t.messages && t.messages.length ? t.messages[t.messages.length - 1] : null;
        return `
          <button type="button" class="thread-item${market.thread === t.id ? ' is-active' : ''}" data-thread="${esc(t.id)}">
            <span class="member-avatar">${esc(String(t.withName || 'ع').trim().charAt(0))}</span>
            <span class="thread-body">
              <strong>${esc(t.withName || 'عضو')}</strong>
              <small>${esc(last ? last.text : 'گفت‌وگو را شروع کنید')}</small>
            </span>
            <span class="thread-time">${last ? faDate(last.at) : ''}</span>
          </button>`;
      }).join('')
    : '<p class="empty-state">هنوز گفت‌وگویی ندارید. از تب «اعضا» روی «پیام» بزنید.</p>';

  let thread = threads.find((t) => t.id === market.thread) || null;

  if (!thread && market.withId) {
    const other = getMembers().find((m) => m.id === market.withId);
    if (other) {
      thread = {
        id: market.thread || 'th-new',
        withId: other.id,
        withName: other.name,
        withRole: other.role,
        messages: []
      };
    }
  }

  if (!thread) thread = threads[0] || null;

  if (!thread) {
    view.innerHTML = `
      <div class="account-card">
        <h3>گفت‌وگوی جدید</h3>
        <p>از فهرست اعضا یا آگهی‌های خودرو، طرف مقابل را انتخاب و روی «پیام» بزنید.</p>
        <div class="member-actions">
          <button type="button" class="mini-btn mini-btn--gold" data-goto-tab="directory">فهرست اعضا</button>
          <button type="button" class="mini-btn" data-goto-tab="listings">آگهی خودرو</button>
        </div>
      </div>`;
    return;
  }

  market.thread = thread.id;
  if (thread.withId) market.withId = thread.withId;
  const msgs = thread.messages || [];

  view.innerHTML = `
    <div class="chat-head">
      <span class="member-avatar">${esc(String(thread.withName || 'ع').trim().charAt(0))}</span>
      <div class="member-id">
        <h3>${esc(thread.withName || 'عضو')}</h3>
        <p class="member-sub">${esc(thread.withRole ? roleOf(thread.withRole).label : 'عضو شبکه')}</p>
      </div>
      <button type="button" class="mini-btn" data-ask="${esc(thread.withId)}">درخواست</button>
    </div>
    <div class="chat-body" id="chatBody">
      ${msgs.length
        ? msgs.map((m) => `
          <div class="bubble${m.from === me.id ? ' bubble--me' : ''}">
            <p>${esc(m.text)}</p>
            <small>${faDate(m.at)}</small>
          </div>`).join('')
        : '<p class="empty-state">اولین پیام را بنویسید.</p>'}
    </div>
    <form class="chat-form" id="messageForm">
      <input class="input" id="messageText" type="text" placeholder="پیام خود را بنویسید…" autocomplete="off">
      <button type="submit" class="btn btn-gold btn-sm">ارسال</button>
    </form>`;

  const form = $('#messageForm');
  if (form) form.addEventListener('submit', sendMessage);

  const body = $('#chatBody');
  if (body) body.scrollTop = body.scrollHeight;
}

/* ---- اعتبارسنجی مجوز عضو ---- */
function requestLicenseReview() {
  const me = myProfile();
  if (!me) {
    toast('اول عضو شوید', 'err');
    setMarketTab('register');
    return;
  }
  if (!String(me.license || '').trim()) {
    toast('اول شماره مجوز یا پروانه را در پروفایل وارد کنید', 'err');
    setMarketTab('register');
    return;
  }

  const members = getMembers();
  const idx = members.findIndex((m) => m.id === me.id);
  const updated = Object.assign({}, me, { licenseStatus: 'pending', updatedAt: new Date().toISOString() });
  if (idx >= 0) members[idx] = updated;
  setMembers(members);
  DB.set(MK.me, updated);

  renderMarketPage();
  toast('درخواست تأیید مجوز ثبت شد؛ کارشناس بررسی می‌کند', 'ok');
}

async function setLicenseStatus(id, status) {
  if (ONLINE.ready) {
    const res = await api('/api/admin/license/' + encodeURIComponent(id), {
      method: 'POST',
      headers: { 'X-Admin-Code': adminCode() },
      body: JSON.stringify({ status })
    });

    if (!res.ok) {
      const err = res.data && res.data.error;
      toast(err === 'admin-disabled'
        ? 'کد کارشناس (ADMIN_CODE) روی سرور تنظیم نشده است'
        : 'کد کارشناس درست نیست', 'err');
      return;
    }

    await pullMarket();
    renderAdminMembers();
    toast(status === 'verified' ? 'مجوز روی سرور تأیید شد' : 'مجوز روی سرور رد شد', 'ok');
    return;
  }

  const members = getMembers();
  const idx = members.findIndex((m) => m.id === id);
  if (idx < 0) return;

  members[idx] = Object.assign({}, members[idx], { licenseStatus: status, updatedAt: new Date().toISOString() });
  setMembers(members);

  const me = myProfile();
  if (me && me.id === id) DB.set(MK.me, members[idx]);

  renderAdminMembers();
  renderMarketPage();
  toast(status === 'verified' ? 'مجوز تأیید شد' : 'مجوز رد شد', 'ok');
}

function renderAdminMembers() {
  const tbody = $('#adminMembers');
  if (!tbody) return;

  const rows = getMembers();
  const empty = $('#adminMembersEmpty');
  if (empty) empty.hidden = rows.length > 0;

  tbody.innerHTML = rows.map((m) => {
    const t = trustLabel(m);
    return `
      <tr>
        <td>${esc(m.name)}${m.demo ? ' <span class="tag">نمونه</span>' : ''}</td>
        <td>${esc(roleOf(m.role).short)}</td>
        <td>${esc(m.city || '—')}</td>
        <td dir="ltr">${esc(m.license || '—')}</td>
        <td><span class="${t.cls}">${esc(t.text)}</span></td>
        <td>${fa(profileScore(m))}٪</td>
        <td>
          <div class="row-actions">
            <button type="button" class="mini-btn mini-btn--gold" data-approve="${esc(m.id)}">تأیید</button>
            <button type="button" class="mini-btn" data-reject="${esc(m.id)}">رد</button>
            <button type="button" class="mini-btn mini-btn--danger" data-del-member="${esc(m.id)}">حذف</button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

function removeMember(id) {
  if (ONLINE.ready) {
    toast('حذف عضو از فهرست سرور از پنل مدیریت سرور انجام می‌شود', 'err');
    return;
  }

  const m = getMembers().find((x) => x.id === id);
  if (!m) return;
  if (!window.confirm('عضو «' + m.name + '» حذف شود؟')) return;

  setMembers(getMembers().filter((x) => x.id !== id));
  setThreads(getThreads().filter((t) => t.withId !== id));

  const me = myProfile();
  if (me && me.id === id) {
    DB.del(MK.me);
    const form = $('#registerForm');
    if (form) form.reset();
    fillRegisterForm();
  }

  renderAdminMembers();
  renderMarketPage();
  toast('عضو حذف شد', 'ok');
}

function setMarketTab(tab) {
  market.tab = tab;
  $$('#marketTabs .tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
  $$('#view-market .tab-panel').forEach((p) => p.classList.toggle('is-active', p.dataset.panel === tab));
  renderMarketPage();
}

function fillRegisterForm() {
  const me = myProfile();
  const btn = $('#registerBtn');
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && val) el.value = val;
  };

  if (!me) {
    if (btn) btn.textContent = 'ثبت‌نام و انتشار پروفایل';
    return;
  }

  setVal('mName', me.name);
  setVal('mCompany', me.company);
  setVal('mCity', me.city);
  setVal('mPhone', me.phone);
  setVal('mEmail', me.email);
  setVal('mLicense', me.license);
  setVal('mYears', me.years);
  setVal('mServices', me.services);

  const roleSel = $('#mRole');
  if (roleSel && me.role) roleSel.value = me.role;
  const countrySel = $('#mCountry');
  if (countrySel && me.country) countrySel.value = me.country;

  const consent = $('#mConsent');
  if (consent) consent.checked = true;
  if (btn) btn.textContent = 'به‌روزرسانی پروفایل';
}

async function onRegister(e) {
  e.preventDefault();

  const payload = {
    name: fieldValue('mName'),
    role: fieldValue('mRole') || 'seller',
    company: fieldValue('mCompany'),
    country: fieldValue('mCountry'),
    city: fieldValue('mCity'),
    phone: fieldValue('mPhone'),
    email: fieldValue('mEmail'),
    license: fieldValue('mLicense'),
    years: fieldValue('mYears'),
    services: fieldValue('mServices')
  };

  let ok = true;
  const checks = [
    ['mName', !payload.name],
    ['mCountry', !payload.country],
    ['mCity', !payload.city],
    ['mPhone', toLatin(payload.phone).replace(/\D/g, '').length < 10]
  ];
  checks.forEach(([id, bad]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle('invalid', Boolean(bad));
    if (bad) ok = false;
  });

  const consent = $('#mConsent');
  if (consent && !consent.checked) {
    toast('برای انتشار پروفایل، تأییدیه نمایش شماره تماس را بزنید', 'err');
    ok = false;
  }
  if (!ok) {
    toast('نام، کشور، شهر و شماره تماس را کامل کنید', 'err');
    return;
  }

  if (ONLINE.ready) {
    const password = fieldValue('mPassword');
    const signedIn = Boolean(apiToken());

    if (!signedIn && password.length < 6) {
      const passEl = $('#mPassword');
      if (passEl) passEl.classList.add('invalid');
      toast('برای حساب آنلاین رمز عبور حداقل ۶ کاراکتر بگذارید', 'err');
      return;
    }

    const res = signedIn
      ? await api('/api/me', { method: 'PUT', body: JSON.stringify({ profile: payload }) })
      : await api('/api/signup', {
          method: 'POST',
          body: JSON.stringify({ phone: payload.phone, password, profile: payload })
        });

    if (!res.ok) {
      toast(apiError(res.data), 'err');
      return;
    }

    if (res.data.token) setApiToken(res.data.token);
    if (res.data.member) DB.set(MK.me, res.data.member);

    e.target.reset();
    fillRegisterForm();
    await pullMarket();
    setMarketTab('account');
    toast(signedIn ? 'پروفایل شما روی سرور به‌روز شد' : 'حساب آنلاین شما ساخته شد', 'ok');
    return;
  }

  const members = getMembers();
  const existing = myProfile();

  let licenseStatus = 'unverified';
  if (payload.license) {
    const keep = existing && existing.licenseStatus === 'verified' && existing.license === payload.license;
    licenseStatus = keep ? 'verified' : 'pending';
  }
  payload.licenseStatus = licenseStatus;

  if (existing) {
    const updated = Object.assign({}, existing, payload, { updatedAt: new Date().toISOString() });
    const idx = members.findIndex((m) => m.id === existing.id);
    if (idx >= 0) members[idx] = updated; else members.unshift(updated);
    setMembers(members);
    DB.set(MK.me, updated);
    toast('پروفایل شما به‌روز شد', 'ok');
  } else {
    const member = Object.assign({ id: mkId('m'), createdAt: new Date().toISOString() }, payload);
    members.unshift(member);
    setMembers(members);
    DB.set(MK.me, member);
    toast('ثبت‌نام انجام شد؛ پروفایل شما در فهرست اعضا است', 'ok');
  }

  e.target.reset();
  fillRegisterForm();
  setMarketTab('account');
}

async function onLogin(e) {
  e.preventDefault();

  const phone = fieldValue('loginPhone');
  const password = fieldValue('loginPassword');
  let ok = true;

  [['loginPhone', toLatin(phone).replace(/\D/g, '').length < 8],
   ['loginPassword', password.length < 4]]
    .forEach(([id, bad]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('invalid', Boolean(bad));
      if (bad) ok = false;
    });

  if (!ok) {
    toast('شماره موبایل و رمز عبور را کامل کنید', 'err');
    return;
  }

  const res = await api('/api/login', {
    method: 'POST',
    body: JSON.stringify({ phone, password })
  });

  if (!res.ok) {
    toast(apiError(res.data), 'err');
    return;
  }

  setApiToken(res.data.token);
  if (res.data.member) DB.set(MK.me, res.data.member);

  fillRegisterForm();
  await pullMarket();
  setMarketTab('account');
  renderAccount();
  toast('وارد شدید؛ پیام‌ها روی سرور است', 'ok');
}

async function onListing(e) {
  e.preventDefault();

  let ok = true;
  [['lBrand', !fieldValue('lBrand')], ['lModel', !fieldValue('lModel')], ['lPrice', !fieldValue('lPrice')]]
    .forEach(([id, bad]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('invalid', Boolean(bad));
      if (bad) ok = false;
    });

  if (!ok) {
    toast('برند، مدل و قیمت را وارد کنید', 'err');
    return;
  }

  const listingInput = {
    brand: fieldValue('lBrand'),
    model: fieldValue('lModel'),
    year: fieldValue('lYear'),
    price: fieldValue('lPrice'),
    currency: fieldValue('lCurrency') || 'AED',
    mileage: fieldValue('lMileage'),
    city: fieldValue('lCity'),
    country: fieldValue('lCountry'),
    target: fieldValue('lTarget'),
    note: fieldValue('lNote')
  };

  if (ONLINE.ready) {
    if (!apiToken()) {
      toast('برای ثبت آگهی روی سرور وارد حساب شوید', 'err');
      setMarketTab('register');
      return;
    }

    const res = await api('/api/listings', {
      method: 'POST',
      body: JSON.stringify({ listing: listingInput })
    });

    if (!res.ok) {
      toast(apiError(res.data), 'err');
      return;
    }

    e.target.reset();
    const onlineCountry = $('#lCountry');
    if (onlineCountry) onlineCountry.value = 'امارات متحده عربی';

    await pullMarket();
    toast('آگهی شما روی سرور منتشر شد', 'ok');
    return;
  }

  const me = myProfile();
  const listing = {
    id: mkId('l'),
    createdAt: new Date().toISOString(),
    memberId: me ? me.id : '',
    sellerId: me ? me.id : '',
    sellerName: me ? me.name : 'کاربر مهمان',
    brand: fieldValue('lBrand'),
    model: fieldValue('lModel'),
    year: fieldValue('lYear'),
    price: fieldValue('lPrice'),
    currency: fieldValue('lCurrency') || 'AED',
    mileage: fieldValue('lMileage'),
    city: fieldValue('lCity'),
    country: fieldValue('lCountry'),
    target: fieldValue('lTarget'),
    note: fieldValue('lNote')
  };

  const rows = getListings();
  rows.unshift(listing);
  setListings(rows);

  e.target.reset();
  const country = $('#lCountry');
  if (country) country.value = 'امارات متحده عربی';

  renderMarketPage();
  toast('آگهی شما منتشر شد', 'ok');
}

async function onRequest(e) {
  e.preventDefault();

  let ok = true;
  [['rTitle', !fieldValue('rTitle')],
   ['rDetails', !fieldValue('rDetails')],
   ['rPhone', toLatin(fieldValue('rPhone')).replace(/\D/g, '').length < 10]]
    .forEach(([id, bad]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('invalid', Boolean(bad));
      if (bad) ok = false;
    });

  if (!ok) {
    toast('عنوان، توضیح و شماره تماس را کامل کنید', 'err');
    return;
  }

  const requestInput = {
    type: fieldValue('rType') || 'buy',
    title: fieldValue('rTitle'),
    details: fieldValue('rDetails'),
    city: fieldValue('rCity'),
    phone: fieldValue('rPhone')
  };

  if (ONLINE.ready) {
    const res = await api('/api/requests', {
      method: 'POST',
      body: JSON.stringify({ request: requestInput })
    });

    if (!res.ok) {
      toast(apiError(res.data), 'err');
      return;
    }

    e.target.reset();
    await pullMarket();
    toast('درخواست شما روی سرور ثبت شد؛ اعضا می‌بینند', 'ok');
    return;
  }

  const me = myProfile();
  const request = {
    id: mkId('r'),
    createdAt: new Date().toISOString(),
    memberId: me ? me.id : '',
    type: fieldValue('rType') || 'buy',
    title: fieldValue('rTitle'),
    details: fieldValue('rDetails'),
    city: fieldValue('rCity'),
    phone: fieldValue('rPhone')
  };

  const rows = getRequests();
  rows.unshift(request);
  setRequests(rows);

  e.target.reset();
  renderMarketPage();
  toast('درخواست شما ثبت شد؛ اعضا می‌توانند پیشنهاد بدهند', 'ok');
}

function askMember(id) {
  const m = getMembers().find((x) => x.id === id);
  if (!m) return;

  setMarketTab('requests');
  const title = $('#rTitle');
  const details = $('#rDetails');
  const phone = $('#rPhone');
  const me = myProfile();

  if (title) title.value = 'درخواست به ' + m.name + ' — ' + roleOf(m.role).label;
  if (details) details.value = '';
  if (phone && me && !phone.value) phone.value = me.phone || '';

  const form = $('#requestForm');
  if (form) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (details) details.focus();

  toast('درخواست شما برای ' + m.name + ' آماده شد؛ توضیح را بنویسید', 'ok');
}

function askListing(id) {
  const l = getListings().find((x) => x.id === id);
  if (!l) return;

  setMarketTab('requests');
  const title = $('#rTitle');
  const details = $('#rDetails');
  const me = myProfile();
  const phone = $('#rPhone');

  if (title) title.value = 'خرید ' + [l.brand, l.model].filter(Boolean).join(' ') + ' از ' + (l.sellerName || 'عضو شبکه');
  if (details) details.value = 'قیمت اعلامی: ' + (l.price ? money(num(l.price)) + ' ' + (l.currency || 'AED') : 'استعلام') + ' — ' + (l.city || '');
  if (phone && me && !phone.value) phone.value = me.phone || '';

  const form = $('#requestForm');
  if (form) form.scrollIntoView({ behavior: 'smooth', block: 'center' });

  toast('درخواست خرید آماده شد؛ شماره تماس را وارد و ارسال کنید', 'ok');
}

function startOrderFromListing(id) {
  const l = getListings().find((x) => x.id === id);
  if (!l) return;

  resetWizard();

  const setInput = (fid, val) => {
    const el = document.getElementById(fid);
    if (el && val) el.value = val;
  };
  const setSelect = (fid, val) => {
    const el = document.getElementById(fid);
    if (!el || !val) return;
    const match = Array.from(el.options).find((o) => o.value === val || o.textContent.trim() === val);
    if (match) el.value = match.value;
  };

  setSelect('make', l.brand);
  setInput('model', l.model);
  setInput('year', toLatin(l.year || '').replace(/\D/g, ''));
  setInput('mileage', toLatin(l.mileage || '').replace(/\D/g, ''));
  setSelect('originCountry', 'امارات متحده عربی');
  setInput('originCity', l.city);
  setSelect('shippingMethod', 'کشتی رو-رو (RoRo)');
  setSelect('destPort', 'بندرعباس (شهید رجایی)');
  setSelect('destCustoms', 'گمرک بندرعباس');
  setInput('plateNote', [l.brand, l.model].filter(Boolean).join(' ') + ' از ' + (l.sellerName || 'عرضه‌کننده') + ' — پلاک هدف: ' + (l.target || 'ملی'));

  if (location.hash !== '#/order') location.hash = '#/order';
  setStep(1);

  toast('اطلاعات خودرو پر شد؛ مشخصات مشتری را کامل کنید', 'ok');
}

async function deleteMemberOwned(id, kind) {
  if (kind === 'listing') {
    if (!window.confirm('این آگهی حذف شود؟')) return;
    if (ONLINE.ready) {
      const res = await api('/api/listings/' + encodeURIComponent(id), { method: 'DELETE' });
      if (!res.ok) { toast(apiError(res.data), 'err'); return; }
      await pullMarket();
    } else {
      setListings(getListings().filter((l) => l.id !== id));
    }
  } else {
    if (!window.confirm('این درخواست حذف شود؟')) return;
    if (ONLINE.ready) {
      const res = await api('/api/requests/' + encodeURIComponent(id), { method: 'DELETE' });
      if (!res.ok) { toast(apiError(res.data), 'err'); return; }
      await pullMarket();
    } else {
      setRequests(getRequests().filter((r) => r.id !== id));
    }
  }

  renderMarketPage();
  toast('حذف شد', 'ok');
}

async function logoutMember() {
  const me = myProfile();
  if (!me) return;
  if (!window.confirm('از حساب عضو خارج می‌شوید؟ پروفایل از فهرست اعضا برداشته می‌شود.')) return;

  if (ONLINE.ready) {
    await api('/api/logout', { method: 'POST' });
    setApiToken('');
    DB.del(MK.me);

    const onlineForm = $('#registerForm');
    if (onlineForm) onlineForm.reset();
    fillRegisterForm();
    await pullMarket();
    setMarketTab('directory');
    toast('از حساب خارج شدید؛ پروفایل روی سرور باقی است', 'ok');
    return;
  }

  setMembers(getMembers().filter((m) => m.id !== me.id));
  DB.del(MK.me);

  const form = $('#registerForm');
  if (form) form.reset();
  fillRegisterForm();
  setMarketTab('directory');
  toast('از حساب خارج شدید', 'ok');
}

function onMarketClick(e) {
  const t = e.target instanceof Element ? e.target : null;
  if (!t || !t.closest) return;

  const go = t.closest('[data-goto-tab]');
  if (go) {
    if (location.hash !== '#/market') location.hash = '#/market';
    setMarketTab(go.dataset.gotoTab);
    return;
  }

  const chip = t.closest('[data-role]');
  if (chip) {
    market.role = chip.dataset.role || '';
    renderMembers();
    return;
  }

  const ask = t.closest('[data-ask]');
  if (ask && ask.dataset.ask) {
    askMember(ask.dataset.ask);
    return;
  }

  const askListingBtn = t.closest('[data-ask-listing]');
  if (askListingBtn) {
    askListing(askListingBtn.dataset.askListing);
    return;
  }

  const orderBtn = t.closest('[data-order-listing]');
  if (orderBtn) {
    startOrderFromListing(orderBtn.dataset.orderListing);
    return;
  }

  const delListingBtn = t.closest('[data-del-listing]');
  if (delListingBtn) {
    deleteMemberOwned(delListingBtn.dataset.delListing, 'listing');
    return;
  }

  const delRequestBtn = t.closest('[data-del-request]');
  if (delRequestBtn) {
    deleteMemberOwned(delRequestBtn.dataset.delRequest, 'request');
    return;
  }

  const messageBtn = t.closest('[data-message]');
  if (messageBtn) {
    openThreadWith(messageBtn.dataset.message);
    return;
  }

  const threadBtn = t.closest('[data-thread]');
  if (threadBtn) {
    market.thread = threadBtn.dataset.thread;
    setMarketTab('inbox');
    return;
  }

  const verifyBtn = t.closest('[data-verify-request]');
  if (verifyBtn) {
    requestLicenseReview();
    return;
  }

  const approveBtn = t.closest('[data-approve]');
  if (approveBtn) {
    setLicenseStatus(approveBtn.dataset.approve, 'verified');
    return;
  }

  const rejectBtn = t.closest('[data-reject]');
  if (rejectBtn) {
    setLicenseStatus(rejectBtn.dataset.reject, 'rejected');
    return;
  }

  const delMemberBtn = t.closest('[data-del-member]');
  if (delMemberBtn) {
    removeMember(delMemberBtn.dataset.delMember);
    return;
  }

  const out = t.closest('[data-logout]');
  if (out) logoutMember();
}

let inboxTimer = null;

function startInboxPoll() {
  if (inboxTimer) return;

  inboxTimer = setInterval(async () => {
    if (!ONLINE.ready || !apiToken()) return;
    if (market.tab !== 'inbox') return;
    if (document.hidden) return;

    const typing = document.activeElement && document.activeElement.id === 'messageText';
    if (typing) return;

    const ok = await pullThreads();
    if (ok) renderInbox();
  }, 8000);
}

function initMarket() {
  ensureMarket();
  renderAdminMembers();

  const roleSel = $('#mRole');
  if (roleSel) {
    roleSel.innerHTML = '<option value="">انتخاب کنید…</option>' +
      ROLES.map((r) => `<option value="${r.key}">${esc(r.label)}</option>`).join('');
  }

  const countrySel = $('#mCountry');
  if (countrySel) {
    countrySel.innerHTML = '<option value="">انتخاب کنید…</option>' +
      COUNTRIES.map((c) => `<option>${esc(c)}</option>`).join('');
  }

  $$('#marketTabs .tab').forEach((btn) => {
    btn.addEventListener('click', () => setMarketTab(btn.dataset.tab));
  });

  const search = $('#marketSearch');
  if (search) {
    search.addEventListener('input', () => {
      market.q = search.value.trim();
      renderMembers();
    });
  }

  const clearBtn = $('#marketClearFilters');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      market.q = '';
      market.role = '';
      if (search) search.value = '';
      renderMembers();
    });
  }

  const regForm = $('#registerForm');
  if (regForm) regForm.addEventListener('submit', onRegister);

  const listForm = $('#listingForm');
  if (listForm) listForm.addEventListener('submit', onListing);

  const reqForm = $('#requestForm');
  if (reqForm) reqForm.addEventListener('submit', onRequest);

  document.addEventListener('click', onMarketClick);

  fillRegisterForm();
  renderMarketPage();
  renderOnlineState();
  startInboxPoll();
  bootOnline();
}

/* ==================== مسیریابی ==================== */
const ROUTES = ['home', 'order', 'plates', 'market', 'route', 'track', 'marketing', 'about', 'admin'];

function navigate() {
  const raw = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
  const name = ROUTES.indexOf(raw) >= 0 ? raw : 'home';

  $$('.view').forEach((view) => view.classList.toggle('active', view.id === 'view-' + name));
  $$('#mainNav a').forEach((a) => {
    a.classList.toggle('active', a.getAttribute('href') === '#/' + name);
  });

  document.body.classList.remove('nav-open');
  const toggle = $('#navToggle');
  if (toggle) toggle.setAttribute('aria-expanded', 'false');

  if (name === 'admin') renderAdmin();
  if (name === 'market') renderMarketPage();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ==================== راه‌اندازی ==================== */
function init() {
  renderPlates();
  renderFaq();
  renderRoute();
  renderDocs();
  renderMarket();
  initWizard();
  initTrack();
  initEstimator();
  initContact();
  initAdmin();
  initCopy();
  initNav();
  initMarket();

  window.addEventListener('hashchange', navigate);
  if (!location.hash) location.replace('#/home');
  navigate();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
