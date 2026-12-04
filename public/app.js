'use strict';
const $ = s => document.querySelector(s);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
async function api(url, body) {
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/login'; throw new Error('Sessão expirada'); }
  if (!r.ok) throw new Error(d.error || 'Erro');
  return d;
}
const fmt = iso => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const badge = s => h('span', { class: 'badge ' + s }, s.charAt(0).toUpperCase() + s.slice(1));
const alertBox = (cls, text) => h('div', { class: 'alert ' + cls }, text);

let me, cfg, features = [];
const TG_ICON = () => { const d = document.createElement('div'); d.className = 'tgicon'; d.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9.8 15.6 9.6 19c.4 0 .6-.2.8-.4l2-1.9 4.2 3.1c.8.4 1.3.2 1.5-.7l2.7-12.8c.3-1.2-.4-1.7-1.2-1.4L3.9 10.1c-1.2.5-1.2 1.1-.2 1.4l4.1 1.3 9.5-6c.4-.3.8-.1.5.2z"/></svg>'; return d; };

const approved = () => me.status === 'aprovado';
const isAdmin = () => me.role === 'admin' && approved();

function tabsFor() {
  const t = [
    { id: 'inicio', label: '🏠 Início', path: '/painel' },
    { id: 'funcoes', label: '📖 Funções' },
    { id: 'telegram', label: '✈️ Telegram', path: '/telegram' },
    { id: 'perfil', label: '👤 Meu Perfil' },
    { id: 'suporte', label: '💬 Suporte' }
  ];
  if (isAdmin()) t.push({ sep: 'Administração' }, { id: 'adm', label: '🛡️ Painel ADM', path: '/admin' }, { id: 'usuarios', label: '👥 Usuários' }, { id: 'config', label: '⚙️ Configurações' }, { id: 'logs', label: '📋 Logs' });
  return t;
}

function lock() {
  return h('div', { class: 'card lock' }, h('div', { class: 'ic' }, '🔒'), h('h3', { style: 'justify-content:center;margin:10px 0' }, 'Aguardando aprovação'),
    h('p', { class: 'muted' }, 'Seu acesso será liberado assim que o administrador aprovar a sua conta.'));
}
const head = (title, sub, right) => h('div', { class: 'head' }, h('div', {}, h('h1', {}, title), sub && h('p', { class: 'muted' }, sub)), right);

/* ------------------ views ------------------ */
const views = {
  inicio() {
    return [
      head(`Olá, ${me.username}!`, null, h('span', {}, badge(me.status))),
      h('div', { class: 'grid g2' },
        h('div', { class: 'card' }, h('h3', {}, 'Informações'), h('ul', { class: 'checks' },
          h('li', {}, 'Use a aba Telegram para controlar o bot pelo site.'),
          h('li', {}, 'O acesso é liberado somente após a aprovação do administrador.'),
          h('li', {}, 'Em caso de dúvidas, fale com a administração na aba Suporte.'))),
        h('div', { class: 'card' }, h('h3', {}, 'Sua conta'),
          h('p', {}, 'Membro desde: ', fmt(me.createdAt)), h('p', {}, 'Status: ', badge(me.status)),
          !approved() && alertBox('warn', 'Sua conta está pendente de aprovação.'),
          approved() && h('button', { class: 'btn', style: 'margin-top:14px', onclick: () => go('telegram') }, 'Abrir o bot →')))
    ];
  },
  funcoes() {
    return [head('Funções do bot', 'Veja o que o bot faz'), h('div', { class: 'grid g2' }, features.map(f =>
      h('div', { class: 'card' }, h('h3', {}, f.title), h('p', { class: 'muted', style: 'margin-bottom:10px' }, f.text), h('ul', { class: 'checks' }, f.points.map(p => h('li', {}, p))))))];
  },
  telegram() {
    if (!approved()) return [head('Integração com Telegram', 'Use o bot pelo site'), lock()];
    const status = h('div', { class: 'tgbox' });
    const quick = h('div', { class: 'quick' });
    const con = h('div', { class: 'console', id: 'console' });
    const inp = h('input', { placeholder: 'Digite um comando, ex.: /start', maxlength: 500, autocomplete: 'off' });
    const btn = h('button', { class: 'btn', type: 'submit' }, 'Enviar');
    const say = (cls, text) => { con.append(h('div', { class: 'msg ' + cls }, text)); con.scrollTop = con.scrollHeight; };
    say('sys', 'Console do bot. Envie um comando pelos botões ou digitando.');
    async function send(cmd) {
      cmd = cmd.trim(); if (!cmd) return;
      say('me', cmd); btn.disabled = true;
      try { const d = await api('/api/bot/command', { command: cmd }); say('bot', d.reply || '(sem resposta)'); }
      catch (e) { say('sys', '⚠️ ' + e.message); }
      btn.disabled = false; inp.focus();
    }
    (cfg.commands || []).forEach(c => quick.append(h('button', { class: 'btn ghost sm', type: 'button', onclick: () => send(c.command) }, c.label)));
    if (!quick.children.length) quick.append(h('span', { class: 'muted' }, 'Nenhum atalho configurado.'));
    api('/api/telegram/status').then(s => {
      status.replaceChildren(TG_ICON(),
        h('span', { class: 'badge ' + (s.connected ? 'aprovado' : 'bloqueado') }, s.connected ? 'Bot conectado ✔' : 'Bot desconectado'),
        h('p', { style: 'margin-top:12px' }, 'Bot: ', s.name || '—'),
        h('p', {}, 'Usuário: ', s.username ? '@' + s.username : '—'),
        !s.connected && s.reason && h('p', { class: 'muted' }, s.reason),
        s.username && h('a', { class: 'btn block', style: 'margin-top:14px', href: 'https://t.me/' + encodeURIComponent(s.username), target: '_blank', rel: 'noopener' }, 'Abrir no Telegram'));
    }).catch(() => status.textContent = 'Não foi possível verificar o bot.');
    status.append(TG_ICON(), h('p', { class: 'muted' }, 'Verificando…'));
    return [
      head('Integração com Telegram', 'Conecte-se ao bot e use as funções direto pelo painel.'),
      h('div', { class: 'grid g2' },
        h('div', { class: 'card' }, h('h3', {}, 'Status do bot'), status),
        h('div', { class: 'card' }, h('h3', {}, 'Menu do bot'), quick, con,
          h('form', { class: 'sendrow', onsubmit: e => { e.preventDefault(); const v = inp.value; inp.value = ''; send(v); } }, inp, btn)))
    ];
  },
  perfil() {
    return [head('Meu Perfil'), h('div', { class: 'card' },
      h('p', {}, h('b', {}, 'Usuário: '), me.username), h('p', {}, h('b', {}, 'Tipo: '), me.role === 'admin' ? 'Administrador' : 'Membro'),
      h('p', {}, h('b', {}, 'Status: '), badge(me.status)), h('p', {}, h('b', {}, 'Membro desde: '), fmt(me.createdAt)),
      h('button', { class: 'btn ghost', style: 'margin-top:16px', onclick: logout }, 'Sair da conta'))];
  },
  suporte() {
    const links = [];
    if (cfg.supportTelegram) links.push(h('a', { class: 'btn', href: 'https://t.me/' + encodeURIComponent(cfg.supportTelegram.replace(/^@/, '')), target: '_blank', rel: 'noopener' }, 'Entrar no Telegram'));
    if (cfg.supportWhatsapp) links.push(h('a', { class: 'btn ghost', href: 'https://wa.me/' + cfg.supportWhatsapp.replace(/\D/g, ''), target: '_blank', rel: 'noopener' }, 'WhatsApp'));
    return [head('Suporte', 'Fale com a administração'), h('div', { class: 'card' }, links.length ? h('div', { class: 'actions' }, links) : h('p', { class: 'muted' }, 'Contato ainda não configurado.'))];
  },
  async adm() {
    const { users } = await api('/api/admin/users');
    const c = s => users.filter(u => u.status === s).length;
    const stat = (v, l) => h('div', { class: 'card stat' }, h('div', { class: 'v' }, v), h('div', { class: 'muted' }, l));
    return [head('Painel Administrativo', 'Gerencie usuários e configurações do sistema.'),
      h('div', { class: 'grid g4', style: 'margin-bottom:16px' }, stat(users.length, 'Usuários'), stat(c('aprovado'), 'Aprovados'), stat(c('pendente'), 'Pendente(s)'), stat(c('bloqueado'), 'Bloqueados')),
      h('div', { class: 'card' }, h('h3', {}, 'Aguardando aprovação'), userTable(users.filter(u => u.status === 'pendente'), 'Nenhum pedido pendente.'))];
  },
  async usuarios() {
    const { users } = await api('/api/admin/users');
    return [head('Usuários'), h('div', { class: 'card' }, userTable(users, 'Nenhum usuário.'))];
  },
  async config() {
    const s = await api('/api/admin/settings');
    const f = (label, id, val, ph) => [h('label', { for: id }, label), h('input', { id, value: val || '', placeholder: ph || '' })];
    const rows = h('div', { id: 'cmdrows' });
    const addRow = (c = { label: '', command: '' }) => {
      const r = h('div', { class: 'cmdrow' }, h('input', { placeholder: 'Nome do botão', value: c.label, maxlength: 30 }), h('input', { placeholder: '/comando', value: c.command, maxlength: 200 }),
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => r.remove() }, '✕'));
      rows.append(r);
    };
    (s.commands || []).forEach(addRow);
    const out = h('div');
    return [head('Configurações'), h('div', { class: 'card' },
      ...f('Usuário do bot (sem @)', 'cBot', s.botUsername, 'KZN_SYSTEM_BOT'),
      ...f('Suporte no Telegram', 'cTg', s.supportTelegram, '@seu_usuario'),
      ...f('WhatsApp de suporte (com DDI)', 'cWa', s.supportWhatsapp, '5511999999999'),
      h('label', {}, 'Botões do menu do bot'), rows,
      h('button', { class: 'btn ghost sm', type: 'button', onclick: () => addRow() }, '+ Adicionar botão'), out,
      h('div', { style: 'margin-top:16px' }, h('button', {
        class: 'btn', onclick: async () => {
          const commands = [...rows.children].map(r => ({ label: r.children[0].value, command: r.children[1].value }));
          try {
            await api('/api/admin/settings', { botUsername: $('#cBot').value, supportTelegram: $('#cTg').value, supportWhatsapp: $('#cWa').value, commands });
            cfg = await api('/api/config'); out.replaceChildren(alertBox('ok', 'Configurações salvas.'));
          } catch (e) { out.replaceChildren(alertBox('err', e.message)); }
        }
      }, 'Salvar')))];
  },
  async logs() {
    const { logs } = await api('/api/admin/logs');
    return [head('Logs', 'Últimas 200 ações'), h('div', { class: 'card', style: 'overflow:auto' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Quando'), h('th', {}, 'Usuário'), h('th', {}, 'Ação'))),
      h('tbody', {}, logs.map(l => h('tr', {}, h('td', {}, fmt(l.t)), h('td', {}, l.user), h('td', {}, l.action))))))];
  }
};

