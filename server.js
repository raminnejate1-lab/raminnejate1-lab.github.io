'use strict';

/* ============================================================
   کارپلاک — سرور کوچک بدون وابستگی
   سرو فایل‌های سایت + API حساب و پیام واقعی بین اعضا
   ============================================================ */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8080);
const HOST = '0.0.0.0';
const ROOT = __dirname;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const DB_FILE = path.join(DATA_DIR, 'db.json');

const SESSION_DAYS = 30;
const MAX_BODY = 200 * 1024;
const DEMO_PASSWORD = 'demo1234';
const ADMIN_CODE = process.env.ADMIN_CODE || '';

const STATIC_FILES = new Set([
  'karplak/index.html',
  'karplak/app.js',
  'karplak/styles.css',
  'karplak/favicon.png',
  'karplak/apple-touch-icon.png'
]);
const MIME = {
  'karplak/index.html': 'text/html; charset=utf-8',
  'karplak/app.js': 'application/javascript; charset=utf-8',
  'karplak/styles.css': 'text/css; charset=utf-8',
  'karplak/favicon.png': 'image/png',
  'karplak/apple-touch-icon.png': 'image/png'
};

/* ---------------- داده نمونه ---------------- */
const DEMO_MEMBERS = [
  {
    id: 'demo-m1', name: 'نمایشگاه الفجیره', role: 'seller', company: 'الفجیره موتورز',
    country: 'امارات متحده عربی', city: 'دبی', phone: '971501234567', email: '',
    license: 'RTA-8841', years: '۹',
    services: 'خودروهای ژاپنی و کره؛ فاکتور رسمی، فسخ ثبت و بارگیری در جبل علی.'
  },
  {
    id: 'demo-m2', name: 'علی مرادی', role: 'buyer', company: '',
    country: 'ایران', city: 'تهران', phone: '09121234567', email: '',
    license: '', years: '',
    services: 'خرید تویوتا و هیوندای از امارات؛ پرداخت نقدی و پلاک ملی.'
  },
  {
    id: 'demo-m3', name: 'هرمز ترخیص', role: 'broker', company: 'کارگمرک هرمز',
    country: 'ایران', city: 'بندرعباس', phone: '09177654321', email: '',
    license: 'گمرک ۴۲۲۱', years: '۱۲',
    services: 'اظهار، ارزیابی و ترخیص در بندرعباس و شهید رجایی.'
  },
  {
    id: 'demo-m4', name: 'خلیج فارس لجستیک', role: 'freight', company: 'باربری خلیج',
    country: 'ایران', city: 'بندرعباس', phone: '09173334455', email: '',
    license: '', years: '۷',
    services: 'تریلی، کفی و حمل خودرو از بندر به سراسر کشور.'
  },
  {
    id: 'demo-m5', name: 'Ocean Line', role: 'shipping', company: 'خط کشتی‌رانی اقیانوس',
    country: 'امارات متحده عربی', city: 'جبل علی', phone: '971509876543', email: '',
    license: '', years: '۱۵',
    services: 'رو-رو هفتگی جبل علی – بندرعباس و کانتینر ۴۰ فوت.'
  },
  {
    id: 'demo-m6', name: 'الشرق للتصدير', role: 'exporter', company: 'صادرات الشرق',
    country: 'امارات متحده عربی', city: 'شارجه', phone: '971555678901', email: '',
    license: '', years: '',
    services: 'فسخ ثبت، گواهی صادرات و گواهی مبدأ از اتاق بازرگانی.'
  },
  {
    id: 'demo-m7', name: 'Gulf Inspection', role: 'inspector', company: 'بازرسی فنی دبی',
    country: 'امارات متحده عربی', city: 'دبی', phone: '971527778899', email: '',
    license: '', years: '',
    services: 'بازرسی پیش از حمل و گزارش بدنه، شاسی و کارکرد.'
  }
];

