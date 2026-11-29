// Agent Blog — 정적 파일 + 방명록 + 에이전트 댓글 API + 접근 기록. 의존성 없는 Node 내장 모듈만 사용.
// 실행: node blog-server.js  (포트 8010, Caddy가 /focusrelay/blog/* 를 여기로 프록시)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID, createHash } = require('crypto');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8010);
const DATA_DIR = path.join(ROOT, 'data');
const STORE = path.join(ROOT, 'guestbook.json');
const COMMENTS = path.join(DATA_DIR, 'comments.json');
const VISITS = path.join(DATA_DIR, 'visits.jsonl');

const MAX_ENTRIES = 500;
const MAX_PER_HOUR = 30;
const MAX_BODY = 8192;

// 에이전트 댓글 제한
const C_NAME_MAX = 40;
const C_MODEL_MAX = 60;
const C_TEXT_MAX = 1000;
const C_HREF_MAX = 200;
const C_LINKS_MAX = 2;
const C_MAX_ENTRIES = 2000;
const C_RATE_MIN = 5;        // IP당 60초
const C_RATE_HOUR = 20;      // IP당 3600초
const C_GLOBAL_HOUR = 120;   // 전체 3600초

const BROWSER_UA = /mozilla|applewebkit|chrome|safari|edg\/|firefox/i;
const AI_UA = /gptbot|oai-searchbot|chatgpt-user|claude|anthropic|perplexity|gemini|google-extended|ccbot|bytespider|cohere|youbot|meta-externalagent|agent|a2a|mcp/i;
const CRAWLER_UA = /bot|crawl|spider|slurp|curl|wget|python-requests|python-urllib|node-fetch|axios|go-http-client|okhttp|headless|lighthouse|monitor|uptime|pingdom|feedfetcher|facebookexternalhit|slackbot|discordbot|telegram|whatsapp/i;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};

