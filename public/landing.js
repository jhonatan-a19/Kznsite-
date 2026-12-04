(async () => {
  const tabs = document.getElementById('ftabs');
  const body = document.getElementById('fbody');
  try {
    const feats = await (await fetch('/features.json')).json();
    const show = f => {
      body.replaceChildren();
      const h = document.createElement('h3'); h.textContent = f.title;
      const p = document.createElement('p'); p.className = 'muted'; p.textContent = f.text;
      const ul = document.createElement('ul');
      f.points.forEach(t => { const li = document.createElement('li'); li.textContent = t; ul.append(li); });
      body.append(h, p, ul);
      [...tabs.children].forEach(b => b.classList.toggle('active', b.dataset.id === f.id));
    };
    feats.forEach(f => {
      const b = document.createElement('button');
      b.className = 'tab'; b.textContent = f.title; b.dataset.id = f.id; b.setAttribute('role', 'tab');
      b.onclick = () => show(f);
      tabs.append(b);
    });
    show(feats[0]);
  } catch { body.textContent = 'Não foi possível carregar os recursos.'; }

  try {
    const cfg = await (await fetch('/api/config')).json();
    const box = document.getElementById('contacts');
    const add = (label, href) => { const a = document.createElement('a'); a.className = 'btn ghost'; a.textContent = label; a.href = href; a.target = '_blank'; a.rel = 'noopener'; box.append(a); };
    if (cfg.botUsername) add('Abrir bot no Telegram', 'https://t.me/' + encodeURIComponent(cfg.botUsername));
    if (cfg.supportTelegram) add('Suporte no Telegram', 'https://t.me/' + encodeURIComponent(cfg.supportTelegram.replace(/^@/, '')));
    if (cfg.supportWhatsapp) add('Suporte no WhatsApp', 'https://wa.me/' + cfg.supportWhatsapp.replace(/\D/g, ''));
    if (!box.children.length) box.textContent = 'Em breve.';
  } catch { /* ignora */ }
})();