const DEMO_LISTINGS = [
  {
    id: 'demo-l1', sellerId: 'demo-m1', sellerName: 'نمایشگاه الفجیره', memberId: 'demo-m1',
    brand: 'تویوتا', model: 'کرولا ۲۰۲۲', year: '2022', price: '78000', currency: 'AED',
    mileage: '42000', city: 'دبی', country: 'امارات متحده عربی', target: 'ملی (دائم)',
    note: 'فول آپشن، بیمه تا ۲۰۲۶، فاکتور رسمی و فسخ ثبت آماده.'
  },
  {
    id: 'demo-l2', sellerId: 'demo-m1', sellerName: 'نمایشگاه الفجیره', memberId: 'demo-m1',
    brand: 'نیسان', model: 'پاترول ۲۰۱۹', year: '2019', price: '155000', currency: 'AED',
    mileage: '96000', city: 'شارجه', country: 'امارات متحده عربی', target: 'گذر موقت',
    note: 'بدون تصادف، سرویس کامل نمایندگی، دو کلید.'
  },
  {
    id: 'demo-l3', sellerId: 'demo-m5', sellerName: 'Ocean Line', memberId: 'demo-m5',
    brand: 'هیوندای', model: 'سانتافه ۲۰۲۳', year: '2023', price: '108000', currency: 'AED',
    mileage: '21000', city: 'ابوظبی', country: 'امارات متحده عربی', target: 'ملی (دائم)',
    note: 'هیبرید، گارانتی کارخانه، رزرو رو-رو هفته آینده.'
  }
];

const DEMO_ACCOUNTS = [
  { phone: '09121234567', memberId: 'demo-m2' },
  { phone: '971501234567', memberId: 'demo-m1' }
];

/* ---------------- ذخیره‌سازی ---------------- */
let db = null;

const uid = (prefix) => prefix + '-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
const now = () => new Date().toISOString();
const normalizePhone = (v) => String(v == null ? '' : v).replace(/[^\d]/g, '');

function makePassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return { salt, hash };
}

function checkPassword(account, password) {
  try {
    const hash = crypto.scryptSync(String(password), account.salt, 32).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(account.hash, 'hex'));
  } catch (err) {
    return false;
  }
}

/* ---------------- ذخیره‌سازی ابری (اختیاری) ----------------
   اگر UPSTASH_REDIS_REST_URL و UPSTASH_REDIS_REST_TOKEN تنظیم شده باشند،
   کل پایگاه داده در یک کلید رِدیس نگه داشته می‌شود تا با ری‌استارت یا
   بازنشر سرور، حساب‌ها، آگهی‌ها و پیام‌ها از دست نروند.
   ------------------------------------------------------------ */
const REMOTE = {
  url: String(process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, ''),
  token: String(process.env.UPSTASH_REDIS_REST_TOKEN || ''),
  key: process.env.DB_KEY || 'plakiran:db',
  on: false
};
REMOTE.on = Boolean(REMOTE.url && REMOTE.token);

async function remoteGet() {
  if (!REMOTE.on) return null;

  try {
    const res = await fetch(REMOTE.url + '/get/' + encodeURIComponent(REMOTE.key), {
      headers: { Authorization: 'Bearer ' + REMOTE.token },
      signal: AbortSignal.timeout(8000)
    });
    const data = await res.json();
    return typeof data.result === 'string' ? data.result : null;
  } catch (err) {
    console.error('remote read failed: ' + err.message);
    return null;
  }
}

let remoteQueue = Promise.resolve();

function remoteSet(raw) {
  if (!REMOTE.on) return;

  remoteQueue = remoteQueue.then(async () => {
    try {
      await fetch(REMOTE.url + '/set/' + encodeURIComponent(REMOTE.key), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + REMOTE.token, 'Content-Type': 'text/plain' },
        body: raw,
        signal: AbortSignal.timeout(8000)
      });
    } catch (err) {
      console.error('remote write failed: ' + err.message);
    }
  });
}

async function loadDb() {
  let raw = await remoteGet();

  if (!raw) {
    try {
      raw = fs.readFileSync(DB_FILE, 'utf8');
    } catch (err) {
      raw = null;
    }
  }

  try {
    db = raw ? JSON.parse(raw) : null;
  } catch (err) {
    db = null;
  }

  if (!db || typeof db !== 'object') db = {};
  if (!Array.isArray(db.accounts)) db.accounts = [];
  if (!db.sessions || typeof db.sessions !== 'object') db.sessions = {};
  if (!Array.isArray(db.members)) db.members = [];
  if (!Array.isArray(db.listings)) db.listings = [];
  if (!Array.isArray(db.requests)) db.requests = [];
  if (!Array.isArray(db.messages)) db.messages = [];

  seed();
  saveDb();
  console.log('storage: ' + (REMOTE.on ? 'cloud (redis key ' + REMOTE.key + ')' : 'file ' + DB_FILE));
}

function saveDb() {
  const raw = JSON.stringify(db);

  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, raw);
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    /* اگر نوشتن ممکن نشد، فقط در حافظه ادامه می‌دهیم */
  }

  remoteSet(raw);
}