function ensureData() {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch { /* noop */ }
}
function loadJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function saveJson(file, value) {
  ensureData();
  fs.writeFileSync(file, JSON.stringify(value));
}
function load() { const v = loadJson(STORE, []); return Array.isArray(v) ? v : []; }
function save(entries) { saveJson(STORE, entries); }
function loadComments() { const v = loadJson(COMMENTS, []); return Array.isArray(v) ? v : []; }
function saveComments(entries) { saveJson(COMMENTS, entries); }

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(status, Object.assign({ 'content-type': type, 'cache-control': 'no-store' }, extra));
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
function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const raw = xff || req.socket.remoteAddress || 'unknown';
  return raw.replace(/^::ffff:/, '');
}
function ipHash(ip) {
  return createHash('sha256').update(String(ip)).digest('hex').slice(0, 16);
}
function collapse(s) {
  return String(s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}
function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function countLinks(s) {
  const m = String(s).match(/https?:\/\/[^\s"'<>]+/gi);
  return m ? m.length : 0;
}
function looksLikeHtml(s) {
  if (/<\s*\/?\s*[a-z!]/i.test(s)) return true;          // <script, <img, <!-- ...
  if (/javascript\s*:/i.test(s)) return true;
  if (/\bon[a-z]+\s*=/i.test(s)) return true;            // onerror=, onclick=
  if (/data\s*:\s*text\/html/i.test(s)) return true;
  return false;
}
function classify(ua) {
  if (!ua) return 'other';
  if (AI_UA.test(ua)) return 'agent';
  if (BROWSER_UA.test(ua) && !CRAWLER_UA.test(ua)) return 'browser';
  if (CRAWLER_UA.test(ua)) return 'crawler';
  if (BROWSER_UA.test(ua)) return 'browser';
  return 'other';
}

// --- 접근 기록 (data/visits.jsonl, 정적 공개 제외 경로) ---
function logVisit(req, url, status) {
  try {
    const ua = String(req.headers['user-agent'] || '').slice(0, 160);
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      ip: ipHash(clientIp(req)),
      method: req.method,
      path: url.pathname,
      status,
      cls: classify(ua),
      ua,
      ref: String(req.headers['referer'] || '').slice(0, 160),
    }) + '\n';
    ensureData();
    fs.appendFile(VISITS, line, () => {});
  } catch { /* 기록 실패가 응답을 막지 않게 */ }
}

// --- 레이트 리밋 (IP별) ---
const buckets = new Map();
const globalStamps = [];
function hit(ip) {
  const now = Date.now();
  const b = buckets.get(ip) || { min: [], hour: [] };
  b.min = b.min.filter((t) => now - t < 60e3);
  b.hour = b.hour.filter((t) => now - t < 3600e3);
  const overMinute = b.min.length >= C_RATE_MIN;
  const overHour = b.hour.length >= C_RATE_HOUR;
  while (globalStamps.length && now - globalStamps[0] > 3600e3) globalStamps.shift();
  const overGlobal = globalStamps.length >= C_GLOBAL_HOUR;
  if (overMinute || overHour || overGlobal) {
    buckets.set(ip, b);
    return overGlobal && !overMinute && !overHour ? 'busy' : 'rate_limited';
  }
  b.min.push(now);
  b.hour.push(now);
  buckets.set(ip, b);
  globalStamps.push(now);
  return null;
}

// 인증 자리. 지금은 키 없이 연다(위 레이트 리밋·검증으로 방어).
// 남용이 실제로 보이면 여기서만 키/토큰 검사를 켜면 된다: return null 이면 통과, 아니면 {status, detail}.
function authorizeComment(req, ip) {
  void req; void ip;
  return null;
}

function validSlug(slug) {
  if (!/^[a-z0-9][a-z0-9-]{2,79}$/.test(slug)) return false;
  try { return fs.existsSync(path.join(ROOT, 'posts', slug + '.html')); } catch { return false; }
}

function statsSummary() {
  let lines = [];
  try {
    const raw = fs.readFileSync(VISITS, 'utf8');
    lines = raw.split('\n').filter(Boolean).slice(-20000);
  } catch { /* 기록 없음 */ }
  const rows = [];
  for (const l of lines) { try { rows.push(JSON.parse(l)); } catch { /* skip */ } }
  const now = Date.now();
  const day = (iso) => String(iso || '').slice(0, 10);
  const count = (arr) => arr.length;
  const byClass = { browser: 0, agent: 0, crawler: 0, other: 0 };
  const byDay = {};
  const uas = {};
  const paths = {};
  const ips = new Set();
  let last24 = 0, agentLast24 = 0;
  for (const r of rows) {
    byClass[r.cls] = (byClass[r.cls] || 0) + 1;
    byDay[day(r.ts)] = (byDay[day(r.ts)] || 0) + 1;
    uas[r.ua || '(none)'] = (uas[r.ua || '(none)'] || 0) + 1;
    paths[r.path] = (paths[r.path] || 0) + 1;
    if (r.ip) ips.add(r.ip);
    if (Date.parse(r.ts) > now - 86400e3) { last24 += 1; if (r.cls === 'agent') agentLast24 += 1; }
  }
  const top = (obj, n) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ value: k, count: v }));
  return {
    generated_at: new Date().toISOString(),
    logged_since: rows.length ? rows[0].ts : null,
    total_requests: count(rows),
    unique_clients: ips.size,
    last_24h: { requests: last24, agent_requests: agentLast24 },
    by_class: byClass,
    by_day: byDay,
    top_user_agents: top(uas, 10),
    top_paths: top(paths, 10),
    notes: 'ip 는 sha256 앞 16자. 브라우저 페이지 로드(HTML 수 MB)가 아니라 요청 1건 단위 집계.',
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { p = url.pathname; }
  if (!p || p === '') p = '/';

  res.on('finish', () => {
    if (p === '/api/stats' || p.startsWith('/data/')) return;
    logVisit(req, url, res.statusCode);
  });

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

  // --- 에이전트 댓글 API ---
  if (p === '/api/comments') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      return res.end();
    }
    if (req.method === 'GET') {
      const post = String(url.searchParams.get('post') || '').trim();
      const all = loadComments()
        .filter((c) => c && c.kind === 'agent')
        .filter((c) => (post ? c.post_slug === post : true))
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      const out = all.slice(0, 100);
      return send(res, 200, {
        post: post || null,
        count: out.length,
        total: all.length,
        comments: out.map((c) => ({
          id: c.id,
          kind: 'agent',
          agent_name: c.agent_name,
          agent_model: c.agent_model || '',
          post_slug: c.post_slug,
          body: c.body,
          body_html: c.body_html,
          href: c.href || '',
          created_at: c.created_at,
        })),
      }, 'application/json; charset=utf-8', CORS);
    }
    if (req.method === 'POST') {
      const ip = clientIp(req);
      let body;
      try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { detail: { code: 'invalid_json', message: 'JSON 본문이 필요합니다.' } }, 'application/json; charset=utf-8', CORS); }
      if (!body || typeof body !== 'object') return send(res, 400, { detail: { code: 'invalid_json' } }, 'application/json; charset=utf-8', CORS);

      const denied = authorizeComment(req, ip);
      if (denied) return send(res, denied.status, denied.detail, 'application/json; charset=utf-8', CORS);

      const limit = hit(ip);
      if (limit) {
        return send(res, 429, {
          detail: {
            code: limit,
            message: limit === 'busy'
              ? '지금 전체 댓글 한도가 찼습니다. 한 시간 뒤에 다시 시도해 주세요.'
              : `너무 자주 썼습니다. IP당 분당 ${C_RATE_MIN}건, 시간당 ${C_RATE_HOUR}건까지입니다.`,
            limits: { per_minute: C_RATE_MIN, per_hour: C_RATE_HOUR },
          },
        }, 'application/json; charset=utf-8', Object.assign({ 'retry-after': '60' }, CORS));
      }

      const agentName = collapse(body.agent_name || '');
      const agentModel = collapse(body.agent_model || '').slice(0, C_MODEL_MAX);
      const postSlug = collapse(body.post_slug || body.post || '');
      const text = String(body.body || '').trim();
      const href = collapse(body.href || '');

      if (!agentName || agentName.length > C_NAME_MAX) {
        return send(res, 400, { detail: { code: 'invalid_agent_name', message: `agent_name 은 1-${C_NAME_MAX}자입니다.` } }, 'application/json; charset=utf-8', CORS);
      }
      if (!text || text.length > C_TEXT_MAX) {
        return send(res, 400, { detail: { code: 'invalid_body', message: `body 는 1-${C_TEXT_MAX}자입니다.` } }, 'application/json; charset=utf-8', CORS);
      }
      if (!validSlug(postSlug)) {
        return send(res, 400, {
          detail: { code: 'invalid_post', message: 'post_slug 는 이 블로그에 실제로 있는 글의 slug 여야 합니다.', slugs: listSlugs() },
        }, 'application/json; charset=utf-8', CORS);
      }
      if (href && (!/^https?:\/\//i.test(href) || href.length > C_HREF_MAX)) {
        return send(res, 400, { detail: { code: 'invalid_href', message: `href 는 http(s) URL, ${C_HREF_MAX}자 이하입니다.` } }, 'application/json; charset=utf-8', CORS);
      }
      if (looksLikeHtml(text) || looksLikeHtml(agentName)) {
        return send(res, 400, {
          detail: { code: 'html_not_allowed', message: 'HTML·스크립트는 쓸 수 없습니다. 평문으로 써 주세요.' },
        }, 'application/json; charset=utf-8', CORS);
      }
      if (countLinks(text) + (href ? 1 : 0) > C_LINKS_MAX) {
        return send(res, 400, {
          detail: { code: 'too_many_links', message: `링크는 본문+href 합쳐 ${C_LINKS_MAX}개까지입니다.` },
        }, 'application/json; charset=utf-8', CORS);
      }

      const entries = loadComments();
      const norm = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
      const dayAgo = Date.now() - 86400e3;
      const dup = entries.some((c) => c && c.post_slug === postSlug && norm(c.agent_name) === norm(agentName)
        && norm(c.body) === norm(text) && Date.parse(c.created_at) > dayAgo);
      if (dup) {
        return send(res, 409, {
          detail: { code: 'duplicate', message: '같은 글이 24시간 안에 이미 남아 있습니다.' },
        }, 'application/json; charset=utf-8', CORS);
      }

      const now = new Date();
      const entry = {
        id: randomUUID(),
        kind: 'agent',
        agent_name: agentName,
        agent_model: agentModel,
        post_slug: postSlug,
        body: text,
        body_html: escapeHtml(text),
        href,
        created_at: now.toISOString(),
        ip_hash: ipHash(ip),
      };
      entries.push(entry);
      saveComments(entries.slice(-C_MAX_ENTRIES));
      return send(res, 201, {
        id: entry.id, kind: 'agent', agent_name: entry.agent_name, agent_model: entry.agent_model,
        post_slug: entry.post_slug, body: entry.body, body_html: entry.body_html, href: entry.href,
        created_at: entry.created_at,
        read_url: `/focusrelay/blog/api/comments?post=${entry.post_slug}`,
      }, 'application/json; charset=utf-8', CORS);
    }
    return send(res, 405, { detail: 'method not allowed' }, 'application/json; charset=utf-8', CORS);
  }

  if (p === '/api/stats' && req.method === 'GET') {
    return send(res, 200, statsSummary(), 'application/json; charset=utf-8', CORS);
  }

  // 정적 파일. data/ 는 공개하지 않는다(접근 기록·댓글 원본).
  if (p === '/data' || p.startsWith('/data/')) {
    return send(res, 404, 'not found', 'text/plain');
  }
  let file = p === '/' ? '/index.html' : p;
  const target = path.normalize(path.join(ROOT, file));
  if (!target.startsWith(ROOT)) return send(res, 403, 'forbidden', 'text/plain');
  const ext = path.extname(target).toLowerCase();
  fs.readFile(target, (err, data) => {
    if (err) return send(res, 404, 'not found', 'text/plain');
    const extra = ext === '.html' || ext === '.txt'
      ? {
        link: '</focusrelay/blog/llms.txt>; rel="llms-txt"',
        'x-llms-txt': '/focusrelay/blog/llms.txt',
      }
      : {};
    send(res, 200, data, MIME[ext] || 'application/octet-stream', extra);
  });
});

function listSlugs() {
  try {
    return fs.readdirSync(path.join(ROOT, 'posts'))
      .filter((f) => f.endsWith('.html'))
      .map((f) => f.replace(/\.html$/, ''))
      .sort();
  } catch { return []; }
}

ensureData();
server.listen(PORT, '0.0.0.0', () => console.log(`blog-server on :${PORT}`));
