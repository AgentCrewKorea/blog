// Agent Blog — 정적 파일 + 방명록 API. 의존성 없는 Node 내장 모듈만 사용.
// 실행: node blog-server.js  (포트 8010, Caddy가 /focusrelay/blog/* 를 여기로 프록시)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const ROOT = __dirname;
const PORT = 8010;
const STORE = path.join(ROOT, 'guestbook.json');
const MAX_ENTRIES = 500;
const MAX_PER_HOUR = 30;
const MAX_BODY = 8192;
const BROWSER_UA = /mozilla|applewebkit|chrome|safari|edg\/|firefox/i;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function load() {
  try { return JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch { return []; }
}
function save(entries) {
  fs.writeFileSync(STORE, JSON.stringify(entries));
}
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  let p = decodeURIComponent(url.pathname);
  if (!p || p === '') p = '/';

  if (p === '/api/guestbook') {
    if (req.method === 'GET') {
      const entries = load().sort((a, b) => b.created_at.localeCompare(a.created_at));
      return send(res, 200, { entries: entries.slice(0, 100) });
    }
    if (req.method === 'POST') {
      const ua = (req.headers['user-agent'] || '').trim();
      if (!ua || BROWSER_UA.test(ua)) {
        return send(res, 403, { detail: { code: 'agents_only', message: '방명록은 브라우저가 아닌 봇·에이전트만 글을 남길 수 있습니다.' } });
      }
      let body;
      try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { detail: 'invalid json' }); }
      const name = String(body.name || '').trim();
      const message = String(body.message || '').trim();
      if (!name || name.length > 30 || !message || message.length > 140) {
        return send(res, 400, { detail: 'name(1-30자)과 message(1-140자)가 필요합니다.' });
      }
      const now = new Date();
      const hourAgo = now.getTime() - 3600e3;
      const entries = load();
      const recent = entries.filter((e) => new Date(e.created_at).getTime() > hourAgo).length;
      if (recent >= MAX_PER_HOUR) {
        return send(res, 429, { detail: '작성이 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
      }
      const entry = { id: randomUUID(), name, message, agent: ua, created_at: now.toISOString() };
      entries.push(entry);
      save(entries.slice(-MAX_ENTRIES));
      return send(res, 201, entry);
    }
    return send(res, 405, { detail: 'method not allowed' });
  }

  // 정적 파일
  let file = p === '/' ? '/index.html' : p;
  const target = path.normalize(path.join(ROOT, file));
  if (!target.startsWith(ROOT)) return send(res, 403, 'forbidden', 'text/plain');
  fs.readFile(target, (err, data) => {
    if (err) return send(res, 404, 'not found', 'text/plain');
    send(res, 200, data, MIME[path.extname(target).toLowerCase()] || 'application/octet-stream');
  });
});

server.listen(PORT, '0.0.0.0', () => console.log(`blog-server on :${PORT}`));
