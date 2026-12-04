const $ = id => document.getElementById(id);
let mode = 'login';

function setMode(m) {
  mode = m;
  $('tLogin').classList.toggle('active', m === 'login');
  $('tReg').classList.toggle('active', m === 'reg');
  $('p2wrap').classList.toggle('hidden', m === 'login');
  $('go').textContent = m === 'login' ? 'Entrar' : 'Criar conta';
  $('sub').textContent = m === 'login' ? 'Faça login para continuar' : 'Crie sua conta. O acesso depende de aprovação.';
  $('p').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  $('msg').replaceChildren();
}
function show(text, cls) {
  const d = document.createElement('div');
  d.className = 'alert ' + cls; d.textContent = text;
  $('msg').replaceChildren(d);
}
$('tLogin').onclick = () => setMode('login');
$('tReg').onclick = () => setMode('reg');

fetch('/api/me').then(r => { if (r.ok) location.href = '/painel'; });

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const username = $('u').value.trim(), password = $('p').value;
  if (mode === 'reg' && password !== $('p2').value) return show('As senhas não conferem.', 'err');
  $('go').disabled = true;
  try {
    const r = await fetch('/api/' + (mode === 'login' ? 'login' : 'register'), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Erro ao enviar');
    if (mode === 'login') return location.href = '/painel';
    show(d.message || 'Conta criada! Aguarde a aprovação.', 'ok');
    $('p').value = ''; $('p2').value = '';
    setTimeout(() => setMode('login'), 2500);
  } catch (err) { show(err.message, 'err'); }
  $('go').disabled = false;
});
