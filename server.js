'use strict';
// KZN SYSTEM - servidor sem dependências externas (apenas módulos nativos do Node 18+)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUB = path.join(__dirname, 'public');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'db.json');

/* ---------------- banco (arquivo JSON) ---------------- */
let db = { users: [], logs: [], settings: {}, secret: '' };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) }; } catch { /* primeiro start */ }
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
  }, 50);
}
if (!db.secret) { db.secret = crypto.randomBytes(32).toString('hex'); save(); }
const SECRET = process.env.SESSION_SECRET || db.secret;

const DEFAULTS = {
  botUsername: (process.env.BOT_USERNAME || '').replace(/^@/, ''),
  supportTelegram: process.env.SUPPORT_TELEGRAM || '',
  supportWhatsapp: process.env.SUPPORT_WHATSAPP || '',
  commands: [
    { label: 'Menu', command: '/start' },
    { label: 'Ajuda', command: '/help' },
    { label: 'Meus grupos', command: '/grupos' },
    { label: 'Consultar dados', command: '/dados' }
  ]
};
const settings = () => ({ ...DEFAULTS, ...db.settings });

function log(user, action) {
  db.logs.push({ t: new Date().toISOString(), user, action });
  if (db.logs.length > 500) db.logs.splice(0, db.logs.length - 500);
  save();
}

/* ---------------- usuários / senhas ---------------- */
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
function mkUser(username, password, role, status) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { id: crypto.randomUUID(), username, salt, hash: hashPw(password, salt), role, status, createdAt: new Date().toISOString() };
}
function checkPw(u, pw) {
  const a = Buffer.from(hashPw(pw, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const findByName = n => db.users.find(u => u.username.toLowerCase() === String(n).toLowerCase());
const pub = u => ({ id: u.id, username: u.username, role: u.role, status: u.status, createdAt: u.createdAt });

// administrador inicial (você)
{
  const AU = process.env.ADMIN_USER || 'admin';
  let AP = process.env.ADMIN_PASS;
  const existing = findByName(AU);
  if (!existing) {
    let generated = false;
    if (!AP) { AP = crypto.randomBytes(9).toString('base64url'); generated = true; }
    db.users.push(mkUser(AU, AP, 'admin', 'aprovado'));
    save();
    if (generated) console.log(`\n[KZN] Admin criado -> usuário: ${AU} | senha: ${AP}\n[KZN] Defina ADMIN_PASS nas variáveis de ambiente para fixar a senha.\n`);
  } else if (process.env.ADMIN_PASS) {
    existing.salt = crypto.randomBytes(16).toString('hex');
    existing.hash = hashPw(AP, existing.salt);
    existing.role = 'admin'; existing.status = 'aprovado';
    save();
  }
}

/* ---------------- sessão (cookie assinado) ---------------- */
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const makeToken = id => { const p = id + '.' + (Date.now() + 7 * 864e5); return p + '.' + sign(p); };
function sessionUser(req) {
  const m = (req.headers.cookie || '').match(/(?:^|; )kzn=([^;]+)/);
  if (!m) return null;
  const [id, exp, sig] = m[1].split('.');
  if (!id || !exp || !sig) return null;
  const good = sign(id + '.' + exp);
  const a = Buffer.from(sig), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b) || Date.now() > +exp) return null;
  return db.users.find(u => u.id === id) || null;
}
function setCookie(req, res, val, maxAge) {
  const secure = (req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `kzn=${val}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`);
}

/* ---------------- limite de tentativas ---------------- */
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.reset) { b = { n: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.n++;
  return b.n > max;
}
setInterval(() => { const n = Date.now(); for (const [k, v] of buckets) if (n > v.reset) buckets.delete(k); }, 60000).unref();
const clientIp = req => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

/* ---------------- Telegram ---------------- */
let meCache = { t: 0, data: null };
async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(10000)
  });
  return r.json();
}
async function botStatus() {
  const s = settings();
  if (!process.env.BOT_TOKEN) return { connected: false, username: s.botUsername, name: s.botUsername ? '@' + s.botUsername : '', reason: 'BOT_TOKEN não configurado' };
  if (Date.now() - meCache.t < 60000 && meCache.data) return meCache.data;
  try {
    const r = await tg('getMe');
    const data = r.ok
      ? { connected: true, username: r.result.username, name: r.result.first_name }
      : { connected: false, username: s.botUsername, name: '', reason: 'Token inválido' };
    meCache = { t: Date.now(), data };
    return data;
  } catch {
    return { connected: false, username: s.botUsername, name: '', reason: 'Telegram indisponível' };
  }
}
async function forwardToBot(user, command) {
  if (process.env.BOT_API_URL) {
    const r = await fetch(process.env.BOT_API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(process.env.BOT_API_KEY ? { authorization: 'Bearer ' + process.env.BOT_API_KEY } : {}) },
      body: JSON.stringify({ user: user.username, command }),
      signal: AbortSignal.timeout(20000)
    });
    const txt = await r.text();
    let reply = txt;
    try { const j = JSON.parse(txt); reply = j.reply ?? j.message ?? txt; } catch { /* texto puro */ }
    if (!r.ok) throw new Error('O bot respondeu com erro (' + r.status + ')');
    return String(reply).slice(0, 4000);
  }
  if (process.env.BOT_TOKEN && process.env.ADMIN_CHAT_ID) {
    const r = await tg('sendMessage', { chat_id: process.env.ADMIN_CHAT_ID, text: `🌐 Pedido pelo site\nUsuário: ${user.username}\nComando: ${command}` });
    if (!r.ok) throw new Error('Não foi possível avisar o Telegram');
    return 'Pedido enviado ao administrador no Telegram.';
  }
  throw Object.assign(new Error('Integração com o bot ainda não configurada (BOT_API_URL).'), { status: 503 });
}