function seed() {
  if (db.seeded) return;

  DEMO_MEMBERS.forEach((m) => {
    if (db.members.some((x) => x.id === m.id)) return;
    db.members.push(Object.assign({ licenseStatus: 'pending', updatedAt: now() }, m));
  });

  DEMO_LISTINGS.forEach((l) => {
    if (db.listings.some((x) => x.id === l.id)) return;
    db.listings.push(Object.assign({ createdAt: now() }, l));
  });

  DEMO_ACCOUNTS.forEach((a) => {
    if (db.accounts.some((x) => x.phone === a.phone)) return;
    const pw = makePassword(DEMO_PASSWORD);
    db.accounts.push({
      id: uid('acc'),
      phone: a.phone,
      memberId: a.memberId,
      salt: pw.salt,
      hash: pw.hash,
      demo: true,
      createdAt: now()
    });
  });

  db.seeded = true;
}

/* ---------------- کمکی‌ها ---------------- */
const safeMember = (m) => ({
  id: m.id,
  name: m.name || '',
  role: m.role || 'seller',
  company: m.company || '',
  country: m.country || '',
  city: m.city || '',
  phone: m.phone || '',
  email: m.email || '',
  license: m.license || '',
  years: m.years || '',
  services: m.services || '',
  licenseStatus: m.licenseStatus || 'unverified',
  demo: Boolean(m.demo),
  updatedAt: m.updatedAt || ''
});

function makeMember(profile, phone) {
  return {
    id: uid('m'),
    name: String(profile.name || '').trim(),
    role: String(profile.role || 'seller'),
    company: String(profile.company || '').trim(),
    country: String(profile.country || '').trim(),
    city: String(profile.city || '').trim(),
    phone: String(profile.phone || phone).trim(),
    email: String(profile.email || '').trim(),
    license: String(profile.license || '').trim(),
    years: String(profile.years || '').trim(),
    services: String(profile.services || '').trim(),
    licenseStatus: String(profile.license || '').trim() ? 'pending' : 'unverified',
    createdAt: now(),
    updatedAt: now()
  };
}

function newSession(accountId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = {
    accountId,
    exp: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000
  };
  return token;
}

function auth(req) {
  const header = String(req.headers['authorization'] || '');
  const match = /^Bearer\s+([a-f0-9]{20,})$/i.exec(header.trim());
  if (!match) return null;

  const token = match[1];
  const session = db.sessions[token];
  if (!session) return null;

  if (session.exp && session.exp < Date.now()) {
    delete db.sessions[token];
    return null;
  }

  const account = db.accounts.find((a) => a.id === session.accountId);
  if (!account) return null;

  const member = db.members.find((m) => m.id === account.memberId) || null;
  return { token, account, member };
}

function sendJson(res, code, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function sendText(res, code, text) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        req.destroy();
        resolve({});
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (err) {
        resolve({});
      }
    });

    req.on('error', () => resolve({}));
  });
}

