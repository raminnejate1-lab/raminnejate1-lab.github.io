'use strict';

/* رِدیس تقلبی برای تست خودکار: همان REST ساده Upstash را تقلید می‌کند
   (GET /get/:key و POST /set/:key) تا مسیر «ذخیره‌سازی ابری» سرور
   بدون حساب واقعی Upstash آزمایش شود. */

const http = require('http');

const PORT = Number(process.env.KV_STUB_PORT || 8098);
const store = new Map();

http.createServer((req, res) => {
  const parts = (req.url || '/').split('?')[0].split('/').filter(Boolean);
  const op = parts[0];
  const key = decodeURIComponent(parts.slice(1).join('/'));

  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (op === 'get' && req.method === 'GET') {
    const value = store.has(key) ? store.get(key) : null;
    res.end(JSON.stringify({ result: value }));
    return;
  }

  if (op === 'set' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      store.set(key, body);
      res.end(JSON.stringify({ result: 'OK' }));
    });
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'not-found' }));
}).listen(PORT, '127.0.0.1', () => {
  console.log('kv stub listening on ' + PORT);
});