/* ---------------- HTTP helpers ---------------- */
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 20000) { reject(Object.assign(new Error('Corpo muito grande'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(Object.assign(new Error('JSON inválido'), { status: 400 })); } });
    req.on('error', reject);
  });
}
const fail = (code, msg) => Object.assign(new Error(msg), { status: code });

/* ---------------- API ---------------- */
async function api(req, res, url) {
  const route = req.method + ' ' + url.pathname;
  let body = {};
  if (req.method !== 'GET') {
    if (!(req.headers['content-type'] || '').includes('application/json')) throw fail(415, 'Use application/json');
    body = await readBody(req);
  }
  const me = sessionUser(req);
  const needUser = () => { if (!me) throw fail(401, 'Faça login'); return me; };
  const needApproved = () => { needUser(); if (me.status !== 'aprovado') throw fail(403, 'Conta ainda não aprovada'); return me; };
  const needAdmin = () => { needApproved(); if (me.role !== 'admin') throw fail(403, 'Apenas administrador'); return me; };

  if (route === 'GET /api/config') {
    const s = settings();
    return json(res, 200, { botUsername: s.botUsername, supportTelegram: s.supportTelegram, supportWhatsapp: s.supportWhatsapp, commands: me && me.status === 'aprovado' ? s.commands : [] });
  }

  if (route === 'POST /api/register') {
    if (limited('reg:' + clientIp(req), 5, 3600e3)) throw fail(429, 'Muitos cadastros. Tente mais tarde.');
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    if (!/^[A-Za-z0-9_.-]{3,24}$/.test(username)) throw fail(400, 'Usuário: 3 a 24 caracteres (letras, números, _ . -)');
    if (password.length < 8 || password.length > 100) throw fail(400, 'A senha precisa ter pelo menos 8 caracteres');
    if (findByName(username)) throw fail(409, 'Esse usuário já existe');
    const u = mkUser(username, password, 'user', 'pendente');
    db.users.push(u); log(username, 'Criou conta (pendente)');
    save();
    return json(res, 201, { ok: true, message: 'Conta criada! Aguarde a aprovação do administrador.' });
  }

  if (route === 'POST /api/login') {
    const ip = clientIp(req);
    if (limited('login:' + ip, 10, 600e3)) throw fail(429, 'Muitas tentativas. Aguarde alguns minutos.');
    const u = findByName(body.username || '');
    if (!u || !checkPw(u, String(body.password || ''))) throw fail(401, 'Usuário ou senha inválidos');
    if (u.status === 'bloqueado') throw fail(403, 'Conta bloqueada. Fale com o administrador.');
    setCookie(req, res, makeToken(u.id), 7 * 86400);
    log(u.username, 'Login');
    return json(res, 200, { ok: true, user: pub(u) });
  }

  if (route === 'POST /api/logout') { setCookie(req, res, '', 0); return json(res, 200, { ok: true }); }
  if (route === 'GET /api/me') return json(res, 200, { user: pub(needUser()) });

  if (route === 'GET /api/telegram/status') { needApproved(); return json(res, 200, await botStatus()); }

  if (route === 'POST /api/bot/command') {
    needApproved();
    if (limited('cmd:' + me.id, 20, 60e3)) throw fail(429, 'Calma! Muitos comandos por minuto.');
    const command = String(body.command || '').trim();
    if (!command || command.length > 500) throw fail(400, 'Comando inválido');
    try {
      const reply = await forwardToBot(me, command);
      log(me.username, 'Comando: ' + command.slice(0, 80));
      return json(res, 200, { reply });
    } catch (e) {
      if (e.status) throw e;
      throw fail(502, e.message || 'Falha ao falar com o bot');
    }
  }

  /* ---- admin ---- */
  if (route === 'GET /api/admin/users') { needAdmin(); return json(res, 200, { users: db.users.map(pub).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }); }
  if (route === 'POST /api/admin/status') {
    needAdmin();
    const u = db.users.find(x => x.id === body.id);
    if (!u) throw fail(404, 'Usuário não encontrado');
    if (u.role === 'admin') throw fail(400, 'Não é possível alterar o administrador');
    if (!['aprovado', 'pendente', 'bloqueado'].includes(body.status)) throw fail(400, 'Status inválido');
    u.status = body.status; log(me.username, `${u.username} -> ${body.status}`); save();
    return json(res, 200, { ok: true });
  }
  if (route === 'POST /api/admin/delete') {
    needAdmin();
    const i = db.users.findIndex(x => x.id === body.id);
    if (i < 0) throw fail(404, 'Usuário não encontrado');
    if (db.users[i].role === 'admin') throw fail(400, 'Não é possível excluir o administrador');
    const [gone] = db.users.splice(i, 1); log(me.username, 'Excluiu ' + gone.username); save();
    return json(res, 200, { ok: true });
  }
  if (route === 'GET /api/admin/logs') { needAdmin(); return json(res, 200, { logs: db.logs.slice(-200).reverse() }); }
  if (route === 'GET /api/admin/settings') { needAdmin(); return json(res, 200, settings()); }
  if (route === 'POST /api/admin/settings') {
    needAdmin();
    const next = { ...db.settings };
    for (const k of ['botUsername', 'supportTelegram', 'supportWhatsapp']) if (typeof body[k] === 'string') next[k] = body[k].trim().slice(0, 100).replace(/^@/, k === 'botUsername' ? '' : '@');
    if (Array.isArray(body.commands)) {
      next.commands = body.commands.slice(0, 24)
        .map(c => ({ label: String(c.label || '').trim().slice(0, 30), command: String(c.command || '').trim().slice(0, 200) }))
        .filter(c => c.label && c.command);
    }
    db.settings = next; log(me.username, 'Alterou configurações'); save();
    return json(res, 200, { ok: true });
  }

  throw fail(404, 'Rota não encontrada');
}

/* ---------------- arquivos estáticos ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const PAGES = { '/': 'index.html', '/login': 'login.html', '/painel': 'app.html', '/admin': 'app.html', '/telegram': 'app.html' };
function serveStatic(req, res, url) {
  let rel = PAGES[url.pathname] || decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.normalize(path.join(PUB, rel));
  if (!file.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end('Proibido'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Página não encontrada'); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=300' });
    res.end(data);
  });
}

/* ---------------- servidor ---------------- */
http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'");
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
    else { res.writeHead(405); res.end(); }
  } catch (e) {
    if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Erro interno' });
    if (!e.status) console.error(e);
  }
}).listen(PORT, () => console.log(`[KZN] Painel rodando na porta ${PORT}`));