function userTable(users, empty) {
  if (!users.length) return h('p', { class: 'muted' }, empty);
  const act = (u, status, label, cls) => h('button', { class: 'btn sm ' + (cls || ''), onclick: async () => { await api('/api/admin/status', { id: u.id, status }); render(); } }, label);
  return h('div', { style: 'overflow:auto' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Usuário'), h('th', {}, 'Status'), h('th', {}, 'Criado em'), h('th', {}, 'Ações'))),
    h('tbody', {}, users.map(u => h('tr', {}, h('td', {}, u.username, u.role === 'admin' && ' 👑'), h('td', {}, badge(u.status)), h('td', {}, fmt(u.createdAt)),
      h('td', {}, u.role === 'admin' ? h('span', { class: 'muted' }, '—') : h('div', { class: 'actions' },
        u.status !== 'aprovado' && act(u, 'aprovado', 'Aprovar'),
        u.status !== 'bloqueado' && act(u, 'bloqueado', 'Bloquear', 'ghost'),
        u.status === 'aprovado' && act(u, 'pendente', 'Pendente', 'ghost'),
        h('button', { class: 'btn sm ghost', onclick: async () => { if (confirm('Excluir ' + u.username + '?')) { await api('/api/admin/delete', { id: u.id }); render(); } } }, 'Excluir'))))))));
}