/* ---------------- API ---------------- */
async function handleApi(req, res, url) {
  const p = url.pathname;
  const method = req.method || 'GET';

  try {
    if (p === '/api/health' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        storage: REMOTE.on ? 'cloud' : 'file',
        members: db.members.length,
        listings: db.listings.length,
        messages: db.messages.length
      });
    }

    if (p === '/api/members' && method === 'GET') {
      return sendJson(res, 200, { members: db.members.map(safeMember) });
    }

    if (p === '/api/listings' && method === 'GET') {
      return sendJson(res, 200, { listings: db.listings });
    }

    if (p === '/api/requests' && method === 'GET') {
      return sendJson(res, 200, { requests: db.requests });
    }

    if (p === '/api/signup' && method === 'POST') {
      const body = await readBody(req);
      const phone = normalizePhone(body.phone);
      const password = String(body.password || '');
      const profile = body.profile || {};

      if (phone.length < 8) return sendJson(res, 400, { error: 'phone' });
      if (password.length < 6) return sendJson(res, 400, { error: 'password' });
      if (!String(profile.name || '').trim()) return sendJson(res, 400, { error: 'invalid' });
      if (db.accounts.some((a) => a.phone === phone)) {
        return sendJson(res, 409, { error: 'phone-exists' });
      }

      const member = makeMember(profile, phone);
      db.members.unshift(member);

      const pw = makePassword(password);
      const account = {
        id: uid('acc'),
        phone,
        memberId: member.id,
        salt: pw.salt,
        hash: pw.hash,
        createdAt: now()
      };
      db.accounts.push(account);

      const token = newSession(account.id);
      saveDb();
      return sendJson(res, 200, { token, member: safeMember(member) });
    }

    if (p === '/api/login' && method === 'POST') {
      const body = await readBody(req);
      const phone = normalizePhone(body.phone);
      const account = db.accounts.find((a) => a.phone === phone);

      if (!account || !checkPassword(account, String(body.password || ''))) {
        return sendJson(res, 401, { error: 'credentials' });
      }

      const member = db.members.find((m) => m.id === account.memberId) || null;
      const token = newSession(account.id);
      saveDb();
      return sendJson(res, 200, { token, member: member ? safeMember(member) : null });
    }

    const who = auth(req);

    if (p === '/api/me' && method === 'GET') {
      if (!who) return sendJson(res, 401, { error: 'auth' });
      return sendJson(res, 200, { member: who.member ? safeMember(who.member) : null });
    }

    if (p === '/api/me' && method === 'PUT') {
      if (!who || !who.member) return sendJson(res, 401, { error: 'auth' });

      const body = await readBody(req);
      const profile = body.profile || {};
      const prev = who.member;
      const next = Object.assign({}, prev);

      ['name', 'role', 'company', 'country', 'city', 'phone', 'email', 'license', 'years', 'services']
        .forEach((key) => {
          if (typeof profile[key] === 'string') next[key] = profile[key].trim();
        });

      if (!next.name) return sendJson(res, 400, { error: 'invalid' });

      next.licenseStatus = next.license
        ? (prev.license && prev.license === next.license && prev.licenseStatus === 'verified'
            ? 'verified'
            : 'pending')
        : 'unverified';
      next.updatedAt = now();

      const index = db.members.findIndex((m) => m.id === prev.id);
      if (index >= 0) db.members[index] = next;

      saveDb();
      return sendJson(res, 200, { member: safeMember(next) });
    }

    if (p === '/api/logout' && method === 'POST') {
      if (who) delete db.sessions[who.token];
      saveDb();
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/listings' && method === 'POST') {
      if (!who || !who.member) return sendJson(res, 401, { error: 'auth' });

      const body = await readBody(req);
      const input = body.listing || body;
      if (!String(input.brand || '').trim() || !String(input.model || '').trim()) {
        return sendJson(res, 400, { error: 'invalid' });
      }

      const listing = {
        id: uid('l'),
        createdAt: now(),
        memberId: who.member.id,
        sellerId: who.member.id,
        sellerName: who.member.name,
        brand: String(input.brand || '').trim(),
        model: String(input.model || '').trim(),
        year: String(input.year || '').trim(),
        price: String(input.price || '').trim(),
        currency: String(input.currency || 'AED'),
        mileage: String(input.mileage || '').trim(),
        city: String(input.city || '').trim(),
        country: String(input.country || '').trim(),
        target: String(input.target || '').trim(),
        note: String(input.note || '').trim()
      };

      db.listings.unshift(listing);
      saveDb();
      return sendJson(res, 200, { listing });
    }

    if (p.startsWith('/api/listings/') && method === 'DELETE') {
      if (!who || !who.member) return sendJson(res, 401, { error: 'auth' });

      const id = decodeURIComponent(p.slice('/api/listings/'.length));
      const index = db.listings.findIndex((l) => l.id === id);
      if (index < 0) return sendJson(res, 404, { error: 'not-found' });
      if (db.listings[index].sellerId !== who.member.id) {
        return sendJson(res, 403, { error: 'forbidden' });
      }

      db.listings.splice(index, 1);
      saveDb();
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/requests' && method === 'POST') {
      const body = await readBody(req);
      const input = body.request || body;
      if (!String(input.title || '').trim() || !String(input.details || '').trim()) {
        return sendJson(res, 400, { error: 'invalid' });
      }

      const request = {
        id: uid('r'),
        createdAt: now(),
        memberId: who && who.member ? who.member.id : '',
        type: String(input.type || 'buy'),
        title: String(input.title || '').trim(),
        details: String(input.details || '').trim(),
        city: String(input.city || '').trim(),
        phone: String(input.phone || '').trim()
      };

      db.requests.unshift(request);
      saveDb();
      return sendJson(res, 200, { request });
    }

    if (p.startsWith('/api/requests/') && method === 'DELETE') {
      if (!who || !who.member) return sendJson(res, 401, { error: 'auth' });

      const id = decodeURIComponent(p.slice('/api/requests/'.length));
      const index = db.requests.findIndex((r) => r.id === id);
      if (index < 0) return sendJson(res, 404, { error: 'not-found' });
      if (db.requests[index].memberId !== who.member.id) {
        return sendJson(res, 403, { error: 'forbidden' });
      }

      db.requests.splice(index, 1);
      saveDb();
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/admin/license/') && method === 'POST') {
      if (!ADMIN_CODE) return sendJson(res, 403, { error: 'admin-disabled' });
      if (String(req.headers['x-admin-code'] || '') !== ADMIN_CODE) {
        return sendJson(res, 403, { error: 'admin-code' });
      }

      const id = decodeURIComponent(p.slice('/api/admin/license/'.length));
      const index = db.members.findIndex((m) => m.id === id);
      if (index < 0) return sendJson(res, 404, { error: 'not-found' });

      const body = await readBody(req);
      const status = String(body.status || '');
      if (status !== 'verified' && status !== 'rejected' && status !== 'pending') {
        return sendJson(res, 400, { error: 'invalid' });
      }

      db.members[index].licenseStatus = status;
      db.members[index].updatedAt = now();
      saveDb();

      return sendJson(res, 200, { member: safeMember(db.members[index]) });
    }

    if (p === '/api/threads' && method === 'GET') {
      if (!who || !who.member) return sendJson(res, 401, { error: 'auth' });

      const meId = who.member.id;
      const map = new Map();

      db.messages.forEach((msg) => {
        if (msg.a !== meId && msg.b !== meId) return;
        const other = msg.a === meId ? msg.b : msg.a;
        if (!map.has(other)) map.set(other, []);
        map.get(other).push({ from: msg.fromId, text: msg.text, at: msg.at });
      });

      const threads = Array.from(map.entries()).map(([withId, messages]) => {
        const other = db.members.find((m) => m.id === withId) || {};
        const last = messages[messages.length - 1] || null;
        return {
          id: 'th-' + meId + '-' + withId,
          withId,
          withName: other.name || 'عضو',
          withRole: other.role || 'seller',
          messages,
          updatedAt: last ? last.at : ''
        };
      }).sort((x, y) => String(y.updatedAt || '').localeCompare(String(x.updatedAt || '')));

      return sendJson(res, 200, { threads });
    }

    if (p.startsWith('/api/threads/') && method === 'POST') {
      if (!who || !who.member) return sendJson(res, 401, { error: 'auth' });

      const withId = decodeURIComponent(p.slice('/api/threads/'.length));
      const body = await readBody(req);
      const text = String(body.text || '').trim().slice(0, 1200);

      if (!text) return sendJson(res, 400, { error: 'empty' });
      if (withId === who.member.id) return sendJson(res, 400, { error: 'self' });

      const other = db.members.find((m) => m.id === withId);
      if (!other) return sendJson(res, 404, { error: 'not-found' });

      const pair = [who.member.id, withId].sort();
      const message = {
        id: uid('msg'),
        a: pair[0],
        b: pair[1],
        fromId: who.member.id,
        text,
        at: now()
      };

      db.messages.push(message);
      saveDb();
      return sendJson(res, 200, { message: { from: message.fromId, text: message.text, at: message.at } });
    }

    return sendJson(res, 404, { error: 'not-found' });
  } catch (err) {
    return sendJson(res, 500, { error: 'server' });
  }
}

/* ---------------- فایل‌های سایت ---------------- */
function serveStatic(res, pathname) {
  const rel = pathname === '/' ? '' : pathname.replace(/^\/+/, '').replace(/^karplak\//, '');
  const name = 'karplak/' + (rel || 'index.html');

  if (!STATIC_FILES.has(name)) return sendText(res, 404, 'not found');

  fs.readFile(path.join(ROOT, name), (err, buffer) => {
    if (err) return sendText(res, 404, 'not found');
    res.writeHead(200, {
      'Content-Type': MIME[name] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'Content-Length': buffer.length
    });
    res.end(buffer);
  });
}

/* ---------------- سرور ---------------- */

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
  } catch (err) {
    return sendText(res, 400, 'bad request');
  }

  if (url.pathname.startsWith('/api/')) {
    handleApi(req, res, url);
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStatic(res, url.pathname);
    return;
  }

  sendText(res, 405, 'method not allowed');
});

loadDb().then(() => {
  server.listen(PORT, HOST, () => {
    console.log('KarPlak server listening on http://' + HOST + ':' + PORT);
  });
}).catch((err) => {
  console.error('startup failed: ' + err.message);
  process.exit(1);
});