/* ------------------ navegação ------------------ */
let current = 'inicio';
const pathTab = { '/painel': 'inicio', '/telegram': 'telegram', '/admin': 'adm' };
function go(id) {
  current = id;
  const t = tabsFor().find(x => x.id === id);
  if (t && t.path) history.replaceState(null, '', t.path);
  render();
}
function menu() {
  const m = $('#menu'); m.replaceChildren();
  tabsFor().forEach(t => {
    if (t.sep) return m.append(h('div', { class: 'sep' }, t.sep));
    m.append(h('a', { href: '#', class: t.id === current ? 'active' : '', onclick: e => { e.preventDefault(); go(t.id); } }, t.label));
  });
  m.append(h('button', { class: 'link', onclick: logout }, '🚪 Sair'));
}
async function render() {
  menu();
  const v = $('#view');
  try {
    const out = await views[current]();
    v.replaceChildren(...out);
  } catch (e) { v.replaceChildren(alertBox('err', e.message)); }
}
async function logout() { await api('/api/logout', {}).catch(() => { }); location.href = '/login'; }

(async () => {
  try {
    me = (await api('/api/me')).user;
    cfg = await api('/api/config');
    features = await (await fetch('/features.json')).json().catch(() => []);
  } catch { return; }
  const want = pathTab[location.pathname];
  current = want && tabsFor().some(t => t.id === want) ? want : 'inicio';
  render();
})();
